import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { clientDisplayName } from "@/lib/client-access";
import { sendInviteWhatsapp } from "@/server/evo.server";
import { appUrl, sendInviteEmail } from "@/server/mail.server";

import {
  activeMetaClientIds,
  masterSeesUserAccess,
  metaConnectionBroken,
  organizationHasAdsAccess,
  type ListedUser,
  type MetaConnectionProblem,
  type UserPermissions,
  type UserRole,
} from "@/lib/user-access";

type Role = UserRole;

type Actor = {
  id: string;
  role: Role;
  organizationId: string | null;
  fullName: string;
};

type ProfileRow = {
  id: string;
  full_name: string;
  email: string;
  whatsapp: string | null;
  finance_email: string | null;
  finance_email_same: boolean;
  is_blocked: boolean;
  organization_id: string | null;
  owner_id: string | null;
};

function fail(message: string): never {
  throw new Error(message);
}

async function actorOf(userId: string): Promise<Actor> {
  const [{ data: profile, error: profileError }, { data: roles, error: roleError }] = await Promise.all([
    supabaseAdmin.from("profiles").select("id, full_name, organization_id, is_blocked").eq("id", userId).maybeSingle(),
    supabaseAdmin.from("user_roles").select("role").eq("user_id", userId),
  ]);
  if (profileError) fail(profileError.message);
  if (roleError) fail(roleError.message);
  if (!profile) fail("Seu perfil ainda não está ligado a um acesso.");
  if (profile.is_blocked) fail("Este acesso está bloqueado.");
  const role = (roles ?? []).some((item) => item.role === "master")
    ? "master"
    : (roles ?? []).some((item) => item.role === "client_admin")
      ? "client_admin"
      : "client_user";
  return {
    id: profile.id,
    role,
    organizationId: profile.organization_id,
    fullName: profile.full_name,
  };
}

const defaultPermissions: UserPermissions = { campaigns: true, balance: false, credit: false, manage: false, chatbot: false };

function canManage(actor: Actor, target: { id: string; role: Role; ownerId: string | null }) {
  if (actor.id === target.id) return false;
  if (actor.role === "master") return true;
  return actor.role === "client_admin" && target.role === "client_user" && target.ownerId === actor.id;
}

async function profiles(): Promise<ProfileRow[]> {
  const { data, error } = await supabaseAdmin
    .from("profiles")
    .select("id, full_name, email, whatsapp, finance_email, finance_email_same, is_blocked, organization_id, owner_id")
    .order("full_name");
  if (!error) return data ?? [];
  const text = error.message.toLowerCase();
  if (text.includes("owner_id")) fail("Falta aplicar a coluna owner_id em profiles no Supabase.");
  if (text.includes("whatsapp") || text.includes("finance_email")) {
    const legacy = await supabaseAdmin.from("profiles").select("id, full_name, email, is_blocked, organization_id, owner_id").order("full_name");
    if (legacy.error) {
      if (legacy.error.message.toLowerCase().includes("owner_id")) fail("Falta aplicar a coluna owner_id em profiles no Supabase.");
      fail(legacy.error.message);
    }
    return (legacy.data ?? []).map((row) => ({ ...row, whatsapp: null, finance_email: null, finance_email_same: false }));
  }
  fail(error.message);
}

async function roleMap() {
  const { data, error } = await supabaseAdmin.from("user_roles").select("user_id, role");
  if (error) fail(error.message);
  const map = new Map<string, Role>();
  for (const row of data ?? []) {
    const current = map.get(row.user_id);
    if (row.role === "master" || current === "master") map.set(row.user_id, "master");
    else if (row.role === "client_admin" || current === "client_admin") map.set(row.user_id, "client_admin");
    else map.set(row.user_id, "client_user");
  }
  return map;
}

function legacyAttendantPermissions(row: {
  can_view_campaigns: boolean;
  can_view_meta_balance: boolean;
  can_add_meta_credit: boolean;
  can_manage_users: boolean;
  can_use_chatbot?: boolean;
}) {
  return row.can_use_chatbot === false
    && row.can_view_campaigns === true
    && row.can_view_meta_balance === false
    && row.can_add_meta_credit === false
    && row.can_manage_users === false;
}

async function repairLegacyAttendantPermissions() {
  const members = await supabaseAdmin.from("chatbot_team_members").select("user_id");
  if (members.error) return;
  const ids = [...new Set((members.data ?? []).map((row) => row.user_id).filter(Boolean))];
  if (!ids.length) return;
  const full = await supabaseAdmin
    .from("user_permissions")
    .select("user_id, can_view_campaigns, can_view_meta_balance, can_add_meta_credit, can_manage_users, can_use_chatbot, chatbot_default_applied")
    .in("user_id", ids);
  const hasFlag = !full.error;
  const result = full.error
    ? await supabaseAdmin
      .from("user_permissions")
      .select("user_id, can_view_campaigns, can_view_meta_balance, can_add_meta_credit, can_manage_users, can_use_chatbot")
      .in("user_id", ids)
    : full;
  if (result.error) return;
  const pending = (result.data ?? []).filter((row) => !hasFlag || !("chatbot_default_applied" in row) || row.chatbot_default_applied !== true);
  const legacyIds = pending.filter((row) => legacyAttendantPermissions(row)).map((row) => row.user_id);
  const keptIds = pending.filter((row) => !legacyAttendantPermissions(row)).map((row) => row.user_id);
  if (legacyIds.length) {
    const corrected = await supabaseAdmin.from("user_permissions").update({
      can_view_campaigns: false,
      can_view_meta_balance: false,
      can_add_meta_credit: false,
      can_manage_users: false,
      can_use_chatbot: true,
      ...(hasFlag ? { chatbot_default_applied: true } : {}),
    }).in("user_id", legacyIds);
    if (corrected.error && hasFlag) {
      await supabaseAdmin.from("user_permissions").update({
        can_view_campaigns: false,
        can_view_meta_balance: false,
        can_add_meta_credit: false,
        can_manage_users: false,
        can_use_chatbot: true,
      }).in("user_id", legacyIds);
    }
  }
  if (hasFlag && keptIds.length) {
    await supabaseAdmin.from("user_permissions").update({ chatbot_default_applied: true }).in("user_id", keptIds);
  }
}

async function permissionMap() {
  const full = await supabaseAdmin
    .from("user_permissions")
    .select("user_id, can_view_campaigns, can_view_meta_balance, can_add_meta_credit, can_manage_users, can_use_chatbot");
  const result = full.error && /can_use_chatbot/i.test(full.error.message)
    ? await supabaseAdmin.from("user_permissions").select("user_id, can_view_campaigns, can_view_meta_balance, can_add_meta_credit, can_manage_users")
    : full;
  if (result.error) fail(result.error.message);
  const map = new Map<string, UserPermissions>();
  for (const row of result.data ?? []) {
    map.set(row.user_id, {
      campaigns: row.can_view_campaigns,
      balance: row.can_view_meta_balance,
      credit: row.can_add_meta_credit,
      manage: row.can_manage_users,
      chatbot: "can_use_chatbot" in row ? row.can_use_chatbot : false,
    });
  }
  return map;
}

function toListed(
  actor: Actor,
  row: ProfileRow,
  roles: Map<string, Role>,
  names: Map<string, string>,
  permissions: Map<string, UserPermissions>,
): ListedUser {
  const role = roles.get(row.id) ?? "client_user";
  return {
    id: row.id,
    fullName: row.full_name,
    email: row.email,
    whatsapp: row.whatsapp ?? "",
    financeEmail: row.finance_email ?? "",
    financeEmailSame: row.finance_email_same,
    role,
    blocked: row.is_blocked,
    organizationId: row.organization_id,
    ownerId: row.owner_id,
    ownerName: row.owner_id ? names.get(row.owner_id) ?? null : null,
    permissions: permissions.get(row.id) ?? defaultPermissions,
    canManage: canManage(actor, { id: row.id, role, ownerId: row.owner_id }),
    metaLinked: false,
    metaProblem: false,
    adsMeta: true,
    adsGoogle: false,
  };
}

async function organizationPlatforms() {
  const full = await supabaseAdmin.from("organizations").select("id, ads_meta, ads_google");
  if (full.error && /ads_meta|ads_google/i.test(full.error.message)) return null;
  if (full.error) fail(full.error.message);
  return new Map(
    (full.data ?? []).map((row) => [row.id, { adsMeta: row.ads_meta === true, adsGoogle: row.ads_google === true }]),
  );
}

async function organizationsWithPortfolio() {
  const { data, error } = await supabaseAdmin.from("meta_accounts").select("organization_id, portfolio_id").eq("selected", true);
  if (error) {
    const text = error.message.toLowerCase();
    if (text.includes("meta_accounts") || text.includes("portfolio_id") || text.includes("selected")) return new Set<string>();
    fail(error.message);
  }
  const ids = new Set<string>();
  for (const row of data ?? []) {
    if (row.organization_id && row.portfolio_id?.trim()) ids.add(row.organization_id);
  }
  return ids;
}

async function connectionRows() {
  const { data, error } = await supabaseAdmin.from("meta_connections").select("organization_id, status, last_error, token_expires_at, connected_at");
  if (error) {
    if (/meta_connections|token_expires_at|last_error/i.test(error.message)) return [];
    fail(error.message);
  }
  return data ?? [];
}

function brokenOrganizationIds(rows: Awaited<ReturnType<typeof connectionRows>>, now = Date.now()) {
  const ids = new Set<string>();
  for (const row of rows) {
    if (!row.organization_id) continue;
    if (metaConnectionBroken({ status: row.status, connectedAt: row.connected_at, lastError: row.last_error, expiresAt: row.token_expires_at }, now)) ids.add(row.organization_id);
  }
  return ids;
}

export async function listMetaConnectionProblems(userId: string): Promise<MetaConnectionProblem[]> {
  const actor = await actorOf(userId);
  if (actor.role !== "master") return [];
  const broken = brokenOrganizationIds(await connectionRows());
  if (!broken.size) return [];
  const platforms = await organizationPlatforms();
  const ids = [...broken].filter((id) => !platforms || platforms.get(id)?.adsMeta === true);
  if (!ids.length) return [];
  const [orgs, people, roles] = await Promise.all([
    supabaseAdmin.from("organizations").select("id, legal_name, commercial_name").in("id", ids),
    supabaseAdmin.from("profiles").select("id, full_name, organization_id, is_blocked").in("organization_id", ids),
    roleMap(),
  ]);
  const organizations = orgs.error && /commercial_name/i.test(orgs.error.message)
    ? await supabaseAdmin.from("organizations").select("id, legal_name").in("id", ids)
    : orgs;
  if (organizations.error) fail(organizations.error.message);
  if (people.error) fail(people.error.message);
  const orgName = new Map(
    (organizations.data ?? []).map((org) => [
      org.id,
      clientDisplayName({
        legalName: org.legal_name ?? "",
        commercialName: "commercial_name" in org ? org.commercial_name : "",
      }),
    ]),
  );
  const active = activeMetaClientIds(people.data ?? [], roles);
  const adminName = new Map<string, string>();
  for (const person of people.data ?? []) {
    if (person.is_blocked || !person.organization_id || roles.get(person.id) !== "client_admin") continue;
    const name = person.full_name?.trim();
    if (name) adminName.set(person.organization_id, name);
  }
  return ids.filter((id) => active.has(id)).map((id) => ({ organizationId: id, name: adminName.get(id) || orgName.get(id) || "Cliente" }));
}

export async function listUsers(userId: string) {
  const actor = await actorOf(userId);
  await repairLegacyAttendantPermissions();
  const [rows, roles, permissions, linked, connections, platforms] = await Promise.all([
    profiles(),
    roleMap(),
    permissionMap(),
    organizationsWithPortfolio(),
    connectionRows(),
    organizationPlatforms(),
  ]);
  const broken = brokenOrganizationIds(connections);
  const active = activeMetaClientIds(rows, roles);
  const names = new Map(rows.map((row) => [row.id, row.full_name]));
  const ownPermissions = permissions.get(actor.id) ?? defaultPermissions;
  const visible = rows.filter((row) => {
    const role = roles.get(row.id) ?? "client_user";
    if (actor.role === "master") {
      return masterSeesUserAccess({ role, organizationId: row.organization_id, platforms });
    }
    if (actor.role === "client_admin") return row.owner_id === actor.id;
    return ownPermissions.manage && role === "client_user" && row.organization_id === actor.organizationId;
  });
  return {
    actor: { id: actor.id, role: actor.role, fullName: actor.fullName, organizationId: actor.organizationId },
    users: visible.map((row) => {
      const listed = toListed(actor, row, roles, names, permissions);
      const platform = row.organization_id && platforms ? platforms.get(row.organization_id) : undefined;
      listed.adsMeta = platforms ? platform?.adsMeta === true : true;
      listed.adsGoogle = platforms ? platform?.adsGoogle === true : false;
      listed.metaLinked = Boolean(listed.adsMeta && row.organization_id && linked.has(row.organization_id));
      listed.metaProblem = Boolean(
        !listed.blocked && listed.adsMeta && row.organization_id &&
        active.has(row.organization_id) && broken.has(row.organization_id),
      );
      return listed;
    }),
  };
}

async function targetOf(id: string) {
  const [rows, roles] = await Promise.all([profiles(), roleMap()]);
  const row = rows.find((item) => item.id === id);
  if (!row) fail("Usuário não encontrado.");
  return { row, role: roles.get(row.id) ?? "client_user" };
}

export async function createUser(
  userId: string,
  input: {
    fullName: string;
    email: string;
    whatsapp?: string;
    financeEmail?: string;
    financeEmailSame?: boolean;
    kind?: "master" | "client";
    organizationId?: string;
    permissions?: UserPermissions;
    sendEmail?: boolean;
  },
) {
  const actor = await actorOf(userId);
  const fullName = input.fullName.trim();
  const email = input.email.trim().toLowerCase();
  if (fullName.length < 2) fail("Informe o nome.");
  if (!email.includes("@")) fail("Informe um e-mail válido.");
  const contact = actor.role === "client_admin" ? null : contactOf(input.whatsapp ?? "", email, input.financeEmail ?? "", input.financeEmailSame === true);

  let role: Role;
  let organizationId: string | null = null;
  let ownerId: string | null = null;
  let permissions: UserPermissions = defaultPermissions;

  if (actor.role === "master") {
    if (input.kind !== "master" && input.kind !== "client") fail("Escolha o tipo Master ou Cliente.");
    role = input.kind === "master" ? "master" : "client_admin";
    if (role === "client_admin") {
      permissions = { campaigns: true, balance: true, credit: true, manage: true, chatbot: true };
    }
  } else if (actor.role === "client_admin") {
    if (!actor.organizationId) fail("Sua conta ainda não está ligada a uma empresa.");
    role = "client_user";
    organizationId = actor.organizationId;
    ownerId = actor.id;
    permissions = input.permissions ?? permissions;
  } else {
    fail("Você não pode criar usuários.");
  }

  const { data: link, error: linkError } = await supabaseAdmin.auth.admin.generateLink({
    type: "invite",
    email,
    options: { redirectTo: `${appUrl()}/reset-password`, data: { full_name: fullName } },
  });
  if (linkError || !link.user) fail(emailTaken(linkError?.message) ? "Já existe um acesso com este e-mail." : "Não foi possível criar o acesso.");
  const createdId = link.user.id;

  const removeAuth = async () => {
    await supabaseAdmin.auth.admin.deleteUser(createdId);
  };

  try {
    if (role === "client_admin") {
      const selectedOrganizationId = input.organizationId?.trim() ?? "";
      if (!selectedOrganizationId) fail("Selecione o cliente.");
      const platforms = await organizationPlatforms();
      const full = await supabaseAdmin
        .from("organizations")
        .select("id, ads_meta, ads_google")
        .eq("id", selectedOrganizationId)
        .maybeSingle();
      const org =
        full.error && /ads_meta|ads_google/i.test(full.error.message)
          ? await supabaseAdmin.from("organizations").select("id").eq("id", selectedOrganizationId).maybeSingle()
          : full;
      if (org.error || !org.data) fail("Cliente não encontrado.");
      if (platforms) {
        const flags = platforms.get(org.data.id) ?? {
          adsMeta: "ads_meta" in org.data ? org.data.ads_meta === true : false,
          adsGoogle: "ads_google" in org.data ? org.data.ads_google === true : false,
        };
        if (!organizationHasAdsAccess(flags)) {
          fail("Só clientes de Meta Ads ou Google Ads podem ter acesso ao sistema.");
        }
      }
      organizationId = org.data.id;
    }

    const { error: profileError } = await supabaseAdmin.from("profiles").insert({
      id: createdId,
      full_name: fullName,
      email,
      ...(contact
        ? { whatsapp: contact.whatsapp, finance_email: contact.financeEmail, finance_email_same: contact.financeEmailSame }
        : {}),
      organization_id: organizationId,
      owner_id: ownerId,
    });
    if (profileError) {
      const text = profileError.message.toLowerCase();
      if (text.includes("owner_id")) fail("Falta aplicar a coluna owner_id em profiles no Supabase.");
      if (text.includes("whatsapp") || text.includes("finance_email")) {
        fail("Falta aplicar as colunas de WhatsApp e e-mail financeiro em profiles no Supabase.");
      }
      fail(profileError.message);
    }

    const { error: roleError } = await supabaseAdmin.from("user_roles").insert({ user_id: createdId, role });
    if (roleError) fail(roleError.message);

    const { error: permissionError } = await supabaseAdmin.from("user_permissions").insert({
      user_id: createdId,
      can_view_campaigns: permissions.campaigns,
      can_view_meta_balance: permissions.balance,
      can_add_meta_credit: permissions.credit,
      can_manage_users: permissions.manage,
      can_use_chatbot: permissions.chatbot,
    });
    if (permissionError) fail(permissionError.message);

    if (input.sendEmail === false) return { id: createdId, organizationId, emailSent: false as const };
    const actionLink = link.properties?.action_link;
    if (!actionLink) fail("O convite foi criado sem o link de primeiro acesso.");
    let emailSent = false;
    try {
      await sendInviteEmail(email, fullName);
      emailSent = true;
    } catch (error) {
      if (!(error instanceof Error) || error.name !== "InviteMailError") throw error;
    }
    await sendInviteWhatsapp(contact?.whatsapp ?? "", fullName, email);
    return { id: createdId, organizationId, emailSent };
  } catch (error) {
    await supabaseAdmin.from("user_permissions").delete().eq("user_id", createdId);
    await supabaseAdmin.from("user_roles").delete().eq("user_id", createdId);
    await supabaseAdmin.from("profiles").delete().eq("id", createdId);
    await removeAuth();
    throw error;
  }
}

export async function inviteClientAdmin(input: { fullName: string; email: string; whatsapp: string; organizationId: string }) {
  const fullName = input.fullName.trim();
  const email = input.email.trim().toLowerCase();
  if (fullName.length < 2) fail("Informe o nome.");
  if (!email.includes("@")) fail("Informe um e-mail válido.");
  const contact = contactOf(input.whatsapp, email, email, true);
  const { data: link, error: linkError } = await supabaseAdmin.auth.admin.generateLink({
    type: "invite",
    email,
    options: { redirectTo: `${appUrl()}/reset-password`, data: { full_name: fullName } },
  });
  if (linkError || !link.user) fail(emailTaken(linkError?.message) ? "Já existe um acesso com este e-mail." : "Não foi possível criar o acesso.");
  const createdId = link.user.id;
  const permissions = { campaigns: true, balance: true, credit: true, manage: true, chatbot: true };
  try {
    const { error: profileError } = await supabaseAdmin.from("profiles").insert({
      id: createdId,
      full_name: fullName,
      email,
      whatsapp: contact.whatsapp,
      finance_email: contact.financeEmail,
      finance_email_same: true,
      organization_id: input.organizationId,
      owner_id: null,
    });
    if (profileError) fail(profileError.message);
    const { error: roleError } = await supabaseAdmin.from("user_roles").insert({ user_id: createdId, role: "client_admin" });
    if (roleError) fail(roleError.message);
    const { error: permissionError } = await supabaseAdmin.from("user_permissions").insert({
      user_id: createdId,
      can_view_campaigns: permissions.campaigns,
      can_view_meta_balance: permissions.balance,
      can_add_meta_credit: permissions.credit,
      can_manage_users: permissions.manage,
      can_use_chatbot: permissions.chatbot,
    });
    if (permissionError) fail(permissionError.message);
    const actionLink = link.properties?.action_link;
    if (!actionLink) fail("O convite foi criado sem o link de primeiro acesso.");
    let accessEmail = false;
    try {
      await sendInviteEmail(email, fullName);
      accessEmail = true;
    } catch (error) {
      if (!(error instanceof Error) || error.name !== "InviteMailError") throw error;
    }
    const accessWhatsapp = await sendInviteWhatsapp(contact.whatsapp, fullName, email);
    return { id: createdId, accessEmail, accessWhatsapp };
  } catch (error) {
    await supabaseAdmin.from("user_permissions").delete().eq("user_id", createdId);
    await supabaseAdmin.from("user_roles").delete().eq("user_id", createdId);
    await supabaseAdmin.from("profiles").delete().eq("id", createdId);
    await supabaseAdmin.auth.admin.deleteUser(createdId);
    throw error;
  }
}

export async function resendInvite(userId: string, targetId: string) {
  const actor = await actorOf(userId);
  const target = await targetOf(targetId);
  if (!canManage(actor, { id: target.row.id, role: target.role, ownerId: target.row.owner_id })) {
    fail("Você não pode reenviar o convite deste usuário.");
  }
  if (target.row.is_blocked) fail("Este acesso está bloqueado.");
  await sendInviteWhatsapp(target.row.whatsapp ?? "", target.row.full_name, target.row.email);
  await sendInviteEmail(target.row.email, target.row.full_name);
}

export async function updateUser(
  userId: string,
  input: { id: string; fullName: string; email: string; whatsapp?: string; financeEmail?: string; financeEmailSame?: boolean; permissions?: UserPermissions },
) {
  const actor = await actorOf(userId);
  const target = await targetOf(input.id);
  if (!canManage(actor, { id: target.row.id, role: target.role, ownerId: target.row.owner_id })) {
    fail("Você não pode editar este usuário.");
  }
  const fullName = input.fullName.trim();
  const email = input.email.trim().toLowerCase();
  if (fullName.length < 2) fail("Informe o nome.");
  if (!email.includes("@")) fail("Informe um e-mail válido.");
  const contact = target.role === "client_user" ? null : contactOf(input.whatsapp ?? "", email, input.financeEmail ?? "", input.financeEmailSame === true);

  const { error: authError } = await supabaseAdmin.auth.admin.updateUserById(input.id, { email, email_confirm: true });
  if (authError) fail(emailTaken(authError.message) ? "Já existe um acesso com este e-mail." : "Não foi possível atualizar o acesso.");
  const { error } = await supabaseAdmin
    .from("profiles")
    .update({
      full_name: fullName,
      email,
      ...(contact
        ? { whatsapp: contact.whatsapp, finance_email: contact.financeEmail, finance_email_same: contact.financeEmailSame }
        : {}),
    })
    .eq("id", input.id);
  if (error) {
    const text = error.message.toLowerCase();
    if (text.includes("whatsapp") || text.includes("finance_email")) {
      fail("Falta aplicar as colunas de WhatsApp e e-mail financeiro em profiles no Supabase.");
    }
    fail(error.message);
  }
  if (contact && target.role === "client_admin" && target.row.organization_id) {
    await supabaseAdmin.from("organizations").update({ responsible_phone: contact.whatsapp }).eq("id", target.row.organization_id);
  }

  if (target.role === "client_user" && input.permissions) {
    const { error: permissionError } = await supabaseAdmin.from("user_permissions").upsert({
      user_id: input.id,
      can_view_campaigns: input.permissions.campaigns,
      can_view_meta_balance: input.permissions.balance,
      can_add_meta_credit: input.permissions.credit,
      can_manage_users: input.permissions.manage,
      can_use_chatbot: input.permissions.chatbot,
    });
    if (permissionError) fail(permissionError.message);
  }
}

export async function setUserBlocked(userId: string, input: { id: string; blocked: boolean }) {
  const actor = await actorOf(userId);
  const target = await targetOf(input.id);
  if (!canManage(actor, { id: target.row.id, role: target.role, ownerId: target.row.owner_id })) {
    fail("Você não pode bloquear este usuário.");
  }
  const { error } = await supabaseAdmin.from("profiles").update({ is_blocked: input.blocked }).eq("id", input.id);
  if (error) fail(error.message);
}

export async function deleteUser(userId: string, id: string) {
  const actor = await actorOf(userId);
  const target = await targetOf(id);
  if (!canManage(actor, { id: target.row.id, role: target.role, ownerId: target.row.owner_id })) {
    fail("Você não pode excluir este usuário.");
  }
  if (target.role === "client_admin") {
    const { count, error } = await supabaseAdmin.from("profiles").select("id", { count: "exact", head: true }).eq("owner_id", id);
    if (error) fail(error.message);
    if ((count ?? 0) > 0) fail("Exclua primeiro os usuários atribuídos a este cliente.");
  }
  const { error: authError } = await supabaseAdmin.auth.admin.deleteUser(id);
  if (authError) fail("Não foi possível excluir o acesso.");
  await supabaseAdmin.from("user_permissions").delete().eq("user_id", id);
  await supabaseAdmin.from("user_roles").delete().eq("user_id", id);
  const { error: profileError } = await supabaseAdmin.from("profiles").delete().eq("id", id);
  if (profileError) fail(profileError.message);
}

function contactOf(whatsapp: string, email: string, financeEmail: string, financeEmailSame: boolean) {
  const digits = whatsapp.replace(/\D/g, "");
  if (digits.length < 10 || digits.length > 11) fail("Informe o WhatsApp com DDD.");
  const finance = (financeEmailSame ? email : financeEmail).trim().toLowerCase();
  if (!finance.includes("@")) fail("Informe o e-mail financeiro.");
  return { whatsapp: whatsapp.trim(), financeEmail: finance, financeEmailSame };
}

function emailTaken(message: string | undefined) {
  const text = (message ?? "").toLowerCase();
  return text.includes("already") || text.includes("registered") || text.includes("exists");
}

export async function createOrganizationAttendant(userId: string, fullName: string, email: string) {
  const actor = await actorOf(userId);
  if (actor.role !== "master" && actor.role !== "client_admin") fail("Você não pode criar atendentes.");
  if (!actor.organizationId) fail("Sua conta ainda não está ligada a uma empresa.");
  const name = fullName.trim();
  const address = email.trim().toLowerCase();
  if (name.length < 2) fail("Informe o nome.");
  if (!address.includes("@")) fail("Informe um e-mail válido.");
  const existing = await supabaseAdmin.from("profiles").select("id, organization_id").eq("email", address).maybeSingle();
  if (existing.error) fail(existing.error.message);
  if (existing.data?.organization_id === actor.organizationId) {
    const roles = await supabaseAdmin.from("user_roles").select("role").eq("user_id", existing.data.id);
    if (roles.error) fail(roles.error.message);
    const list = roles.data ?? [];
    const isAttendant = list.some((row) => row.role === "client_user") && !list.some((row) => row.role === "master" || row.role === "client_admin");
    if (!isAttendant) fail("Esse e-mail já pertence a um administrador. Use outro e-mail para o atendente.");
    const authUser = await supabaseAdmin.auth.admin.getUserById(existing.data.id);
    if (!authUser.data.user?.last_sign_in_at) {
      try {
        await sendInviteEmail(address, name);
        return { id: existing.data.id, created: false, emailSent: true, mailError: "" };
      } catch (error) {
        if (!(error instanceof Error) || error.name !== "InviteMailError") throw error;
        return { id: existing.data.id, created: false, emailSent: false, mailError: error.message };
      }
    }
    return { id: existing.data.id, created: false, emailSent: false, mailError: "" };
  }
  if (existing.data) fail("Já existe um acesso com este e-mail.");

  const { data: link, error: linkError } = await supabaseAdmin.auth.admin.generateLink({
    type: "invite",
    email: address,
    options: { redirectTo: `${appUrl()}/reset-password`, data: { full_name: name } },
  });
  if (linkError || !link.user) fail(emailTaken(linkError?.message) ? "Já existe um acesso com este e-mail." : "Não foi possível criar o acesso.");
  const createdId = link.user.id;
  try {
    const { error: profileError } = await supabaseAdmin.from("profiles").insert({
      id: createdId,
      full_name: name,
      email: address,
      organization_id: actor.organizationId,
      owner_id: actor.id,
    });
    if (profileError) fail(profileError.message);
    const { error: roleError } = await supabaseAdmin.from("user_roles").insert({ user_id: createdId, role: "client_user" });
    if (roleError) fail(roleError.message);
    const { error: permissionError } = await supabaseAdmin.from("user_permissions").insert({
      user_id: createdId,
      can_view_campaigns: false,
      can_view_meta_balance: false,
      can_add_meta_credit: false,
      can_manage_users: false,
      can_use_chatbot: true,
    });
    if (permissionError) {
      if (/can_use_chatbot/i.test(permissionError.message)) fail("Falta aplicar a permissão de Chatbot no Supabase.");
      fail(permissionError.message);
    }
    await supabaseAdmin.from("user_permissions").update({ chatbot_default_applied: true }).eq("user_id", createdId);
    let emailSent = false;
    let mailError = "";
    try {
      await sendInviteEmail(address, name);
      emailSent = true;
    } catch (error) {
      if (!(error instanceof Error) || error.name !== "InviteMailError") throw error;
      mailError = error.message;
    }
    return { id: createdId, created: true, emailSent, mailError };
  } catch (error) {
    await supabaseAdmin.from("user_permissions").delete().eq("user_id", createdId);
    await supabaseAdmin.from("user_roles").delete().eq("user_id", createdId);
    await supabaseAdmin.from("profiles").delete().eq("id", createdId);
    await supabaseAdmin.auth.admin.deleteUser(createdId);
    throw error;
  }
}
