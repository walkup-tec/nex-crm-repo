import { agendaEmailList, mmsMasterAutomation } from "@/lib/google-calendar";
import { applyMask, documentDigits, rgDigits } from "@/lib/masks";
import { evolutionRuntime } from "@/server/evo.server";
import { createOrganizationAttendant } from "@/server/users.server";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { chatbotMediaBucket as mediaBucket, chatbotMediaMimeTypes as mediaMimeTypes } from "@/lib/chatbot-media";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { cepMask, cnpjMask, contractingAddressLine, contractingButtonText, contractingFormUrl, cpfMask } from "@/lib/contracting";
import { keepsAccessWithoutPayment } from "@/lib/finance-access";
import { isGhostButtonResponse, whatsappNumber } from "@/lib/low-balance";
import type { Json } from "@/integrations/supabase/types";
import { chatbotMenuAllowed, chatbotMenusFromStorage, explicitChatbotMenus, type ChatbotMenuKey, type ChatbotMenuMap } from "@/lib/chatbot-menus";
import { chatbotProfilesFromStorage, type ChatbotProfiles } from "@/lib/chatbot-profiles";
import { autoFlowChannelConflict, businessHours, chooseFlow, defaultBusinessHours, fillFlowVariables, flowConnectionIds, flowLaunch, flowMatchesConnection, flowMedia,
  flowMenuButtonText, flowMenuOptions, flowsForConnection, flowSourceHandle, inboundFlowRun, manualFlowNotice, outsideBusinessHours, previewFlowTurns, startInboundFlow, stepFlow, type BusinessHours, type CrmSaveField, type FlowAction, type FlowMedia, type FlowMenuOption, type FlowRun, type SavedFlow } from "@/lib/chatbot-flow";
import { attendantChannelScope, teamChannelsAfterRemoval } from "@/lib/chatbot-teams";
import {
  attendancePhone,
  chatbotInstanceName,
  conversationReassignAction,
  inboxOrder,
  inboxUnread,
  inboxVisible,
  keepAttendanceBotsPaused,
  finishAttendanceGate,
  finishAsksRating,
  shouldSyncEvolution,
  queueByKey,
  acceptsInboundMessageEvent,
  acceptsInboundReactionEvent,
  applyMessageReaction,
  evolutionQuotedContext,
  evolutionReactionPayload,
  messageReactionsFromStorage,
  whatsappQuotedTextPayload,
  whatsappRemoteJid,
  inboundBotAction,
  flowClaimAllowsSend,
  freshRunBlocksResend,
  evolutionConnectionStatus,
  evolutionInactiveMessage,
  evolutionQrConnectPlan,
  evolutionReportedStatus,
  evolutionInstanceClosed,
  evolutionInstanceNameOf,
  evolutionNumberInUse,
  evolutionContactIdentity,
  flowSendAddresses,
  evolutionMessageKey,
  evolutionResolvedPhone,
  incomingMessageInstant,
  evolutionConversationPhone,
  evolutionGroupSubject,
  groupInboundText,
  learnLidPhones,
  sameChatbotContact,
  whatsappGroupJid,
  whatsappGroupLabel,
  evolutionIncomingMessages,
  evolutionEditedMessage,
  evolutionProtocolOnlyMessage,
  evolutionMediaFetchMessage,
  evolutionMediaFile,
  evolutionMessageContent,
  evolutionMessageText,
  acceptsInboundEditedEvent,
  evolutionProfileNumber,
  evolutionProfilePictureUrl,
  evolutionQrImage,
  evolutionSameOwnerInstance,
  evolutionContactAvatar,
  inboxContactNames,
  inboxContactTags,
  preferredWhatsappPhone,
  sameWhatsappAccount,
  whatsappDeviceRemoved,
  whatsappDeviceRemovedMessage,
  evolutionWebhookEvents,
  evolutionWebhookPathUrl,
  whatsappJidPhone,
  artesFileNames,
  artesMime,
  minutaFileName,
  returnInstant,
  activeClientTag,
  activeClientTagColor,
  addedLeadTag,
  addedLeadTagColor,
  tagGrantedByMinuta,
  tagGrantedBySuccess,
  propostaFileName,
  propostaMessages,
  whatsappCadastroButton,
  composerMediaFile,
  whatsappDocumentPayload,
  whatsappImagePayload,
  whatsappVideoPayload,
  whatsappFlowAudioPayload,
  whatsappFlowTextPayload,
  whatsappTextPayload,
  clientPhoneLabel,
  catalogName,
  quickReplyText,
  defaultKanbanStages,
  kanbanStageName,
  attendanceKanbanStage,
  meetingKanbanStage,
  leadOriginSelection,
  shouldAssignAttendanceStage,
  shouldAssignMeetingStage,
  proposalKanbanStage,
  keepWhatsappName,
  tagColorValue,
  applyOverviewFilters,
  clientVisibleTo,
  previousOverviewPeriod,
  protectedKanbanStage,
  withWonKanbanStage,
  wonKanbanStage,
  defaultQueueMinutes,
  defaultRatingPrompt,
  overdueQueue,
  waitingForHuman,
  reactivationMinutes,
  reactivatesClosedConversation,
  attendanceExpired,
  queueMinutes,
  chatbotCompanyName,
  defaultOfflineNotice,
  offlineNoticeText,
  ratingMessage,
  ratingPrompt,
  ratingScore,
  ratingThanksText,
  isRatingThanks,
  noticeMessageIds,
  botPresenceCue,
  type ChatbotCatalogItem,
  type OverviewBoard,
  type OverviewFilters,
  type ChatbotClientRow,
  type ChatbotKanbanBoard,
  type ChatbotContactProfile,
  type ChatbotTag,
  type ChatbotConnectionStatus,
  type ChatbotSnapshot,
} from "@/lib/chatbot-evo";

type Query = {
  select: (columns?: string) => Query;
  insert: (value: Record<string, unknown> | Record<string, unknown>[]) => Query;
  update: (value: Record<string, unknown>) => Query;
  delete: () => Query;
  eq: (column: string, value: string) => Query;
  in: (column: string, values: string[]) => Query;
  is: (column: string, value: null) => Query;
  not: (column: string, operator: string, value: null) => Query;
  order: (column: string, options: { ascending: boolean }) => Query;
  limit: (count: number) => Query;
  maybeSingle: () => Promise<{ data: Record<string, unknown> | null; error: DbError | null }>;
};

type DbError = { message: string; code?: string };

function table(name: string) {
  return (supabaseAdmin as unknown as { from: (table: string) => Query }).from(name);
}

function fail(message: string): never {
  throw new Error(message);
}

function schemaMessage(message: string) {
  if (/chatbot_menus/i.test(message)) {
    return "Falta aplicar os menus do chatbot no Supabase.";
  }
  if (/chatbot_conversation_pins|chatbot_conversation_reads/i.test(message)) {
    return "A migração da caixa de entrada ainda não foi aplicada no Supabase.";
  }
  if (/chatbot_contact_files|media_kind|media_mime/i.test(message)) {
    return "A migração das mídias ainda não foi aplicada no Supabase.";
  }
  if (/contracting_intakes|contracting_intake_files/i.test(message)) {
    return "A migração da contratação ainda não foi aplicada no Supabase.";
  }
  if (/contract_signatures/i.test(message)) {
    return "A migração da assinatura ainda não foi aplicada no Supabase.";
  }
  if (/chatbot_teams|chatbot_team_members|chatbot_team_channels/i.test(message)) {
    return "A migração das equipes ainda não foi aplicada no Supabase.";
  }
  if (/column "?internal"?|chatbot_messages.*internal/i.test(message)) {
    return "A migração da nota interna ainda não foi aplicada no Supabase.";
  }
  if (/chatbot_stages|stage_name/i.test(message)) {
    return "A migração das etapas do kanban ainda não foi aplicada no Supabase.";
  }
  if (/negotiated_cents|client_owner_id|client_registered_at/i.test(message)) {
    return "A migração do cadastro de clientes ainda não foi aplicada no Supabase.";
  }
  if (/finished_count/i.test(message)) {
    return "A migração dos atendimentos encerrados ainda não foi aplicada no Supabase.";
  }
  if (/chatbot_queue_minutes|queued_at/i.test(message)) {
    return "A migração do tempo da fila ainda não foi aplicada no Supabase.";
  }
  if (/chatbot_ratings|rating_pending|chatbot_rating_enabled|chatbot_rating_prompt/i.test(message)) {
    return "A migração da avaliação ainda não foi aplicada no Supabase.";
  }
  if (/chatbot_sound_enabled|chatbot_offline_alert|chatbot_presence/i.test(message)) {
    return "A migração das notificações ainda não foi aplicada no Supabase.";
  }
  if (/chatbot_access_profiles/i.test(message)) {
    return "A migração dos perfis de acesso ainda não foi aplicada no Supabase.";
  }
  if (/chatbot_company_name/i.test(message)) {
    return "A migração do nome da empresa ainda não foi aplicada no Supabase.";
  }
  if (/chatbot_reactivation_minutes|chatbot_offline_message|closed_at|offline_notified_at/i.test(message)) {
    return "A migração da reativação ainda não foi aplicada no Supabase.";
  }
  if (/assumed_by|stage_set_by/i.test(message)) {
    return "A migração do desempenho do atendente ainda não foi aplicada no Supabase.";
  }
  if (/bots_disabled/i.test(message)) {
    return "A migração dos bots por contato ainda não foi aplicada no Supabase.";
  }
  if (/chatbot_quick_replies/i.test(message)) {
    return "A migração das respostas rápidas ainda não foi aplicada no Supabase.";
  }
  if (/chatbot_business_hours/i.test(message)) {
    return "A migração do expediente ainda não foi aplicada no Supabase.";
  }
  if (/chatbot_returns/i.test(message)) {
    return "A migração do retorno ainda não foi aplicada no Supabase.";
  }
  if (/chatbot_flows|chatbot_flow_runs|bot_note/i.test(message)) {
    return "A migração dos bots ainda não foi aplicada no Supabase.";
  }
  if (/chatbot_client_document|chatbot_client_rg|'document'|'rg'/i.test(message)) {
    return "A migração dos campos de cliente ainda não foi aplicada no Supabase.";
  }
  if (/chatbot_tags|chatbot_products|chatbot_contact_tags|chatbot_contact_products|name_edited/i.test(message)) {
    return "A migração do cadastro do contato ainda não foi aplicada no Supabase.";
  }
  if (/chatbot_|schema cache|does not exist|PGRST205/i.test(message)) {
    return "A migração do atendimento ainda não foi aplicada no Supabase.";
  }
  return "Não foi possível gravar o atendimento.";
}

const stageMenus = ["inbox", "kanban", "settings", "overview"] as const satisfies readonly ChatbotMenuKey[];

async function membership(userId: string, menu?: ChatbotMenuKey | readonly ChatbotMenuKey[]) {
  const [{ data: profile, error: profileError }, { data: roles, error: roleError }] =
    await Promise.all([
      supabaseAdmin
        .from("profiles")
        .select("organization_id, is_blocked")
        .eq("id", userId)
        .maybeSingle(),
      supabaseAdmin.from("user_roles").select("role").eq("user_id", userId),
    ]);
  if (profileError) fail(schemaMessage(profileError.message));
  if (roleError) fail("Não foi possível confirmar o acesso.");
  if (!profile || profile.is_blocked) fail("Este acesso está bloqueado.");
  if (!profile.organization_id) fail("Sua conta ainda não está ligada a uma empresa.");
  const admin = (roles ?? []).some((role) => role.role === "master" || role.role === "client_admin");
  let menus = chatbotMenusFromStorage(null);
  if (!admin) {
    const full = await supabaseAdmin.from("user_permissions").select("can_use_chatbot, chatbot_menus").eq("user_id", userId).maybeSingle();
    const perms = full.error && /chatbot_menus/i.test(full.error.message)
      ? await supabaseAdmin.from("user_permissions").select("can_use_chatbot").eq("user_id", userId).maybeSingle()
      : full;
    if (perms.error) fail(schemaMessage(perms.error.message));
    if (perms.data?.can_use_chatbot !== true) fail("Você não tem permissão para usar o chatbot.");
    const stored = perms.data && "chatbot_menus" in perms.data ? perms.data.chatbot_menus : null;
    menus = chatbotMenusFromStorage(stored);
    if (menu && !chatbotMenuAllowed(menus, menu)) fail("Você não tem permissão para esta área do chatbot.");
  }
  return { organizationId: profile.organization_id, admin, menus };
}

async function saveAttendantMenus(attendantId: string, menus: ChatbotMenuMap) {
  const updated = await supabaseAdmin
    .from("user_permissions")
    .update({ chatbot_menus: menus as unknown as Json, can_use_chatbot: true })
    .eq("user_id", attendantId)
    .select("user_id")
    .maybeSingle();
  if (updated.error) fail(schemaMessage(updated.error.message));
  if (updated.data) return;
  const inserted = await supabaseAdmin.from("user_permissions").insert({
    user_id: attendantId,
    can_view_campaigns: false,
    can_view_meta_balance: false,
    can_add_meta_credit: false,
    can_manage_users: false,
    can_use_chatbot: true,
    chatbot_menus: menus as unknown as Json,
  });
  if (inserted.error) fail(schemaMessage(inserted.error.message));
}

function attendantMenus(value: unknown) {
  const menus = explicitChatbotMenus(value);
  if (!menus) fail("Selecione ao menos um menu do chatbot.");
  return menus;
}

async function evo(path: string, method: "GET" | "POST" | "PUT" | "DELETE", payload?: unknown, timeoutMs = 20000) {
  const { base, key } = evolutionRuntime();
  if (!base || !key) fail("A Evolution API ainda não está configurada no servidor.");
  const init: RequestInit = {
    method,
    headers: { "content-type": "application/json", apikey: key },
    signal: AbortSignal.timeout(timeoutMs),
  };
  if (payload !== undefined) init.body = JSON.stringify(payload);
  const response = await fetch(`${base}${path}`, init);
  const raw = await response.text();
  let body: unknown = null;
  if (raw) {
    try {
      body = JSON.parse(raw) as unknown;
    } catch {
      body = raw;
    }
  }
  if (!response.ok) {
    console.error("chatbot_evo", response.status);
    fail("A Evolution API não concluiu a operação.");
  }
  return body;
}

async function applyWhatsappName(instanceName: string, name: string) {
  const clean = name.trim();
  if (clean.length < 2) return;
  await evo(`/chat/updateProfileName/${encodeURIComponent(instanceName)}`, "POST", { name: clean }).catch(() => null);
}

/** Atualizar nome logo no pareamento derruba a sessão Baileys com frequência. */
const whatsappNameTimers = new Map<string, ReturnType<typeof setTimeout>>();

function scheduleWhatsappName(instanceName: string, name: string) {
  const clean = name.trim();
  if (!instanceName || clean.length < 2) return;
  const previous = whatsappNameTimers.get(instanceName);
  if (previous) clearTimeout(previous);
  whatsappNameTimers.set(
    instanceName,
    setTimeout(() => {
      whatsappNameTimers.delete(instanceName);
      void applyWhatsappName(instanceName, clean);
    }, 25_000),
  );
}

async function applyEvolutionStabilitySettings(instanceName: string) {
  if (!instanceName) return;
  await evo(
    `/settings/set/${encodeURIComponent(instanceName)}`,
    "POST",
    {
      rejectCall: true,
      msgCall: "Não posso atender ligações neste número.",
      groupsIgnore: false,
      alwaysOnline: true,
      readMessages: false,
      syncFullHistory: false,
      readStatus: false,
    },
    8000,
  ).catch(() => null);
}

function webhookUrl() {
  const { key } = evolutionRuntime();
  return evolutionWebhookPathUrl(key);
}

function webhookBody() {
  const { key } = evolutionRuntime();
  return {
    webhook: {
      enabled: true,
      url: webhookUrl(),
      byEvents: false,
      // Include media bytes in MESSAGES_UPSERT so the inbox can show them without a late getBase64 round-trip.
      base64: true,
      headers: { apikey: key, authorization: `Bearer ${key}` },
      events: [...evolutionWebhookEvents],
    },
  };
}

const webhookSynced = new Set<string>();

async function ensureWebhook(instanceName: string, force = false) {
  if (!instanceName) return;
  if (!force && webhookSynced.has(instanceName)) return;
  webhookSynced.add(instanceName);
  try {
    await evo(`/webhook/set/${encodeURIComponent(instanceName)}`, "POST", webhookBody());
  } catch (error) {
    // Older Evolution builds reject MESSAGES_EDITED — retry without it so the inbox keeps receiving upserts.
    try {
      const body = webhookBody();
      body.webhook.events = evolutionWebhookEvents.filter((event) => event !== "MESSAGES_EDITED");
      await evo(`/webhook/set/${encodeURIComponent(instanceName)}`, "POST", body);
    } catch (retryError) {
      webhookSynced.delete(instanceName);
      console.error(
        "nex.chatbot.webhook_set_failed",
        instanceName,
        retryError instanceof Error ? retryError.message : error instanceof Error ? error.message : "failed",
      );
    }
  }
}

function scheduleWebhookSync(connections: Record<string, unknown>[]) {
  for (const row of connections) {
    if (cell(row, "status") !== "connected") continue;
    const instanceName = cell(row, "instance_name");
    if (!instanceName || webhookSynced.has(instanceName)) continue;
    void ensureWebhook(instanceName);
  }
}

async function findEvolutionInstance(instanceName: string) {
  const listed = await evo("/instance/fetchInstances", "GET", undefined, 8000).catch(() => null);
  if (!Array.isArray(listed)) return null;
  const found = listed.find(
    (item) => item && typeof item === "object" && evolutionInstanceNameOf(item as Record<string, unknown>) === instanceName,
  );
  return found && typeof found === "object" ? (found as Record<string, unknown>) : null;
}

async function whatsappAlreadyRegistered(phone: string) {
  const listed = await evo("/instance/fetchInstances", "GET", undefined, 8000).catch(() => null);
  return evolutionNumberInUse(listed, phone);
}

function connectionStatusReason(payload: Record<string, unknown>) {
  const data = payload["data"];
  if (data && typeof data === "object") {
    const reason = (data as Record<string, unknown>)["statusReason"];
    if (reason != null && reason !== "") return reason;
  }
  return payload["statusReason"];
}

function sameSecret(left: string, right: string) {
  const a = new TextEncoder().encode(left);
  const b = new TextEncoder().encode(right);
  if (a.length !== b.length || a.length === 0) return false;
  let diff = 0;
  for (let index = 0; index < a.length; index += 1) diff |= (a[index] ?? 0) ^ (b[index] ?? 0);
  return diff === 0;
}

function cell(row: Record<string, unknown> | null | undefined, key: string) {
  const value = row?.[key];
  return value == null ? "" : String(value);
}

function duplicate(error: DbError | null) {
  return Boolean(error && (error.code === "23505" || /duplicate key/i.test(error.message)));
}

const evolutionSyncAt = new Map<string, number>();

function scheduleEvolutionImport(organizationId: string, connectionRows: Record<string, unknown>[]) {
  const now = Date.now();
  const last = evolutionSyncAt.get(organizationId) ?? 0;
  if (!shouldSyncEvolution(last, now)) return;
  evolutionSyncAt.set(organizationId, now);
  void Promise.all(connectionRows.map((row) => importEvolutionMessages(row).catch(() => null)));
}

export async function chatbotSnapshot(userId: string): Promise<ChatbotSnapshot> {
  const { organizationId, admin } = await membership(userId, ["inbox", "connection"]);
  const connectionRows = await rows(
    table("chatbot_connections").select("*").eq("organization_id", organizationId).order("created_at", { ascending: true }),
  );
  scheduleWebhookSync(connectionRows);
  scheduleEvolutionImport(organizationId, connectionRows);
  const [contactRows, conversationRows, messageRows] = await Promise.all([
    rows(table("chatbot_contacts").select("*").eq("organization_id", organizationId).order("name", { ascending: true })),
    rows(table("chatbot_conversations").select("*").eq("organization_id", organizationId).order("updated_at", { ascending: false })),
    // Snapshot leve: histórico completo do chat aberto vem de listChatbotConversationMessages.
    rows(table("chatbot_messages").select("*").eq("organization_id", organizationId).order("created_at", { ascending: false }).limit(200)),
  ]);
  const allowedConnections = await connectionScope(userId, organizationId, admin);
  const scopedConversations = conversationRows.filter((row) => {
    const connectionId = cell(row, "connection_id");
    if (allowedConnections) {
      // Atendente: só canais da equipe. Órfãs ficam para o admin.
      if (!connectionId) return false;
      if (!allowedConnections.has(connectionId)) return false;
    }
    return inboxVisible({ assigneeId: cell(row, "assignee_id"), userId, admin });
  });
  const visibleConversationIds = new Set(scopedConversations.map((row) => cell(row, "id")));
  const chronologicalMessages = [...messageRows].reverse();
  const scopedMessages = chronologicalMessages.filter((row) => visibleConversationIds.has(cell(row, "conversation_id")));
  const assigneeIds = [...new Set(scopedConversations.map((row) => cell(row, "assignee_id")).filter(Boolean))];
  const assigneeNames = new Map<string, string>();
  if (assigneeIds.length) {
    const people = await supabaseAdmin.from("profiles").select("id, full_name").in("id", assigneeIds);
    for (const person of people.data ?? []) assigneeNames.set(person.id, person.full_name.trim());
  }
  const [pinState, readState, activity] = await Promise.all([
    rowsOrMissing(table("chatbot_conversation_pins").select("conversation_id").eq("user_id", userId).eq("organization_id", organizationId)),
    rowsOrMissing(table("chatbot_conversation_reads").select("conversation_id, last_read_at").eq("user_id", userId).eq("organization_id", organizationId)),
    rows(
      table("chatbot_messages")
        .select("conversation_id, created_at, direction")
        .eq("organization_id", organizationId)
        .order("created_at", { ascending: false })
        .limit(2000),
    ),
  ]);
  const pinnedIds = new Set(pinState.rows.map((row) => cell(row, "conversation_id")));
  const readAt = new Map(readState.rows.map((row) => [cell(row, "conversation_id"), cell(row, "last_read_at")]));
  const latestAt = new Map<string, string>();
  const inboundAt = new Map<string, string[]>();
  for (const message of activity) {
    const id = cell(message, "conversation_id");
    if (!visibleConversationIds.has(id)) continue;
    if (!latestAt.has(id)) latestAt.set(id, cell(message, "created_at"));
    if (cell(message, "direction") !== "in") continue;
    const times = inboundAt.get(id) ?? [];
    times.push(cell(message, "created_at"));
    inboundAt.set(id, times);
  }
  const [tagLinks, productLinks, stageRows] = await Promise.all([
    rowsOrMissing(table("chatbot_contact_tags").select("contact_id, tag_id").eq("organization_id", organizationId)),
    rowsOrMissing(table("chatbot_contact_products").select("contact_id, product_id").eq("organization_id", organizationId)),
    rowsOrMissing(table("chatbot_stages").select("name, position").eq("organization_id", organizationId).order("position", { ascending: true })),
  ]);
  const [tagRows, productRows] = await Promise.all([
    tagLinks.missing ? Promise.resolve({ rows: [] as Record<string, unknown>[], missing: true }) : rowsOrMissing(table("chatbot_tags").select("id, name, color").eq("organization_id", organizationId)),
    productLinks.missing ? Promise.resolve({ rows: [] as Record<string, unknown>[], missing: true }) : rowsOrMissing(table("chatbot_products").select("id, name").eq("organization_id", organizationId).order("name", { ascending: true })),
  ]);
  const tagCatalog = tagRows.rows.map((row) => ({
    id: cell(row, "id"),
    name: cell(row, "name"),
    color: cell(row, "color"),
  }));
  const productCatalog = productRows.rows.map((row) => ({ id: cell(row, "id"), name: cell(row, "name") }));
  const tagsByContact = inboxContactTags(
    tagLinks.rows.map((row) => ({ contactId: cell(row, "contact_id"), tagId: cell(row, "tag_id") })),
    tagCatalog,
  );
  const productsByContact = inboxContactNames(
    productLinks.rows.map((row) => ({ contactId: cell(row, "contact_id"), itemId: cell(row, "product_id") })),
    productCatalog,
  );
  const stageNames = (stageRows.missing ? defaultKanbanStages : stageRows.rows.map((row) => cell(row, "name"))).filter(Boolean);
  const extraStages = contactRows.map((row) => cell(row, "stage_name")).filter((name) => name && !stageNames.includes(name));
  const catalogs = {
    products: [...new Set(productCatalog.map((item) => item.name).filter(Boolean))].sort((left, right) => left.localeCompare(right, "pt-BR")),
    tags: [...tagCatalog].filter((item) => item.name.trim()).sort((left, right) => left.name.localeCompare(right.name, "pt-BR")),
    stages: [...stageNames, ...extraStages],
  };
  void refreshStaleAvatars(organizationId, connectionRows, contactRows, scopedConversations)
    .then((fresh) => {
      for (const [contactId, url] of fresh) avatarCache.set(contactId, url);
    })
    .catch(() => null);
  const savedMedia = await savedMessageIds(organizationId);
  const ordered = inboxOrder(
    scopedConversations.map((row) => ({
      row,
      id: cell(row, "id"),
      pinned: pinnedIds.has(cell(row, "id")),
      updatedAt: latestAt.get(cell(row, "id")) || cell(row, "updated_at"),
    })),
  );
  const orgRow = await table("organizations").select("legal_name").eq("id", organizationId).maybeSingle();
  const contractingForm = !orgRow.error && keepsAccessWithoutPayment(cell(orgRow.data, "legal_name"));
  return {
    configured: true,
    organizationId,
    contractingForm,
    connections: connectionRows
      .filter((row) => !allowedConnections || allowedConnections.has(cell(row, "id")))
      .map((row) => ({
        id: cell(row, "id"),
        name: cell(row, "display_name"),
        phone: cell(row, "phone"),
        status: cell(row, "status") as ChatbotConnectionStatus,
        error: cell(row, "last_error"),
      })),
    contacts: contactRows
      .filter((row) => {
        if (!allowedConnections) return true;
        return scopedConversations.some((conversation) => cell(conversation, "contact_id") === cell(row, "id"));
      })
      .map((row) => ({
        id: cell(row, "id"),
        name: cell(row, "name"),
        phone: cell(row, "phone"),
        avatarUrl: avatarCache.get(cell(row, "id")) ?? cell(row, "avatar_url"),
        botsDisabled: row["bots_disabled"] === true,
        tags: tagsByContact.get(cell(row, "id")) ?? [],
        products: productsByContact.get(cell(row, "id")) ?? [],
        stage: cell(row, "stage_name"),
      })),
    catalogs,
    conversations: ordered.map(({ row, pinned, updatedAt }) => {
      const assigneeId = cell(row, "assignee_id");
      return {
        id: cell(row, "id"),
        contactId: cell(row, "contact_id"),
        connectionId: cell(row, "connection_id"),
        status: cell(row, "status") as "queue" | "active" | "closed",
        assigneeName: assigneeNames.get(assigneeId) ?? "",
        botPaused: row["bot_paused"] === true,
        updatedAt,
        unreadCount: readState.missing ? 0 : inboxUnread(inboundAt.get(cell(row, "id")) ?? [], readAt.get(cell(row, "id")) ?? ""),
        pinned,
        mine: assigneeId === userId,
        open: !assigneeId,
      };
    }),
    messages: scopedMessages.filter(inboxMessageVisible).map((row) => mapInboxMessage(row, savedMedia)),
  };
}

function inboxMessageVisible(row: Record<string, unknown>) {
  // Drop legacy edit envelopes that were stored as fake media placeholders.
  return cell(row, "text") !== "[mensagem]";
}

function mapInboxMessage(row: Record<string, unknown>, savedMedia: Set<string>) {
  const text = cell(row, "text");
  // Legacy protocolMessage edits were stored as "[mensagem]" + fake image — hide as empty text bubble noise.
  const bogusEditPlaceholder = text === "[mensagem]";
  const rawKind = bogusEditPlaceholder ? "" : cell(row, "media_kind");
  return {
    id: cell(row, "id"),
    conversationId: cell(row, "conversation_id"),
    text: bogusEditPlaceholder ? "" : text,
    direction: cell(row, "direction") as "in" | "out",
    status: cell(row, "status") as "pending" | "sent" | "failed",
    createdAt: cell(row, "created_at"),
    mediaKind:
      rawKind === "video"
        ? ("video" as const)
        : rawKind === "image"
          ? ("image" as const)
          : rawKind === "audio"
            ? ("audio" as const)
            : rawKind === "document"
              ? ("document" as const)
              : ("" as const),
    mediaMime: bogusEditPlaceholder ? "" : cell(row, "media_mime"),
    saved: savedMedia.has(cell(row, "id")),
    internal: row["internal"] === true,
    replyToExternalId: cell(row, "reply_to_external_id"),
    replyPreview: cell(row, "reply_preview"),
    reactions: messageReactionsFromStorage(row["reactions"]),
    externalId: cell(row, "external_id"),
  };
}

export async function listChatbotConversationMessages(
  userId: string,
  conversationId: string,
  beforeCreatedAt = "",
  limit = 20,
) {
  const cleanId = conversationId.trim();
  if (!cleanId) fail("Conversa inválida.");
  const pageSize = Math.min(50, Math.max(1, Math.trunc(Number(limit) || 20)));
  const { organizationId, admin } = await membership(userId, "inbox");
  const conversation = await table("chatbot_conversations")
    .select("id, connection_id, assignee_id")
    .eq("id", cleanId)
    .eq("organization_id", organizationId)
    .maybeSingle();
  if (conversation.error || !conversation.data) fail("Conversa não encontrada.");
  const connectionId = cell(conversation.data, "connection_id");
  const allowedConnections = await connectionScope(userId, organizationId, admin);
  if (allowedConnections) {
    if (!connectionId || !allowedConnections.has(connectionId)) fail("Conversa não encontrada.");
  }
  if (!inboxVisible({ assigneeId: cell(conversation.data, "assignee_id"), userId, admin })) fail("Conversa não encontrada.");
  let query = table("chatbot_messages")
    .select("*")
    .eq("organization_id", organizationId)
    .eq("conversation_id", cleanId)
    .order("created_at", { ascending: false })
    .limit(pageSize + 1);
  const before = beforeCreatedAt.trim();
  if (before) query = query.lt("created_at", before);
  const messageRows = await rows(query);
  const hasMore = messageRows.length > pageSize;
  const page = messageRows.slice(0, pageSize);
  const savedMedia = await savedMessageIds(organizationId);
  return {
    messages: [...page].reverse().filter(inboxMessageVisible).map((row) => mapInboxMessage(row, savedMedia)),
    hasMore,
  };
}

async function purgeClosedEvolutionNumber(phone: string) {
  const listed = await evo("/instance/fetchInstances", "GET", undefined, 8000).catch(() => null);
  if (!Array.isArray(listed)) return;
  for (const item of listed) {
    if (!item || typeof item !== "object") continue;
    const record = item as Record<string, unknown>;
    const number = typeof record["number"] === "string" ? record["number"] : "";
    const owner = typeof record["ownerJid"] === "string" ? record["ownerJid"] : "";
    if (!sameWhatsappAccount(phone, number) && !sameWhatsappAccount(phone, owner)) continue;
    if (!evolutionInstanceClosed(record)) continue;
    const instanceName = evolutionInstanceNameOf(record);
    if (!instanceName) continue;
    await removeEvolutionInstance(instanceName).catch((error) => {
      console.error("purge_closed_evolution", instanceName, error instanceof Error ? error.message : "failed");
    });
  }
}

export async function createChatbotConnection(userId: string, name: string, phone: string) {
  const clean = name.trim();
  if (clean.length < 2) fail("Informe o nome de atendimento.");
  if (clean.length > 25) fail("O nome de atendimento pode ter no máximo 25 caracteres.");
  const number = attendancePhone(phone);
  if (!number) fail("Informe o número com DDD.");
  const { organizationId, admin } = await membership(userId, "connection");
  if (!admin) fail("Somente o administrador da empresa pode conectar um WhatsApp.");
  const saved = await rows(
    table("chatbot_connections")
      .select("id, phone, status, instance_name, display_name")
      .eq("organization_id", organizationId),
  );
  const existing = saved.find((row) => sameWhatsappAccount(cell(row, "phone"), number));
  // Card já existe (ex.: desconectado/QR): reabre o QR no mesmo registro em vez de bloquear.
  if (existing) {
    const connectionId = cell(existing, "id");
    const instanceName = cell(existing, "instance_name");
    if (clean !== cell(existing, "display_name")) {
      await table("chatbot_connections")
        .update({ display_name: clean, updated_at: new Date().toISOString() })
        .eq("id", connectionId)
        .eq("organization_id", organizationId);
    }
    // Instância close órfã com o mesmo número impede o connect; limpa antes do QR.
    await purgeClosedEvolutionNumber(number);
    const qr = await openConnectionQr(instanceName, number);
    if (!qr) fail("A API do WhatsApp não entregou o QR Code. Tente de novo no card existente.");
    await table("chatbot_connections")
      .update({ status: "qr", last_error: "", updated_at: new Date().toISOString() })
      .eq("id", connectionId)
      .eq("organization_id", organizationId);
    return { id: connectionId, qrCode: qr };
  }
  // Instância fechada órfã na Evolution (delete anterior não limpou) não pode impedir reconectar.
  if (await whatsappAlreadyRegistered(number)) {
    await purgeClosedEvolutionNumber(number);
  }
  if (await whatsappAlreadyRegistered(number)) {
    fail("Esse número ainda está ativo em outra instância da API WhatsApp. Desconecte lá antes de conectar aqui.");
  }
  const instanceName = chatbotInstanceName(organizationId);
  await evo(
    "/instance/create",
    "POST",
    {
      instanceName,
      qrcode: true,
      integration: "WHATSAPP-BAILEYS",
      number,
    },
    15000,
  );
  const [, webhookReady, connectBody] = await Promise.all([
    applyEvolutionStabilitySettings(instanceName),
    evo(`/webhook/set/${encodeURIComponent(instanceName)}`, "POST", webhookBody(), 8000)
      .then(() => true)
      .catch(() => false),
    evo(`/instance/connect/${encodeURIComponent(instanceName)}`, "GET", undefined, 12000).catch(() => null),
  ]);
  const qr = evolutionQrImage(connectBody);
  const inserted = await table("chatbot_connections")
    .insert({
      organization_id: organizationId,
      instance_name: instanceName,
      display_name: clean,
      phone: number,
      status: qr ? "qr" : "waiting",
      last_error: webhookReady ? "" : "O número foi criado, mas o recebimento de mensagens ainda não foi confirmado.",
    })
    .select("*")
    .maybeSingle();
  if (inserted.error || !inserted.data) fail(schemaMessage(inserted.error?.message ?? ""));
  const connectionId = cell(inserted.data, "id");
  await reassignConversationsFromConnection(organizationId, null, connectionId);
  await reconcileFlowChannels(organizationId);
  return { id: connectionId, qrCode: qr };
}

async function readEvolutionConnection(instanceName: string) {
  try {
    const state = readState(
      await evo(`/instance/connectionState/${encodeURIComponent(instanceName)}`, "GET", undefined, 6000),
    );
    if (state) return { known: true, record: { connectionStatus: state } as Record<string, unknown>, state };
  } catch {
    /* fallback below */
  }
  let listed: unknown = null;
  try {
    listed = await evo("/instance/fetchInstances", "GET", undefined, 8000);
  } catch {
    return { known: false, record: null as Record<string, unknown> | null, state: "" };
  }
  if (!Array.isArray(listed)) return { known: false, record: null, state: "" };
  const found = listed.find(
    (item) => item && typeof item === "object" && evolutionInstanceNameOf(item as Record<string, unknown>) === instanceName,
  );
  const record = found && typeof found === "object" ? (found as Record<string, unknown>) : null;
  if (!record) return { known: true, record: null, state: "" };
  return { known: true, record, state: cell(record, "connectionStatus") };
}

async function openConnectionQr(instanceName: string, phone: string) {
  const number = attendancePhone(phone);
  const live = await readEvolutionConnection(instanceName);
  const listed = live.record ? live.record : await findEvolutionInstance(instanceName);
  const instancePresent = Boolean(listed) || Boolean(live.state.trim());
  const plan = evolutionQrConnectPlan({
    instancePresent,
    state: live.state,
  });

  if (plan === "already_open") {
    void ensureWebhook(instanceName);
    return "";
  }

  if (plan === "create_then_connect") {
    await evo(
      "/instance/create",
      "POST",
      {
        instanceName,
        qrcode: true,
        integration: "WHATSAPP-BAILEYS",
        ...(number ? { number } : {}),
      },
      8000,
    ).catch(() => null);
  }

  await applyEvolutionStabilitySettings(instanceName);
  void ensureWebhook(instanceName, true);

  const connectPath = number
    ? `/instance/connect/${encodeURIComponent(instanceName)}?number=${encodeURIComponent(number)}`
    : `/instance/connect/${encodeURIComponent(instanceName)}`;

  let connected = await evo(connectPath, "GET", undefined, 12000).catch(() => null);
  let qr = evolutionQrImage(connected);
  if (qr) return qr;

  // Segunda tentativa sem recriar: restart leve + connect.
  await evo(`/instance/restart/${encodeURIComponent(instanceName)}`, "PUT", undefined, 8000).catch(async () => {
    await evo(`/instance/restart/${encodeURIComponent(instanceName)}`, "POST", undefined, 8000).catch(() => null);
  });
  await new Promise((resolve) => setTimeout(resolve, 1500));
  connected = await evo(connectPath, "GET", undefined, 12000).catch(() => null);
  return evolutionQrImage(connected);
}

export async function refreshChatbotConnection(userId: string, connectionId: string, withQr = false, phone = "") {
  const { organizationId } = await membership(userId, "connection");
  const current = await ownedConnection(organizationId, connectionId, phone);
  const instanceName = cell(current, "instance_name");
  const savedId = cell(current, "id");
  const previous = cell(current, "status");

  if (withQr) {
    const qrCode = await openConnectionQr(instanceName, cell(current, "phone"));
    let state = "";
    try {
      state = readState(
        await evo(`/instance/connectionState/${encodeURIComponent(instanceName)}`, "GET", undefined, 4000),
      );
    } catch {
      state = "";
    }
    if (evolutionConnectionStatus(state) === "connected") {
      if (previous !== "connected") scheduleWhatsappName(instanceName, cell(current, "display_name"));
      const updated = await table("chatbot_connections")
        .update({ status: "connected", last_error: "", updated_at: new Date().toISOString() })
        .eq("id", savedId)
        .eq("organization_id", organizationId)
        .select("*")
        .maybeSingle();
      if (updated.error) fail(schemaMessage(updated.error.message));
      return { status: "connected" as const, qrCode: "", error: "" };
    }
    if (!qrCode) fail("A API do WhatsApp não entregou o QR Code. Tente de novo.");
    const updated = await table("chatbot_connections")
      .update({ status: "qr", last_error: "", updated_at: new Date().toISOString() })
      .eq("id", savedId)
      .eq("organization_id", organizationId)
      .select("*")
      .maybeSingle();
    if (updated.error) fail(schemaMessage(updated.error.message));
    return { status: "qr" as const, qrCode, error: "" };
  }

  const live = await readEvolutionConnection(instanceName);
  if (!live.known) fail("A Evolution API não concluiu a operação.");
  const removed =
    Boolean(live.record) &&
    (live.state === "close" || cell(live.record, "connectionStatus") === "close") &&
    whatsappDeviceRemoved(live.record?.["disconnectionReasonCode"]);
  let qrCode = "";
  if (live.record) void ensureWebhook(instanceName);
  const next = evolutionReportedStatus({
    state: live.state,
    instancePresent: Boolean(live.record),
    removed,
    qrReady: false,
  });
  const lastError =
    next === "connected" || next === "qr"
      ? ""
      : removed
        ? whatsappDeviceRemovedMessage
        : next === "disconnected"
          ? evolutionInactiveMessage
          : cell(current, "last_error");
  if (next === "connected" && previous !== "connected") {
    scheduleWhatsappName(instanceName, cell(current, "display_name"));
  }
  const updated = await table("chatbot_connections")
    .update({ status: next, last_error: lastError, updated_at: new Date().toISOString() })
    .eq("id", savedId)
    .eq("organization_id", organizationId)
    .select("*")
    .maybeSingle();
  if (updated.error) fail(schemaMessage(updated.error.message));
  return { status: next, qrCode, error: lastError };
}

export async function listChatbotChannels(userId: string) {
  const { organizationId } = await membership(userId);
  const loaded = await rows(
    table("chatbot_connections").select("id, display_name, phone, status").eq("organization_id", organizationId).order("display_name", { ascending: true }),
  );
  return loaded.map((row) => ({
    id: cell(row, "id"),
    name: cell(row, "display_name"),
    phone: cell(row, "phone"),
    status: cell(row, "status"),
  }));
}

/**
 * Move conversas de um canal (ou órfãs) para outro, mesclando quando o contato já tem conversa no destino.
 * fromConnectionId = null → pega conversas órfãs (connection_id IS NULL).
 * toConnectionId = null → deixa órfãs (aguardando novo canal).
 */
async function reassignConversationsFromConnection(
  organizationId: string,
  fromConnectionId: string | null,
  toConnectionId: string | null,
) {
  if (fromConnectionId && toConnectionId && fromConnectionId === toConnectionId) return;
  const now = new Date().toISOString();

  // Sem destino: orphan em lote (ex.: excluir o único número).
  if (fromConnectionId && !toConnectionId) {
    await done(
      table("chatbot_conversations")
        .update({ connection_id: null, updated_at: now })
        .eq("organization_id", organizationId)
        .eq("connection_id", fromConnectionId),
    );
    return;
  }

  // Adotar órfãos em lote (ex.: conectar número novo — destino ainda sem conversas).
  if (!fromConnectionId && toConnectionId) {
    await done(
      table("chatbot_conversations")
        .update({ connection_id: toConnectionId, updated_at: now })
        .eq("organization_id", organizationId)
        .is("connection_id", null),
    );
    return;
  }

  if (!fromConnectionId || !toConnectionId) return;

  const [sourceRows, targetRows] = await Promise.all([
    rows(
      table("chatbot_conversations")
        .select("id, contact_id")
        .eq("organization_id", organizationId)
        .eq("connection_id", fromConnectionId),
    ),
    rows(
      table("chatbot_conversations")
        .select("id, contact_id")
        .eq("organization_id", organizationId)
        .eq("connection_id", toConnectionId),
    ),
  ]);
  if (!sourceRows.length) return;

  const targetByContact = new Map(
    targetRows.map((row) => [cell(row, "contact_id"), cell(row, "id")] as const).filter(([contactId, id]) => contactId && id),
  );
  const moveIds: string[] = [];
  const merges: Array<{ sourceId: string; targetId: string }> = [];
  for (const source of sourceRows) {
    const conversationId = cell(source, "id");
    const contactId = cell(source, "contact_id");
    if (!conversationId || !contactId) continue;
    const existing = targetByContact.get(contactId) ?? "";
    if (conversationReassignAction(Boolean(existing) && existing !== conversationId) === "merge") {
      merges.push({ sourceId: conversationId, targetId: existing });
    } else {
      moveIds.push(conversationId);
    }
  }

  for (let index = 0; index < moveIds.length; index += 100) {
    const chunk = moveIds.slice(index, index + 100);
    await done(
      table("chatbot_conversations")
        .update({ connection_id: toConnectionId, updated_at: now })
        .eq("organization_id", organizationId)
        .in("id", chunk),
    );
  }
  for (const item of merges) {
    await mergeConversationInto(organizationId, item.sourceId, item.targetId);
  }
}

async function adoptConversationToConnection(
  organizationId: string,
  conversationId: string,
  contactId: string,
  toConnectionId: string,
) {
  if (!conversationId || !toConnectionId) return conversationId;
  const existing = await table("chatbot_conversations")
    .select("id")
    .eq("organization_id", organizationId)
    .eq("connection_id", toConnectionId)
    .eq("contact_id", contactId)
    .maybeSingle();
  if (existing.error) fail(schemaMessage(existing.error.message));
  const targetId = cell(existing.data, "id");
  if (targetId && targetId !== conversationId) {
    await mergeConversationInto(organizationId, conversationId, targetId);
    return targetId;
  }
  if (targetId === conversationId) return conversationId;
  const moved = await table("chatbot_conversations")
    .update({ connection_id: toConnectionId, updated_at: new Date().toISOString() })
    .eq("id", conversationId)
    .eq("organization_id", organizationId)
    .select("id")
    .maybeSingle();
  if (moved.error) {
    if (!duplicate(moved.error)) fail(schemaMessage(moved.error.message));
    const again = await table("chatbot_conversations")
      .select("id")
      .eq("organization_id", organizationId)
      .eq("connection_id", toConnectionId)
      .eq("contact_id", contactId)
      .neq("id", conversationId)
      .maybeSingle();
    const mergeInto = cell(again.data, "id");
    if (!mergeInto) fail(schemaMessage(moved.error.message));
    await mergeConversationInto(organizationId, conversationId, mergeInto);
    return mergeInto;
  }
  return cell(moved.data, "id") || conversationId;
}

async function mergeConversationInto(organizationId: string, sourceId: string, targetId: string) {
  if (!sourceId || !targetId || sourceId === targetId) return;

  await done(
    table("chatbot_messages")
      .update({ conversation_id: targetId })
      .eq("conversation_id", sourceId)
      .eq("organization_id", organizationId),
  );

  await ignoreMissingTable(
    table("chatbot_conversation_pins")
      .update({ conversation_id: targetId })
      .eq("conversation_id", sourceId)
      .eq("organization_id", organizationId),
  );
  await ignoreMissingTable(
    table("chatbot_conversation_reads")
      .update({ conversation_id: targetId })
      .eq("conversation_id", sourceId)
      .eq("organization_id", organizationId),
  );
  await ignoreMissingTable(
    table("chatbot_ratings")
      .update({ conversation_id: targetId })
      .eq("conversation_id", sourceId)
      .eq("organization_id", organizationId),
  );
  await ignoreMissingTable(
    table("chatbot_returns")
      .update({ conversation_id: targetId })
      .eq("conversation_id", sourceId)
      .eq("organization_id", organizationId),
  );

  // flow_runs: PK = conversation_id — se o destino já tem, descarta o do origem.
  const targetFlow = await table("chatbot_flow_runs").select("conversation_id").eq("conversation_id", targetId).maybeSingle();
  if (targetFlow.error && !/does not exist|schema cache|PGRST205/i.test(targetFlow.error.message)) {
    fail(schemaMessage(targetFlow.error.message));
  }
  if (!targetFlow.error && !targetFlow.data) {
    await ignoreMissingTable(table("chatbot_flow_runs").update({ conversation_id: targetId }).eq("conversation_id", sourceId));
  } else {
    await ignoreMissingTable(table("chatbot_flow_runs").delete().eq("conversation_id", sourceId));
  }

  await done(table("chatbot_conversations").delete().eq("id", sourceId).eq("organization_id", organizationId));

  await table("chatbot_conversations")
    .update({ updated_at: new Date().toISOString() })
    .eq("id", targetId)
    .eq("organization_id", organizationId);
}

async function ignoreMissingTable(query: Query) {
  const result = await (query as unknown as Promise<{ error: DbError | null }>);
  if (!result.error) return;
  if (/does not exist|schema cache|PGRST205|duplicate/i.test(result.error.message)) return;
  fail(schemaMessage(result.error.message));
}

/**
 * Alinha os fluxos aos canais que existem agora.
 * Canal excluído sai do fluxo. Se a empresa ficou com um único canal,
 * o fluxo que só apontava para o canal removido passa a usar esse canal.
 * Sem nenhum canal, o fluxo ativo é desligado.
 */
async function reconcileFlowChannels(organizationId: string) {
  const channels = await rows(table("chatbot_connections").select("id").eq("organization_id", organizationId));
  const known = channels.map((row) => cell(row, "id")).filter(Boolean);
  const knownSet = new Set(known);
  const sole = known.length === 1 ? known[0]! : "";
  const loaded = await rowsOrMissing(table("chatbot_flows").select("id, graph, active").eq("organization_id", organizationId));
  if (loaded.missing) return;
  for (const row of loaded.rows) {
    const raw = row["graph"] && typeof row["graph"] === "object" ? { ...(row["graph"] as Record<string, unknown>) } : {};
    const ids = flowConnectionIds(raw);
    const valid = ids.filter((id) => knownSet.has(id));
    let nextIds = valid;
    if (!nextIds.length && sole && ids.length > 0) nextIds = [sole];
    const same = nextIds.length === ids.length && nextIds.every((id, index) => id === ids[index]);
    if (same) continue;
    const patch: Record<string, unknown> = {
      graph: { ...raw, connectionIds: nextIds },
      updated_at: new Date().toISOString(),
    };
    if (!nextIds.length && row["active"] === true) patch.active = false;
    await done(table("chatbot_flows").update(patch).eq("id", cell(row, "id")).eq("organization_id", organizationId));
  }
}

export async function deleteChatbotConnection(userId: string, connectionId: string) {
  const { organizationId, admin } = await membership(userId, "connection");
  if (!admin) fail("Somente o administrador da empresa pode excluir um WhatsApp.");
  const current = await ownedConnection(organizationId, connectionId);
  const instanceName = cell(current, "instance_name");
  // Deixa órfãs (não move para outro canal). Ao reconectar, o create readota essas conversas.
  await reassignConversationsFromConnection(organizationId, connectionId, null);
  await releaseTeamsFromChannel(organizationId, connectionId);
  // Limpa Evolution antes do delete no banco para não deixar número “fantasma” bloqueando reconectar.
  try {
    await removeEvolutionInstance(instanceName);
  } catch (error) {
    console.error("connection_evolution_delete", error instanceof Error ? error.message : "failed");
    // Ainda remove o card; create/purgeClosedEvolutionNumber cobre órfão fechado.
  }
  await done(table("chatbot_connections").delete().eq("id", connectionId).eq("organization_id", organizationId));
  await reconcileFlowChannels(organizationId);
}

async function evolutionDeleteAccepted(instanceName: string) {
  try {
    await evo(`/instance/delete/${encodeURIComponent(instanceName)}`, "DELETE", undefined, 8000);
  } catch {
    /* verify below */
  }
  return !(await findEvolutionInstance(instanceName));
}

async function removeEvolutionInstance(instanceName: string) {
  if (!instanceName) return;
  const current = await findEvolutionInstance(instanceName);
  if (!current) return;
  if (!evolutionInstanceClosed(current)) {
    await evo(`/instance/logout/${encodeURIComponent(instanceName)}`, "DELETE", undefined, 8000).catch(() => null);
  }
  if (await evolutionDeleteAccepted(instanceName)) return;
  await evo(`/instance/logout/${encodeURIComponent(instanceName)}`, "DELETE", undefined, 8000).catch(() => null);
  if (await evolutionDeleteAccepted(instanceName)) return;
  if (await findEvolutionInstance(instanceName)) fail("Não foi possível excluir o número na Evolution.");
}

async function teamChannelRows(organizationId: string) {
  const [teams, links] = await Promise.all([
    rows(table("chatbot_teams").select("id, connection_id").eq("organization_id", organizationId)),
    rowsOrMissing(table("chatbot_team_channels").select("team_id, connection_id").eq("organization_id", organizationId)),
  ]);
  return { teams, links };
}

function channelsOfTeam(
  teamId: string,
  primaryChannelId: string,
  links: { rows: Record<string, unknown>[]; missing: boolean },
) {
  const linked = links.missing
    ? []
    : links.rows.filter((row) => cell(row, "team_id") === teamId).map((row) => cell(row, "connection_id")).filter(Boolean);
  return linked.length ? linked : primaryChannelId ? [primaryChannelId] : [];
}

async function releaseTeamsFromChannel(organizationId: string, connectionId: string) {
  const { teams, links } = await teamChannelRows(organizationId);
  for (const team of teams) {
    const teamId = cell(team, "id");
    const currentChannels = channelsOfTeam(teamId, cell(team, "connection_id"), links);
    if (!currentChannels.includes(connectionId)) continue;
    const remaining = teamChannelsAfterRemoval(currentChannels, connectionId);
    const updated = await table("chatbot_teams")
      .update({ connection_id: remaining[0] ?? null })
      .eq("id", teamId)
      .eq("organization_id", organizationId)
      .select("id")
      .maybeSingle();
    if (updated.error) fail(schemaMessage(updated.error.message));
  }
  if (links.missing) return;
  const removed = await (table("chatbot_team_channels").delete().eq("connection_id", connectionId).eq("organization_id", organizationId) as unknown as Promise<{
    error: DbError | null;
  }>);
  if (removed.error && !/chatbot_team_channels|schema cache|does not exist|PGRST205/i.test(removed.error.message)) {
    fail(schemaMessage(removed.error.message));
  }
}

async function rememberTeamChannel(organizationId: string, teamId: string, connectionId: string) {
  const removed = await (table("chatbot_team_channels").delete().eq("team_id", teamId).eq("organization_id", organizationId) as unknown as Promise<{
    error: DbError | null;
  }>);
  if (removed.error) {
    if (/chatbot_team_channels|schema cache|does not exist|PGRST205/i.test(removed.error.message)) return;
    fail(schemaMessage(removed.error.message));
  }
  const inserted = await table("chatbot_team_channels")
    .insert({ team_id: teamId, connection_id: connectionId, organization_id: organizationId })
    .select("team_id")
    .maybeSingle();
  if (inserted.error && !duplicate(inserted.error)) fail(schemaMessage(inserted.error.message));
}

export async function disconnectChatbotConnection(userId: string, connectionId: string) {
  const { organizationId, admin } = await membership(userId, "connection");
  if (!admin) fail("Somente o administrador da empresa pode desconectar um WhatsApp.");
  const current = await ownedConnection(organizationId, connectionId);
  await evo(`/instance/logout/${encodeURIComponent(cell(current, "instance_name"))}`, "DELETE").catch(
    () => null,
  );
  const updated = await table("chatbot_connections")
    .update({ status: "disconnected", updated_at: new Date().toISOString() })
    .eq("id", connectionId)
    .eq("organization_id", organizationId)
    .select("id")
    .maybeSingle();
  if (updated.error) fail(schemaMessage(updated.error.message));
}

export async function sendChatbotMessage(
  userId: string,
  conversationId: string,
  text: string,
  replyToMessageId = "",
) {
  const clean = text.trim();
  if (!clean) fail("Escreva a mensagem.");
  const { organizationId, admin } = await membership(userId, "inbox");
  const conversation = await table("chatbot_conversations")
    .select("*")
    .eq("id", conversationId)
    .eq("organization_id", organizationId)
    .maybeSingle();
  if (conversation.error) fail(schemaMessage(conversation.error.message));
  if (!conversation.data) fail("Essa conversa não pertence à sua empresa.");
  const assignee = cell(conversation.data, "assignee_id");
  if (assignee && assignee !== userId) fail("Essa conversa está com outro atendente.");
  const contact = await table("chatbot_contacts")
    .select("phone")
    .eq("id", cell(conversation.data, "contact_id"))
    .eq("organization_id", organizationId)
    .maybeSingle();
  if (contact.error) fail(schemaMessage(contact.error.message));
  const storedPhone = cell(contact.data, "phone");
  const phone = whatsappGroupJid(storedPhone) || whatsappNumber(storedPhone) || "";
  if (!phone) fail("Esse contato não tem um telefone válido.");
  const connection = await ownedConnection(organizationId, cell(conversation.data, "connection_id"));
  await assertConnectionAccess(userId, organizationId, admin, cell(connection, "id"));
  if (cell(connection, "status") !== "connected") fail("O WhatsApp dessa conversa não está conectado.");
  let quotedPayload: ReturnType<typeof whatsappQuotedTextPayload> | null = null;
  let replyToExternalId = "";
  let replyPreview = "";
  if (replyToMessageId) {
    const quoted = await table("chatbot_messages")
      .select("id, text, direction, external_id, media_kind")
      .eq("id", replyToMessageId)
      .eq("conversation_id", conversationId)
      .eq("organization_id", organizationId)
      .maybeSingle();
    if (quoted.error) fail(schemaMessage(quoted.error.message));
    if (!quoted.data) fail("A mensagem citada não está nesta conversa.");
    replyToExternalId = cell(quoted.data, "external_id");
    if (!replyToExternalId) fail("Essa mensagem ainda não pode ser respondida pelo WhatsApp.");
    const mediaKind = cell(quoted.data, "media_kind");
    replyPreview =
      cell(quoted.data, "text").trim() ||
      (mediaKind === "image"
        ? "[imagem]"
        : mediaKind === "video"
          ? "[vídeo]"
          : mediaKind === "audio"
            ? "[áudio]"
            : mediaKind === "document"
              ? "[documento]"
              : "Mensagem");
    quotedPayload = whatsappQuotedTextPayload(phone, clean, {
      remoteJid: whatsappRemoteJid(phone),
      fromMe: cell(quoted.data, "direction") === "out",
      id: replyToExternalId,
      preview: replyPreview,
    });
  }
  const sent = await evo(
    `/message/sendText/${encodeURIComponent(cell(connection, "instance_name"))}`,
    "POST",
    quotedPayload ?? whatsappTextPayload(phone, clean),
  );
  const externalId = readMessageId(sent);
  const row: Record<string, unknown> = {
    organization_id: organizationId,
    conversation_id: conversationId,
    text: clean,
    direction: "out",
    status: "sent",
    external_id: externalId || null,
  };
  if (replyToExternalId) {
    row.reply_to_external_id = replyToExternalId;
    row.reply_preview = replyPreview.slice(0, 280);
  }
  const saved = await table("chatbot_messages").insert(row).select("id").maybeSingle();
  if (saved.error && /reply_to_external_id|reply_preview|reactions/i.test(saved.error.message)) {
    const plain = await table("chatbot_messages")
      .insert({
        organization_id: organizationId,
        conversation_id: conversationId,
        text: clean,
        direction: "out",
        status: "sent",
        external_id: externalId || null,
      })
      .select("id")
      .maybeSingle();
    if (plain.error) fail(schemaMessage(plain.error.message));
  } else if (saved.error) {
    fail(schemaMessage(saved.error.message));
  }
  const startingAttendance = !assignee || assignee !== userId || cell(conversation.data, "status") !== "active";
  const assigned = await assignConversation(conversationId, organizationId, userId, {
    status: "active",
    bot_paused: true,
    updated_at: new Date().toISOString(),
  });
  if (assigned.error) fail(schemaMessage(assigned.error.message));
  if (startingAttendance) await assignAttendanceKanbanStage(organizationId, admin, cell(conversation.data, "contact_id"));
}

const mediaFileCache = new Map<string, { at: number; mime: string; base64: string; kind: "image" | "video" | "audio" | "document" }>();
const mediaFileInflight = new Map<
  string,
  Promise<{ at: number; mime: string; base64: string; kind: "image" | "video" | "audio" | "document" } | null>
>();
/** Raw WhatsApp/Evolution message kept briefly so getBase64 can use mediaKey/url after webhook. */
const mediaRawCache = new Map<string, { at: number; raw: unknown }>();

function mediaCacheKey(instanceName: string, externalId: string, kind: "image" | "video" | "audio" | "document") {
  return `${instanceName}:${externalId}:${kind}`;
}

function mediaRawKey(instanceName: string, externalId: string) {
  return `${instanceName}:${externalId}`;
}

function rememberMediaRaw(instanceName: string, externalId: string, raw: unknown) {
  if (!instanceName || !externalId || !raw || typeof raw !== "object") return;
  mediaRawCache.set(mediaRawKey(instanceName, externalId), { at: Date.now(), raw });
}

function rememberedMediaRaw(instanceName: string, externalId: string) {
  if (!instanceName || !externalId) return undefined;
  const cached = mediaRawCache.get(mediaRawKey(instanceName, externalId));
  if (!cached) return undefined;
  if (Date.now() - cached.at > 60 * 60 * 1000) {
    mediaRawCache.delete(mediaRawKey(instanceName, externalId));
    return undefined;
  }
  return cached.raw;
}

function rememberMediaFile(
  instanceName: string,
  externalId: string,
  file: { mime: string; base64: string; kind: "image" | "video" | "audio" | "document" },
) {
  if (!instanceName || !externalId || !file.kind || !file.base64) return;
  mediaFileCache.set(mediaCacheKey(instanceName, externalId, file.kind), {
    at: Date.now(),
    mime: file.mime,
    base64: file.base64,
    kind: file.kind,
  });
}

async function warmIncomingMedia(
  instanceName: string,
  externalId: string,
  kind: "image" | "video" | "audio" | "document",
  record: unknown,
  persist?: { organizationId: string; contactId: string; messageId: string; remoteJid?: string; fromMe?: boolean },
) {
  if (!instanceName || !externalId) return;
  rememberMediaRaw(instanceName, externalId, record);
  const root = record && typeof record === "object" ? (record as Record<string, unknown>) : {};
  const fromRoot = evolutionMediaFile(root, kind);
  const fromMessage = evolutionMediaFile(root["message"], kind);
  const immediate = fromRoot.kind ? fromRoot : fromMessage.kind ? fromMessage : null;
  if (immediate?.kind) {
    rememberMediaFile(instanceName, externalId, {
      mime: immediate.mime,
      base64: immediate.base64,
      kind: immediate.kind,
    });
    if (persist?.messageId) {
      await persistMessageMedia(persist.organizationId, persist.contactId, persist.messageId, {
        mime: immediate.mime,
        base64: immediate.base64,
        kind: immediate.kind,
      }).catch(() => null);
    }
    return;
  }
  const file = await fetchEvolutionMedia(instanceName, externalId, kind, {
    raw: record,
    remoteJid: persist?.remoteJid,
    fromMe: persist?.fromMe,
  }).catch(() => null);
  if (!file || !persist?.messageId) return;
  await persistMessageMedia(persist.organizationId, persist.contactId, persist.messageId, file).catch(() => null);
}

export async function sendChatbotMedia(userId: string, conversationId: string, input: { kind: string; name: string; mime: string; base64: string }) {
  const raw = input.base64.replace(/^data:[^;]+;base64,/, "").replace(/\s/g, "");
  const bytes = Buffer.from(raw, "base64");
  const file = composerMediaFile({ name: input.name, mime: input.mime, size: bytes.length, kind: input.kind });
  if (!file.ok) fail(file.message);
  const { organizationId, admin } = await membership(userId, "inbox");
  const conversation = await table("chatbot_conversations")
    .select("*")
    .eq("id", conversationId)
    .eq("organization_id", organizationId)
    .maybeSingle();
  if (conversation.error) fail(schemaMessage(conversation.error.message));
  if (!conversation.data) fail("Essa conversa não pertence à sua empresa.");
  const assignee = cell(conversation.data, "assignee_id");
  if (assignee && assignee !== userId) fail("Essa conversa está com outro atendente.");
  const contact = await table("chatbot_contacts")
    .select("phone")
    .eq("id", cell(conversation.data, "contact_id"))
    .eq("organization_id", organizationId)
    .maybeSingle();
  if (contact.error) fail(schemaMessage(contact.error.message));
  const storedPhone = cell(contact.data, "phone");
  const phone = whatsappGroupJid(storedPhone) || whatsappNumber(storedPhone) || "";
  if (!phone) fail("Esse contato não tem um telefone válido.");
  const connection = await ownedConnection(organizationId, cell(conversation.data, "connection_id"));
  await assertConnectionAccess(userId, organizationId, admin, cell(connection, "id"));
  if (cell(connection, "status") !== "connected") fail("O WhatsApp dessa conversa não está conectado.");
  const instanceName = cell(connection, "instance_name");
  const instance = encodeURIComponent(instanceName);
  const sent = file.kind === "audio"
    ? await evo(`/message/sendWhatsAppAudio/${instance}`, "POST", whatsappFlowAudioPayload(phone, raw), 60000)
    : await evo(
        `/message/sendMedia/${instance}`,
        "POST",
        file.kind === "document"
          ? whatsappDocumentPayload(phone, file.name, raw)
          : file.kind === "video"
            ? whatsappVideoPayload(phone, file.name, file.mime, raw)
            : whatsappImagePayload(phone, file.name, file.mime, raw),
        file.kind === "image" ? 60000 : 90000,
      );
  const externalId = readMessageId(sent);
  const text = file.kind === "audio" ? "[áudio]" : file.kind === "video" ? "[vídeo]" : file.kind === "image" ? "[imagem]" : file.name;
  const row = {
    organization_id: organizationId,
    conversation_id: conversationId,
    text,
    direction: "out",
    status: "sent",
    external_id: externalId || null,
  };
  const saved = await table("chatbot_messages")
    .insert({ ...row, media_kind: file.kind, media_mime: file.mime })
    .select("id")
    .maybeSingle();
  let messageId = "";
  if (saved.error && /media_kind|media_mime/i.test(saved.error.message)) {
    const plain = await table("chatbot_messages").insert(row).select("id").maybeSingle();
    if (plain.error) fail(schemaMessage(plain.error.message));
    messageId = plain.data?.id ?? "";
  } else if (saved.error) fail(schemaMessage(saved.error.message));
  else messageId = saved.data?.id ?? "";
  if (!messageId) fail("Não foi possível registrar a mensagem enviada.");
  // Keep the bytes we just sent so inbox preview does not wait on Evolution getBase64.
  if (externalId) {
    rememberMediaFile(instanceName, externalId, { mime: file.mime, base64: raw, kind: file.kind });
  }
  void persistMessageMedia(organizationId, cell(conversation.data, "contact_id"), messageId, {
    mime: file.mime,
    base64: raw,
    kind: file.kind,
  }).catch(() => null);
  const startingAttendance = !assignee || assignee !== userId || cell(conversation.data, "status") !== "active";
  const assigned = await assignConversation(conversationId, organizationId, userId, {
    status: "active",
    bot_paused: true,
    updated_at: new Date().toISOString(),
  });
  if (assigned.error) fail(schemaMessage(assigned.error.message));
  if (startingAttendance) await assignAttendanceKanbanStage(organizationId, admin, cell(conversation.data, "contact_id"));
  return { messageId };
}

export async function sendChatbotCadastro(userId: string, conversationId: string) {
  const { organizationId, admin } = await membership(userId, "inbox");
  const conversation = await table("chatbot_conversations")
    .select("*")
    .eq("id", conversationId)
    .eq("organization_id", organizationId)
    .maybeSingle();
  if (conversation.error) fail(schemaMessage(conversation.error.message));
  if (!conversation.data) fail("Essa conversa não pertence à sua empresa.");
  const assignee = cell(conversation.data, "assignee_id");
  if (assignee && assignee !== userId) fail("Essa conversa está com outro atendente.");
  const contactId = cell(conversation.data, "contact_id");
  const clean = contractingFormUrl("https://app.nexmeta.com.br", contactId);
  const contact = await table("chatbot_contacts")
    .select("phone")
    .eq("id", contactId)
    .eq("organization_id", organizationId)
    .maybeSingle();
  if (contact.error) fail(schemaMessage(contact.error.message));
  const storedPhone = cell(contact.data, "phone");
  const phone = whatsappNumber(storedPhone) ?? storedPhone;
  if (!phone) fail("Esse contato não tem um telefone válido.");
  const connection = await ownedConnection(organizationId, cell(conversation.data, "connection_id"));
  await assertConnectionAccess(userId, organizationId, admin, cell(connection, "id"));
  if (cell(connection, "status") !== "connected") fail("O WhatsApp dessa conversa não está conectado.");
  const sent = await evo(
    `/message/sendButtons/${encodeURIComponent(cell(connection, "instance_name"))}`,
    "POST",
    whatsappCadastroButton(phone, clean),
  );
  if (isGhostButtonResponse(sent)) fail("O WhatsApp não confirmou o botão de cadastro.");
  const externalId = readMessageId(sent);
  const saved = await table("chatbot_messages")
    .insert({
      organization_id: organizationId,
      conversation_id: conversationId,
      text: contractingButtonText(clean),
      direction: "out",
      status: "sent",
      external_id: externalId || null,
    })
    .select("id")
    .maybeSingle();
  if (saved.error) fail(schemaMessage(saved.error.message));
  const assigned = await assignConversation(conversationId, organizationId, userId, {
    status: "active",
    bot_paused: true,
    updated_at: new Date().toISOString(),
  });
  if (assigned.error) fail(schemaMessage(assigned.error.message));
}

const artesMaxBytes = 16 * 1024 * 1024;

function artesDirectory() {
  const configured = process.env.NEX_ARTES_DIR?.trim();
  const candidates = [configured, "E:\\01A-Drax-Servidor\\Nex\\artes_exemplo", join(process.cwd(), "artes_exemplo"), "/app/artes"].filter(
    (item): item is string => Boolean(item),
  );
  for (const dir of candidates) {
    try {
      if (statSync(dir).isDirectory()) return dir;
    } catch {
      continue;
    }
  }
  fail("A pasta de artes não está disponível no servidor.");
}

function imageBytes(bytes: Buffer, mime: string) {
  if (mime === "image/png") return bytes.subarray(0, 8).toString("hex") === "89504e470d0a1a0a";
  if (mime === "image/jpeg") return bytes[0] === 0xff && bytes[1] === 0xd8;
  if (mime === "image/gif") return bytes.subarray(0, 3).toString("ascii") === "GIF";
  if (mime === "image/webp") return bytes.subarray(0, 4).toString("ascii") === "RIFF" && bytes.subarray(8, 12).toString("ascii") === "WEBP";
  return false;
}

export async function sendChatbotArtes(userId: string, conversationId: string) {
  const { organizationId, admin } = await membership(userId, "inbox");
  const conversation = await table("chatbot_conversations")
    .select("*")
    .eq("id", conversationId)
    .eq("organization_id", organizationId)
    .maybeSingle();
  if (conversation.error) fail(schemaMessage(conversation.error.message));
  if (!conversation.data) fail("Essa conversa não pertence à sua empresa.");
  const assignee = cell(conversation.data, "assignee_id");
  if (assignee && assignee !== userId) fail("Essa conversa está com outro atendente.");
  const contactId = cell(conversation.data, "contact_id");
  const contact = await table("chatbot_contacts")
    .select("phone")
    .eq("id", contactId)
    .eq("organization_id", organizationId)
    .maybeSingle();
  if (contact.error) fail(schemaMessage(contact.error.message));
  const storedPhone = cell(contact.data, "phone");
  const phone = whatsappNumber(storedPhone) ?? storedPhone;
  if (!phone) fail("Esse contato não tem um telefone válido.");
  const connection = await ownedConnection(organizationId, cell(conversation.data, "connection_id"));
  await assertConnectionAccess(userId, organizationId, admin, cell(connection, "id"));
  if (cell(connection, "status") !== "connected") fail("O WhatsApp dessa conversa não está conectado.");
  const dir = artesDirectory();
  const names = artesFileNames(readdirSync(dir));
  if (!names.length) fail("Não há artes para enviar nessa pasta.");
  const instance = encodeURIComponent(cell(connection, "instance_name"));
  let sent = 0;
  for (const name of names) {
    const bytes = readFileSync(join(dir, name));
    const mime = artesMime(name);
    if (bytes.byteLength > artesMaxBytes || !imageBytes(bytes, mime)) fail(`A arte ${name} não pode ser enviada.`);
    try {
      const result = await evo(`/message/sendMedia/${instance}`, "POST", whatsappImagePayload(phone, name, mime, bytes.toString("base64")), 60000);
      const externalId = readMessageId(result);
      const saved = await table("chatbot_messages")
        .insert({
          organization_id: organizationId,
          conversation_id: conversationId,
          text: name,
          direction: "out",
          status: "sent",
          external_id: externalId || null,
        })
        .select("id")
        .maybeSingle();
      if (saved.error) fail(schemaMessage(saved.error.message));
      sent += 1;
    } catch (error) {
      if (sent > 0) {
        await assignConversation(conversationId, organizationId, userId, {
          status: "active",
          bot_paused: true,
          updated_at: new Date().toISOString(),
        });
      }
      if (error instanceof Error && error.message !== "A Evolution API não concluiu a operação.") throw error;
      fail(`Não foi possível enviar a arte ${name}.`);
    }
  }
  const assigned = await assignConversation(conversationId, organizationId, userId, {
    status: "active",
    bot_paused: true,
    updated_at: new Date().toISOString(),
  });
  if (assigned.error) fail(schemaMessage(assigned.error.message));
  return { count: sent };
}

function assetPdfBase64(fileName: string, missing: string) {
  const paths = [join(process.cwd(), "assets", fileName), join("/app/assets", fileName)];
  for (const path of paths) {
    try {
      const bytes = readFileSync(path);
      if (bytes.subarray(0, 4).toString("ascii") === "%PDF") return bytes.toString("base64");
    } catch {
      continue;
    }
  }
  fail(missing);
}

function minutaPdfBase64() {
  return assetPdfBase64("minuta-nex.pdf", "A minuta não está disponível no servidor.");
}

export async function sendChatbotMinuta(userId: string, conversationId: string) {
  const { organizationId, admin } = await membership(userId, "inbox");
  const conversation = await table("chatbot_conversations")
    .select("*")
    .eq("id", conversationId)
    .eq("organization_id", organizationId)
    .maybeSingle();
  if (conversation.error) fail(schemaMessage(conversation.error.message));
  if (!conversation.data) fail("Essa conversa não pertence à sua empresa.");
  const assignee = cell(conversation.data, "assignee_id");
  if (assignee && assignee !== userId) fail("Essa conversa está com outro atendente.");
  const contactId = cell(conversation.data, "contact_id");
  const contact = await table("chatbot_contacts")
    .select("phone")
    .eq("id", contactId)
    .eq("organization_id", organizationId)
    .maybeSingle();
  if (contact.error) fail(schemaMessage(contact.error.message));
  const storedPhone = cell(contact.data, "phone");
  const phone = whatsappNumber(storedPhone) ?? storedPhone;
  if (!phone) fail("Esse contato não tem um telefone válido.");
  const connection = await ownedConnection(organizationId, cell(conversation.data, "connection_id"));
  await assertConnectionAccess(userId, organizationId, admin, cell(connection, "id"));
  if (cell(connection, "status") !== "connected") fail("O WhatsApp dessa conversa não está conectado.");
  const pdf = minutaPdfBase64();
  const sent = await evo(
    `/message/sendMedia/${encodeURIComponent(cell(connection, "instance_name"))}`,
    "POST",
    whatsappDocumentPayload(phone, minutaFileName, pdf),
    60000,
  );
  const externalId = readMessageId(sent);
  const saved = await table("chatbot_messages")
    .insert({
      organization_id: organizationId,
      conversation_id: conversationId,
      text: minutaFileName,
      direction: "out",
      status: "sent",
      external_id: externalId || null,
    })
    .select("id")
    .maybeSingle();
  if (saved.error) fail(schemaMessage(saved.error.message));
  const assigned = await assignConversation(conversationId, organizationId, userId, {
    status: "active",
    bot_paused: true,
    updated_at: new Date().toISOString(),
  });
  if (assigned.error) fail(schemaMessage(assigned.error.message));
  await moveContactToKanbanStage(organizationId, contactId, "Contrato");
  await grantMinutaTag(organizationId, contactId);
}

async function grantMinutaTag(organizationId: string, contactId: string) {
  try {
    const org = await table("organizations").select("legal_name").eq("id", organizationId).maybeSingle();
    const tagName = tagGrantedByMinuta(!org.error && keepsAccessWithoutPayment(cell(org.data, "legal_name")));
    if (!tagName) return;
    const tags = await rowsOrMissing(table("chatbot_tags").select("id, name").eq("organization_id", organizationId));
    if (tags.missing) return;
    const found = tags.rows.find((row) => cell(row, "name").localeCompare(tagName, "pt-BR", { sensitivity: "accent" }) === 0);
    let tagId = cell(found, "id");
    if (!tagId) {
      const inserted = await table("chatbot_tags")
        .insert({ organization_id: organizationId, name: tagName, color: "#2563EB" })
        .select("id")
        .maybeSingle();
      if (inserted.error && !duplicate(inserted.error)) return;
      tagId = cell(inserted.data, "id");
      if (!tagId) {
        const again = await table("chatbot_tags").select("id").eq("organization_id", organizationId).eq("name", tagName).maybeSingle();
        tagId = cell(again.data, "id");
      }
    }
    if (!tagId) return;
    const linked = await table("chatbot_contact_tags")
      .insert({ contact_id: contactId, tag_id: tagId, organization_id: organizationId })
      .select("contact_id")
      .maybeSingle();
    if (linked.error && !duplicate(linked.error)) return;
  } catch (error) {
    console.error("chatbot_tag", error instanceof Error ? error.message : "falha ao etiquetar minuta");
  }
}

export async function sendChatbotProposta(userId: string, conversationId: string) {
  const { organizationId, admin } = await membership(userId, "inbox");
  const conversation = await table("chatbot_conversations")
    .select("*")
    .eq("id", conversationId)
    .eq("organization_id", organizationId)
    .maybeSingle();
  if (conversation.error) fail(schemaMessage(conversation.error.message));
  if (!conversation.data) fail("Essa conversa não pertence à sua empresa.");
  const assignee = cell(conversation.data, "assignee_id");
  if (assignee && assignee !== userId) fail("Essa conversa está com outro atendente.");
  const contactId = cell(conversation.data, "contact_id");
  const contact = await table("chatbot_contacts")
    .select("phone")
    .eq("id", contactId)
    .eq("organization_id", organizationId)
    .maybeSingle();
  if (contact.error) fail(schemaMessage(contact.error.message));
  const storedPhone = cell(contact.data, "phone");
  const phone = whatsappNumber(storedPhone) ?? storedPhone;
  if (!phone) fail("Esse contato não tem um telefone válido.");
  const connection = await ownedConnection(organizationId, cell(conversation.data, "connection_id"));
  await assertConnectionAccess(userId, organizationId, admin, cell(connection, "id"));
  if (cell(connection, "status") !== "connected") fail("O WhatsApp dessa conversa não está conectado.");
  const instance = encodeURIComponent(cell(connection, "instance_name"));
  const pdf = assetPdfBase64("nex-apresentacao.pdf", "A proposta não está disponível no servidor.");
  const document = await evo(`/message/sendMedia/${instance}`, "POST", whatsappDocumentPayload(phone, propostaFileName, pdf), 90000);
  const savedDocument = await table("chatbot_messages")
    .insert({
      organization_id: organizationId,
      conversation_id: conversationId,
      text: propostaFileName,
      direction: "out",
      status: "sent",
      external_id: readMessageId(document) || null,
    })
    .select("id")
    .maybeSingle();
  if (savedDocument.error) fail(schemaMessage(savedDocument.error.message));
  for (const text of propostaMessages) {
    const sent = await evo(`/message/sendText/${instance}`, "POST", whatsappTextPayload(phone, text));
    const saved = await table("chatbot_messages")
      .insert({
        organization_id: organizationId,
        conversation_id: conversationId,
        text,
        direction: "out",
        status: "sent",
        external_id: readMessageId(sent) || null,
      })
      .select("id")
      .maybeSingle();
    if (saved.error) fail(schemaMessage(saved.error.message));
  }
  const assigned = await assignConversation(conversationId, organizationId, userId, {
    status: "active",
    bot_paused: true,
    updated_at: new Date().toISOString(),
  });
  if (assigned.error) fail(schemaMessage(assigned.error.message));
  await moveContactToKanbanStage(organizationId, contactId, proposalKanbanStage);
}

async function clientContractTerms(organizationId: string, contactId: string, documentDigits: string) {
  if (documentDigits.length === 14) {
    const listed = await rows(table("organizations").select("id, document"));
    const match = listed.find((row) => cell(row, "document").replace(/\D/g, "") === documentDigits);
    if (match) {
      const contract = await table("contracts")
        .select("monthly_fee_cents, starts_on")
        .eq("organization_id", cell(match, "id"))
        .maybeSingle();
      if (contract.error) fail(schemaMessage(contract.error.message));
      const cents = Number(contract.data?.["monthly_fee_cents"]);
      const startsOn = cell(contract.data, "starts_on").slice(0, 10);
      if (!contract.data || !Number.isInteger(cents) || cents < 0 || !/^\d{4}-\d{2}-\d{2}$/.test(startsOn)) {
        fail("Cadastre a mensalidade e o início do contrato deste cliente antes de enviar a assinatura.");
      }
      return { monthlyFeeCents: cents, startsOn };
    }
  }
  const deal = await table("chatbot_contacts").select("negotiated_cents").eq("id", contactId).eq("organization_id", organizationId).maybeSingle();
  if (deal.error) fail(schemaMessage(deal.error.message));
  const cents = Number(deal.data?.["negotiated_cents"]);
  if (!Number.isInteger(cents) || cents <= 0) fail("Informe o valor negociado neste contato antes de enviar a assinatura.");
  const { brazilToday } = await import("@/lib/chatbot-client");
  return { monthlyFeeCents: cents, startsOn: brazilToday() };
}

function mailbox(value: string) {
  const email = value.trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : "";
}

export async function recordChatbotAssinaturaFailure(userId: string, conversationId: string, message: string) {
  const text = message.replace(/\s+/g, " ").trim().slice(0, 460);
  if (!text) return;
  const { organizationId } = await membership(userId, "inbox");
  const conversation = await table("chatbot_conversations")
    .select("id")
    .eq("id", conversationId)
    .eq("organization_id", organizationId)
    .maybeSingle();
  if (conversation.error || !conversation.data) return;
  await table("chatbot_messages").insert({
    organization_id: organizationId,
    conversation_id: conversationId,
    text: `Assinatura não enviada: ${text}`,
    direction: "out",
    status: "sent",
    internal: true,
  });
}

/** Evita dois LibreOffice/Autentique em paralelo no mesmo contato (mesmo processo Node). */
const assinaturaInFlight = new Set<string>();

/**
 * Valida e inicia o envio em segundo plano.
 * A geração do PDF (LibreOffice) + Autentique pode passar de 1 min — não pode segurar o proxy HTTP.
 */
export async function sendChatbotAssinatura(
  userId: string,
  conversationId: string,
  termDaysInput?: 30 | 60 | 90 | 180 | 365,
) {
  const { organizationId, admin } = await membership(userId, "inbox");
  const conversation = await table("chatbot_conversations")
    .select("*")
    .eq("id", conversationId)
    .eq("organization_id", organizationId)
    .maybeSingle();
  if (conversation.error) fail(schemaMessage(conversation.error.message));
  if (!conversation.data) fail("Essa conversa não pertence à sua empresa.");
  const assignee = cell(conversation.data, "assignee_id");
  if (assignee && assignee !== userId) fail("Essa conversa está com outro atendente.");
  const contactId = cell(conversation.data, "contact_id");
  const contact = await ownedContact(organizationId, contactId);
  await assertConnectionAccess(userId, organizationId, admin, cell(conversation.data, "connection_id"));
  if (assinaturaInFlight.has(contactId)) {
    fail("Já existe um envio de assinatura em andamento para este contato. Aguarde a conclusão.");
  }
  const intake = await latestContracting(organizationId, contactId);
  if (!intake) fail("Este contato ainda não enviou o formulário de contratação.");
  const clientEmail = mailbox(intake.representativeEmail);
  const witnessEmail = mailbox(intake.witnessEmail);
  if (!clientEmail || !witnessEmail || !intake.representativeName.trim() || !intake.witnessName.trim()) {
    fail("O formulário precisa do nome e do e-mail do representante e da testemunha.");
  }
  if (!intake.representativeDocument.trim() || !intake.witnessDocument.trim()) {
    fail("O formulário precisa do CPF do representante e da testemunha.");
  }
  const { contractingPartyConflict } = await import("@/lib/contracting");
  const conflict = contractingPartyConflict({
    representativeName: intake.representativeName,
    representativeDocument: intake.representativeDocument,
    representativeEmail: clientEmail,
    witnessName: intake.witnessName,
    witnessDocument: intake.witnessDocument,
    witnessEmail,
  });
  if (conflict) fail(conflict);
  const { normalizeChatbotContractTermDays } = await import("@/lib/chatbot-client");
  const termDays = normalizeChatbotContractTermDays(termDaysInput);
  const terms = await clientContractTerms(organizationId, contactId, intake.cnpj.replace(/\D/g, ""));
  const productLinks = await rowsOrMissing(
    table("chatbot_contact_products").select("product_id").eq("contact_id", contactId).eq("organization_id", organizationId),
  );
  const products = await rowsOrMissing(table("chatbot_products").select("id, name").eq("organization_id", organizationId));
  const selectedProducts = new Set(productLinks.rows.map((row) => cell(row, "product_id")));
  const productNames = products.rows.filter((row) => selectedProducts.has(cell(row, "id"))).map((row) => cell(row, "name"));
  const { adsFromProductNames } = await import("@/lib/chatbot-client");
  const ads = adsFromProductNames(productNames);
  if (!ads.adsMeta && !ads.adsGoogle && !ads.productHosting) {
    fail("Marque Meta Ads, Google Ads ou Hospedagem em Produtos e serviços.");
  }

  const savedTerm = await table("chatbot_contacts")
    .update({ contract_term_days: termDays })
    .eq("id", contactId)
    .eq("organization_id", organizationId);
  if (savedTerm.error && !/contract_term_days|schema cache|does not exist|PGRST/i.test(savedTerm.error.message)) {
    fail(schemaMessage(savedTerm.error.message));
  }

  const progress = await table("chatbot_messages")
    .insert({
      organization_id: organizationId,
      conversation_id: conversationId,
      text: `Gerando o contrato (${termDays} dias) e enviando para assinatura…`,
      direction: "out",
      status: "sent",
      internal: true,
    })
    .select("id")
    .maybeSingle();
  if (progress.error) fail(schemaMessage(progress.error.message));

  const assigned = await assignConversation(conversationId, organizationId, userId, {
    status: "active",
    bot_paused: true,
    updated_at: new Date().toISOString(),
  });
  if (assigned.error) fail(schemaMessage(assigned.error.message));

  const payload = {
    organizationId,
    contactId,
    conversationId,
    clientName: cell(contact, "name") || intake.representativeName,
    clientEmail,
    witnessName: intake.witnessName,
    witnessEmail,
    legalName: intake.legalName,
    cnpj: intake.cnpj,
    address: intake.address,
    representativeName: intake.representativeName,
    representativeDocument: intake.representativeDocument,
    witnessDocument: intake.witnessDocument,
    monthlyFeeCents: terms.monthlyFeeCents,
    startsOn: terms.startsOn,
    termDays,
    adsMeta: ads.adsMeta,
    adsGoogle: ads.adsGoogle,
  };

  assinaturaInFlight.add(contactId);
  // setImmediate: garante que a resposta HTTP saia antes do LibreOffice/Autentique.
  setImmediate(() => {
    void (async () => {
      try {
        const { filledContractPdf } = await import("@/server/contract-minuta.server");
        const pdfBase64 = await filledContractPdf({
          legalName: payload.legalName,
          cnpj: payload.cnpj,
          address: payload.address,
          representativeName: payload.representativeName,
          representativeDocument: payload.representativeDocument,
          witnessName: payload.witnessName,
          witnessDocument: payload.witnessDocument,
          monthlyFeeCents: payload.monthlyFeeCents,
          startsOn: payload.startsOn,
          termDays: payload.termDays,
          adsMeta: payload.adsMeta,
          adsGoogle: payload.adsGoogle,
        });
        const { createContractSignature } = await import("@/server/autentique.server");
        const signature = await createContractSignature({
          organizationId: payload.organizationId,
          contactId: payload.contactId,
          clientName: payload.clientName,
          clientEmail: payload.clientEmail,
          witnessName: payload.witnessName,
          witnessEmail: payload.witnessEmail,
          pdfBase64,
        });
        const saved = await table("chatbot_messages")
          .insert({
            organization_id: payload.organizationId,
            conversation_id: payload.conversationId,
            text: signature.resent ? "Os e-mails de assinatura foram reenviados." : "Contrato enviado para assinatura.",
            direction: "out",
            status: "sent",
          })
          .select("id")
          .maybeSingle();
        if (saved.error) throw new Error(schemaMessage(saved.error.message));
      } catch (error) {
        const raw = error instanceof Error ? error.message : "Não foi possível enviar o contrato para assinatura.";
        const text = raw.replace(/\s+/g, " ").trim().slice(0, 460);
        console.error("chatbot_assinatura_background", /apikey|Bearer/i.test(text) ? "redacted" : text);
        await table("chatbot_messages")
          .insert({
            organization_id: payload.organizationId,
            conversation_id: payload.conversationId,
            text: `Assinatura não enviada: ${text || "Falha ao gerar ou enviar o contrato."}`,
            direction: "out",
            status: "sent",
            internal: true,
          })
          .select("id")
          .maybeSingle();
      } finally {
        assinaturaInFlight.delete(contactId);
      }
    })();
  });
}

export async function sendContractSignedWhatsApp(input: { organizationId: string; contactId: string; name: string }) {
  await moveContactToKanbanStage(input.organizationId, input.contactId, wonKanbanStage);
  const conversation = await table("chatbot_conversations")
    .select("id")
    .eq("organization_id", input.organizationId)
    .eq("contact_id", input.contactId)
    .order("updated_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (conversation.error || !conversation.data) throw new Error("Não foi possível achar a conversa do contato.");
  const saved = await table("chatbot_messages")
    .insert({
      organization_id: input.organizationId,
      conversation_id: cell(conversation.data, "id"),
      text: "Contrato assinado pelo cliente e pela testemunha.",
      direction: "out",
      status: "sent",
      internal: true,
    })
    .select("id")
    .maybeSingle();
  if (saved.error) throw new Error("A nota da assinatura não foi gravada na conversa.");
}

async function requireVisibleConversation(userId: string, conversationId: string) {
  const { organizationId, admin } = await membership(userId, "inbox");
  const conversation = await table("chatbot_conversations")
    .select("*")
    .eq("id", conversationId)
    .eq("organization_id", organizationId)
    .maybeSingle();
  if (conversation.error) fail(schemaMessage(conversation.error.message));
  if (!conversation.data) fail("Essa conversa não pertence à sua empresa.");
  const assignee = cell(conversation.data, "assignee_id");
  if (!inboxVisible({ assigneeId: assignee, userId, admin })) fail("Essa conversa está com outro atendente.");
  await assertConnectionAccess(userId, organizationId, admin, cell(conversation.data, "connection_id"));
  return { organizationId, admin, conversation: conversation.data };
}

export async function markChatbotConversationRead(userId: string, conversationId: string) {
  const { organizationId } = await requireVisibleConversation(userId, conversationId);
  const now = new Date().toISOString();
  const inserted = await table("chatbot_conversation_reads")
    .insert({ user_id: userId, conversation_id: conversationId, organization_id: organizationId, last_read_at: now })
    .select("conversation_id")
    .maybeSingle();
  if (!inserted.error) return;
  if (duplicate(inserted.error)) {
    await done(table("chatbot_conversation_reads").update({ last_read_at: now }).eq("user_id", userId).eq("conversation_id", conversationId));
    return;
  }
  fail(schemaMessage(inserted.error.message));
}

export async function setChatbotConversationPin(userId: string, conversationId: string, pinned: boolean) {
  const { organizationId } = await requireVisibleConversation(userId, conversationId);
  if (!pinned) {
    await done(table("chatbot_conversation_pins").delete().eq("user_id", userId).eq("conversation_id", conversationId));
    return;
  }
  const inserted = await table("chatbot_conversation_pins")
    .insert({ user_id: userId, conversation_id: conversationId, organization_id: organizationId })
    .select("conversation_id")
    .maybeSingle();
  if (inserted.error && !duplicate(inserted.error)) fail(schemaMessage(inserted.error.message));
}

async function assignConversation(
  conversationId: string,
  organizationId: string,
  attendantId: string,
  extra: Record<string, unknown>,
  onlyFrom?: string,
) {
  const attempt = (remember: boolean) => {
    const patch = remember ? { ...extra, assignee_id: attendantId, assumed_by: attendantId } : { ...extra, assignee_id: attendantId };
    let query = table("chatbot_conversations").update(patch).eq("id", conversationId).eq("organization_id", organizationId);
    if (onlyFrom) query = query.eq("assignee_id", onlyFrom);
    return query.select("id").maybeSingle();
  };
  let updated = await attempt(true);
  if (updated.error && /assumed_by/i.test(updated.error.message)) updated = await attempt(false);
  return updated;
}

export async function assumeChatbotConversation(userId: string, conversationId: string) {
  const { organizationId, admin, conversation } = await requireVisibleConversation(userId, conversationId);
  const assignee = cell(conversation, "assignee_id");
  if (assignee && assignee !== userId) fail("Essa conversa já está com outro atendente.");
  if (assignee === userId) return;
  const updated = await assignConversation(conversationId, organizationId, userId, { status: "active", bot_paused: true });
  if (updated.error) fail(schemaMessage(updated.error.message));
  await assignAttendanceKanbanStage(organizationId, admin, cell(conversation, "contact_id"));
}

export async function finishChatbotConversation(userId: string, conversationId: string) {
  const { organizationId, admin, conversation } = await requireVisibleConversation(userId, conversationId);
  const assignee = cell(conversation, "assignee_id");
  const gate = finishAttendanceGate({ status: cell(conversation, "status"), assigneeId: assignee, userId, admin });
  if (gate === "closed") fail("O atendimento já foi finalizado.");
  if (gate === "other") fail("Só quem está atendendo pode finalizar.");
  const finished = Number(conversation["finished_count"]);
  const closedAt = new Date().toISOString();
  const patch: Record<string, unknown> = {
    status: "closed",
    assignee_id: null,
    bot_paused: true,
    finished_count: (Number.isFinite(finished) ? finished : 0) + 1,
    updated_at: closedAt,
    closed_at: closedAt,
  };
  if (assignee) patch.assumed_by = assignee;
  const writeFinish = () => {
    let query = table("chatbot_conversations")
      .update(patch)
      .eq("id", conversationId)
      .eq("organization_id", organizationId)
      .neq("status", "closed");
    query = assignee ? query.eq("assignee_id", assignee) : query.is("assignee_id", null);
    return query.select("id").maybeSingle();
  };
  let updated = await writeFinish();
  for (let attempt = 0; updated.error && attempt < 2; attempt += 1) {
    const missing = updated.error.message.match(/closed_at|assumed_by/i);
    if (!missing) break;
    const key = missing[0].toLowerCase();
    if (!(key in patch)) break;
    delete patch[key];
    updated = await writeFinish();
  }
  if (updated.error) fail(schemaMessage(updated.error.message));
  if (!updated.data) fail("O atendimento já foi finalizado.");
  await forgetFlowRun(organizationId, conversationId);
  if (finishAsksRating(assignee)) await requestChatbotRating(organizationId, conversation);
}

async function requestChatbotRating(organizationId: string, conversation: Record<string, unknown>) {
  try {
    const settings = await table("organizations")
      .select("chatbot_rating_enabled, chatbot_rating_prompt")
      .eq("id", organizationId)
      .maybeSingle();
    if (settings.error || settings.data?.["chatbot_rating_enabled"] !== true) return;
    const conversationId = cell(conversation, "id");
    const contact = await table("chatbot_contacts").select("phone").eq("id", cell(conversation, "contact_id")).maybeSingle();
    const phone = cell(contact.data, "phone");
    const connection = await table("chatbot_connections").select("instance_name, status").eq("id", cell(conversation, "connection_id")).maybeSingle();
    if (!phone || cell(connection.data, "status") !== "connected") return;
    const text = ratingMessage(cell(settings.data, "chatbot_rating_prompt"));
    await showBotPresence(cell(connection.data, "instance_name"), phone, text);
    const sent = await evo(`/message/sendText/${encodeURIComponent(cell(connection.data, "instance_name"))}`, "POST", { number: phone, text });
    const saved = await table("chatbot_messages")
      .insert({
        organization_id: organizationId,
        conversation_id: conversationId,
        text,
        direction: "out",
        status: "sent",
        external_id: readMessageId(sent) || null,
      })
      .select("id")
      .maybeSingle();
    if (saved.error) return;
    await table("chatbot_conversations")
      .update({ rating_pending: true })
      .eq("id", conversationId)
      .eq("organization_id", organizationId)
      .select("id")
      .maybeSingle();
  } catch {
    return;
  }
}

async function acceptRatingReply(organizationId: string, conversationId: string, contactId: string, text: string) {
  const current = await table("chatbot_conversations").select("rating_pending").eq("id", conversationId).eq("organization_id", organizationId).maybeSingle();
  if (current.error || current.data?.["rating_pending"] !== true) return false;
  const score = ratingScore(text);
  if (!score) {
    await table("chatbot_conversations").update({ rating_pending: false }).eq("id", conversationId).eq("organization_id", organizationId);
    return false;
  }
  const saved = await table("chatbot_ratings")
    .insert({ organization_id: organizationId, conversation_id: conversationId, contact_id: contactId, score })
    .select("id")
    .maybeSingle();
  if (saved.error) return false;
  await table("chatbot_conversations").update({ rating_pending: false }).eq("id", conversationId).eq("organization_id", organizationId);
  return true;
}

export async function chatbotTransferTargets(userId: string, conversationId: string) {
  const { organizationId, conversation } = await requireVisibleConversation(userId, conversationId);
  if (cell(conversation, "assignee_id") !== userId) fail("Só quem assumiu a conversa pode transferir.");
  const connectionId = cell(conversation, "connection_id");
  const [members, loaded, profiles] = await Promise.all([
    rows(table("chatbot_team_members").select("team_id, user_id").eq("organization_id", organizationId)),
    teamChannelRows(organizationId),
    supabaseAdmin.from("profiles").select("id, full_name").eq("organization_id", organizationId).order("full_name", { ascending: true }),
  ]);
  if (profiles.error) fail(schemaMessage(profiles.error.message));
  const teamIds = new Set(
    loaded.teams
      .filter((row) => channelsOfTeam(cell(row, "id"), cell(row, "connection_id"), loaded.links).includes(connectionId))
      .map((row) => cell(row, "id")),
  );
  const candidateIds = [
    ...new Set(
      members
        .filter((row) => teamIds.has(cell(row, "team_id")) && cell(row, "user_id") !== userId)
        .map((row) => cell(row, "user_id")),
    ),
  ];
  const roles = candidateIds.length
    ? await supabaseAdmin.from("user_roles").select("user_id, role").in("user_id", candidateIds)
    : { data: [], error: null };
  if (roles.error) fail(schemaMessage(roles.error.message));
  const attendants = new Set(
    (roles.data ?? []).filter((row) => row.role === "client_user" || row.role === "client_admin" || row.role === "master").map((row) => row.user_id),
  );
  return (profiles.data ?? []).filter((row) => attendants.has(row.id)).map((row) => ({ id: row.id, name: row.full_name.trim() }));
}

export async function transferChatbotConversation(userId: string, conversationId: string, attendantId: string, note: string) {
  const cleanNote = note.trim();
  if (cleanNote.length > 500) fail("A nota interna pode ter no máximo 500 caracteres.");
  const targets = await chatbotTransferTargets(userId, conversationId);
  if (!targets.some((item) => item.id === attendantId)) fail("Esse atendente não atende este canal.");
  const { organizationId } = await requireVisibleConversation(userId, conversationId);
  if (cleanNote) {
    const saved = await table("chatbot_messages")
      .insert({
        organization_id: organizationId,
        conversation_id: conversationId,
        text: cleanNote,
        direction: "out",
        status: "sent",
        internal: true,
      })
      .select("id")
      .maybeSingle();
    if (saved.error) fail(schemaMessage(saved.error.message));
  }
  const updated = await assignConversation(conversationId, organizationId, attendantId, { status: "active", bot_paused: true }, userId);
  if (updated.error) fail(schemaMessage(updated.error.message));
  if (!updated.data) fail("Só quem assumiu a conversa pode transferir.");
}

export async function ingestEvolutionWebhook(request: Request) {
  const { key } = evolutionRuntime();
  const payload = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!payload) return new Response("invalid", { status: 400 });
  const header = request.headers.get("apikey") || request.headers.get("x-api-key") || "";
  const authorization = request.headers.get("authorization") ?? "";
  const bearer = authorization.toLowerCase().startsWith("bearer ") ? authorization.slice(7).trim() : "";
  const queryToken = new URL(request.url).searchParams.get("token") ?? "";
  const providedKey = payload["apikey"];
  const bodyKey = typeof providedKey === "string" ? providedKey : "";
  const authorized = [header, bearer, queryToken, bodyKey].some((value) => sameSecret(value, key));
  if (!key || !authorized) return new Response("unauthorized", { status: 401 });
  const instance = cell(payload, "instance");
  if (!instance) return new Response("ok");
  const found = await table("chatbot_connections").select("*").eq("instance_name", instance).maybeSingle();
  if (found.error || !found.data) return new Response("ok");
  const event = cell(payload, "event").toLowerCase();
  if (event.includes("connection")) {
    const status = evolutionConnectionStatus(readState(payload["data"] ?? payload));
    const previous = cell(found.data, "status");
    const removed = status === "disconnected" && whatsappDeviceRemoved(connectionStatusReason(payload));
    const next = status;
    const sender = payload["sender"];
    const senderPhone = whatsappJidPhone(typeof sender === "string" ? sender : "");
    const phone = preferredWhatsappPhone(cell(found.data, "phone"), senderPhone);
    if (next === "connected" && previous !== "connected") {
      scheduleWhatsappName(cell(found.data, "instance_name"), cell(found.data, "display_name"));
    }
    await table("chatbot_connections")
      .update({
        status: next,
        ...(phone ? { phone } : {}),
        updated_at: new Date().toISOString(),
        last_error: next === "connected" ? "" : removed ? whatsappDeviceRemovedMessage : next === "disconnected" ? evolutionInactiveMessage : cell(found.data, "last_error"),
      })
      .eq("id", cell(found.data, "id"));
  }
  if (acceptsInboundMessageEvent(event)) {
    const data = payload["data"];
    const items = evolutionIncomingMessages(data);
    // Some Evolution builds put base64 on the envelope, not on each message item.
    if (data && typeof data === "object" && !Array.isArray(data) && items.length === 1) {
      const envelope = data as Record<string, unknown>;
      if (typeof envelope["base64"] === "string" && typeof items[0]["base64"] !== "string") {
        items[0]["base64"] = envelope["base64"];
      }
      if (typeof envelope["mimetype"] === "string" && typeof items[0]["mimetype"] !== "string") {
        items[0]["mimetype"] = envelope["mimetype"];
      }
    }
    const knownLids = rememberLidPhones(items);
    for (const item of items) {
      if (evolutionReactionPayload(item)) {
        await storeIncomingReaction(found.data, item);
        continue;
      }
      if (evolutionEditedMessage(item)) {
        await storeIncomingEditedMessage(found.data, item);
        continue;
      }
      await storeIncoming(found.data, item, knownLids, "webhook");
      void refreshMessageAvatar(found.data, item, knownLids).catch(() => null);
    }
  }
  if (acceptsInboundEditedEvent(event)) {
    const data = payload["data"];
    const items = Array.isArray(data) ? data : data ? [data] : [];
    for (const item of items) {
      if (!item || typeof item !== "object") continue;
      await storeIncomingEditedMessage(found.data, item);
    }
  }
  if (acceptsInboundReactionEvent(event)) {
    const data = payload["data"];
    const items = Array.isArray(data) ? data : data ? [data] : [];
    for (const item of items) {
      if (!item || typeof item !== "object") continue;
      if (evolutionEditedMessage(item)) {
        await storeIncomingEditedMessage(found.data, item);
        continue;
      }
      await storeIncomingReaction(found.data, item);
    }
  }
  if (event.includes("contacts")) {
    const data = payload["data"];
    const items = Array.isArray(data) ? data : data ? [data] : [];
    for (const item of items) await refreshWebhookAvatar(found.data, item);
  }
  return new Response("ok");
}

const avatarAttempt = new Map<string, number>();
const avatarCache = new Map<string, string>();
const phoneLids = new Map<string, string>();
const avatarFreshMs = 10 * 60 * 1000;

function avatarStale(contactId: string, checkedAt: string) {
  const stored = Date.parse(checkedAt);
  const last = Math.max(avatarAttempt.get(contactId) ?? 0, Number.isFinite(stored) ? stored : 0);
  return Date.now() - last > avatarFreshMs;
}

async function saveContactAvatar(organizationId: string, contactId: string, url: string) {
  avatarCache.set(contactId, url);
  avatarAttempt.set(contactId, Date.now());
  await table("chatbot_contacts")
    .update({ avatar_url: url, avatar_checked_at: new Date().toISOString() })
    .eq("id", contactId)
    .eq("organization_id", organizationId);
}

async function requestProfilePicture(instanceName: string, number: string) {
  const encoded = encodeURIComponent(instanceName);
  const direct = await evo(`/chat/fetchProfilePictureUrl/${encoded}`, "POST", { number }).catch(() => null);
  const directUrl = evolutionProfilePictureUrl(direct);
  if (directUrl) return directUrl;
  const profile = await evo(`/chat/fetchProfile/${encoded}`, "POST", { number }).catch(() => null);
  const profileUrl = evolutionProfilePictureUrl(profile);
  if (profileUrl) return profileUrl;
  const listed = await evo(`/chat/findContacts/${encoded}`, "POST", { where: { remoteJid: number } }).catch(() => null);
  return evolutionProfilePictureUrl(listed);
}

async function durableAvatar(url: string) {
  if (!url.startsWith("https://")) return "";
  try {
    const response = await fetch(url, {
      headers: { accept: "image/*", "user-agent": "Mozilla/5.0" },
      redirect: "follow",
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) return url;
    const type = (response.headers.get("content-type") || "image/jpeg").split(";")[0]?.trim().toLowerCase() ?? "";
    if (!type.startsWith("image/") || type === "image/svg+xml") return url;
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes.byteLength < 32 || bytes.byteLength > 350000) return url;
    return `data:${type};base64,${Buffer.from(bytes).toString("base64")}`;
  } catch {
    return url;
  }
}

async function refreshContactAvatar(instanceName: string, organizationId: string, contactId: string, phone: string, force = false) {
  if (!instanceName || !phone || !contactId) return null;
  if (!force && !avatarStale(contactId, "")) return null;
  avatarAttempt.set(contactId, Date.now());
  const numbers = [evolutionProfileNumber(phone), phoneLids.get(phone) ?? ""].filter((number, index, all) => number && all.indexOf(number) === index);
  let url = "";
  for (const number of numbers) {
    url = await requestProfilePicture(instanceName, number);
    if (url) break;
  }
  if (!url) return null;
  const stored = await durableAvatar(url);
  await saveContactAvatar(organizationId, contactId, stored).catch(() => null);
  return stored;
}

async function findContactByPhone(organizationId: string, phone: string) {
  try {
    const listed = await rows(table("chatbot_contacts").select("id, phone").eq("organization_id", organizationId));
    return listed.find((row) => sameChatbotContact(cell(row, "phone"), phone)) ?? null;
  } catch {
    return null;
  }
}

const knownLidPhones: Record<string, string> = {};

function messageKeys(items: Record<string, unknown>[]) {
  return items.map((item) => {
    const raw = item["key"];
    return raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  });
}

function rememberLidPhones(items: Record<string, unknown>[]) {
  Object.assign(knownLidPhones, learnLidPhones(messageKeys(items)));
  return knownLidPhones;
}

function incomingPhone(key: Record<string, unknown>, knownLids: Record<string, string>) {
  return evolutionConversationPhone(key, knownLids);
}

const groupSubjects = new Map<string, string>();

async function lookupGroupSubject(connection: Record<string, unknown>, groupJid: string) {
  const cached = groupSubjects.get(groupJid);
  if (cached !== undefined) return cached;
  const instanceName = cell(connection, "instance_name");
  if (!instanceName) return "";
  try {
    const body = await evo(`/group/findGroupInfos/${encodeURIComponent(instanceName)}`, "POST", { groupJid }, 8000);
    const subject = evolutionGroupSubject(body);
    groupSubjects.set(groupJid, subject);
    return subject;
  } catch {
    groupSubjects.set(groupJid, "");
    return "";
  }
}

async function refreshMessageAvatar(connection: Record<string, unknown>, data: unknown, knownLids: Record<string, string> = {}) {
  const record = data && typeof data === "object" ? (data as Record<string, unknown>) : {};
  const rawKey = record["key"];
  const key = rawKey && typeof rawKey === "object" ? (rawKey as Record<string, unknown>) : {};
  if (key["fromMe"] === true) return;
  const phone = incomingPhone(key, knownLids);
  if (!phone) return;
  const lid = evolutionContactIdentity(key).lid;
  if (lid) phoneLids.set(phone, lid);
  const organizationId = cell(connection, "organization_id");
  const contact = await findContactByPhone(organizationId, phone);
  if (!contact) return;
  const storedPhone = cell(contact, "phone");
  if (lid && storedPhone) phoneLids.set(storedPhone, lid);
  await refreshContactAvatar(cell(connection, "instance_name"), organizationId, cell(contact, "id"), storedPhone || phone, true);
}

async function refreshWebhookAvatar(connection: Record<string, unknown>, data: unknown) {
  const update = evolutionContactAvatar(data);
  if (!update) return;
  const phone = update.jid.endsWith("@lid") ? knownLidPhones[update.jid] ?? "" : update.phone;
  if (!phone) return;
  const organizationId = cell(connection, "organization_id");
  const contact = await findContactByPhone(organizationId, phone);
  if (!contact) return;
  if (update.jid.endsWith("@lid")) phoneLids.set(cell(contact, "phone") || phone, update.jid);
  if (update.url) {
    const stored = await durableAvatar(update.url);
    await saveContactAvatar(organizationId, cell(contact, "id"), stored).catch(() => null);
    return;
  }
  if (update.changed) {
    await refreshContactAvatar(cell(connection, "instance_name"), organizationId, cell(contact, "id"), cell(contact, "phone"), true);
  }
}

async function refreshStaleAvatars(
  organizationId: string,
  connectionRows: Record<string, unknown>[],
  contactRows: Record<string, unknown>[],
  conversationRows: Record<string, unknown>[],
) {
  const fresh = new Map<string, string>();
  const instanceByConnection = new Map(connectionRows.map((row) => [cell(row, "id"), cell(row, "instance_name")]));
  const seen = new Set<string>();
  const jobs: { contactId: string; phone: string; instanceName: string }[] = [];
  for (const conversation of conversationRows) {
    const contactId = cell(conversation, "contact_id");
    if (!contactId || seen.has(contactId)) continue;
    seen.add(contactId);
    const contact = contactRows.find((row) => cell(row, "id") === contactId);
    const currentAvatar = cell(contact, "avatar_url");
    const checkedAt = currentAvatar.startsWith("data:") ? cell(contact, "avatar_checked_at") : "";
    if (!avatarStale(contactId, checkedAt)) continue;
    const instanceName = instanceByConnection.get(cell(conversation, "connection_id")) ?? "";
    if (!instanceName || !cell(contact, "phone")) continue;
    jobs.push({ contactId, phone: cell(contact, "phone"), instanceName });
    if (jobs.length >= 4) break;
  }
  await Promise.all(
    jobs.map(async (job) => {
      const url = await refreshContactAvatar(job.instanceName, organizationId, job.contactId, job.phone, true);
      if (url !== null) fresh.set(job.contactId, url);
    }),
  );
  return fresh;
}

async function listMessages(instanceName: string) {
  return evo(`/chat/findMessages/${encodeURIComponent(instanceName)}`, "POST", {
    page: 1,
    offset: 40,
  }).catch(() => null);
}

async function importEvolutionMessages(connection: Record<string, unknown>) {
  const instanceName = cell(connection, "instance_name");
  if (!instanceName) return;
  let listed = await listMessages(instanceName);
  let items = evolutionIncomingMessages(listed);
  if (!items.length) {
    const instances = await evo("/instance/fetchInstances", "GET").catch(() => null);
    const sibling = evolutionSameOwnerInstance(instances, instanceName);
    if (sibling) {
      listed = await listMessages(sibling);
      items = evolutionIncomingMessages(listed);
    }
  }
  const knownLids = rememberLidPhones(items);
  for (const item of items) await storeIncoming(connection, item, knownLids, "import");
}

async function refreshWhatsappName(organizationId: string, contactId: string, phone: string, name: string) {
  const current = await table("chatbot_contacts").select("name, name_edited").eq("id", contactId).eq("organization_id", organizationId).maybeSingle();
  if (current.error || !current.data) return;
  const next = keepWhatsappName(cell(current.data, "name"), cell(current.data, "name_edited") === "true", name, phone);
  if (!next || next === cell(current.data, "name")) return;
  await table("chatbot_contacts").update({ name: next }).eq("id", contactId).eq("organization_id", organizationId);
}

async function contactIdForMessage(organizationId: string, phone: string, name: string, rename = true) {
  const known = await rows(table("chatbot_contacts").select("id, phone").eq("organization_id", organizationId));
  const found = known.find((row) => sameChatbotContact(cell(row, "phone"), phone));
  if (found) {
    if (rename) await refreshWhatsappName(organizationId, cell(found, "id"), phone, name);
    return cell(found, "id");
  }
  const created = await table("chatbot_contacts")
    .insert({ organization_id: organizationId, name, phone })
    .select("id")
    .maybeSingle();
  if (created.data) return cell(created.data, "id");
  if (!duplicate(created.error)) return "";
  const again = await rows(table("chatbot_contacts").select("id, phone").eq("organization_id", organizationId));
  const retry = again.find((row) => sameChatbotContact(cell(row, "phone"), phone));
  return cell(retry, "id");
}

async function resolveLidPhone(instanceName: string, lid: string) {
  if (!instanceName || !lid.endsWith("@lid")) return "";
  const instance = encodeURIComponent(instanceName);
  const listed = await evo(`/chat/findContacts/${instance}`, "POST", { where: { remoteJid: lid } }, 8000).catch(() => null);
  const fromList = evolutionResolvedPhone(listed);
  if (fromList) return fromList;
  const profile = await evo(`/chat/fetchProfile/${instance}`, "POST", { number: lid }, 8000).catch(() => null);
  return evolutionResolvedPhone(profile);
}

async function storeIncomingReaction(connection: Record<string, unknown>, data: unknown) {
  const reaction = evolutionReactionPayload(data);
  if (!reaction) return;
  const organizationId = cell(connection, "organization_id");
  const target = await table("chatbot_messages")
    .select("id, conversation_id, reactions")
    .eq("organization_id", organizationId)
    .eq("external_id", reaction.targetId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (target.error || !target.data) return;
  const next = applyMessageReaction(messageReactionsFromStorage(target.data["reactions"]), {
    emoji: reaction.emoji,
    fromMe: reaction.fromMe,
  });
  const saved = await table("chatbot_messages")
    .update({ reactions: next })
    .eq("id", cell(target.data, "id"))
    .eq("organization_id", organizationId);
  if (saved.error && /reactions/i.test(saved.error.message)) return;
  if (saved.error) console.error("message_reaction", saved.error.message);
  await table("chatbot_conversations")
    .update({ updated_at: new Date().toISOString() })
    .eq("id", cell(target.data, "conversation_id"))
    .eq("organization_id", organizationId);
}

async function storeIncomingEditedMessage(connection: Record<string, unknown>, data: unknown) {
  const edited = evolutionEditedMessage(data);
  if (!edited || edited.fromMe) return;
  const organizationId = cell(connection, "organization_id");
  const target = await table("chatbot_messages")
    .select("id, conversation_id, text, media_kind")
    .eq("organization_id", organizationId)
    .eq("external_id", edited.targetId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (target.error || !target.data) return;
  const previousText = cell(target.data, "text");
  const group = previousText.includes(": ");
  const nextText = group && edited.text && !edited.text.includes(": ")
    ? `${previousText.slice(0, previousText.indexOf(": ") + 2)}${edited.text}`
    : edited.text || previousText;
  const patch: Record<string, unknown> = { text: nextText };
  if (edited.mediaKind) {
    patch.media_kind = edited.mediaKind;
    patch.media_mime = edited.mediaMime;
  } else if (previousText === "[mensagem]") {
    patch.media_kind = "";
    patch.media_mime = "";
  }
  let saved = await table("chatbot_messages").update(patch).eq("id", cell(target.data, "id")).eq("organization_id", organizationId);
  if (saved.error && /media_kind|media_mime/i.test(saved.error.message)) {
    saved = await table("chatbot_messages")
      .update({ text: nextText })
      .eq("id", cell(target.data, "id"))
      .eq("organization_id", organizationId);
  }
  if (saved.error) {
    console.error("message_edit", saved.error.message);
    return;
  }
  await table("chatbot_conversations")
    .update({ updated_at: new Date().toISOString() })
    .eq("id", cell(target.data, "conversation_id"))
    .eq("organization_id", organizationId);
}

async function storeIncoming(connection: Record<string, unknown>, data: unknown, knownLids: Record<string, string> = {}, source: "webhook" | "import" = "webhook") {
  const record = (data && typeof data === "object" ? data : {}) as Record<string, unknown>;
  const rawKey = record["key"];
  const key = (rawKey && typeof rawKey === "object" ? rawKey : {}) as Record<string, unknown>;
  if (evolutionReactionPayload(record)) {
    await storeIncomingReaction(connection, record);
    return;
  }
  if (evolutionEditedMessage(record)) {
    await storeIncomingEditedMessage(connection, record);
    return;
  }
  if (evolutionProtocolOnlyMessage(record)) return;
  if (key["fromMe"] === true) return;
  const mergedKey = evolutionMessageKey(record, key);
  let phone = incomingPhone(mergedKey, knownLids);
  const lid = evolutionContactIdentity(mergedKey).lid;
  if (!phone && lid) {
    phone = knownLidPhones[lid] || (await resolveLidPhone(cell(connection, "instance_name"), lid));
    if (phone) knownLidPhones[lid] = phone;
  }
  if (phone && lid.endsWith("@lid")) phoneLids.set(phone, lid);
  const externalId = cell(key, "id");
  const content = evolutionMessageContent(record);
  const text = content.mediaKind ? content.text : evolutionMessageText(record["message"]);
  if (!phone || !externalId || (!text && !content.mediaKind)) return;
  if (isRatingThanks(text)) return;
  const organizationId = cell(connection, "organization_id");
  const group = whatsappGroupJid(phone);
  const sender = cell(record, "pushName");
  const subject = group ? await lookupGroupSubject(connection, phone) : "";
  const name = group ? subject || whatsappGroupLabel(phone) : sender || phone;
  const contactId = await contactIdForMessage(organizationId, phone, name, !group || Boolean(subject));
  const storedText = group ? groupInboundText(sender, text) : text;
  if (!contactId) return;
  const botsDisabled = await contactBotsDisabled(organizationId, contactId);
  const connectionId = cell(connection, "id");
  const existingConversation = await table("chatbot_conversations")
    .select("id")
    .eq("connection_id", connectionId)
    .eq("contact_id", contactId)
    .maybeSingle();
  let conversationId = cell(existingConversation.data, "id");
  if (!conversationId) {
    // Adota conversa do mesmo contato em outro canal/órfã (troca de número preserva histórico).
    const legacy = await table("chatbot_conversations")
      .select("id, connection_id")
      .eq("organization_id", organizationId)
      .eq("contact_id", contactId)
      .order("updated_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    const legacyId = cell(legacy.data, "id");
    if (legacyId) {
      conversationId = await adoptConversationToConnection(organizationId, legacyId, contactId, connectionId);
    }
  }
  if (!conversationId) {
    const created = await table("chatbot_conversations")
      .insert({
        organization_id: organizationId,
        contact_id: contactId,
        connection_id: connectionId,
        status: "queue",
        bot_paused: botsDisabled,
      })
      .select("id")
      .maybeSingle();
    if (created.error || !created.data) {
      if (!duplicate(created.error)) return;
      const again = await table("chatbot_conversations")
        .select("id")
        .eq("connection_id", connectionId)
        .eq("contact_id", contactId)
        .maybeSingle();
      conversationId = cell(again.data, "id");
      if (!conversationId) return;
    } else {
      conversationId = cell(created.data, "id");
    }
  }
  const createdAt = incomingMessageInstant(record["messageTimestamp"]);
  const quoted = evolutionQuotedContext(record);
  const messageRow: Record<string, unknown> = {
    organization_id: organizationId,
    conversation_id: conversationId,
    text: storedText,
    direction: "in",
    status: "sent",
    external_id: externalId,
    ...(createdAt ? { created_at: createdAt } : {}),
  };
  if (quoted) {
    messageRow.reply_to_external_id = quoted.stanzaId;
    messageRow.reply_preview = quoted.preview.slice(0, 280);
  }
  const insertRow = content.mediaKind
    ? { ...messageRow, media_kind: content.mediaKind, media_mime: content.mediaMime }
    : messageRow;
  let saved = await table("chatbot_messages").insert(insertRow).select("id").maybeSingle();
  if (saved.error && quoted && /reply_to_external_id|reply_preview|reactions/i.test(saved.error.message)) {
    const withoutReply = { ...insertRow };
    delete withoutReply.reply_to_external_id;
    delete withoutReply.reply_preview;
    saved = await table("chatbot_messages").insert(withoutReply).select("id").maybeSingle();
  }
  let inserted = !saved.error;
  if (saved.error && duplicate(saved.error)) {
    const patch: Record<string, unknown> = { text: storedText };
    if (content.mediaKind) {
      patch.media_kind = content.mediaKind;
      patch.media_mime = content.mediaMime;
    }
    if (quoted) {
      patch.reply_to_external_id = quoted.stanzaId;
      patch.reply_preview = quoted.preview.slice(0, 280);
    }
    await table("chatbot_messages").update(patch).eq("conversation_id", conversationId).eq("external_id", externalId);
  } else if (saved.error && content.mediaKind && /media_kind|media_mime/i.test(saved.error.message)) {
    const retry = await table("chatbot_messages")
      .insert({
        ...messageRow,
        text:
          storedText ||
          (content.mediaKind === "video"
            ? "[vídeo]"
            : content.mediaKind === "audio"
              ? "[áudio]"
              : content.mediaKind === "document"
                ? "[documento]"
                : "[imagem]"),
      })
      .select("id")
      .maybeSingle();
    if (retry.error && !duplicate(retry.error)) return;
    inserted = !retry.error;
  } else if (saved.error) {
    return;
  }
  if (content.mediaKind && externalId) {
    let messageId = cell(saved.data, "id");
    if (!messageId) {
      const existingMedia = await table("chatbot_messages")
        .select("id")
        .eq("conversation_id", conversationId)
        .eq("external_id", externalId)
        .maybeSingle();
      messageId = cell(existingMedia.data, "id");
    }
    const instanceName = cell(connection, "instance_name");
    const hasInlineBytes = Boolean(evolutionMediaFile(record, content.mediaKind).kind || evolutionMediaFile(record["message"], content.mediaKind).kind);
    if (!hasInlineBytes && source === "webhook") {
      // Re-apply webhook with base64:true when Evolution delivered media metadata without bytes.
      void ensureWebhook(instanceName, true);
    }
    const warm = warmIncomingMedia(instanceName, externalId, content.mediaKind, record, inserted && messageId
      ? {
          organizationId,
          contactId,
          messageId,
          remoteJid: whatsappRemoteJid(phone),
          fromMe: false,
        }
      : undefined);
    // Persist ASAP so the inbox does not sit on "Carregando" waiting for a late getBase64.
    await Promise.race([warm, new Promise<void>((resolve) => setTimeout(resolve, 8_000))]);
  }
  const action = inboundBotAction({ inserted, source });
  console.log(JSON.stringify({ source: "nex.chatbot", ingest: source, instance: cell(connection, "instance_name"), externalId, conversationId, direction: "in", action }));
  if (action === "store") return;
  if (action === "retry") {
    await retryUnansweredBot(connection, organizationId, conversationId, contactId, text);
    return;
  }
  const scored = content.mediaKind ? false : await acceptRatingReply(organizationId, conversationId, contactId, text);
  if (scored) {
    await table("chatbot_conversations").update({ updated_at: new Date().toISOString() }).eq("id", conversationId);
    await thankForRating(connection, organizationId, conversationId, contactId);
    return;
  }
  if (botsDisabled) {
    await table("chatbot_conversations").update({ bot_paused: true }).eq("id", conversationId).eq("organization_id", organizationId);
  }
  await returnClosedToQueue(organizationId, conversationId);
  if (!botsDisabled) await restartExpiredBotAttendance(organizationId, conversationId);
  await table("chatbot_conversations").update({ updated_at: new Date().toISOString() }).eq("id", conversationId);
  if (!botsDisabled) await resumeDueFlows(organizationId, conversationId);
  const ready = await promoteOpenConnection(connection);
  const flowReplied = botsDisabled ? false : await runIncomingFlow(ready, organizationId, conversationId, contactId, text);
  if (!botsDisabled && !flowReplied) await noticeOfflineWaiting(ready, organizationId, conversationId, contactId);
}

async function conversationHasOutbound(conversationId: string) {
  const outbound = await table("chatbot_messages").select("id").eq("conversation_id", conversationId).eq("direction", "out").limit(1).maybeSingle();
  return Boolean(outbound.data);
}

async function promoteOpenConnection(connection: Record<string, unknown>) {
  if (cell(connection, "status") === "connected") return connection;
  const instanceName = cell(connection, "instance_name");
  if (!instanceName) return connection;
  let state = "";
  try {
    state = readState(await evo(`/instance/connectionState/${encodeURIComponent(instanceName)}`, "GET"));
  } catch {
    return connection;
  }
  if (evolutionConnectionStatus(state) !== "connected") return connection;
  await table("chatbot_connections")
    .update({ status: "connected", last_error: "", updated_at: new Date().toISOString() })
    .eq("id", cell(connection, "id"));
  await ensureWebhook(instanceName);
  return { ...connection, status: "connected" };
}

async function retryUnansweredBot(connection: Record<string, unknown>, organizationId: string, conversationId: string, contactId: string, text: string) {
  await queueByKey(`flow:${conversationId}`, async () => {
    if (await conversationHasOutbound(conversationId)) return;
    if (await contactBotsDisabled(organizationId, contactId)) return;
    const ready = await promoteOpenConnection(connection);
    await executeConversationFlowOnce(ready, organizationId, conversationId, contactId, text);
  });
}

async function thankForRating(connection: Record<string, unknown>, organizationId: string, conversationId: string, contactId: string) {
  try {
    if (cell(connection, "status") !== "connected") return;
    const contact = await table("chatbot_contacts").select("phone").eq("id", contactId).eq("organization_id", organizationId).maybeSingle();
    const phone = cell(contact.data, "phone");
    if (!phone) return;
    const text = ratingThanksText;
    await showBotPresence(cell(connection, "instance_name"), phone, text);
    const sent = await evo(`/message/sendText/${encodeURIComponent(cell(connection, "instance_name"))}`, "POST", { number: phone, text });
    await table("chatbot_messages")
      .insert({
        organization_id: organizationId,
        conversation_id: conversationId,
        text,
        direction: "out",
        status: "sent",
        external_id: readMessageId(sent) || null,
      })
      .select("id")
      .maybeSingle();
  } catch {
    return;
  }
}

async function restartExpiredBotAttendance(organizationId: string, conversationId: string) {
  const current = await table("chatbot_conversations").select("status, updated_at, assignee_id, bot_paused").eq("id", conversationId).eq("organization_id", organizationId).maybeSingle();
  if (current.error || !current.data || cell(current.data, "assignee_id")) return;
  const status = cell(current.data, "status");
  if (status === "closed" || (current.data["bot_paused"] === true && status === "queue")) return;
  const settings = await table("organizations").select("chatbot_reactivation_minutes").eq("id", organizationId).maybeSingle();
  const minutes = settings.error ? 15 : reactivationMinutes(settings.data?.["chatbot_reactivation_minutes"]);
  if (!attendanceExpired(cell(current.data, "updated_at"), minutes, Date.now())) return;
  await forgetFlowRun(organizationId, conversationId);
  await table("chatbot_conversations").update({ bot_paused: false }).eq("id", conversationId).eq("organization_id", organizationId);
}

async function returnClosedToQueue(organizationId: string, conversationId: string) {
  const current = await table("chatbot_conversations").select("status, closed_at, contact_id").eq("id", conversationId).eq("organization_id", organizationId).maybeSingle();
  if (current.error && !/closed_at/i.test(current.error.message)) return;
  if (!current.error && cell(current.data, "status") !== "closed") return;
  const settings = await table("organizations").select("chatbot_reactivation_minutes").eq("id", organizationId).maybeSingle();
  const minutes = settings.error ? 15 : reactivationMinutes(settings.data?.["chatbot_reactivation_minutes"]);
  const reopen = !current.error && reactivatesClosedConversation(cell(current.data, "closed_at"), minutes, Date.now());
  const botsDisabled = await contactBotsDisabled(organizationId, cell(current.data, "contact_id"));
  const resumeBot = !keepAttendanceBotsPaused(botsDisabled, reopen);
  const stamped = new Date().toISOString();
  const patch: Record<string, unknown> = {
    status: "queue",
    queued_at: stamped,
    bot_paused: !resumeBot,
    closed_at: null,
    offline_notified_at: null,
  };
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const updated = await (table("chatbot_conversations").update(patch).eq("id", conversationId).eq("status", "closed").select("id").maybeSingle());
    if (!updated.error) {
      if (resumeBot) await forgetFlowRun(organizationId, conversationId);
      return;
    }
    const missing = updated.error.message.match(/queued_at|bot_paused|closed_at|offline_notified_at/i);
    if (!missing) return;
    const key = missing[0].toLowerCase();
    if (!(key in patch)) return;
    delete patch[key];
  }
}

async function noticeOfflineWaiting(connection: Record<string, unknown>, organizationId: string, conversationId: string, contactId: string) {
  try {
    const current = await table("chatbot_conversations").select("status, assignee_id, offline_notified_at").eq("id", conversationId).eq("organization_id", organizationId).maybeSingle();
    if (current.error || cell(current.data, "status") !== "queue" || cell(current.data, "assignee_id") || cell(current.data, "offline_notified_at")) return;
    const settings = await table("organizations").select("chatbot_offline_message_enabled, chatbot_offline_message").eq("id", organizationId).maybeSingle();
    if (settings.error || settings.data?.["chatbot_offline_message_enabled"] !== true) return;
    const text = offlineNoticeText(settings.data?.["chatbot_offline_message"]) || defaultOfflineNotice;
    if (!(await teamMembersOffline(organizationId))) return;
    if (cell(connection, "status") !== "connected") return;
    const contact = await table("chatbot_contacts").select("phone").eq("id", contactId).eq("organization_id", organizationId).maybeSingle();
    const phone = cell(contact.data, "phone");
    if (!phone) return;
    await showBotPresence(cell(connection, "instance_name"), phone, text);
    const sent = await evo(`/message/sendText/${encodeURIComponent(cell(connection, "instance_name"))}`, "POST", { number: phone, text });
    await table("chatbot_messages")
      .insert({
        organization_id: organizationId,
        conversation_id: conversationId,
        text,
        direction: "out",
        status: "sent",
        external_id: readMessageId(sent) || null,
      })
      .select("id")
      .maybeSingle();
    await table("chatbot_conversations")
      .update({ offline_notified_at: new Date().toISOString() })
      .eq("id", conversationId)
      .eq("organization_id", organizationId)
      .select("id")
      .maybeSingle();
  } catch {
    return;
  }
}

async function ownedConnection(organizationId: string, connectionId: string, phone = "") {
  const current = connectionId
    ? await table("chatbot_connections").select("*").eq("id", connectionId).eq("organization_id", organizationId).maybeSingle()
    : { data: null, error: null };
  if (current.error) fail(schemaMessage(current.error.message));
  if (current.data) return current.data;
  const wanted = attendancePhone(phone);
  if (wanted) {
    const saved = await rows(table("chatbot_connections").select("*").eq("organization_id", organizationId));
    const found = saved.find((row) => sameWhatsappAccount(cell(row, "phone"), wanted));
    if (found) return found;
  }
  fail("Essa conexão não pertence à sua empresa.");
}

async function rows(query: Query) {
  const result = await (query as unknown as Promise<{ data: Record<string, unknown>[] | null; error: DbError | null }>);
  if (result.error) fail(schemaMessage(result.error.message));
  return result.data ?? [];
}

async function rowsOrMissing(query: Query) {
  const result = await (query as unknown as Promise<{ data: Record<string, unknown>[] | null; error: DbError | null }>);
  if (result.error) {
    if (/schema cache|does not exist|PGRST205/i.test(result.error.message)) return { rows: [] as Record<string, unknown>[], missing: true };
    fail(schemaMessage(result.error.message));
  }
  return { rows: result.data ?? [], missing: false };
}

async function done(query: Query) {
  const result = await (query as unknown as Promise<{ error: DbError | null }>);
  if (result.error) fail(schemaMessage(result.error.message));
}

async function savedMessageIds(organizationId: string) {
  const result = await (table("chatbot_contact_files").select("message_id").eq("organization_id", organizationId) as unknown as Promise<{
    data: Record<string, unknown>[] | null;
    error: DbError | null;
  }>);
  if (result.error) {
    if (/chatbot_contact_files|schema cache|does not exist|PGRST/i.test(result.error.message)) return new Set<string>();
    fail(schemaMessage(result.error.message));
  }
  return new Set((result.data ?? []).map((row) => cell(row, "message_id")).filter(Boolean));
}

async function ownedChatMessage(userId: string, messageId: string) {
  const { organizationId, admin } = await membership(userId, "inbox");
  const message = await table("chatbot_messages").select("*").eq("id", messageId).eq("organization_id", organizationId).maybeSingle();
  if (message.error) fail(schemaMessage(message.error.message));
  if (!message.data) fail("Essa mensagem não pertence à sua empresa.");
  const conversation = await table("chatbot_conversations")
    .select("*")
    .eq("id", cell(message.data, "conversation_id"))
    .eq("organization_id", organizationId)
    .maybeSingle();
  if (conversation.error) fail(schemaMessage(conversation.error.message));
  if (!conversation.data) fail("Essa conversa não pertence à sua empresa.");
  const connection = await ownedConnection(organizationId, cell(conversation.data, "connection_id"));
  await assertConnectionAccess(userId, organizationId, admin, cell(connection, "id"));
  if (!admin) {
    const assignee = cell(conversation.data, "assignee_id");
    if (assignee && assignee !== userId) fail("Essa conversa está com outro atendente.");
  }
  return { organizationId, message: message.data, conversation: conversation.data, connection };
}

async function fetchEvolutionMedia(
  instanceName: string,
  externalId: string,
  kind: "image" | "video" | "audio" | "document",
  options?: { raw?: unknown; remoteJid?: string; fromMe?: boolean },
) {
  if (!instanceName || !externalId) return null;
  const cacheKey = mediaCacheKey(instanceName, externalId, kind);
  const cached = mediaFileCache.get(cacheKey);
  if (cached && Date.now() - cached.at < 30 * 60 * 1000) return cached;
  const pending = mediaFileInflight.get(cacheKey);
  if (pending) return pending;

  const work = (async () => {
    const raw = options?.raw ?? rememberedMediaRaw(instanceName, externalId);
    if (raw) rememberMediaRaw(instanceName, externalId, raw);
    const delays = [0, 1200, 2800];
    for (let attempt = 0; attempt < delays.length; attempt += 1) {
      if (delays[attempt]) await new Promise((resolve) => setTimeout(resolve, delays[attempt]));
      try {
        const messagePayload = evolutionMediaFetchMessage({
          externalId,
          remoteJid: options?.remoteJid,
          fromMe: options?.fromMe,
          raw,
        });
        const payload = await evo(
          `/chat/getBase64FromMediaMessage/${encodeURIComponent(instanceName)}`,
          "POST",
          { message: messagePayload, convertToMp4: false },
          kind === "audio" ? 35000 : 25000,
        );
        let file = evolutionMediaFile(payload, kind === "image" ? "" : kind);
        if (kind === "video" && file.kind === "video" && file.mime && file.mime !== "video/mp4" && file.mime !== "video/webm") {
          const converted = await evo(
            `/chat/getBase64FromMediaMessage/${encodeURIComponent(instanceName)}`,
            "POST",
            { message: messagePayload, convertToMp4: true },
            45000,
          );
          const next = evolutionMediaFile(converted, "video");
          if (next.kind) file = next;
        }
        if (!file.kind) continue;
        const stored = { at: Date.now(), mime: file.mime, base64: file.base64, kind: file.kind };
        mediaFileCache.set(cacheKey, stored);
        return stored;
      } catch {
        // Evolution often needs a short delay before media bytes are downloadable.
      }
    }
    return null;
  })();

  mediaFileInflight.set(cacheKey, work);
  try {
    return await work;
  } finally {
    mediaFileInflight.delete(cacheKey);
  }
}

function mediaStorageExtension(file: { mime: string; kind: "image" | "video" | "audio" | "document" }) {
  if (file.kind === "document") return "pdf";
  if (file.mime.includes("png")) return "png";
  if (file.mime.includes("webp")) return "webp";
  if (file.mime.includes("gif")) return "gif";
  if (file.kind === "video") return "mp4";
  if (file.kind === "audio") return file.mime.includes("mpeg") ? "mp3" : "ogg";
  return "jpg";
}

async function loadPersistedMessageMedia(organizationId: string, messageId: string) {
  if (!organizationId || !messageId) return null;
  const existing = await table("chatbot_contact_files")
    .select("storage_path, mime_type, name")
    .eq("organization_id", organizationId)
    .eq("message_id", messageId)
    .maybeSingle();
  if (existing.error || !existing.data) return null;
  const path = cell(existing.data, "storage_path");
  if (!path) return null;
  const downloaded = await supabaseAdmin.storage.from(mediaBucket).download(path);
  if (downloaded.error || !downloaded.data) return null;
  const bytes = Buffer.from(await downloaded.data.arrayBuffer());
  if (!bytes.length || bytes.length > 40 * 1024 * 1024) return null;
  const mime =
    cell(existing.data, "mime_type").split(";")[0]?.trim().toLowerCase() ||
    (path.endsWith(".pdf")
      ? "application/pdf"
      : path.endsWith(".mp4")
        ? "video/mp4"
        : path.endsWith(".ogg") || path.endsWith(".mp3")
          ? path.endsWith(".mp3")
            ? "audio/mpeg"
            : "audio/ogg"
          : "image/jpeg");
  const kind = storedMediaKind(
    mime.startsWith("video/") ? "video" : mime.startsWith("audio/") ? "audio" : mime === "application/pdf" ? "document" : "image",
    "",
  );
  if (!kind) return null;
  return { mime, base64: bytes.toString("base64"), kind };
}

async function persistMessageMedia(
  organizationId: string,
  contactId: string,
  messageId: string,
  file: { mime: string; base64: string; kind: "image" | "video" | "audio" | "document" },
  options?: { includeAudio?: boolean },
) {
  if (!organizationId || !contactId || !messageId || !file.base64 || !file.kind) return;
  // Áudio toca no inbox via Evolution/cache; não polui "mídias salvas" do contato automaticamente.
  if (file.kind === "audio" && !options?.includeAudio) return;
  const existing = await table("chatbot_contact_files").select("id").eq("organization_id", organizationId).eq("message_id", messageId).maybeSingle();
  if (!existing.error && existing.data) return;
  await ensureMediaBucket();
  const extension = mediaStorageExtension(file);
  const id = crypto.randomUUID();
  const storagePath = `${organizationId}/${contactId}/${id}.${extension}`;
  const contentType =
    file.mime.split(";")[0]?.trim().toLowerCase() ||
    (file.kind === "document" ? "application/pdf" : file.kind === "audio" ? "audio/ogg" : file.kind === "video" ? "video/mp4" : "image/jpeg");
  const uploaded = await supabaseAdmin.storage.from(mediaBucket).upload(storagePath, Buffer.from(file.base64, "base64"), {
    contentType,
    upsert: false,
  });
  if (uploaded.error) return;
  const inserted = await table("chatbot_contact_files")
    .insert({
      id,
      organization_id: organizationId,
      contact_id: contactId,
      message_id: messageId,
      name: file.kind === "document" ? "arquivo.pdf" : file.kind === "video" ? `video.${extension}` : file.kind === "audio" ? `audio.${extension}` : `imagem.${extension}`,
      mime_type: contentType,
      storage_path: storagePath,
    })
    .select("id")
    .maybeSingle();
  if (inserted.error) {
    await supabaseAdmin.storage.from(mediaBucket).remove([storagePath]).catch(() => null);
  }
}

function mediaPlaceholder(text: string) {
  return text === "[imagem]" || text === "[vídeo]" || text === "[áudio]" || text === "[documento]";
}

function storedMediaKind(value: string, text: string): "image" | "video" | "audio" | "document" | "" {
  if (value === "video" || text === "[vídeo]") return "video";
  if (value === "audio" || text === "[áudio]") return "audio";
  if (value === "document" || text === "[documento]") return "document";
  if (value === "image" || text === "[imagem]") return "image";
  return "";
}

export async function chatbotMessageMedia(userId: string, messageId: string) {
  const owned = await ownedChatMessage(userId, messageId);
  const text = cell(owned.message, "text");
  const hinted = storedMediaKind(cell(owned.message, "media_kind"), text);
  if (!hinted && !mediaPlaceholder(text)) fail("Essa mensagem não tem mídia.");
  const contactId = cell(owned.conversation, "contact_id");
  let file: { mime: string; base64: string; kind: "image" | "video" | "audio" | "document" } | null = null;
  try {
    file = await loadPersistedMessageMedia(owned.organizationId, messageId);
  } catch {
    file = null;
  }
  const instanceName = cell(owned.connection, "instance_name");
  const externalId = cell(owned.message, "external_id");
  if (file && externalId) {
    rememberMediaFile(instanceName, externalId, file);
  }
  if (!file) {
    const contact = await table("chatbot_contacts")
      .select("phone")
      .eq("id", contactId)
      .eq("organization_id", owned.organizationId)
      .maybeSingle();
    const phone = cell(contact.data, "phone");
    const remoteJid = phone ? whatsappRemoteJid(phone) : "";
    const fromMe = cell(owned.message, "direction") === "out";
    try {
      file = await fetchEvolutionMedia(instanceName, externalId, hinted || "image", {
        raw: rememberedMediaRaw(instanceName, externalId),
        remoteJid: remoteJid || undefined,
        fromMe,
      });
    } catch {
      file = null;
    }
    // Ler uma mensagem não deve recriar uma mídia removida da ficha.
  }
  if (!file) {
    // Keep the client retrying instead of a hard fail while Evolution finishes downloading bytes.
    if (hinted || mediaPlaceholder(text)) return { kind: "" as const, mime: "", base64: "" };
    fail("Não foi possível abrir essa mídia.");
  }
  return { kind: file.kind, mime: file.mime, base64: file.base64 };
}

async function ensureMediaBucket() {
  const options = { public: false, fileSizeLimit: 40 * 1024 * 1024, allowedMimeTypes: mediaMimeTypes };
  const existing = await supabaseAdmin.storage.getBucket(mediaBucket);
  if (!existing.error && existing.data) {
    await supabaseAdmin.storage.updateBucket(mediaBucket, options).catch(() => undefined);
    return;
  }
  const created = await supabaseAdmin.storage.createBucket(mediaBucket, options);
  if (created.error && !/already exists|duplicate/i.test(created.error.message)) fail("Não foi possível guardar a mídia.");
}

export async function saveChatbotContactMedia(userId: string, messageId: string) {
  const owned = await ownedChatMessage(userId, messageId);
  const contactId = cell(owned.conversation, "contact_id");
  const existing = await table("chatbot_contact_files").select("id").eq("organization_id", owned.organizationId).eq("message_id", messageId).maybeSingle();
  if (existing.error) fail(schemaMessage(existing.error.message));
  if (existing.data) return { saved: true as const };
  const text = cell(owned.message, "text");
  const kind = storedMediaKind(cell(owned.message, "media_kind"), text);
  const contact = await table("chatbot_contacts")
    .select("phone")
    .eq("id", contactId)
    .eq("organization_id", owned.organizationId)
    .maybeSingle();
  const phone = cell(contact.data, "phone");
  const file = await fetchEvolutionMedia(
    cell(owned.connection, "instance_name"),
    cell(owned.message, "external_id"),
    kind || "image",
    {
      remoteJid: phone ? whatsappRemoteJid(phone) : undefined,
      fromMe: cell(owned.message, "direction") === "out",
    },
  );
  if (!file) fail("Não foi possível salvar essa mídia.");
  await persistMessageMedia(owned.organizationId, contactId, messageId, file, { includeAudio: true });
  const savedRow = await table("chatbot_contact_files").select("id").eq("organization_id", owned.organizationId).eq("message_id", messageId).maybeSingle();
  if (savedRow.error || !savedRow.data) fail("Não foi possível salvar a mídia no contato.");
  return { saved: true as const };
}

function readState(payload: unknown) {
  if (!payload || typeof payload !== "object") return "";
  const record = payload as Record<string, unknown>;
  const instance = record["instance"];
  if (instance && typeof instance === "object") {
    const state = (instance as Record<string, unknown>)["state"];
    if (typeof state === "string") return state;
  }
  const state = record["state"];
  if (typeof state === "string") return state;
  const status = record["status"];
  if (typeof status === "string") return status;
  return "";
}

function readMessageId(payload: unknown) {
  if (!payload || typeof payload !== "object") return "";
  const key = (payload as Record<string, unknown>)["key"];
  if (!key || typeof key !== "object") return "";
  const id = (key as Record<string, unknown>)["id"];
  return typeof id === "string" ? id : "";
}

async function teamConnectionIds(userId: string, organizationId: string) {
  const [members, loaded] = await Promise.all([
    rows(table("chatbot_team_members").select("team_id, user_id").eq("organization_id", organizationId)),
    teamChannelRows(organizationId),
  ]);
  const mine = new Set(members.filter((row) => cell(row, "user_id") === userId).map((row) => cell(row, "team_id")));
  return new Set(
    loaded.teams
      .filter((row) => mine.has(cell(row, "id")))
      .flatMap((row) => channelsOfTeam(cell(row, "id"), cell(row, "connection_id"), loaded.links)),
  );
}

/** null = todos os canais; Set = só esses (ver inbox e responder pelo mesmo canal). */
async function connectionScope(userId: string, organizationId: string, admin: boolean) {
  const teamChannels = await teamConnectionIds(userId, organizationId);
  if (attendantChannelScope({ admin, teamConnectionIds: [...teamChannels] }) === "all") return null;
  return teamChannels;
}

async function assertConnectionAccess(userId: string, organizationId: string, admin: boolean, connectionId: string, message = "Essa conversa não pertence a uma equipe sua.") {
  const allowed = await connectionScope(userId, organizationId, admin);
  if (allowed && !allowed.has(connectionId)) fail(message);
}

async function ownedTeams(organizationId: string, teamIds: string[]) {
  const teams = await rows(table("chatbot_teams").select("id").eq("organization_id", organizationId));
  const known = new Set(teams.map((row) => cell(row, "id")));
  if (!teamIds.length || teamIds.some((id) => !known.has(id))) fail("Selecione uma equipe desta empresa.");
}

export async function chatbotTeamSnapshot(userId: string) {
  const { organizationId } = await membership(userId, "team");
  const [teams, members, channels, profiles, links] = await Promise.all([
    rows(table("chatbot_teams").select("*").eq("organization_id", organizationId).order("created_at", { ascending: true })),
    rows(table("chatbot_team_members").select("team_id, user_id").eq("organization_id", organizationId)),
    rows(table("chatbot_connections").select("id, display_name, phone").eq("organization_id", organizationId).order("created_at", { ascending: true })),
    supabaseAdmin.from("profiles").select("id, full_name, email").eq("organization_id", organizationId).order("full_name", { ascending: true }),
    rowsOrMissing(table("chatbot_team_channels").select("team_id, connection_id").eq("organization_id", organizationId)),
  ]);
  if (profiles.error) fail(schemaMessage(profiles.error.message));
  const profileIds = (profiles.data ?? []).map((row) => row.id);
  const roles = profileIds.length
    ? await supabaseAdmin.from("user_roles").select("user_id, role").in("user_id", profileIds)
    : { data: [], error: null };
  if (roles.error) fail(schemaMessage(roles.error.message));
  const attendants = new Set((roles.data ?? []).filter((row) => row.role === "client_user").map((row) => row.user_id));
  const owners = new Set((roles.data ?? []).filter((row) => row.role === "master" || row.role === "client_admin").map((row) => row.user_id));
  const memberIds = new Set(members.map((member) => cell(member, "user_id")));
  const listedOwners = new Set([...owners].filter((id) => memberIds.has(id)));
  const attendantIds = [...new Set([...attendants, ...listedOwners])];
  const permissionRows = attendantIds.length
    ? await supabaseAdmin.from("user_permissions").select("user_id, chatbot_menus").in("user_id", attendantIds)
    : { data: [], error: null };
  if (permissionRows.error && !/chatbot_menus/i.test(permissionRows.error.message)) fail(schemaMessage(permissionRows.error.message));
  const menuByUser = new Map((permissionRows.error ? [] : permissionRows.data ?? []).map((row) => [row.user_id, row.chatbot_menus]));
  const channelName = new Map(channels.map((row) => [cell(row, "id"), { name: cell(row, "display_name"), phone: cell(row, "phone") }]));
  const account = (profiles.data ?? []).find((row) => row.id === userId);
  return {
    account: { id: userId, name: account?.full_name?.trim() ?? "", email: account?.email ?? "" },
    canAddMyself: owners.has(userId) && !listedOwners.has(userId),
    channels: channels.map((row) => ({ id: cell(row, "id"), name: cell(row, "display_name"), phone: cell(row, "phone") })),
    teams: teams.map((row) => {
      const connectionIds = channelsOfTeam(cell(row, "id"), cell(row, "connection_id"), links);
      const named = connectionIds.map((id) => channelName.get(id)).filter((channel): channel is { name: string; phone: string } => Boolean(channel));
      return {
        id: cell(row, "id"),
        name: cell(row, "name"),
        connectionId: connectionIds[0] ?? "",
        connectionIds,
        channelName: named.map((channel) => channel.name).join(", "),
        channelPhone: named.length === 1 ? named[0]?.phone ?? "" : "",
      };
    }),
    attendants: (profiles.data ?? [])
      .filter((row) => attendants.has(row.id) || listedOwners.has(row.id))
      .map((row) => ({
        id: row.id,
        name: row.full_name,
        email: row.email,
        self: listedOwners.has(row.id),
        teamIds: members.filter((member) => cell(member, "user_id") === row.id).map((member) => cell(member, "team_id")),
        menus: chatbotMenusFromStorage(menuByUser.get(row.id) ?? null),
      })),
  };
}

export async function createChatbotTeam(userId: string, name: string, connectionId: string) {
  const clean = name.trim();
  if (clean.length < 2) fail("Informe o nome da equipe.");
  if (clean.length > 40) fail("O nome da equipe pode ter no máximo 40 caracteres.");
  const { organizationId, admin } = await membership(userId, "team");
  if (!admin) fail("Somente o administrador da empresa pode criar uma equipe.");
  await ownedConnection(organizationId, connectionId);
  const inserted = await table("chatbot_teams")
    .insert({ organization_id: organizationId, name: clean, connection_id: connectionId })
    .select("id")
    .maybeSingle();
  if (inserted.error) {
    if (duplicate(inserted.error)) fail("Já existe uma equipe com esse nome.");
    fail(schemaMessage(inserted.error.message));
  }
  if (inserted.data) await rememberTeamChannel(organizationId, cell(inserted.data, "id"), connectionId);
}

export async function deleteChatbotTeam(userId: string, teamId: string) {
  const { organizationId, admin } = await membership(userId, "team");
  if (!admin) fail("Somente o administrador da empresa pode excluir uma equipe.");
  const current = await table("chatbot_teams").select("id").eq("id", teamId).eq("organization_id", organizationId).maybeSingle();
  if (current.error) fail(schemaMessage(current.error.message));
  if (!current.data) fail("Essa equipe não pertence à sua empresa.");
  await done(table("chatbot_teams").delete().eq("id", teamId).eq("organization_id", organizationId));
}

export async function updateChatbotTeam(userId: string, teamId: string, name: string, connectionId: string) {
  const clean = name.trim();
  if (clean.length < 2) fail("Informe o nome da equipe.");
  if (clean.length > 40) fail("O nome da equipe pode ter no máximo 40 caracteres.");
  const { organizationId, admin } = await membership(userId, "team");
  if (!admin) fail("Somente o administrador da empresa pode editar uma equipe.");
  await ownedConnection(organizationId, connectionId);
  const current = await table("chatbot_teams").select("id").eq("id", teamId).eq("organization_id", organizationId).maybeSingle();
  if (current.error) fail(schemaMessage(current.error.message));
  if (!current.data) fail("Essa equipe não pertence à sua empresa.");
  const updated = await table("chatbot_teams")
    .update({ name: clean, connection_id: connectionId })
    .eq("id", teamId)
    .eq("organization_id", organizationId)
    .select("id")
    .maybeSingle();
  if (updated.error) {
    if (duplicate(updated.error)) fail("Já existe uma equipe com esse nome.");
    fail(schemaMessage(updated.error.message));
  }
  await rememberTeamChannel(organizationId, teamId, connectionId);
}

export async function resendAttendantInvite(userId: string, email: string, name: string) {
  const { organizationId, admin } = await membership(userId, "team");
  if (!admin) fail("Somente o administrador da empresa pode reenviar o convite.");
  const address = email.trim().toLowerCase();
  const profile = await supabaseAdmin.from("profiles").select("id, email, full_name").eq("email", address).eq("organization_id", organizationId).maybeSingle();
  if (profile.error) fail(schemaMessage(profile.error.message));
  if (!profile.data) fail("Esse atendente não pertence à sua empresa.");
  await ownedAttendant(organizationId, profile.data.id);
  const { sendInviteEmail } = await import("@/server/mail.server");
  await sendInviteEmail(profile.data.email, name.trim() || profile.data.full_name);
}

export async function addMyselfAsChatbotAttendant(userId: string, teamIds: string[], menusInput: unknown) {
  const menus = attendantMenus(menusInput);
  const uniqueTeams = [...new Set(teamIds.map((id) => id.trim()).filter(Boolean))];
  if (!uniqueTeams.length) fail("Selecione ao menos uma equipe.");
  const { organizationId, admin } = await membership(userId, "team");
  if (!admin) fail("Somente o administrador da empresa pode se adicionar como atendente.");
  const profile = await supabaseAdmin.from("profiles").select("id, full_name, email").eq("id", userId).eq("organization_id", organizationId).maybeSingle();
  if (profile.error) fail(schemaMessage(profile.error.message));
  if (!profile.data) fail("Sua conta não pertence a esta empresa.");
  if ((profile.data.full_name ?? "").trim().length < 2) fail("Informe o nome completo em Dados da conta antes de se adicionar.");
  await ownedTeams(organizationId, uniqueTeams);
  await setMemberTeams(organizationId, userId, uniqueTeams, true);
  await saveAttendantMenus(userId, menus);
}

export async function inviteChatbotAttendant(userId: string, name: string, email: string, teamIds: string[], menusInput: unknown) {
  const menus = attendantMenus(menusInput);
  const uniqueTeams = [...new Set(teamIds.map((id) => id.trim()).filter(Boolean))];
  const { organizationId, admin } = await membership(userId, "team");
  if (!admin) fail("Somente o administrador da empresa pode convidar um atendente.");
  await ownedTeams(organizationId, uniqueTeams);
  const attendant = await createOrganizationAttendant(userId, name, email);
  await setMemberTeams(organizationId, attendant.id, uniqueTeams, false);
  await saveAttendantMenus(attendant.id, menus);
  return { created: attendant.created, emailSent: attendant.emailSent, mailError: attendant.mailError };
}

export async function setChatbotAttendantTeams(userId: string, attendantId: string, teamIds: string[]) {
  const uniqueTeams = [...new Set(teamIds.map((id) => id.trim()).filter(Boolean))];
  const { organizationId, admin } = await membership(userId, "team");
  if (!admin) fail("Somente o administrador da empresa pode alterar as equipes.");
  await ownedTeams(organizationId, uniqueTeams);
  await ownedAttendant(organizationId, attendantId);
  await setMemberTeams(organizationId, attendantId, uniqueTeams, true);
}

export async function updateChatbotAttendant(userId: string, attendantId: string, name: string, email: string, teamIds: string[], menusInput: unknown) {
  const uniqueTeams = [...new Set(teamIds.map((id) => id.trim()).filter(Boolean))];
  const clean = name.trim();
  const address = email.trim().toLowerCase();
  if (clean.length < 2) fail("Informe o nome.");
  if (!address.includes("@")) fail("Informe um e-mail válido.");
  const menus = attendantMenus(menusInput);
  const { organizationId, admin } = await membership(userId, "team");
  if (!admin) fail("Somente o administrador da empresa pode editar um atendente.");
  await ownedTeams(organizationId, uniqueTeams);
  if (attendantId === userId) {
    await setMemberTeams(organizationId, userId, uniqueTeams, true);
    await saveAttendantMenus(userId, menus);
    return;
  }
  const attendant = await ownedAttendant(organizationId, attendantId);
  const taken = await supabaseAdmin.from("profiles").select("id").eq("email", address).maybeSingle();
  if (taken.error) fail(schemaMessage(taken.error.message));
  if (taken.data && taken.data.id !== attendantId) fail("Já existe um acesso com este e-mail.");
  const { error: authError } = await supabaseAdmin.auth.admin.updateUserById(attendantId, { email: address, email_confirm: true });
  if (authError) fail(/already|registered|exists/i.test(authError.message) ? "Já existe um acesso com este e-mail." : "Não foi possível atualizar o acesso.");
  const { error } = await supabaseAdmin.from("profiles").update({ full_name: clean, email: address }).eq("id", attendantId).eq("organization_id", organizationId);
  if (error) fail(schemaMessage(error.message));
  await setMemberTeams(organizationId, attendant.id, uniqueTeams, true);
  await saveAttendantMenus(attendantId, menus);
}

export async function deleteChatbotAttendant(userId: string, attendantId: string) {
  const { organizationId, admin } = await membership(userId, "team");
  if (!admin) fail("Somente o administrador da empresa pode excluir um atendente.");
  const roles = await supabaseAdmin.from("user_roles").select("role").eq("user_id", attendantId);
  if (roles.error) fail(schemaMessage(roles.error.message));
  const owner = (roles.data ?? []).some((row) => row.role === "master" || row.role === "client_admin");
  if (owner) {
    if (attendantId !== userId) fail("O acesso do administrador não pode ser excluído.");
    await done(table("chatbot_conversations").update({ assignee_id: null }).eq("assignee_id", userId).eq("organization_id", organizationId));
    await done(table("chatbot_team_members").delete().eq("user_id", userId).eq("organization_id", organizationId));
    return;
  }
  if (attendantId === userId) fail("Você não pode excluir o próprio acesso.");
  await ownedAttendant(organizationId, attendantId);
  const { error: authError } = await supabaseAdmin.auth.admin.deleteUser(attendantId);
  if (authError) fail("Não foi possível excluir o acesso.");
  await done(table("chatbot_conversations").update({ assignee_id: null }).eq("assignee_id", attendantId).eq("organization_id", organizationId));
  await done(table("chatbot_team_members").delete().eq("user_id", attendantId).eq("organization_id", organizationId));
  await supabaseAdmin.from("user_permissions").delete().eq("user_id", attendantId);
  await supabaseAdmin.from("user_roles").delete().eq("user_id", attendantId);
  const { error: profileError } = await supabaseAdmin.from("profiles").delete().eq("id", attendantId).eq("organization_id", organizationId);
  if (profileError) fail(schemaMessage(profileError.message));
}

async function ownedAttendant(organizationId: string, attendantId: string) {
  const [profile, roles] = await Promise.all([
    supabaseAdmin.from("profiles").select("id").eq("id", attendantId).eq("organization_id", organizationId).maybeSingle(),
    supabaseAdmin.from("user_roles").select("role").eq("user_id", attendantId),
  ]);
  if (profile.error) fail(schemaMessage(profile.error.message));
  if (roles.error) fail(schemaMessage(roles.error.message));
  if (!profile.data) fail("Esse atendente não pertence à sua empresa.");
  const list = roles.data ?? [];
  if (list.some((row) => row.role === "master" || row.role === "client_admin") || !list.some((row) => row.role === "client_user")) {
    fail("Esse acesso não é de um atendente.");
  }
  return profile.data;
}

async function ownedContact(organizationId: string, contactId: string) {
  const contact = await table("chatbot_contacts").select("id, name, phone").eq("id", contactId).eq("organization_id", organizationId).maybeSingle();
  if (contact.error) fail(schemaMessage(contact.error.message));
  if (!contact.data) fail("Esse contato não pertence à sua empresa.");
  return contact.data;
}

async function contactBotsDisabled(organizationId: string, contactId: string) {
  if (!contactId) return false;
  const contact = await table("chatbot_contacts").select("bots_disabled").eq("id", contactId).eq("organization_id", organizationId).maybeSingle();
  if (contact.error) return false;
  return contact.data?.["bots_disabled"] === true;
}

function uniqueIds(ids: string[]) {
  return [...new Set(ids.map((id) => id.trim()).filter(Boolean))];
}

async function replaceContactLinks(
  linkTable: "chatbot_contact_tags" | "chatbot_contact_products",
  column: "tag_id" | "product_id",
  catalogTable: "chatbot_tags" | "chatbot_products",
  organizationId: string,
  contactId: string,
  ids: string[],
) {
  const catalog = await rows(table(catalogTable).select("id").eq("organization_id", organizationId));
  const known = new Set(catalog.map((row) => cell(row, "id")));
  const unique = uniqueIds(ids).filter((id) => known.has(id));
  await done(table(linkTable).delete().eq("contact_id", contactId).eq("organization_id", organizationId));
  for (const id of unique) {
    const inserted = await table(linkTable)
      .insert({ contact_id: contactId, [column]: id, organization_id: organizationId })
      .select("contact_id")
      .maybeSingle();
    if (inserted.error && !duplicate(inserted.error)) fail(schemaMessage(inserted.error.message));
  }
}

function negotiatedCentsOf(row: Record<string, unknown> | null | undefined) {
  const raw = row?.["negotiated_cents"];
  const amount = raw == null || raw === "" ? null : Number(raw);
  return amount != null && Number.isFinite(amount) ? Math.trunc(amount) : null;
}

async function contactCardRow(organizationId: string, contactId: string) {
  const wide = await table("chatbot_contacts")
    .select("id, name, phone, avatar_url, stage_name, negotiated_cents, client_owner_id, bot_note, document, rg")
    .eq("id", contactId)
    .eq("organization_id", organizationId)
    .maybeSingle();
  if (!wide.error) {
    if (!wide.data) fail("Esse contato não pertence à sua empresa.");
    return {
      id: cell(wide.data, "id"),
      name: cell(wide.data, "name"),
      phone: cell(wide.data, "phone"),
      avatarUrl: cell(wide.data, "avatar_url"),
      stageReady: true,
      stage: cell(wide.data, "stage_name"),
      dealReady: true,
      negotiated: negotiatedCentsOf(wide.data),
      clientOwnerId: cell(wide.data, "client_owner_id"),
      note: cell(wide.data, "bot_note"),
      document: cell(wide.data, "document"),
      rg: cell(wide.data, "rg"),
    };
  }
  if (!/avatar_url|stage_name|negotiated_cents|client_owner_id|bot_note|document|rg|schema cache|does not exist|PGRST205/i.test(wide.error.message)) {
    fail(schemaMessage(wide.error.message));
  }
  const contact = await ownedContact(organizationId, contactId);
  const [avatarRow, stageRow, dealRow, identity] = await Promise.all([
    table("chatbot_contacts").select("avatar_url").eq("id", contactId).eq("organization_id", organizationId).maybeSingle(),
    table("chatbot_contacts").select("stage_name").eq("id", contactId).eq("organization_id", organizationId).maybeSingle(),
    table("chatbot_contacts").select("negotiated_cents, client_owner_id, bot_note").eq("id", contactId).eq("organization_id", organizationId).maybeSingle(),
    contactIdentity(organizationId, contactId),
  ]);
  if (avatarRow.error && !/avatar_url|schema cache|does not exist|PGRST205/i.test(avatarRow.error.message)) fail(schemaMessage(avatarRow.error.message));
  let stageReady = true;
  let stage = "";
  if (stageRow.error) {
    if (/stage_name|schema cache|does not exist|PGRST205/i.test(stageRow.error.message)) stageReady = false;
    else fail(schemaMessage(stageRow.error.message));
  } else {
    stage = cell(stageRow.data, "stage_name");
  }
  let dealReady = true;
  let negotiated: number | null = null;
  let clientOwnerId = "";
  let note = "";
  if (dealRow.error && /bot_note/i.test(dealRow.error.message)) {
    const again = await table("chatbot_contacts").select("negotiated_cents, client_owner_id").eq("id", contactId).eq("organization_id", organizationId).maybeSingle();
    if (again.error) {
      if (/negotiated_cents|client_owner_id|schema cache|does not exist|PGRST205/i.test(again.error.message)) dealReady = false;
      else fail(schemaMessage(again.error.message));
    } else {
      negotiated = negotiatedCentsOf(again.data);
      clientOwnerId = cell(again.data, "client_owner_id");
    }
  } else if (dealRow.error) {
    if (/negotiated_cents|client_owner_id|schema cache|does not exist|PGRST205/i.test(dealRow.error.message)) dealReady = false;
    else fail(schemaMessage(dealRow.error.message));
  } else {
    negotiated = negotiatedCentsOf(dealRow.data);
    clientOwnerId = cell(dealRow.data, "client_owner_id");
    note = cell(dealRow.data, "bot_note");
  }
  return {
    id: cell(contact, "id"),
    name: cell(contact, "name"),
    phone: cell(contact, "phone"),
    avatarUrl: avatarRow.error ? "" : cell(avatarRow.data, "avatar_url"),
    stageReady,
    stage,
    dealReady,
    negotiated,
    clientOwnerId,
    note,
    document: identity.document,
    rg: identity.rg,
    showDocument: identity.showDocument,
    showRg: identity.showRg,
  };
}

async function organizationCard(organizationId: string) {
  const row = await table("organizations")
    .select("legal_name, chatbot_client_document, chatbot_client_rg")
    .eq("id", organizationId)
    .maybeSingle();
  if (!row.error) {
    return {
      contractingLink: keepsAccessWithoutPayment(cell(row.data, "legal_name")),
      showDocument: row.data?.["chatbot_client_document"] === true,
      showRg: row.data?.["chatbot_client_rg"] === true,
    };
  }
  if (!/chatbot_client_document|chatbot_client_rg|schema cache|does not exist|PGRST205/i.test(row.error.message)) fail(schemaMessage(row.error.message));
  const legal = await table("organizations").select("legal_name").eq("id", organizationId).maybeSingle();
  if (legal.error) fail(schemaMessage(legal.error.message));
  return { contractingLink: keepsAccessWithoutPayment(cell(legal.data, "legal_name")), showDocument: false, showRg: false };
}

async function latestContracting(organizationId: string, contactId: string) {
  const columns = "id, protocol, cnpj, legal_name, postal_code, street, address_number, address_complement, district, city, state, representative_name, representative_document, representative_email, witness_name, witness_document, witness_email";
  const loadIntake = (selected: string) =>
    table("contracting_intakes")
      .select(selected)
      .eq("contact_id", contactId)
      .eq("organization_id", organizationId)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
  let intake = await loadIntake(columns);
  if (intake.error && /representative_document/i.test(intake.error.message)) intake = await loadIntake(columns.replace(", representative_document", ""));
  if (intake.error) {
    if (/contracting_intakes|schema cache|does not exist|PGRST205/i.test(intake.error.message)) return null;
    fail(schemaMessage(intake.error.message));
  }
  if (!intake.data) return null;
  return {
    id: cell(intake.data, "id"),
    protocol: cell(intake.data, "protocol"),
    cnpj: cnpjMask(cell(intake.data, "cnpj")),
    legalName: cell(intake.data, "legal_name"),
    address: contractingAddressLine({
      street: cell(intake.data, "street"),
      addressNumber: cell(intake.data, "address_number"),
      complement: cell(intake.data, "address_complement"),
      district: cell(intake.data, "district"),
      city: cell(intake.data, "city"),
      state: cell(intake.data, "state"),
      postalCode: cepMask(cell(intake.data, "postal_code")),
    }),
    representativeName: cell(intake.data, "representative_name"),
    representativeDocument: cpfMask(cell(intake.data, "representative_document")),
    representativeEmail: cell(intake.data, "representative_email"),
    witnessName: cell(intake.data, "witness_name"),
    witnessDocument: cpfMask(cell(intake.data, "witness_document")),
    witnessEmail: cell(intake.data, "witness_email"),
  };
}

async function contractWasSigned(organizationId: string, contactId: string) {
  const row = await table("contract_signatures")
    .select("id")
    .eq("organization_id", organizationId)
    .eq("contact_id", contactId)
    .eq("status", "signed")
    .limit(1)
    .maybeSingle();
  if (row.error) {
    if (/contract_signatures|schema cache|does not exist|PGRST205/i.test(row.error.message)) return false;
    fail(schemaMessage(row.error.message));
  }
  return Boolean(row.data);
}

async function nexClientIdForDocument(document: string) {
  const digits = document.replace(/\D/g, "");
  if (digits.length !== 11 && digits.length !== 14) return "";
  const found = await table("organizations").select("id").eq("document", digits).maybeSingle();
  if (found.error || !found.data) return "";
  return cell(found.data, "id");
}

async function contactOrigin(organizationId: string, contactId: string) {
  const row = await table("chatbot_contacts")
    .select("origin_campaign_id, origin_campaign_platform, origin_campaign_name")
    .eq("id", contactId)
    .eq("organization_id", organizationId)
    .maybeSingle();
  if (row.error) {
    if (/origin_campaign|schema cache|does not exist|PGRST205/i.test(row.error.message)) return { ready: false, origin: null };
    fail(schemaMessage(row.error.message));
  }
  const id = cell(row.data, "origin_campaign_id");
  const stored = cell(row.data, "origin_campaign_platform");
  const platform = stored === "meta" || stored === "google" ? stored : "";
  const name = cell(row.data, "origin_campaign_name");
  if (!id || !platform) return { ready: true, origin: null };
  return { ready: true, origin: { id, platform, name: name || id } };
}

async function activeAdCampaigns(organizationId: string) {
  const [meta, google] = await Promise.all([
    import("@/server/meta.server").then((mod) => mod.listActiveMetaCampaignNames(organizationId)),
    import("@/server/google-ads.server").then((mod) => mod.listActiveGoogleCampaignNames(organizationId)),
  ]);
  return [
    ...meta.map((item) => ({ id: item.id, name: item.name, platform: "meta" as const })),
    ...google.map((item) => ({ id: item.id, name: item.name, platform: "google" as const })),
  ];
}

export async function listLeadOriginCampaigns(userId: string) {
  const { organizationId } = await membership(userId, "inbox");
  return activeAdCampaigns(organizationId);
}

export async function chatbotContactProfile(userId: string, contactId: string): Promise<ChatbotContactProfile> {
  const { organizationId } = await membership(userId, "inbox");
  void (async () => {
    try {
      const { syncContractSignature } = await import("@/server/autentique.server");
      await syncContractSignature(organizationId, contactId);
    } catch (error) {
      console.error("contract_signed_sync", error instanceof Error ? error.message : "fail");
    }
  })();
  const contact = await contactCardRow(organizationId, contactId);
  const org = await organizationCard(organizationId);
  if (org.contractingLink) {
    try {
      const { rematchMeetingsForLead } = await import("@/server/google-calendar.server");
      await rematchMeetingsForLead(organizationId, contactId, contact.name);
    } catch (error) {
      console.error("rematch_meetings_contact", error instanceof Error ? error.message : "fail");
    }
  }
  const [tags, products, tagLinks, productLinks, files, stages, intake, agenda, origin] = await Promise.all([
    rowsOrMissing(table("chatbot_tags").select("id, name, color").eq("organization_id", organizationId).order("name", { ascending: true })),
    rowsOrMissing(table("chatbot_products").select("id, name").eq("organization_id", organizationId).order("name", { ascending: true })),
    rowsOrMissing(table("chatbot_contact_tags").select("tag_id").eq("contact_id", contactId).eq("organization_id", organizationId)),
    rowsOrMissing(table("chatbot_contact_products").select("product_id").eq("contact_id", contactId).eq("organization_id", organizationId)),
    rows(table("chatbot_contact_files").select("id, message_id, name, mime_type, storage_path, created_at").eq("contact_id", contactId).eq("organization_id", organizationId).order("created_at", { ascending: false })),
    rowsOrMissing(table("chatbot_stages").select("name, position").eq("organization_id", organizationId).order("position", { ascending: true })),
    latestContracting(organizationId, contactId),
    rowsOrMissing(table("lead_meetings").select("attendee_email, attendees").eq("organization_id", organizationId).eq("lead_id", contactId).order("created_at", { ascending: false }).limit(100)),
    contactOrigin(organizationId, contactId),
  ]);
  const selectedTags = new Set(tagLinks.rows.map((row) => cell(row, "tag_id")));
  const selectedProducts = new Set(productLinks.rows.map((row) => cell(row, "product_id")));
  const stageReady = contact.stageReady && !stages.missing;
  const paths = files.map((row) => cell(row, "storage_path")).filter(Boolean);
  const [signed, nexClientId, contractSigned] = await Promise.all([
    paths.length
      ? supabaseAdmin.storage.from(mediaBucket).createSignedUrls(paths, 60 * 60)
      : Promise.resolve({ data: [] as { path?: string; signedUrl?: string }[] }),
    nexClientIdForDocument(intake?.cnpj ?? ""),
    contractWasSigned(organizationId, contactId),
  ]);
  const signedUrls = new Map((signed.data ?? []).map((item) => [item.path ?? "", item.signedUrl ?? ""]));
  const savedFiles = files.map((row) => {
    const storagePath = cell(row, "storage_path");
    return {
      id: cell(row, "id"),
      messageId: cell(row, "message_id"),
      name: cell(row, "name"),
      mime: cell(row, "mime_type"),
      createdAt: cell(row, "created_at"),
      url: storagePath ? signedUrls.get(storagePath) ?? "" : "",
    };
  });
  const showDocument = "showDocument" in contact ? contact.showDocument : org.showDocument;
  const showRg = "showRg" in contact ? contact.showRg : org.showRg;
  return {
    id: contact.id,
    name: contact.name,
    phone: contact.phone,
    avatarUrl: contact.avatarUrl,
    catalogReady: !tags.missing && !products.missing && !tagLinks.missing && !productLinks.missing,
    stageReady,
    stage: stageReady ? contact.stage : "",
    stages: stageReady ? stages.rows.map((row) => cell(row, "name")).filter(Boolean) : [],
    tags: tags.rows.map((row) => ({
      id: cell(row, "id"),
      name: cell(row, "name"),
      color: cell(row, "color"),
      selected: selectedTags.has(cell(row, "id")),
    })),
    products: products.rows.map((row) => ({
      id: cell(row, "id"),
      name: cell(row, "name"),
      selected: selectedProducts.has(cell(row, "id")),
    })),
    files: savedFiles,
    dealReady: contact.dealReady,
    negotiatedCents: contact.dealReady ? contact.negotiated : null,
    clientOwnerId: contact.dealReady ? contact.clientOwnerId : "",
    nexClientId,
    contractSigned,
    note: contact.note,
    document: contact.document,
    rg: contact.rg,
    showDocument,
    showRg,
    contractingLink: org.contractingLink,
    contracting: org.contractingLink ? intake : null,
    agendaEmails: agendaEmailList(agenda.rows.map((row) => ({ email: cell(row, "attendee_email"), attendees: row.attendees }))),
    originReady: origin.ready,
    origin: origin.origin,
  };
}

async function contactIdentity(organizationId: string, contactId: string) {
  const [identity, flags] = await Promise.all([
    table("chatbot_contacts").select("document, rg").eq("id", contactId).eq("organization_id", organizationId).maybeSingle(),
    table("organizations").select("chatbot_client_document, chatbot_client_rg").eq("id", organizationId).maybeSingle(),
  ]);
  if (identity.error && !/document|rg|schema cache|does not exist|PGRST205/i.test(identity.error.message)) fail(schemaMessage(identity.error.message));
  if (flags.error && !/chatbot_client_document|chatbot_client_rg|schema cache|does not exist|PGRST205/i.test(flags.error.message)) fail(schemaMessage(flags.error.message));
  const columnsReady = !identity.error;
  const flagsReady = !flags.error;
  return {
    document: columnsReady ? cell(identity.data, "document") : "",
    rg: columnsReady ? cell(identity.data, "rg") : "",
    showDocument: flagsReady && flags.data?.["chatbot_client_document"] === true,
    showRg: flagsReady && flags.data?.["chatbot_client_rg"] === true,
  };
}

export async function chatbotClientFieldSettings(userId: string) {
  const { organizationId } = await membership(userId, "settings");
  const settings = await table("organizations").select("chatbot_client_document, chatbot_client_rg").eq("id", organizationId).maybeSingle();
  if (settings.error) {
    if (/chatbot_client_document|chatbot_client_rg|schema cache|does not exist|PGRST205/i.test(settings.error.message)) {
      return { document: false, rg: false };
    }
    fail(schemaMessage(settings.error.message));
  }
  return {
    document: settings.data?.["chatbot_client_document"] === true,
    rg: settings.data?.["chatbot_client_rg"] === true,
  };
}

export async function saveChatbotClientFields(userId: string, input: { document: boolean; rg: boolean }) {
  const { organizationId, admin } = await membership(userId, "settings");
  if (!admin) fail("Somente o administrador da empresa pode alterar os campos do cliente.");
  const updated = await table("organizations")
    .update({ chatbot_client_document: input.document, chatbot_client_rg: input.rg })
    .eq("id", organizationId)
    .select("id")
    .maybeSingle();
  if (updated.error) fail(schemaMessage(updated.error.message));
  return { document: input.document, rg: input.rg };
}

export async function setChatbotContactIdentity(userId: string, contactId: string, field: "document" | "rg", value: string) {
  const { organizationId } = await membership(userId, "inbox");
  await ownedContact(organizationId, contactId);
  const flag = field === "document" ? "chatbot_client_document" : "chatbot_client_rg";
  const settings = await table("organizations").select(flag).eq("id", organizationId).maybeSingle();
  if (settings.error) fail(schemaMessage(settings.error.message));
  if (settings.data?.[flag] !== true) fail("Ative esse campo em Configurações, no menu Clientes.");
  const stored = value.trim() ? (field === "document" ? documentDigits(value) : rgDigits(value)) : "";
  if (value.trim() && !stored) {
    fail(field === "document" ? "Informe um CPF com 11 dígitos ou um CNPJ com 14." : "Informe um RG com pelo menos 7 dígitos.");
  }
  const updated = await table("chatbot_contacts")
    .update({ [field]: stored })
    .eq("id", contactId)
    .eq("organization_id", organizationId)
    .select("id")
    .maybeSingle();
  if (updated.error) fail(schemaMessage(updated.error.message));
  if (!updated.data) fail("Esse contato não pertence à sua empresa.");
  return { value: stored };
}

export async function setChatbotContactNote(userId: string, contactId: string, value: string) {
  const note = contactNoteText(value);
  const { organizationId } = await membership(userId, "inbox");
  await ownedContact(organizationId, contactId);
  const updated = await table("chatbot_contacts")
    .update({ bot_note: note })
    .eq("id", contactId)
    .eq("organization_id", organizationId)
    .select("id")
    .maybeSingle();
  if (updated.error) fail(schemaMessage(updated.error.message));
  if (!updated.data) fail("Esse contato não pertence à sua empresa.");
  return { note };
}

export async function setChatbotContactDeal(userId: string, contactId: string, cents: number | null) {
  if (cents != null && (!Number.isInteger(cents) || cents < 0 || cents > 9999999999999)) fail("Informe um valor negociado válido.");
  const { organizationId } = await membership(userId, "inbox");
  await ownedContact(organizationId, contactId);
  const updated = await table("chatbot_contacts")
    .update({ negotiated_cents: cents })
    .eq("id", contactId)
    .eq("organization_id", organizationId)
    .select("id")
    .maybeSingle();
  if (updated.error) fail(schemaMessage(updated.error.message));
  if (!updated.data) fail("Esse contato não pertence à sua empresa.");
  return { cents };
}

export async function registerChatbotClient(userId: string, contactId: string) {
  const { organizationId } = await membership(userId, "inbox");
  await ownedContact(organizationId, contactId);
  const current = await table("chatbot_contacts").select("client_owner_id").eq("id", contactId).eq("organization_id", organizationId).maybeSingle();
  if (current.error) fail(schemaMessage(current.error.message));
  const ownerId = cell(current.data, "client_owner_id");
  if (ownerId) return { ownerId };
  const updated = await table("chatbot_contacts")
    .update({ client_owner_id: userId, client_registered_at: new Date().toISOString() })
    .eq("id", contactId)
    .eq("organization_id", organizationId)
    .is("client_owner_id", null)
    .select("client_owner_id")
    .maybeSingle();
  if (updated.error) fail(schemaMessage(updated.error.message));
  if (!updated.data) {
    const again = await table("chatbot_contacts").select("client_owner_id").eq("id", contactId).eq("organization_id", organizationId).maybeSingle();
    if (again.error) fail(schemaMessage(again.error.message));
    const kept = cell(again.data, "client_owner_id");
    if (!kept) fail("Não foi possível cadastrar o cliente.");
    return { ownerId: kept };
  }
  return { ownerId: cell(updated.data, "client_owner_id") || userId };
}

async function provisionChatbotNexClient(organizationId: string, contactId: string) {
  const contact = await ownedContact(organizationId, contactId);
  const intake = await latestContracting(organizationId, contactId);
  if (!intake) fail("Este contato ainda não enviou o formulário de contratação.");
  const document = intake.cnpj.replace(/\D/g, "");
  const existing = await table("organizations").select("id").eq("document", document).maybeSingle();
  if (existing.error) fail(schemaMessage(existing.error.message));
  if (existing.data) fail("Já existe um cliente com este CPF ou CNPJ.");
  const productLinks = await rowsOrMissing(
    table("chatbot_contact_products").select("product_id").eq("contact_id", contactId).eq("organization_id", organizationId),
  );
  const products = await rowsOrMissing(table("chatbot_products").select("id, name").eq("organization_id", organizationId));
  const selected = new Set(productLinks.rows.map((row) => cell(row, "product_id")));
  const names = products.rows.filter((row) => selected.has(cell(row, "id"))).map((row) => cell(row, "name"));
  const {
    adsFromProductNames,
    brazilToday,
    chatbotClientTerms,
    chatbotDelinquencyCents,
    chatbotSchedulingMessage,
    normalizeChatbotContractTermDays,
  } = await import("@/lib/chatbot-client");
  const ads = adsFromProductNames(names);
  if (!ads.adsMeta && !ads.adsGoogle && !ads.productHosting) {
    fail("Marque Meta Ads, Google Ads ou Hospedagem em Produtos e serviços.");
  }
  const deal = await table("chatbot_contacts")
    .select("negotiated_cents, contract_term_days")
    .eq("id", contactId)
    .eq("organization_id", organizationId)
    .maybeSingle();
  if (deal.error && !/contract_term_days|schema cache|does not exist|PGRST/i.test(deal.error.message)) {
    fail(schemaMessage(deal.error.message));
  }
  let negotiated = Number(deal.data?.["negotiated_cents"]);
  let storedTermDays: unknown = deal.data?.["contract_term_days"];
  if (deal.error && /contract_term_days/i.test(deal.error.message)) {
    const fallback = await table("chatbot_contacts")
      .select("negotiated_cents")
      .eq("id", contactId)
      .eq("organization_id", organizationId)
      .maybeSingle();
    if (fallback.error) fail(schemaMessage(fallback.error.message));
    negotiated = Number(fallback.data?.["negotiated_cents"]);
    storedTermDays = 90;
  }
  const cents = negotiated;
  if (!Number.isInteger(cents) || cents <= 0) fail("Informe o valor negociado.");
  const phone = whatsappNumber(cell(contact, "phone"));
  if (!phone) fail("Esse contato não tem um telefone válido.");
  if (!intake.representativeName.trim() || !mailbox(intake.representativeEmail)) {
    fail("O formulário precisa do nome e do e-mail do representante legal.");
  }
  const today = brazilToday();
  const terms = chatbotClientTerms(today, normalizeChatbotContractTermDays(storedTermDays));
  if (!terms) fail("Não foi possível definir a vigência do contrato.");
  const { provisionClientCharges, provisionClientShell, removeProvisionedClient } = await import("@/server/clients.server");
  const { inviteClientAdmin } = await import("@/server/users.server");
  const created = await provisionClientShell({
    legalName: intake.legalName,
    commercialName: "",
    document: intake.cnpj,
    responsibleName: intake.representativeName,
    responsibleEmail: intake.representativeEmail,
    whatsapp: phone.slice(2),
    sameFinancePhone: true,
    billingProvider: "cora",
    adsMeta: ads.adsMeta,
    adsGoogle: ads.adsGoogle,
    productHosting: ads.productHosting,
    monthlyFee: String(cents),
    dueDay: terms.dueDay,
    startsOn: terms.startsOn,
    endsOn: terms.endsOn,
    finePercent: "",
    interestPercent: "",
    asaasSubscriptionId: "",
    promoEnabled: false,
    promoStartsOn: "",
    promoEndsOn: "",
    afterPromoFee: "",
    delinquencyMode: "amount",
    delinquencyAmount: String(chatbotDelinquencyCents),
  });
  let invitedId = "";
  try {
    const invited = await inviteClientAdmin({
      fullName: intake.representativeName,
      email: intake.representativeEmail,
      whatsapp: phone.slice(2),
      organizationId: created.id,
    });
    invitedId = invited.id;
    await provisionClientCharges(created.id, created.parsed, today);
    const noticeSent = await sendSchedulingNotice(organizationId, contactId, phone, chatbotSchedulingMessage);
    return { organizationId: created.id, accessEmail: invited.accessEmail, accessWhatsapp: invited.accessWhatsapp, noticeSent };
  } catch (error) {
    if (invitedId) {
      await supabaseAdmin.from("user_permissions").delete().eq("user_id", invitedId);
      await supabaseAdmin.from("user_roles").delete().eq("user_id", invitedId);
      await supabaseAdmin.from("profiles").delete().eq("id", invitedId);
      await supabaseAdmin.auth.admin.deleteUser(invitedId);
    }
    await removeProvisionedClient(created.id);
    throw error;
  }
}

async function registerSignedChatbotNexClient(organizationId: string, contactId: string) {
  const owner = await table("organizations").select("legal_name").eq("id", organizationId).maybeSingle();
  if (owner.error) fail(schemaMessage(owner.error.message));
  if (!keepsAccessWithoutPayment(cell(owner.data, "legal_name"))) fail("Só o MMS Master cadastra clientes da NEX.");
  if (!(await contractWasSigned(organizationId, contactId))) fail("O cadastro libera depois que o cliente e a testemunha assinarem o contrato.");
  return provisionChatbotNexClient(organizationId, contactId);
}

export async function registerChatbotNexClient(userId: string, contactId: string) {
  const { organizationId } = await membership(userId, "inbox");
  return registerSignedChatbotNexClient(organizationId, contactId);
}

async function sendSchedulingNotice(organizationId: string, contactId: string, phone: string, text: string) {
  try {
    const conversation = await table("chatbot_conversations")
      .select("id, connection_id")
      .eq("organization_id", organizationId)
      .eq("contact_id", contactId)
      .order("updated_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (conversation.error || !conversation.data) return false;
    const connection = await ownedConnection(organizationId, cell(conversation.data, "connection_id"));
    if (cell(connection, "status") !== "connected") return false;
    const sent = await evo(
      `/message/sendText/${encodeURIComponent(cell(connection, "instance_name"))}`,
      "POST",
      whatsappTextPayload(phone, text),
    );
    const conversationId = cell(conversation.data, "id");
    const saved = await table("chatbot_messages")
      .insert({
        organization_id: organizationId,
        conversation_id: conversationId,
        text,
        direction: "out",
        status: "sent",
        external_id: readMessageId(sent) || null,
      })
      .select("id")
      .maybeSingle();
    if (saved.error) return false;
    await table("chatbot_conversations").update({ updated_at: new Date().toISOString() }).eq("id", conversationId);
    return true;
  } catch (error) {
    console.error("chatbot_schedule_notice", error instanceof Error ? error.message : "falha");
    return false;
  }
}

export async function listChatbotClients(userId: string): Promise<ChatbotClientRow[]> {
  const { organizationId, admin } = await membership(userId, "clients");
  const clientQuery = (withStage: boolean) => {
    let query = table("chatbot_contacts")
      .select(withStage ? "id, name, phone, negotiated_cents, client_owner_id, stage_name" : "id, name, phone, negotiated_cents, client_owner_id")
      .eq("organization_id", organizationId)
      .not("client_owner_id", "is", null)
      .order("name", { ascending: true });
    if (!admin) query = query.eq("client_owner_id", userId);
    return query;
  };
  const listed = await rowsOrMissing(clientQuery(true));
  const contacts = listed.missing ? await rows(clientQuery(false)) : listed.rows;
  const visible = contacts.filter((row) => clientVisibleTo(cell(row, "client_owner_id"), userId, admin));
  const ids = visible.map((row) => cell(row, "id")).filter(Boolean);
  const ownerIds = [...new Set(visible.map((row) => cell(row, "client_owner_id")).filter(Boolean))];
  const tagNames = new Map<string, string[]>();
  const productNames = new Map<string, string[]>();
  const tagLinks = ids.length
    ? await rowsOrMissing(table("chatbot_contact_tags").select("contact_id, tag_id").eq("organization_id", organizationId).in("contact_id", ids))
    : { rows: [] as Record<string, unknown>[], missing: false };
  const tags = ids.length
    ? await rowsOrMissing(table("chatbot_tags").select("id, name").eq("organization_id", organizationId))
    : { rows: [] as Record<string, unknown>[], missing: false };
  const productLinks = ids.length
    ? await rowsOrMissing(table("chatbot_contact_products").select("contact_id, product_id").eq("organization_id", organizationId).in("contact_id", ids))
    : { rows: [] as Record<string, unknown>[], missing: false };
  const products = ids.length
    ? await rowsOrMissing(table("chatbot_products").select("id, name").eq("organization_id", organizationId))
    : { rows: [] as Record<string, unknown>[], missing: false };
  const profiles = ownerIds.length
    ? await supabaseAdmin.from("profiles").select("id, full_name").in("id", ownerIds)
    : { data: [], error: null };
  if (profiles.error) fail(schemaMessage(profiles.error.message));
  const tagCatalog = new Map(tags.rows.map((row) => [cell(row, "id"), cell(row, "name")]));
  for (const link of tagLinks.rows) {
    const contactId = cell(link, "contact_id");
    const name = tagCatalog.get(cell(link, "tag_id"));
    if (!name) continue;
    tagNames.set(contactId, [...(tagNames.get(contactId) ?? []), name]);
  }
  const productCatalog = new Map(products.rows.map((row) => [cell(row, "id"), cell(row, "name")]));
  for (const link of productLinks.rows) {
    const contactId = cell(link, "contact_id");
    const name = productCatalog.get(cell(link, "product_id"));
    if (!name) continue;
    productNames.set(contactId, [...(productNames.get(contactId) ?? []), name]);
  }
  const attendantNames = new Map((profiles.data ?? []).map((row) => [row.id, row.full_name.trim()]));
  return visible.map((row) => {
    const raw = row["negotiated_cents"];
    const amount = raw == null || raw === "" ? null : Number(raw);
    const id = cell(row, "id");
    return {
      id,
      name: cell(row, "name"),
      phone: cell(row, "phone"),
      negotiatedCents: amount != null && Number.isFinite(amount) ? Math.trunc(amount) : null,
      tags: tagNames.get(id) ?? [],
      attendant: attendantNames.get(cell(row, "client_owner_id")) ?? "",
      stage: cell(row, "stage_name"),
      products: productNames.get(id) ?? [],
    };
  });
}

async function mmsMasterActor(organizationId: string, admin: boolean) {
  if (!admin) return false;
  const org = await table("organizations").select("legal_name").eq("id", organizationId).maybeSingle();
  if (org.error) return false;
  return mmsMasterAutomation(cell(org.data, "legal_name"), true);
}

export async function assignMeetingKanbanStage(organizationId: string, contactId: string) {
  if (!(await mmsMasterActor(organizationId, true))) return;
  const current = await table("chatbot_contacts").select("stage_name").eq("id", contactId).eq("organization_id", organizationId).maybeSingle();
  if (current.error || !shouldAssignMeetingStage(cell(current.data, "stage_name"), true)) return;
  await moveContactToKanbanStage(organizationId, contactId, meetingKanbanStage);
}

async function assignAttendanceKanbanStage(organizationId: string, admin: boolean, contactId: string) {
  if (!(await mmsMasterActor(organizationId, admin))) return;
  const current = await table("chatbot_contacts").select("stage_name").eq("id", contactId).eq("organization_id", organizationId).maybeSingle();
  if (current.error || !shouldAssignAttendanceStage(cell(current.data, "stage_name"))) return;
  await moveContactToKanbanStage(organizationId, contactId, attendanceKanbanStage);
}

export async function listChatbotKanban(userId: string): Promise<ChatbotKanbanBoard> {
  const { organizationId } = await membership(userId, "kanban");
  const contactQuery = (withDeal: boolean) =>
    table("chatbot_contacts")
      .select(withDeal ? "id, name, negotiated_cents, stage_name" : "id, name, stage_name")
      .eq("organization_id", organizationId)
      .not("stage_name", "is", null)
      .order("name", { ascending: true });
  const [stageState, listed] = await Promise.all([
    rowsOrMissing(
      table("chatbot_stages")
        .select("id, name, position")
        .eq("organization_id", organizationId)
        .order("position", { ascending: true }),
    ),
    rowsOrMissing(contactQuery(true)),
  ]);
  const contacts = listed.missing ? await rowsOrMissing(contactQuery(false)) : listed;
  const stageNames = stageState.missing
    ? defaultKanbanStages
    : stageState.rows.map((row) => cell(row, "name")).filter(Boolean);
  const stages = stageNames.length ? stageNames : defaultKanbanStages;
  if (contacts.missing) return { ready: false, stages, cards: [] };
  const visible = contacts.rows.filter((row) => cell(row, "stage_name"));
  const ids = visible.map((row) => cell(row, "id")).filter(Boolean);
  const [productLinks, products] = ids.length
    ? await Promise.all([
        rowsOrMissing(
          table("chatbot_contact_products")
            .select("contact_id, product_id")
            .eq("organization_id", organizationId)
            .in("contact_id", ids),
        ),
        rowsOrMissing(table("chatbot_products").select("id, name").eq("organization_id", organizationId)),
      ])
    : [
        { rows: [] as Record<string, unknown>[], missing: false },
        { rows: [] as Record<string, unknown>[], missing: false },
      ];
  const productCatalog = new Map(products.rows.map((row) => [cell(row, "id"), cell(row, "name")]));
  const productNames = new Map<string, string[]>();
  for (const link of productLinks.rows) {
    const contactId = cell(link, "contact_id");
    const name = productCatalog.get(cell(link, "product_id"));
    if (!name) continue;
    productNames.set(contactId, [...(productNames.get(contactId) ?? []), name]);
  }
  const extraStages = [
    ...new Set(
      visible
        .map((row) => cell(row, "stage_name"))
        .filter((name) => name && !stages.includes(name)),
    ),
  ];
  return {
    ready: !stageState.missing,
    stages: [...stages, ...extraStages],
    cards: visible.map((row) => {
      const raw = row["negotiated_cents"];
      const amount = raw == null || raw === "" ? null : Number(raw);
      const id = cell(row, "id");
      return {
        id,
        name: cell(row, "name"),
        stage: cell(row, "stage_name"),
        products: productNames.get(id) ?? [],
        negotiatedCents: amount != null && Number.isFinite(amount) ? Math.trunc(amount) : null,
      };
    }),
  };
}

export async function listChatbotQueueAlerts(userId: string) {
  const { organizationId, admin } = await membership(userId);
  const settings = await table("organizations").select("chatbot_queue_minutes").eq("id", organizationId).maybeSingle();
  const minutes = settings.error
    ? defaultQueueMinutes
    : queueMinutes(settings.data?.["chatbot_queue_minutes"]) ?? defaultQueueMinutes;
  if (settings.error && !/chatbot_queue_minutes|schema cache|does not exist/i.test(settings.error.message)) {
    fail(schemaMessage(settings.error.message));
  }
  if (!admin) return { minutes, offline: false, leads: [] as { conversationId: string; contactId: string; name: string; waitingMinutes: number }[] };
  const listed = await rowsOrMissing(
    table("chatbot_conversations")
      .select("id, contact_id, created_at, queued_at, bot_paused")
      .eq("organization_id", organizationId)
      .eq("status", "queue")
      .eq("bot_paused", true)
      .is("assignee_id", null),
  );
  const paused = listed.missing
    ? await rowsOrMissing(
        table("chatbot_conversations")
          .select("id, contact_id, created_at, bot_paused")
          .eq("organization_id", organizationId)
          .eq("status", "queue")
          .eq("bot_paused", true)
          .is("assignee_id", null),
      )
    : listed;
  const conversations = (paused.missing ? [] : paused.rows).filter((row) =>
    waitingForHuman({ assigneeName: "", botPaused: row["bot_paused"] === true, closed: false }),
  );
  const contactIds = [...new Set(conversations.map((row) => cell(row, "contact_id")).filter(Boolean))];
  const contacts = contactIds.length
    ? await rows(table("chatbot_contacts").select("id, name").eq("organization_id", organizationId).in("id", contactIds))
    : [];
  const names = new Map(contacts.map((row) => [cell(row, "id"), cell(row, "name")]));
  const leads = overdueQueue(
    conversations.map((row) => ({
      conversationId: cell(row, "id"),
      contactId: cell(row, "contact_id"),
      name: names.get(cell(row, "contact_id")) || "Contato",
      since: cell(row, "queued_at") || cell(row, "created_at"),
    })),
    minutes,
  ).map((lead) => ({
    conversationId: lead.conversationId,
    contactId: lead.contactId,
    name: lead.name,
    waitingMinutes: lead.waitingMinutes,
  }));
  return { minutes, leads, offline: await companyAttendantsOffline(organizationId) };
}

const attendantOnlineMs = 2 * 60 * 1000;

async function touchPresence(organizationId: string, userId: string) {
  const now = new Date().toISOString();
  const updated = await table("chatbot_presence")
    .update({ organization_id: organizationId, seen_at: now })
    .eq("user_id", userId)
    .select("user_id")
    .maybeSingle();
  if (updated.error) return;
  if (updated.data) return;
  await table("chatbot_presence")
    .insert({ user_id: userId, organization_id: organizationId, seen_at: now })
    .select("user_id")
    .maybeSingle();
}

async function teamMembersOffline(organizationId: string) {
  const connections = await rowsOrMissing(table("chatbot_connections").select("status").eq("organization_id", organizationId));
  if (!connections.rows.some((row) => cell(row, "status") === "connected")) return false;
  const members = await rowsOrMissing(table("chatbot_team_members").select("user_id").eq("organization_id", organizationId));
  const attendants = [...new Set(members.rows.map((row) => cell(row, "user_id")).filter(Boolean))];
  if (!attendants.length || members.missing) return false;
  const presence = await rowsOrMissing(table("chatbot_presence").select("user_id, seen_at").eq("organization_id", organizationId));
  if (presence.missing) return false;
  const fresh = Date.now() - attendantOnlineMs;
  const online = new Set(
    presence.rows
      .filter((row) => {
        const seen = Date.parse(cell(row, "seen_at"));
        return Number.isFinite(seen) && seen >= fresh;
      })
      .map((row) => cell(row, "user_id")),
  );
  return attendants.every((id) => !online.has(id));
}

async function companyAttendantsOffline(organizationId: string) {
  const settings = await table("organizations").select("chatbot_offline_alert").eq("id", organizationId).maybeSingle();
  if (settings.error || settings.data?.["chatbot_offline_alert"] === false) return false;
  return teamMembersOffline(organizationId);
}

export async function chatbotNoticeTick(userId: string) {
  const { organizationId } = await membership(userId);
  await touchPresence(organizationId, userId);
  await resumeDueFlows(organizationId);
  const settings = await table("organizations").select("chatbot_sound_enabled").eq("id", organizationId).maybeSingle();
  const sound = Boolean(settings.error || settings.data?.["chatbot_sound_enabled"] !== false);
  const messages = await rowsOrMissing(
    table("chatbot_messages").select("id, conversation_id").eq("organization_id", organizationId).eq("direction", "in").order("created_at", { ascending: false }).limit(20),
  );
  const conversationIds = [...new Set(messages.rows.map((row) => cell(row, "conversation_id")).filter(Boolean))];
  const states = conversationIds.length
    ? await rowsOrMissing(table("chatbot_conversations").select("id, status").eq("organization_id", organizationId).in("id", conversationIds))
    : { rows: [] as Record<string, unknown>[], missing: false };
  const closedIds = states.rows.filter((row) => cell(row, "status") === "closed").map((row) => cell(row, "id"));
  const queues = await rowsOrMissing(
    table("chatbot_conversations").select("id").eq("organization_id", organizationId).eq("status", "queue").eq("bot_paused", true).is("assignee_id", null),
  );
  return {
    sound,
    messageIds: noticeMessageIds(
      messages.rows.map((row) => ({ id: cell(row, "id"), conversationId: cell(row, "conversation_id") })),
      closedIds,
    ),
    queueIds: queues.rows.map((row) => cell(row, "id")).filter(Boolean),
  };
}

export async function chatbotNoticeSettings(userId: string) {
  const { organizationId } = await membership(userId, "settings");
  const settings = await table("organizations").select("chatbot_sound_enabled, chatbot_offline_alert").eq("id", organizationId).maybeSingle();
  if (settings.error) return { sound: true, offlineAlert: true };
  return {
    sound: settings.data?.["chatbot_sound_enabled"] !== false,
    offlineAlert: settings.data?.["chatbot_offline_alert"] !== false,
  };
}

export async function chatbotAccessProfiles(userId: string) {
  const { organizationId } = await membership(userId, ["team", "settings"]);
  const settings = await table("organizations").select("chatbot_access_profiles").eq("id", organizationId).maybeSingle();
  if (settings.error && !/chatbot_access_profiles|schema cache|does not exist/i.test(settings.error.message)) fail(schemaMessage(settings.error.message));
  return chatbotProfilesFromStorage(settings.data?.["chatbot_access_profiles"]);
}

export async function saveChatbotAccessProfiles(userId: string, input: ChatbotProfiles) {
  const profiles = chatbotProfilesFromStorage(input);
  const { organizationId, admin } = await membership(userId, "settings");
  if (!admin) fail("Somente o administrador da empresa pode alterar os perfis.");
  const updated = await table("organizations")
    .update({ chatbot_access_profiles: profiles as unknown as Json })
    .eq("id", organizationId)
    .select("id")
    .maybeSingle();
  if (updated.error) fail(schemaMessage(updated.error.message));
  return profiles;
}

export async function chatbotCompanySettings(userId: string) {
  const { organizationId } = await membership(userId, "settings");
  const settings = await table("organizations").select("chatbot_company_name").eq("id", organizationId).maybeSingle();
  if (settings.error && !/chatbot_company_name|schema cache|does not exist/i.test(settings.error.message)) fail(schemaMessage(settings.error.message));
  return { name: settings.error ? "" : chatbotCompanyName(settings.data?.["chatbot_company_name"]) };
}

export async function saveChatbotCompany(userId: string, input: { name: string }) {
  const name = chatbotCompanyName(input.name);
  if (!name) fail("Informe o nome da empresa.");
  const { organizationId, admin } = await membership(userId, "settings");
  if (!admin) fail("Somente o administrador da empresa pode alterar o nome.");
  const updated = await table("organizations").update({ chatbot_company_name: name }).eq("id", organizationId).select("id").maybeSingle();
  if (updated.error) fail(schemaMessage(updated.error.message));
  return { name };
}

export async function chatbotAutomationSettings(userId: string) {
  const { organizationId } = await membership(userId, "settings");
  const settings = await table("organizations")
    .select("chatbot_reactivation_minutes, chatbot_offline_message_enabled, chatbot_offline_message")
    .eq("id", organizationId)
    .maybeSingle();
  if (settings.error && !/chatbot_reactivation_minutes|chatbot_offline_message|schema cache|does not exist/i.test(settings.error.message)) fail(schemaMessage(settings.error.message));
  const text = offlineNoticeText(settings.data?.["chatbot_offline_message"]) || defaultOfflineNotice;
  return {
    reactivationMinutes: settings.error ? 15 : reactivationMinutes(settings.data?.["chatbot_reactivation_minutes"]),
    offlineMessageEnabled: !settings.error && settings.data?.["chatbot_offline_message_enabled"] === true,
    offlineMessage: text,
  };
}

export async function saveChatbotAutomation(userId: string, input: { reactivationMinutes: number; offlineMessageEnabled: boolean; offlineMessage: string }) {
  const minutes = reactivationMinutes(input.reactivationMinutes);
  const text = offlineNoticeText(input.offlineMessage) || defaultOfflineNotice;
  if (input.offlineMessageEnabled && !offlineNoticeText(input.offlineMessage)) fail("Escreva a mensagem de indisponibilidade.");
  const { organizationId, admin } = await membership(userId, "settings");
  if (!admin) fail("Somente o administrador da empresa pode alterar as automações.");
  const updated = await table("organizations")
    .update({
      chatbot_reactivation_minutes: minutes,
      chatbot_offline_message_enabled: input.offlineMessageEnabled,
      chatbot_offline_message: text,
    })
    .eq("id", organizationId)
    .select("id")
    .maybeSingle();
  if (updated.error) fail(schemaMessage(updated.error.message));
  return { reactivationMinutes: minutes, offlineMessageEnabled: input.offlineMessageEnabled, offlineMessage: text };
}

export async function chatbotBusinessHoursSettings(userId: string) {
  const { organizationId } = await membership(userId, "settings");
  const settings = await table("organizations").select("chatbot_business_hours").eq("id", organizationId).maybeSingle();
  if (settings.error && !/chatbot_business_hours|schema cache|does not exist/i.test(settings.error.message)) fail(schemaMessage(settings.error.message));
  return businessHours(settings.error ? null : settings.data?.["chatbot_business_hours"]);
}

export async function saveChatbotBusinessHours(userId: string, input: BusinessHours) {
  const { organizationId, admin } = await membership(userId, "settings");
  if (!admin) fail("Somente o administrador da empresa pode alterar o expediente.");
  const hours = businessHours(input);
  const updated = await table("organizations").update({ chatbot_business_hours: hours }).eq("id", organizationId).select("id").maybeSingle();
  if (updated.error) fail(schemaMessage(updated.error.message));
  return hours;
}

export async function saveChatbotNotice(userId: string, input: { sound: boolean; offlineAlert: boolean }) {
  const { organizationId, admin } = await membership(userId, "settings");
  if (!admin) fail("Somente o administrador da empresa pode alterar as notificações.");
  const updated = await table("organizations")
    .update({ chatbot_sound_enabled: input.sound, chatbot_offline_alert: input.offlineAlert })
    .eq("id", organizationId)
    .select("id")
    .maybeSingle();
  if (updated.error) fail(schemaMessage(updated.error.message));
  return { sound: input.sound, offlineAlert: input.offlineAlert };
}

export async function saveChatbotQueueMinutes(userId: string, minutesInput: number) {
  const minutes = queueMinutes(minutesInput);
  if (!minutes) fail("Informe o tempo máximo na fila em minutos.");
  const { organizationId, admin } = await membership(userId, "settings");
  if (!admin) fail("Somente o administrador da empresa pode definir o tempo da fila.");
  const updated = await table("organizations")
    .update({ chatbot_queue_minutes: minutes })
    .eq("id", organizationId)
    .select("id")
    .maybeSingle();
  if (updated.error) fail(schemaMessage(updated.error.message));
  return { minutes };
}

export async function chatbotAttendanceSettings(userId: string) {
  const { organizationId } = await membership(userId, "settings");
  const minutesRow = await table("organizations").select("chatbot_queue_minutes").eq("id", organizationId).maybeSingle();
  const ratingRow = await table("organizations").select("chatbot_rating_enabled, chatbot_rating_prompt").eq("id", organizationId).maybeSingle();
  if (minutesRow.error && !/chatbot_queue_minutes|schema cache|does not exist/i.test(minutesRow.error.message)) fail(schemaMessage(minutesRow.error.message));
  const minutes = minutesRow.error ? defaultQueueMinutes : queueMinutes(minutesRow.data?.["chatbot_queue_minutes"]) ?? defaultQueueMinutes;
  const prompt = ratingPrompt(ratingRow.data?.["chatbot_rating_prompt"]) || defaultRatingPrompt;
  return {
    minutes,
    ratingEnabled: !ratingRow.error && ratingRow.data?.["chatbot_rating_enabled"] === true,
    ratingPrompt: prompt,
  };
}

export async function saveChatbotAttendance(userId: string, input: { minutes: number; ratingEnabled: boolean; ratingPrompt: string }) {
  const minutes = queueMinutes(input.minutes);
  if (!minutes) fail("Informe o tempo máximo na fila em minutos.");
  const prompt = ratingPrompt(input.ratingPrompt);
  if (input.ratingEnabled && !prompt) fail("Escreva o texto da avaliação.");
  const saved = await saveChatbotQueueMinutes(userId, minutes);
  const { organizationId } = await membership(userId, "settings");
  const updated = await table("organizations")
    .update({ chatbot_rating_enabled: input.ratingEnabled, chatbot_rating_prompt: prompt || defaultRatingPrompt })
    .eq("id", organizationId)
    .select("id")
    .maybeSingle();
  if (updated.error) {
    if (input.ratingEnabled) fail(schemaMessage(updated.error.message));
    return { ...saved, ratingEnabled: false, ratingPrompt: defaultRatingPrompt };
  }
  return { minutes: saved.minutes, ratingEnabled: input.ratingEnabled, ratingPrompt: prompt || defaultRatingPrompt };
}

export async function callChatbotContact(userId: string, contactId: string) {
  const { organizationId, admin } = await membership(userId, "inbox");
  await ownedContact(organizationId, contactId);
  const conversations = await rows(
    table("chatbot_conversations")
      .select("id, connection_id, assignee_id, status, updated_at")
      .eq("organization_id", organizationId)
      .eq("contact_id", contactId),
  );
  const allowed = await connectionScope(userId, organizationId, admin);
  const visible = [...conversations]
    .filter((row) => !allowed || allowed.has(cell(row, "connection_id")))
    .sort((left, right) => cell(right, "updated_at").localeCompare(cell(left, "updated_at")));
  if (conversations.length && !visible.length) fail("Essa conversa já está com outro atendente.");
  const current = visible[0];
  if (current) {
    const assignee = cell(current, "assignee_id");
    if (assignee && assignee !== userId) fail("Essa conversa já está com outro atendente.");
    if (assignee !== userId || cell(current, "status") !== "active") {
      const updated = await assignConversation(cell(current, "id"), organizationId, userId, {
        status: "active",
        bot_paused: true,
        updated_at: new Date().toISOString(),
      });
      if (updated.error) fail(schemaMessage(updated.error.message));
      await assignAttendanceKanbanStage(organizationId, admin, contactId);
    }
    return { conversationId: cell(current, "id") };
  }
  const connectionId = allowed
    ? [...allowed][0] ?? ""
    : cell((await rows(table("chatbot_connections").select("id").eq("organization_id", organizationId).order("created_at", { ascending: true })))[0], "id");
  if (!connectionId) fail("Conecte um canal de WhatsApp antes de chamar o contato.");
  const conversationInsert = {
    organization_id: organizationId,
    contact_id: contactId,
    connection_id: connectionId,
    status: "active",
    assignee_id: userId,
    assumed_by: userId,
    bot_paused: true,
  };
  let created = await table("chatbot_conversations").insert(conversationInsert).select("id").maybeSingle();
  if (created.error && /assumed_by/i.test(created.error.message)) {
    const { assumed_by: _assumedBy, ...withoutCredit } = conversationInsert;
    created = await table("chatbot_conversations").insert(withoutCredit).select("id").maybeSingle();
  }
  if (created.data) {
    await assignAttendanceKanbanStage(organizationId, admin, contactId);
    return { conversationId: cell(created.data, "id") };
  }
  if (!duplicate(created.error)) fail(schemaMessage(created.error?.message ?? ""));
  const again = await table("chatbot_conversations")
    .select("id, assignee_id")
    .eq("connection_id", connectionId)
    .eq("contact_id", contactId)
    .maybeSingle();
  if (again.error) fail(schemaMessage(again.error.message));
  const assignee = cell(again.data, "assignee_id");
  if (!again.data || (assignee && assignee !== userId)) fail("Essa conversa já está com outro atendente.");
  await assignAttendanceKanbanStage(organizationId, admin, contactId);
  return { conversationId: cell(again.data, "id") };
}

async function grantContactTag(organizationId: string, contactId: string, tagName: string, color: string) {
  const tags = await rowsOrMissing(table("chatbot_tags").select("id, name, color").eq("organization_id", organizationId));
  if (tags.missing) fail("As etiquetas do chatbot ainda não estão disponíveis.");
  const found = tags.rows.find((row) => cell(row, "name").localeCompare(tagName, "pt-BR", { sensitivity: "accent" }) === 0);
  let tagId = cell(found, "id");
  let storedColor = cell(found, "color") || color;
  if (!tagId) {
    const inserted = await table("chatbot_tags")
      .insert({ organization_id: organizationId, name: tagName, color })
      .select("id, color")
      .maybeSingle();
    if (inserted.error && !duplicate(inserted.error)) fail(schemaMessage(inserted.error.message));
    tagId = cell(inserted.data, "id");
    storedColor = cell(inserted.data, "color") || color;
    if (!tagId) {
      const again = await table("chatbot_tags").select("id, color").eq("organization_id", organizationId).eq("name", tagName).maybeSingle();
      if (again.error) fail(schemaMessage(again.error.message));
      tagId = cell(again.data, "id");
      storedColor = cell(again.data, "color") || color;
    }
  }
  if (!tagId) fail(`Não foi possível marcar a etiqueta ${tagName}.`);
  const linked = await table("chatbot_contact_tags")
    .insert({ contact_id: contactId, tag_id: tagId, organization_id: organizationId })
    .select("contact_id")
    .maybeSingle();
  if (linked.error && !duplicate(linked.error)) fail(schemaMessage(linked.error.message));
  return { id: tagId, name: tagName, color: storedColor || color };
}

async function grantSelectedTags(organizationId: string, contactId: string, tagIds: string[]) {
  const unique = uniqueIds(tagIds);
  if (!unique.length) return;
  const tags = await rowsOrMissing(table("chatbot_tags").select("id").eq("organization_id", organizationId));
  if (tags.missing) fail("As etiquetas do chatbot ainda não estão disponíveis.");
  const known = new Set(tags.rows.map((row) => cell(row, "id")));
  for (const tagId of unique) {
    if (!known.has(tagId)) continue;
    const linked = await table("chatbot_contact_tags")
      .insert({ contact_id: contactId, tag_id: tagId, organization_id: organizationId })
      .select("contact_id")
      .maybeSingle();
    if (linked.error && !duplicate(linked.error)) fail(schemaMessage(linked.error.message));
  }
}

async function grantSuccessTag(organizationId: string, contactId: string, stageName: string) {
  const tagName = tagGrantedBySuccess(stageName);
  if (!tagName) return null;
  return grantContactTag(organizationId, contactId, tagName, activeClientTagColor);
}

export async function startChatbotConversation(userId: string, input: { name: string; phone: string; connectionId: string; tagIds?: string[] }) {
  const name = catalogName(input.name, 80);
  if (!name) fail("Informe o nome do contato.");
  const phone = whatsappNumber(input.phone);
  if (!phone) fail("Informe um WhatsApp com DDD.");
  const { organizationId, admin } = await membership(userId, "inbox");
  const connection = await ownedConnection(organizationId, input.connectionId);
  await assertConnectionAccess(userId, organizationId, admin, cell(connection, "id"), "Esse canal não pertence a uma equipe sua.");
  const ready = cell(connection, "status") === "connected" ? connection : await promoteOpenConnection(connection);
  if (cell(ready, "status") !== "connected") fail("Conecte o canal de WhatsApp antes de iniciar a conversa.");
  const contactId = await contactIdForMessage(organizationId, phone, name, false);
  if (!contactId) fail("Não foi possível criar o contato.");
  const existing = await table("chatbot_conversations")
    .select("id, assignee_id")
    .eq("organization_id", organizationId)
    .eq("connection_id", cell(connection, "id"))
    .eq("contact_id", contactId)
    .maybeSingle();
  if (existing.error) fail(schemaMessage(existing.error.message));
  const currentAssignee = cell(existing.data, "assignee_id");
  if (existing.data && currentAssignee && currentAssignee !== userId) fail("Essa conversa já está com outro atendente.");
  const bots = await table("chatbot_contacts")
    .update({ bots_disabled: true })
    .eq("id", contactId)
    .eq("organization_id", organizationId)
    .select("id")
    .maybeSingle();
  if (bots.error) fail(schemaMessage(bots.error.message));
  if (!bots.data) fail("Esse contato não pertence à sua empresa.");
  const owner = await table("chatbot_contacts").select("client_owner_id").eq("id", contactId).eq("organization_id", organizationId).maybeSingle();
  if (owner.error) fail(schemaMessage(owner.error.message));
  if (!cell(owner.data, "client_owner_id")) {
    const registered = await table("chatbot_contacts")
      .update({ client_owner_id: userId, client_registered_at: new Date().toISOString() })
      .eq("id", contactId)
      .eq("organization_id", organizationId)
      .is("client_owner_id", null)
      .select("client_owner_id")
      .maybeSingle();
    if (registered.error) fail(schemaMessage(registered.error.message));
    if (!registered.data) {
      const again = await table("chatbot_contacts").select("client_owner_id").eq("id", contactId).eq("organization_id", organizationId).maybeSingle();
      if (again.error) fail(schemaMessage(again.error.message));
      if (!cell(again.data, "client_owner_id")) fail("Não foi possível listar o contato em Clientes.");
    }
  }
  if (input.tagIds) await grantSelectedTags(organizationId, contactId, input.tagIds);
  else await grantContactTag(organizationId, contactId, addedLeadTag, addedLeadTagColor);
  if (await mmsMasterActor(organizationId, admin)) {
    await moveContactToKanbanStage(organizationId, contactId, attendanceKanbanStage);
    const staged = await table("chatbot_contacts").select("stage_name").eq("id", contactId).eq("organization_id", organizationId).maybeSingle();
    if (staged.error) fail(schemaMessage(staged.error.message));
    if (cell(staged.data, "stage_name").localeCompare(attendanceKanbanStage, "pt-BR", { sensitivity: "accent" }) !== 0) {
      fail("Não foi possível colocar o contato na etapa Atendimento.");
    }
    const credited = await table("chatbot_contacts")
      .update({ stage_set_by: userId })
      .eq("id", contactId)
      .eq("organization_id", organizationId)
      .select("id")
      .maybeSingle();
    if (credited.error && !/stage_set_by/i.test(credited.error.message)) fail(schemaMessage(credited.error.message));
  }
  let conversationId = cell(existing.data, "id");
  if (conversationId) {
    const updated = await assignConversation(conversationId, organizationId, userId, {
      status: "active",
      bot_paused: true,
      updated_at: new Date().toISOString(),
    });
    if (updated.error) fail(schemaMessage(updated.error.message));
  } else {
    const conversationInsert = {
      organization_id: organizationId,
      contact_id: contactId,
      connection_id: cell(connection, "id"),
      status: "active",
      assignee_id: userId,
      assumed_by: userId,
      bot_paused: true,
    };
    let created = await table("chatbot_conversations").insert(conversationInsert).select("id").maybeSingle();
    if (created.error && /assumed_by/i.test(created.error.message)) {
      const { assumed_by: _assumedBy, ...withoutCredit } = conversationInsert;
      created = await table("chatbot_conversations").insert(withoutCredit).select("id").maybeSingle();
    }
    conversationId = cell(created.data, "id");
    if (!conversationId && duplicate(created.error)) {
      const again = await table("chatbot_conversations")
        .select("id, assignee_id")
        .eq("connection_id", cell(connection, "id"))
        .eq("contact_id", contactId)
        .maybeSingle();
      if (again.error) fail(schemaMessage(again.error.message));
      const assignee = cell(again.data, "assignee_id");
      if (!again.data || (assignee && assignee !== userId)) fail("Essa conversa já está com outro atendente.");
      conversationId = cell(again.data, "id");
    } else if (!conversationId) {
      fail(schemaMessage(created.error?.message ?? ""));
    }
  }
  await done(
    table("chatbot_conversations").update({ bot_paused: true }).eq("organization_id", organizationId).eq("contact_id", contactId),
  );
  return { conversationId, contactId };
}

export async function renameChatbotContact(userId: string, contactId: string, name: string) {
  const clean = catalogName(name, 80);
  if (!clean) fail("Informe o nome do contato.");
  const { organizationId } = await membership(userId, "inbox");
  await ownedContact(organizationId, contactId);
  const updated = await table("chatbot_contacts")
    .update({ name: clean, name_edited: true })
    .eq("id", contactId)
    .eq("organization_id", organizationId)
    .select("id")
    .maybeSingle();
  if (updated.error) fail(schemaMessage(updated.error.message));
  if (!updated.data) fail("Esse contato não pertence à sua empresa.");
  return { name: clean };
}

export async function deleteChatbotContactFile(userId: string, contactId: string, fileId: string) {
  const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
  if (typeof contactId !== "string" || typeof fileId !== "string" || !uuid.test(contactId) || !uuid.test(fileId)) {
    fail("Identificação de mídia inválida.");
  }
  const { organizationId, admin } = await membership(userId, "inbox");
  const file = await table("chatbot_contact_files")
    .select("message_id, storage_path")
    .eq("organization_id", organizationId)
    .eq("contact_id", contactId)
    .eq("id", fileId)
    .maybeSingle();
  if (file.error || !file.data) fail("Mídia não encontrada nesta ficha.");
  const path = cell(file.data, "storage_path");
  const base = [organizationId, contactId, fileId].join("/") + ".";
  if (!path.startsWith(base) || !/^[a-z0-9]{1,10}$/i.test(path.slice(base.length))) {
    fail("O caminho da mídia não corresponde à ficha.");
  }
  const messageId = cell(file.data, "message_id");
  if (messageId) {
    const owned = await ownedChatMessage(userId, messageId);
    if (owned.organizationId !== organizationId || cell(owned.conversation, "contact_id") !== contactId) {
      fail("Esta conversa não corresponde à ficha.");
    }
    const instance = cell(owned.connection, "instance_name");
    const external = cell(owned.message, "external_id");
    if (external) {
      mediaRawCache.delete(mediaRawKey(instance, external));
      for (const kind of ["image", "video", "audio", "document"] as const) {
        mediaFileCache.delete(mediaCacheKey(instance, external, kind));
      }
    }
  } else if (!admin) {
    fail("Somente um administrador pode excluir mídias sem mensagem vinculada.");
  }

  // Manter a referência até o Storage confirmar a remoção permite repetir a operação.
  const removed = await supabaseAdmin.storage.from(mediaBucket).remove([path]);
  if (removed.error) fail("Não foi possível excluir o arquivo. Tente novamente.");
  const deleted = await table("chatbot_contact_files")
    .delete()
    .eq("organization_id", organizationId)
    .eq("contact_id", contactId)
    .eq("id", fileId)
    .eq("storage_path", path)
    .select("id")
    .maybeSingle();
  if (deleted.error || !deleted.data) fail("Arquivo removido. Tente novamente para concluir a exclusão da ficha.");
  return { messageId };
}

export async function renameChatbotContactFile(userId: string, fileId: string, name: string) {
  const clean = catalogName(name, 80);
  if (!clean) fail("Informe o nome da mídia.");
  const { organizationId } = await membership(userId, "inbox");
  const updated = await table("chatbot_contact_files")
    .update({ name: clean })
    .eq("id", fileId)
    .eq("organization_id", organizationId)
    .select("id")
    .maybeSingle();
  if (updated.error) fail(schemaMessage(updated.error.message));
  if (!updated.data) fail("Essa mídia não pertence à sua empresa.");
  return { name: clean };
}

export async function chatbotContactFileUrl(userId: string, fileId: string) {
  const { organizationId } = await membership(userId, "inbox");
  const file = await table("chatbot_contact_files")
    .select("id, name, storage_path")
    .eq("id", fileId)
    .eq("organization_id", organizationId)
    .maybeSingle();
  if (file.error) fail(schemaMessage(file.error.message));
  if (!file.data) fail("Essa mídia não pertence à sua empresa.");
  const path = cell(file.data, "storage_path");
  if (!path) fail("Não foi possível abrir essa mídia.");
  const signed = await supabaseAdmin.storage.from(mediaBucket).createSignedUrl(path, 60 * 10);
  if (signed.error || !signed.data?.signedUrl) fail("Não foi possível abrir essa mídia.");
  return { url: signed.data.signedUrl, name: cell(file.data, "name") };
}

export async function setChatbotContactStage(userId: string, contactId: string, stageName: string) {
  const clean = stageName.trim();
  const { organizationId } = await membership(userId, "inbox");
  await ownedContact(organizationId, contactId);
  if (clean) {
    const stages = await rows(table("chatbot_stages").select("name").eq("organization_id", organizationId));
    if (!stages.some((row) => cell(row, "name") === clean)) fail("Escolha uma etapa do kanban.");
  }
  const stagePatch: Record<string, unknown> = { stage_name: clean || null, stage_set_by: clean ? userId : null };
  let updated = await table("chatbot_contacts").update(stagePatch).eq("id", contactId).eq("organization_id", organizationId).select("id").maybeSingle();
  if (updated.error && /stage_set_by/i.test(updated.error.message)) {
    updated = await table("chatbot_contacts")
      .update({ stage_name: clean || null })
      .eq("id", contactId)
      .eq("organization_id", organizationId)
      .select("id")
      .maybeSingle();
  }
  if (updated.error) fail(schemaMessage(updated.error.message));
  if (!updated.data) fail("Esse contato não pertence à sua empresa.");
  const tag = clean ? await grantSuccessTag(organizationId, contactId, clean) : null;
  return { stage: clean, tag };
}

export async function setChatbotContactOrigin(userId: string, contactId: string, value: string) {
  const { organizationId } = await membership(userId, "inbox");
  await ownedContact(organizationId, contactId);
  const selected = leadOriginSelection(value);
  const campaigns = selected ? await activeAdCampaigns(organizationId) : [];
  const match = selected ? campaigns.find((item) => item.platform === selected.platform && item.id === selected.id) : null;
  if (selected && !match) fail("Escolha uma campanha ativa.");
  const updated = await table("chatbot_contacts")
    .update({
      origin_campaign_id: match?.id ?? null,
      origin_campaign_platform: match?.platform ?? null,
      origin_campaign_name: match?.name ?? null,
    })
    .eq("id", contactId)
    .eq("organization_id", organizationId)
    .select("id")
    .maybeSingle();
  if (updated.error && /origin_campaign|schema cache|does not exist|PGRST205/i.test(updated.error.message)) {
    fail("A origem do lead ainda não está disponível.");
  }
  if (updated.error) fail(schemaMessage(updated.error.message));
  if (!updated.data) fail("Esse contato não pertence à sua empresa.");
  return { origin: match };
}

export async function setChatbotContactBots(userId: string, contactId: string, disabled: boolean) {
  const { organizationId } = await membership(userId, "inbox");
  await ownedContact(organizationId, contactId);
  const updated = await table("chatbot_contacts")
    .update({ bots_disabled: disabled })
    .eq("id", contactId)
    .eq("organization_id", organizationId)
    .select("id")
    .maybeSingle();
  if (updated.error) fail(schemaMessage(updated.error.message));
  if (!updated.data) fail("Esse contato não pertence à sua empresa.");
  const conversations = table("chatbot_conversations").update({ bot_paused: disabled }).eq("organization_id", organizationId).eq("contact_id", contactId);
  const paused = disabled ? await conversations : await conversations.is("assignee_id", null);
  if (paused.error) fail(schemaMessage(paused.error.message));
  return { disabled };
}

export async function setChatbotContactTags(userId: string, contactId: string, tagIds: string[]) {
  const { organizationId } = await membership(userId, "inbox");
  await ownedContact(organizationId, contactId);
  await replaceContactLinks("chatbot_contact_tags", "tag_id", "chatbot_tags", organizationId, contactId, tagIds);
  return { saved: true as const };
}

export async function setChatbotContactProducts(userId: string, contactId: string, productIds: string[]) {
  const { organizationId } = await membership(userId, "inbox");
  await ownedContact(organizationId, contactId);
  await replaceContactLinks("chatbot_contact_products", "product_id", "chatbot_products", organizationId, contactId, productIds);
  return { saved: true as const };
}

function assertRunnableFlow(graph: ReturnType<typeof editorGraph>) {
  const triggers = graph.nodes.filter((node) => node.kind === "Gatilho");
  const actions = graph.nodes.filter((node) => node.kind === "Ação");
  if (!triggers.length || !actions.length) fail("Adicione pelo menos um gatilho e uma ação.");
  const incoming = new Set(graph.edges.map((edge) => edge.target));
  if (graph.nodes.some((node) => node.kind !== "Gatilho" && !incoming.has(node.id))) fail("Ligue cada bloco ao gatilho antes de gravar.");
  if (graph.nodes.some((node) => node.label === "Fazer pergunta" && !node.content.trim())) {
    fail("Escreva o texto dos blocos de pergunta.");
  }
  if (graph.nodes.some((node) => node.label === "Enviar mensagem" && !node.content.trim() && !flowMedia(node.media))) {
    fail("Escreva o texto ou anexe imagem, áudio ou vídeo nos blocos de mensagem.");
  }
  if (graph.nodes.some((node) => node.label === "Menu" && (!node.content.trim() || !flowMenuOptions(node.options).length))) {
    fail("Escreva o texto do menu e pelo menos uma opção.");
  }
  if (graph.nodes.some((node) => node.label === "Adicionar etiqueta" && !node.content.trim())) fail("Escolha a etiqueta do bloco.");
  if (graph.nodes.some((node) => (node.label === "Kanban" || node.label === "Criar oportunidade") && !node.content.trim())) {
    fail("Escolha a etapa do kanban.");
  }
}

function flowGraph(value: unknown) {
  const record = value && typeof value === "object" ? (value as Record<string, unknown>) : {};
  const nodes = Array.isArray(record["nodes"]) ? record["nodes"] : [];
  const edges = Array.isArray(record["edges"]) ? record["edges"] : [];
  return {
    nodes: nodes.slice(0, 80).flatMap((item) => {
      const row = item && typeof item === "object" ? (item as Record<string, unknown>) : {};
      const id = cell(row, "id");
      const label = cell(row, "label");
      if (!id || !label) return [];
      const media = flowMedia(row["media"]);
      const options = flowMenuOptions(row["options"]);
      return [{ id, label, kind: cell(row, "kind"), content: cell(row, "content").slice(0, 1000), ...(media ? { media } : {}), ...(options.length ? { options } : {}) }];
    }),
    edges: edges.slice(0, 120).flatMap((item) => {
      const row = item && typeof item === "object" ? (item as Record<string, unknown>) : {};
      const source = cell(row, "source");
      const target = cell(row, "target");
      if (!source || !target) return [];
      const handle = flowSourceHandle(row["sourceHandle"]);
      return [{ source, target, ...(handle ? { sourceHandle: handle } : {}) }];
    }),
  };
}

function editorGraph(value: unknown) {
  const record = value && typeof value === "object" ? (value as Record<string, unknown>) : {};
  const nodes = Array.isArray(record["nodes"]) ? record["nodes"] : [];
  const edges = Array.isArray(record["edges"]) ? record["edges"] : [];
  return {
    nodes: nodes.slice(0, 80).flatMap((item) => {
      const row = item && typeof item === "object" ? (item as Record<string, unknown>) : {};
      const id = cell(row, "id");
      const label = cell(row, "label");
      if (!id || !label) return [];
      const media = flowMedia(row["media"]);
      const options = flowMenuOptions(row["options"]);
      return [{ id, label, kind: cell(row, "kind") || "Ação", content: cell(row, "content").slice(0, 1000), x: Number(row["x"]) || 0, y: Number(row["y"]) || 0, ...(media ? { media } : {}), ...(options.length ? { options } : {}) }];
    }),
    edges: edges.slice(0, 120).flatMap((item) => {
      const row = item && typeof item === "object" ? (item as Record<string, unknown>) : {};
      const source = cell(row, "source");
      const target = cell(row, "target");
      if (!source || !target) return [];
      const handle = flowSourceHandle(row["sourceHandle"]);
      return [{ id: cell(row, "id") || `${source}-${target}`, source, target, ...(handle ? { sourceHandle: handle } : {}) }];
    }),
    launch: flowLaunch(record),
    connectionIds: flowConnectionIds(record),
  };
}

async function forgetFlowRun(organizationId: string, conversationId: string) {
  try {
    await (table("chatbot_flow_runs").delete().eq("conversation_id", conversationId).eq("organization_id", organizationId) as unknown as Promise<unknown>);
  } catch {
    return;
  }
}

function readFlowRun(row: Record<string, unknown> | null | undefined): FlowRun | null {
  const status = cell(row, "status");
  if (status !== "waiting" && status !== "delay" && status !== "done") return null;
  const waitUntil = Date.parse(cell(row, "wait_until"));
  return {
    flowId: cell(row, "flow_id"),
    nodeId: cell(row, "node_id"),
    status,
    waitUntil: Number.isFinite(waitUntil) ? waitUntil : 0,
    lastAnswer: cell(row, "last_answer"),
  };
}

async function loadActiveFlows(organizationId: string): Promise<SavedFlow[]> {
  return loadOrganizationFlows(organizationId, true);
}

async function loadSavedFlows(organizationId: string): Promise<SavedFlow[]> {
  return loadOrganizationFlows(organizationId, false);
}

async function loadOrganizationFlows(organizationId: string, activeOnly: boolean): Promise<SavedFlow[]> {
  const query = table("chatbot_flows").select("id, name, graph, active").eq("organization_id", organizationId).order("updated_at", { ascending: false });
  const loaded = await rowsOrMissing(activeOnly ? query.eq("active", true) : query);
  if (loaded.missing) return [];
  return loaded.rows
    .filter((row) => !activeOnly || row["active"] === true)
    .map((row) => ({
      id: cell(row, "id"),
      name: cell(row, "name"),
      launch: flowLaunch(row["graph"]),
      connectionIds: flowConnectionIds(row["graph"]),
      graph: flowGraph(row["graph"]),
    }));
}

async function showBotPresence(instanceName: string, number: string, text: string, audio = false) {
  if (!instanceName || !number) return;
  const cue = botPresenceCue({ text, audio });
  try {
    await evo(`/chat/sendPresence/${encodeURIComponent(instanceName)}`, "POST", { number, presence: cue.presence, delay: cue.delay }, cue.delay + 8000);
  } catch {
    return;
  }
}

function flowDestinations(phone: string) {
  return flowSendAddresses(phone, phoneLids);
}

async function sendFlowText(connection: Record<string, unknown>, organizationId: string, conversationId: string, contactId: string, text: string, skipPresence = false) {
  if (!text || cell(connection, "status") !== "connected") return false;
  const contact = await table("chatbot_contacts").select("phone").eq("id", contactId).eq("organization_id", organizationId).maybeSingle();
  const phone = cell(contact.data, "phone");
  if (!phone) return false;
  const instanceName = cell(connection, "instance_name");
  let sent: unknown = null;
  for (const number of flowDestinations(phone)) {
    if (!skipPresence) void showBotPresence(instanceName, number, text);
    try {
      sent = await evo(`/message/sendText/${encodeURIComponent(instanceName)}`, "POST", whatsappTextPayload(number, text));
      break;
    } catch {
      sent = null;
    }
  }
  if (!sent) return false;
  await insertFlowMessage(organizationId, conversationId, text, readMessageId(sent));
  return true;
}

async function insertFlowMessage(organizationId: string, conversationId: string, text: string, externalId: string, media?: { kind: FlowMedia["kind"]; mime: string }) {
  const row = {
    organization_id: organizationId,
    conversation_id: conversationId,
    text,
    direction: "out",
    status: "sent",
    external_id: externalId || null,
  };
  const saved = await table("chatbot_messages")
    .insert(media ? { ...row, media_kind: media.kind, media_mime: media.mime } : row)
    .select("id")
    .maybeSingle();
  if (saved.error && media && /media_kind|media_mime/i.test(saved.error.message)) {
    await table("chatbot_messages").insert(row).select("id").maybeSingle();
  }
}

function flowMediaExtension(mime: string, kind: FlowMedia["kind"]) {
  if (mime === "image/png") return "png";
  if (mime === "image/webp") return "webp";
  if (mime === "image/gif") return "gif";
  if (mime === "video/webm" || mime === "audio/webm") return "webm";
  if (mime === "video/quicktime") return "mov";
  if (mime === "video/3gpp") return "3gp";
  if (mime === "audio/mpeg") return "mp3";
  if (mime === "audio/mp4") return "m4a";
  if (mime === "audio/aac") return "aac";
  if (mime === "audio/opus") return "opus";
  if (mime === "audio/wav") return "wav";
  if (kind === "video") return "mp4";
  if (kind === "audio") return "ogg";
  return "jpg";
}

function flowMediaMime(name: string, mime: string) {
  const clean = mime.split(";")[0]?.trim().toLowerCase() ?? "";
  if (mediaMimeTypes.includes(clean)) return clean;
  const extension = name.split(".").pop()?.toLowerCase() ?? "";
  const fromName: Record<string, string> = {
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    png: "image/png",
    webp: "image/webp",
    gif: "image/gif",
    mp4: "video/mp4",
    mov: "video/quicktime",
    "3gp": "video/3gpp",
    webm: "video/webm",
    mp3: "audio/mpeg",
    ogg: "audio/ogg",
    m4a: "audio/mp4",
    aac: "audio/aac",
    opus: "audio/opus",
    wav: "audio/wav",
  };
  return fromName[extension] ?? "";
}

async function sendFlowMedia(connection: Record<string, unknown>, organizationId: string, conversationId: string, contactId: string, text: string, media: FlowMedia) {
  if (cell(connection, "status") !== "connected") return false;
  if (!media.path.startsWith(`${organizationId}/flows/`)) return false;
  const contact = await table("chatbot_contacts").select("phone").eq("id", contactId).eq("organization_id", organizationId).maybeSingle();
  const phone = cell(contact.data, "phone");
  if (!phone) return false;
  const downloaded = await supabaseAdmin.storage.from(mediaBucket).download(media.path);
  if (downloaded.error || !downloaded.data) return false;
  const base64 = Buffer.from(await downloaded.data.arrayBuffer()).toString("base64");
  const instanceName = cell(connection, "instance_name");
  const instance = encodeURIComponent(instanceName);
  let sent: unknown = null;
  for (const number of flowDestinations(phone)) {
    try {
      if (media.kind === "audio") {
        await showBotPresence(instanceName, number, text, true);
        sent = await evo(`/message/sendWhatsAppAudio/${instance}`, "POST", whatsappFlowAudioPayload(number, base64), 60000);
      } else {
        await showBotPresence(instanceName, number, text);
        sent = await evo(
          `/message/sendMedia/${instance}`,
          "POST",
          { number, mediatype: media.kind, mimetype: media.mime, caption: text, media: base64, fileName: media.name },
          60000,
        );
      }
      break;
    } catch {
      sent = null;
    }
  }
  if (!sent) return false;
  if (media.kind === "audio") {
    await insertFlowMessage(organizationId, conversationId, "[áudio]", readMessageId(sent), { kind: "audio", mime: media.mime });
    if (text.trim() && text.trim() !== media.name.trim()) await sendFlowText(connection, organizationId, conversationId, contactId, text, true);
    return true;
  }
  await insertFlowMessage(organizationId, conversationId, text || (media.kind === "video" ? "[vídeo]" : "[imagem]"), readMessageId(sent), {
    kind: media.kind,
    mime: media.mime,
  });
  return true;
}

async function addFlowTag(organizationId: string, contactId: string, name: string) {
  const clean = catalogName(name, 32);
  if (!clean) return;
  const existing = await table("chatbot_tags").select("id").eq("organization_id", organizationId).eq("name", clean).maybeSingle();
  const tagId = cell(existing.data, "id");
  if (!tagId) return;
  const linked = await table("chatbot_contact_tags")
    .insert({ contact_id: contactId, tag_id: tagId, organization_id: organizationId })
    .select("contact_id")
    .maybeSingle();
  if (linked.error && !duplicate(linked.error)) return;
}

async function saveFlowPhone(organizationId: string, contactId: string, text: string) {
  const next = attendancePhone(text);
  if (!next) return;
  const current = await table("chatbot_contacts").select("phone").eq("id", contactId).eq("organization_id", organizationId).maybeSingle();
  if (current.error) return;
  const phone = cell(current.data, "phone");
  if (whatsappGroupJid(phone) || sameWhatsappAccount(phone, next)) return;
  const known = await rowsOrMissing(table("chatbot_contacts").select("id, phone").eq("organization_id", organizationId));
  if (known.missing) return;
  if (known.rows.some((row) => cell(row, "id") !== contactId && sameChatbotContact(cell(row, "phone"), next))) return;
  await table("chatbot_contacts").update({ phone: next }).eq("id", contactId).eq("organization_id", organizationId);
}

async function saveFlowDocument(organizationId: string, contactId: string, field: "document" | "rg", text: string) {
  const stored = field === "document" ? documentDigits(text) : rgDigits(text);
  if (!stored) return;
  await table("chatbot_contacts").update({ [field]: stored }).eq("id", contactId).eq("organization_id", organizationId);
}

async function saveFlowAnswer(organizationId: string, contactId: string, field: CrmSaveField, text: string) {
  if (field === "name") {
    const name = catalogName(text, 80);
    if (!name) return;
    await table("chatbot_contacts").update({ name, name_edited: true }).eq("id", contactId).eq("organization_id", organizationId);
    return;
  }
  if (field === "phone") {
    await saveFlowPhone(organizationId, contactId, text);
    return;
  }
  if (field === "document" || field === "rg") {
    await saveFlowDocument(organizationId, contactId, field, text);
    return;
  }
  await appendFlowNote(organizationId, contactId, text);
}

async function appendFlowNote(organizationId: string, contactId: string, text: string) {
  const current = await table("chatbot_contacts").select("bot_note").eq("id", contactId).eq("organization_id", organizationId).maybeSingle();
  if (current.error) return;
  const next = contactNoteText([cell(current.data, "bot_note"), text].filter(Boolean).join(" "));
  await table("chatbot_contacts").update({ bot_note: next }).eq("id", contactId).eq("organization_id", organizationId);
}

function contactNoteText(value: string) {
  return value.replace(/\s+/g, " ").trim().slice(0, 300);
}

async function moveContactToKanbanStage(organizationId: string, contactId: string, stageName: string) {
  try {
    const wanted = stageName.trim();
    if (wanted.length < 2) return;
    const stages = await rowsOrMissing(
      table("chatbot_stages").select("id, name, position").eq("organization_id", organizationId).order("position", { ascending: true }),
    );
    let stored = wanted;
    if (!stages.missing) {
      const match = stages.rows.find((row) => cell(row, "name").localeCompare(wanted, "pt-BR", { sensitivity: "accent" }) === 0);
      if (match) {
        stored = cell(match, "name");
      } else {
        const success = stages.rows.find((row) => protectedKanbanStage(cell(row, "name")));
        const position = success ? Number(cell(success, "position")) : stages.rows.length;
        const nextPosition = Number.isFinite(position) ? position : stages.rows.length;
        if (success && Number.isFinite(position)) {
          for (const row of [...stages.rows].reverse()) {
            const current = Number(cell(row, "position"));
            if (!Number.isFinite(current) || current < position) continue;
            await table("chatbot_stages").update({ position: current + 1 }).eq("id", cell(row, "id"));
          }
        }
        const inserted = await table("chatbot_stages")
          .insert({ organization_id: organizationId, name: wanted, position: nextPosition })
          .select("id")
          .maybeSingle();
        if (inserted.error && !duplicate(inserted.error)) return;
      }
    }
    await table("chatbot_contacts").update({ stage_name: stored }).eq("id", contactId).eq("organization_id", organizationId);
    await grantSuccessTag(organizationId, contactId, stored);
  } catch (error) {
    console.error("chatbot_stage", error instanceof Error ? error.message : "falha ao mover etapa");
  }
}

async function assignFlowStage(organizationId: string, contactId: string, name: string) {
  const clean = name.trim().slice(0, 40);
  if (clean.length < 2) return;
  const stages = await rowsOrMissing(table("chatbot_stages").select("name").eq("organization_id", organizationId));
  if (!stages.missing && !stages.rows.some((row) => cell(row, "name") === clean)) return;
  await table("chatbot_contacts").update({ stage_name: clean }).eq("id", contactId).eq("organization_id", organizationId);
  await grantSuccessTag(organizationId, contactId, clean);
}

async function flowVariableValues(organizationId: string, contactId: string) {
  const contact = await table("chatbot_contacts").select("name, phone").eq("id", contactId).eq("organization_id", organizationId).maybeSingle();
  const phone = cell(contact.data, "phone");
  const identity = await contactIdentity(organizationId, contactId).catch(() => null);
  return {
    Nome: cell(contact.data, "name"),
    WhatsApp: clientPhoneLabel(phone),
    "CPF/CNPJ": identity?.showDocument && identity.document ? applyMask("doc", identity.document) : "",
    RG: identity?.showRg && identity.rg ? applyMask("rg", identity.rg) : "",
  };
}

async function sendFlowMenu(connection: Record<string, unknown>, organizationId: string, conversationId: string, contactId: string, text: string, options: FlowMenuOption[]) {
  if (!text || !options.length || cell(connection, "status") !== "connected") return false;
  const contact = await table("chatbot_contacts").select("phone").eq("id", contactId).eq("organization_id", organizationId).maybeSingle();
  const phone = cell(contact.data, "phone");
  if (!phone) return false;
  const instanceName = cell(connection, "instance_name");
  const menuText = flowMenuButtonText(text);
  const buttons = options.map((option) => ({ type: "reply", displayText: option.label, id: option.id }));
  let sent: unknown = null;
  for (const number of flowDestinations(phone)) {
    try {
      const response = await evo(`/message/sendButtons/${encodeURIComponent(instanceName)}`, "POST", {
        number,
        title: menuText.title,
        description: menuText.description,
        footer: menuText.footer,
        buttons,
      });
      if (response && !isGhostButtonResponse(response)) {
        sent = response;
        break;
      }
    } catch {
      sent = null;
    }
  }
  if (!sent) return false;
  await insertFlowMessage(organizationId, conversationId, [text, ...options.map((option) => option.label)].join("\n"), readMessageId(sent));
  return true;
}

async function applyFlowActions(connection: Record<string, unknown>, organizationId: string, conversationId: string, contactId: string, actions: FlowAction[]) {
  const values = actions.some((action) => action.type === "send" || action.type === "menu") ? await flowVariableValues(organizationId, contactId) : {};
  let delivered = 0;
  for (const action of actions) {
    try {
      if (action.type === "send") {
        const text = fillFlowVariables(action.text, values);
        const sent = action.media
          ? await sendFlowMedia(connection, organizationId, conversationId, contactId, text, action.media)
          : await sendFlowText(connection, organizationId, conversationId, contactId, text);
        if (sent) delivered += 1;
      }
      if (action.type === "menu" && (await sendFlowMenu(connection, organizationId, conversationId, contactId, fillFlowVariables(action.text, values), action.options))) {
        delivered += 1;
      }
      if (action.type === "tag") await addFlowTag(organizationId, contactId, action.name);
      if (action.type === "save") await saveFlowAnswer(organizationId, contactId, action.field, action.text);
      if (action.type === "stage") await assignFlowStage(organizationId, contactId, action.name);
      if (action.type === "queue") {
        const patch: Record<string, unknown> = {
          status: "queue",
          assignee_id: null,
          bot_paused: true,
          queued_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        };
        for (let attempt = 0; attempt < 3; attempt += 1) {
          const updated = await table("chatbot_conversations").update(patch).eq("id", conversationId).eq("organization_id", organizationId).select("id").maybeSingle();
          if (!updated.error) break;
          const missing = updated.error.message.match(/queued_at|bot_paused/i);
          if (!missing) break;
          const key = missing[0].toLowerCase();
          if (!(key in patch)) break;
          delete patch[key];
        }
      }
      if (action.type === "pause") {
        await table("chatbot_conversations").update({ bot_paused: true, updated_at: new Date().toISOString() }).eq("id", conversationId).eq("organization_id", organizationId);
      }
      if (action.type === "stop") {
        await table("chatbot_contacts").update({ bots_disabled: true }).eq("id", contactId).eq("organization_id", organizationId);
        await table("chatbot_conversations").update({ bot_paused: true, updated_at: new Date().toISOString() }).eq("organization_id", organizationId).eq("contact_id", contactId);
      }
    } catch (error) {
      console.error("chatbot_flow", error instanceof Error ? error.message : "falha");
    }
  }
  return delivered;
}

function flowRunPatch(organizationId: string, conversationId: string, run: FlowRun) {
  return {
    organization_id: organizationId,
    conversation_id: conversationId,
    flow_id: run.flowId,
    node_id: run.nodeId,
    status: run.status,
    wait_until: run.waitUntil ? new Date(run.waitUntil).toISOString() : null,
    last_answer: run.lastAnswer,
    updated_at: new Date().toISOString(),
  };
}

async function claimFlowRun(organizationId: string, conversationId: string, seen: FlowRun | null, next: FlowRun) {
  const patch = flowRunPatch(organizationId, conversationId, next);
  if (!seen) {
    const inserted = await table("chatbot_flow_runs").insert(patch).select("conversation_id").maybeSingle();
    if (inserted.data) return true;
    if (duplicate(inserted.error)) return false;
    return true;
  }
  const updated = await table("chatbot_flow_runs")
    .update(patch)
    .eq("conversation_id", conversationId)
    .eq("organization_id", organizationId)
    .eq("flow_id", seen.flowId)
    .eq("node_id", seen.nodeId)
    .eq("status", seen.status)
    .select("conversation_id")
    .maybeSingle();
  if (updated.error) return true;
  return Boolean(updated.data);
}

async function restoreFlowRun(organizationId: string, conversationId: string, seen: FlowRun | null) {
  if (!seen) {
    await table("chatbot_flow_runs").delete().eq("conversation_id", conversationId).eq("organization_id", organizationId);
    return;
  }
  await table("chatbot_flow_runs").update(flowRunPatch(organizationId, conversationId, seen)).eq("conversation_id", conversationId).eq("organization_id", organizationId);
}

async function rememberFlowRun(organizationId: string, conversationId: string, seen: FlowRun | null, next: FlowRun) {
  if (await claimFlowRun(organizationId, conversationId, seen, next)) return;
  const patch = flowRunPatch(organizationId, conversationId, next);
  const updated = await table("chatbot_flow_runs").update(patch).eq("conversation_id", conversationId).eq("organization_id", organizationId).select("conversation_id").maybeSingle();
  if (updated.data || updated.error) return;
  await table("chatbot_flow_runs").insert(patch);
}

async function organizationBusinessHours(organizationId: string) {
  const settings = await table("organizations").select("chatbot_business_hours").eq("id", organizationId).maybeSingle();
  if (settings.error) return defaultBusinessHours();
  return businessHours(settings.data?.["chatbot_business_hours"]);
}

async function executeConversationFlow(connection: Record<string, unknown>, organizationId: string, conversationId: string, contactId: string, text: string, manualFlowId = "") {
  return queueByKey(`flow:${conversationId}`, () => executeConversationFlowOnce(connection, organizationId, conversationId, contactId, text, manualFlowId));
}

async function savedFlowById(organizationId: string, flowId: string) {
  const row = await table("chatbot_flows").select("id, name, graph").eq("id", flowId).eq("organization_id", organizationId).maybeSingle();
  if (row.error) {
    if (/schema cache|does not exist|PGRST205/i.test(row.error.message)) return null;
    fail(schemaMessage(row.error.message));
  }
  if (!row.data) return null;
  return {
    id: cell(row.data, "id"),
    name: cell(row.data, "name"),
    launch: flowLaunch(row.data["graph"]),
    connectionIds: flowConnectionIds(row.data["graph"]),
    graph: flowGraph(row.data["graph"]),
  };
}

async function executeConversationFlowOnce(connection: Record<string, unknown>, organizationId: string, conversationId: string, contactId: string, text: string, manualFlowId = "") {
  const connectionId = cell(connection, "id");
  const allActive = await loadActiveFlows(organizationId);
  const active = flowsForConnection(allActive, connectionId);
  if (!active.length && allActive.length) {
    console.info("nex.chatbot.flow_skip", {
      organizationId,
      connectionId,
      activeFlows: allActive.length,
      matchedFlows: 0,
      reason: "no_flow_for_connection",
    });
  }
  const manualFlow = manualFlowId ? await savedFlowById(organizationId, manualFlowId) : null;
  if (manualFlow && !flowMatchesConnection(manualFlow, connectionId)) {
    return { sent: false, owned: false };
  }
  const flows = manualFlow && !active.some((flow) => flow.id === manualFlow.id) ? [...active, manualFlow] : [...active];
  const stored = await table("chatbot_flow_runs").select("flow_id, node_id, status, wait_until, last_answer, updated_at").eq("conversation_id", conversationId).maybeSingle();
  const storedRow = stored.error && /updated_at/i.test(stored.error.message)
    ? await table("chatbot_flow_runs").select("flow_id, node_id, status, wait_until, last_answer").eq("conversation_id", conversationId).maybeSingle()
    : stored;
  if (storedRow.error && /schema cache|does not exist|PGRST205/i.test(storedRow.error.message)) return { sent: false, owned: false };
  const storedRun = readFlowRun(storedRow.data);
  const storedAt = Date.parse(cell(storedRow.data, "updated_at"));
  if (storedRun && !flows.some((flow) => flow.id === storedRun.flowId)) {
    const saved = await savedFlowById(organizationId, storedRun.flowId);
    if (saved) flows.push(saved);
  }
  const manual = Boolean(manualFlowId);
  if (!flows.length && manual) return { sent: false, owned: false };
  const hasOutbound = await conversationHasOutbound(conversationId);
  if (freshRunBlocksResend({ manual, hasOutbound, updatedAt: Number.isFinite(storedAt) ? storedAt : null, now: Date.now() })) {
    return { sent: false, owned: true, plannedSend: false };
  }
  let seen = storedRun;
  if (!manual && !hasOutbound && storedRun) {
    await restoreFlowRun(organizationId, conversationId, null);
    seen = null;
  }
  const run = inboundFlowRun(seen, hasOutbound);
  const hours = await organizationBusinessHours(organizationId);
  const outsideHours = outsideBusinessHours(Date.now(), hours);
  const at = Date.now();
  let chosen = manual ? chooseFlow(flows, { text, outsideHours, run, manualFlowId }) : null;
  let step = chosen ? stepFlow(chosen, null, { text, at, outsideHours, manual: true }) : { actions: [], run: null };
  if (!manual) {
    const started = startInboundFlow(flows, { text, outsideHours, run, at });
    if (!started) {
      console.info("nex.chatbot.flow_skip", {
        organizationId,
        connectionId,
        matchedFlows: flows.length,
        reason: "no_trigger_match",
        textPreview: text.slice(0, 80),
      });
      return { sent: false, owned: false };
    }
    chosen = started.flow;
    step = started.step;
    if (started.restart) seen = null;
    if (!run || started.restart) {
      await table("chatbot_conversations").update({ bot_paused: false }).eq("id", conversationId).eq("organization_id", organizationId);
    }
  }
  if (!chosen) return { sent: false, owned: false };
  if (!step.actions.length && !step.run) return { sent: false, owned: false };
  const samePlace = Boolean(
    seen &&
      step.run &&
      seen.flowId === step.run.flowId &&
      seen.nodeId === step.run.nodeId &&
      seen.status === step.run.status &&
      !step.actions.length,
  );
  if (samePlace && !manual) return { sent: false, owned: true, plannedSend: false };
  if (step.run) {
    if (manual) await rememberFlowRun(organizationId, conversationId, seen, step.run);
    else {
      const claimed = await claimFlowRun(organizationId, conversationId, seen, step.run);
      if (!flowClaimAllowsSend(claimed)) return { sent: false, owned: true, plannedSend: false };
    }
  }
  const delivered = await applyFlowActions(connection, organizationId, conversationId, contactId, step.actions);
  const plannedSend = step.actions.some((action) => action.type === "send" || action.type === "menu");
  if (plannedSend && delivered === 0) {
    await restoreFlowRun(organizationId, conversationId, seen);
    return { sent: false, plannedSend: true, owned: false };
  }
  return {
    sent: delivered > 0,
    plannedSend,
    owned: delivered > 0 || (!plannedSend && (step.actions.length > 0 || step.run?.status === "waiting" || step.run?.status === "delay")),
  };
}

async function runIncomingFlow(connection: Record<string, unknown>, organizationId: string, conversationId: string, contactId: string, text: string) {
  try {
    const conversation = await table("chatbot_conversations").select("id").eq("id", conversationId).eq("organization_id", organizationId).maybeSingle();
    if (conversation.error || !conversation.data) return false;
    const result = await executeConversationFlow(connection, organizationId, conversationId, contactId, text);
    return result.sent || result.owned;
  } catch {
    return false;
  }
}

async function resumeDueFlows(organizationId: string, exceptConversationId = "") {
  try {
    const due = await rowsOrMissing(
      table("chatbot_flow_runs").select("conversation_id").eq("organization_id", organizationId).eq("status", "delay").lte("wait_until", new Date().toISOString()).limit(20),
    );
    if (due.missing) return;
    for (const row of due.rows) {
      const conversationId = cell(row, "conversation_id");
      if (!conversationId || conversationId === exceptConversationId) continue;
      const conversation = await table("chatbot_conversations").select("contact_id, connection_id").eq("id", conversationId).eq("organization_id", organizationId).maybeSingle();
      if (conversation.error || !conversation.data) continue;
      const connection = await table("chatbot_connections").select("*").eq("id", cell(conversation.data, "connection_id")).eq("organization_id", organizationId).maybeSingle();
      if (connection.error || !connection.data) continue;
      await executeConversationFlow(connection.data, organizationId, conversationId, cell(conversation.data, "contact_id"), "");
    }
  } catch {
    return;
  }
}

export async function listChatbotFlows(userId: string) {
  const { organizationId } = await membership(userId, ["inbox", "settings"]);
  await reconcileFlowChannels(organizationId);
  const loaded = await rows(
    table("chatbot_flows").select("id, name, active, graph, updated_at").eq("organization_id", organizationId).order("updated_at", { ascending: false }),
  );
  return loaded.map((row) => {
    const graph = editorGraph(row["graph"]);
    return {
      id: cell(row, "id"),
      name: cell(row, "name"),
      active: row["active"] === true,
      launch: graph.launch,
      connectionIds: graph.connectionIds,
      updatedAt: cell(row, "updated_at"),
      nodes: graph.nodes,
      edges: graph.edges,
    };
  });
}

export async function saveChatbotFlowMedia(userId: string, input: { name: string; mime: string; base64: string }) {
  const mime = flowMediaMime(input.name, input.mime);
  const kind = mime.startsWith("image/") ? "image" : mime.startsWith("video/") ? "video" : mime.startsWith("audio/") ? "audio" : "";
  if (!kind || !mediaMimeTypes.includes(mime)) fail("Envie uma imagem, um áudio ou um vídeo.");
  const bytes = Buffer.from(input.base64.replace(/^data:[^;]+;base64,/, ""), "base64");
  if (!bytes.length) fail("Não foi possível ler o arquivo.");
  if (bytes.length > 16 * 1024 * 1024) fail("A mídia pode ter no máximo 16 MB.");
  const { organizationId } = await membership(userId, "settings");
  await ensureMediaBucket();
  const extension = flowMediaExtension(mime, kind);
  const id = crypto.randomUUID();
  const path = `${organizationId}/flows/${id}.${extension}`;
  const name = input.name.replace(/[^\w.\- ()]+/g, "").trim().slice(0, 80) || `midia.${extension}`;
  const uploaded = await supabaseAdmin.storage.from(mediaBucket).upload(path, bytes, { contentType: mime, upsert: false });
  if (uploaded.error) fail("Não foi possível guardar a mídia do bot.");
  const media = flowMedia({ kind, name, mime, path });
  if (!media) fail("Não foi possível guardar a mídia do bot.");
  return media;
}

export async function saveChatbotFlow(
  userId: string,
  input: {
    id: string;
    name: string;
    active: boolean;
    launch?: string;
    connectionIds?: string[];
    nodes: { id: string; label: string; kind: string; content: string; x: number; y: number }[];
    edges: { id: string; source: string; target: string }[];
  },
) {
  const name = catalogName(input.name, 80);
  if (!name) fail("O bot precisa de um nome com 2 a 80 caracteres.");
  let connectionIds = flowConnectionIds({ connectionIds: input.connectionIds ?? [] });
  const { organizationId } = await membership(userId, "settings");
  if (connectionIds.length) {
    const channels = await rows(table("chatbot_connections").select("id").eq("organization_id", organizationId));
    const known = new Set(channels.map((row) => cell(row, "id")));
    // Canal excluído/recriado permanece no fluxo ("Canal removido") e bloqueava o save
    // mesmo com o canal atual marcado. Descarta só o id que não existe mais.
    connectionIds = connectionIds.filter((id) => known.has(id));
  }
  const graph = editorGraph({ nodes: input.nodes, edges: input.edges, launch: input.launch, connectionIds });
  if (input.active === true) {
    if (!connectionIds.length) fail("Selecione ao menos um canal para o bot.");
    assertRunnableFlow(graph);
  }
  const id = input.id.trim();
  if (input.active === true && graph.launch !== "manual") {
    const existing = await rows(table("chatbot_flows").select("id, active, graph").eq("organization_id", organizationId));
    const conflict = autoFlowChannelConflict({
      flowId: id,
      connectionIds,
      others: existing.map((row) => ({
        id: cell(row, "id"),
        active: row["active"] === true,
        launch: flowLaunch(row["graph"]),
        connectionIds: flowConnectionIds(row["graph"]),
      })),
    });
    if (conflict) fail(conflict);
  }
  const payload = { name, active: input.active === true, graph, updated_at: new Date().toISOString() };
  if (id) {
    const updated = await table("chatbot_flows").update(payload).eq("id", id).eq("organization_id", organizationId).select("id, active").maybeSingle();
    if (duplicate(updated.error)) fail("Já existe um bot com esse nome.");
    if (updated.error) fail(schemaMessage(updated.error.message));
    if (!updated.data) fail("Esse bot não pertence à sua empresa.");
    return { id, active: updated.data["active"] === true, launch: graph.launch, connectionIds: graph.connectionIds };
  }
  const inserted = await table("chatbot_flows").insert({ ...payload, organization_id: organizationId }).select("id, active").maybeSingle();
  if (duplicate(inserted.error)) fail("Já existe um bot com esse nome.");
  if (inserted.error) fail(schemaMessage(inserted.error.message));
  if (!inserted.data) fail("Não foi possível gravar o bot.");
  return { id: cell(inserted.data, "id"), active: inserted.data["active"] === true, launch: graph.launch, connectionIds: graph.connectionIds };
}

export async function deleteChatbotFlow(userId: string, flowId: string) {
  const id = flowId.trim();
  if (!id) fail("Selecione o fluxo para excluir.");
  const { organizationId } = await membership(userId, "settings");
  const removed = await table("chatbot_flows").delete().eq("id", id).eq("organization_id", organizationId).select("id");
  if (removed.error) fail(schemaMessage(removed.error.message));
  if (!removed.data?.length) fail("Esse fluxo não pertence à sua empresa.");
  return { id };
}

export async function validateChatbotFlow(userId: string, input: { name: string; nodes: unknown; edges: unknown }) {
  await membership(userId, "settings");
  const name = catalogName(input.name, 80);
  if (!name) fail("O bot precisa de um nome com 2 a 80 caracteres.");
  assertRunnableFlow(editorGraph(input));
  return { valid: true as const };
}

export async function previewChatbotFlow(userId: string, input: { name: string; nodes: unknown; edges: unknown; messages: string[] }) {
  const { organizationId } = await membership(userId, "settings");
  const name = catalogName(input.name, 80);
  if (!name) fail("O bot precisa de um nome com 2 a 80 caracteres.");
  assertRunnableFlow(editorGraph(input));
  const messages = input.messages.map((item) => item.trim()).filter(Boolean).slice(0, 12);
  if (!messages.length) fail("Escreva a mensagem do contato para testar.");
  const hours = await organizationBusinessHours(organizationId);
  const outsideHours = outsideBusinessHours(Date.now(), hours);
  return { outsideHours, ...previewFlowTurns(flowGraph(input), messages, outsideHours) };
}

export async function startChatbotFlow(userId: string, conversationId: string, flowId: string) {
  const { organizationId, conversation } = await requireVisibleConversation(userId, conversationId);
  const contactId = cell(conversation, "contact_id");
  if (await contactBotsDisabled(organizationId, contactId)) fail("Os bots estão desativados para este contato.");
  const connection = await ownedConnection(organizationId, cell(conversation, "connection_id"));
  const saved = await savedFlowById(organizationId, flowId);
  if (!saved) fail("Esse bot não está salvo.");
  const started = await executeConversationFlow(connection, organizationId, conversationId, contactId, "", flowId);
  if (!started) fail("Esse bot não tem uma ação ligada ao gatilho.");
  const notice = manualFlowNotice({ plannedSend: started.plannedSend === true, delivered: started.sent, owned: started.owned });
  if (notice) fail(notice);
  return { started: true as const };
}

export async function scheduleChatbotReturn(
  userId: string,
  input: { conversationId: string; flowId: string; date: string; hour: number; minute: number },
) {
  const runAt = returnInstant({ date: input.date, hour: input.hour, minute: input.minute });
  if (!runAt) fail("Escolha uma data e um horário que ainda não passaram.");
  const { organizationId, conversation } = await requireVisibleConversation(userId, input.conversationId);
  const contactId = cell(conversation, "contact_id");
  const flowId = input.flowId.trim();
  const saved = await savedFlowById(organizationId, flowId);
  if (!saved) fail("Escolha um bot configurado.");
  const pending = await table("chatbot_returns")
    .select("id")
    .eq("conversation_id", input.conversationId)
    .eq("organization_id", organizationId)
    .eq("status", "pending")
    .maybeSingle();
  if (pending.error) fail(schemaMessage(pending.error.message));
  const payload = { flow_id: flowId, run_at: runAt, contact_id: contactId, created_by: userId };
  if (pending.data) {
    const updated = await table("chatbot_returns")
      .update(payload)
      .eq("id", cell(pending.data, "id"))
      .eq("status", "pending")
      .select("id")
      .maybeSingle();
    if (updated.error) fail(schemaMessage(updated.error.message));
    if (!updated.data) fail("Não foi possível agendar o retorno.");
    return { id: cell(updated.data, "id"), runAt };
  }
  const inserted = await table("chatbot_returns")
    .insert({ ...payload, organization_id: organizationId, conversation_id: input.conversationId, status: "pending" })
    .select("id")
    .maybeSingle();
  if (inserted.error) fail(schemaMessage(inserted.error.message));
  if (!inserted.data) fail("Não foi possível agendar o retorno.");
  return { id: cell(inserted.data, "id"), runAt };
}

async function enableContactBots(organizationId: string, contactId: string) {
  const updated = await table("chatbot_contacts")
    .update({ bots_disabled: false })
    .eq("id", contactId)
    .eq("organization_id", organizationId)
    .select("id")
    .maybeSingle();
  if (updated.error) throw new Error(schemaMessage(updated.error.message));
  const conversations = table("chatbot_conversations").update({ bot_paused: false }).eq("organization_id", organizationId).eq("contact_id", contactId);
  const paused = await conversations.is("assignee_id", null);
  if (paused.error) throw new Error(schemaMessage(paused.error.message));
}

async function launchScheduledReturn(row: Record<string, unknown>) {
  const organizationId = cell(row, "organization_id");
  const conversationId = cell(row, "conversation_id");
  const conversation = await table("chatbot_conversations")
    .select("contact_id, connection_id")
    .eq("id", conversationId)
    .eq("organization_id", organizationId)
    .maybeSingle();
  if (conversation.error || !conversation.data) throw new Error("conversa ausente");
  const contactId = cell(conversation.data, "contact_id");
  await enableContactBots(organizationId, contactId);
  const connection = await table("chatbot_connections")
    .select("*")
    .eq("id", cell(conversation.data, "connection_id"))
    .eq("organization_id", organizationId)
    .maybeSingle();
  if (connection.error || !connection.data) throw new Error("canal ausente");
  const saved = await savedFlowById(organizationId, cell(row, "flow_id"));
  if (!saved) throw new Error("bot ausente");
  const started = await executeConversationFlow(connection.data, organizationId, conversationId, contactId, "", saved.id);
  if (!started) throw new Error("bot sem ação");
  if (manualFlowNotice({ plannedSend: started.plannedSend === true, delivered: started.sent, owned: started.owned })) throw new Error("bot sem mensagem");
}

let returnRunnerStarted = false;
let returnRunnerBusy = false;

export function startChatbotReturnRunner() {
  if (returnRunnerStarted) return;
  returnRunnerStarted = true;
  const tick = () => {
    if (returnRunnerBusy) return;
    returnRunnerBusy = true;
    void dispatchDueReturns()
      .catch((error: unknown) => {
        console.error("chatbot_return", error instanceof Error ? error.message : "falha");
      })
      .finally(() => {
        returnRunnerBusy = false;
      });
  };
  setTimeout(tick, 15_000).unref();
  setInterval(tick, 30_000).unref();
}

export async function dispatchDueReturns(now = new Date()) {
  const due = await rowsOrMissing(
    table("chatbot_returns")
      .select("id, organization_id, conversation_id, flow_id")
      .eq("status", "pending")
      .lte("run_at", now.toISOString())
      .order("run_at", { ascending: true })
      .limit(20),
  );
  if (due.missing) return;
  for (const row of due.rows) {
    const id = cell(row, "id");
    const claimed = await table("chatbot_returns")
      .update({ status: "sending" })
      .eq("id", id)
      .eq("status", "pending")
      .select("id, organization_id, conversation_id, flow_id")
      .maybeSingle();
    if (claimed.error || !claimed.data) continue;
    try {
      await launchScheduledReturn(claimed.data);
      await table("chatbot_returns").update({ status: "sent", sent_at: new Date().toISOString() }).eq("id", id).eq("status", "sending");
    } catch (error) {
      console.error("chatbot_return", error instanceof Error ? error.message : "falha");
      await table("chatbot_returns").update({ status: "failed", sent_at: new Date().toISOString() }).eq("id", id).eq("status", "sending");
    }
  }
}

export async function listChatbotTags(userId: string): Promise<ChatbotTag[]> {
  const { organizationId } = await membership(userId, "settings");
  const tags = await rows(table("chatbot_tags").select("id, name, color").eq("organization_id", organizationId).order("name", { ascending: true }));
  return tags.map((row) => ({ id: cell(row, "id"), name: cell(row, "name"), color: cell(row, "color") }));
}

export async function saveChatbotTag(userId: string, name: string, color: string) {
  const clean = catalogName(name, 32);
  const ink = tagColorValue(color);
  if (!clean) fail("A etiqueta precisa de um nome com 2 a 32 caracteres.");
  if (!ink) fail("Escolha a cor da etiqueta.");
  const { organizationId } = await membership(userId, "settings");
  const inserted = await table("chatbot_tags")
    .insert({ organization_id: organizationId, name: clean, color: ink })
    .select("id")
    .maybeSingle();
  if (duplicate(inserted.error)) fail("Já existe uma etiqueta com esse nome.");
  if (inserted.error) fail(schemaMessage(inserted.error.message));
  if (!inserted.data) fail("Não foi possível gravar a etiqueta.");
  return { id: cell(inserted.data, "id"), name: clean, color: ink };
}

export async function deleteChatbotTag(userId: string, tagId: string) {
  const { organizationId } = await membership(userId, "settings");
  const current = await table("chatbot_tags").select("id").eq("id", tagId).eq("organization_id", organizationId).maybeSingle();
  if (current.error) fail(schemaMessage(current.error.message));
  if (!current.data) fail("Essa etiqueta não pertence à sua empresa.");
  await done(table("chatbot_tags").delete().eq("id", tagId).eq("organization_id", organizationId));
  return { deleted: true as const };
}

export async function listChatbotQuickReplies(userId: string) {
  const { organizationId } = await membership(userId, ["inbox", "settings"]);
  const replies = await rows(
    table("chatbot_quick_replies").select("id, title, body").eq("organization_id", organizationId).order("title", { ascending: true }),
  );
  return replies.map((row) => ({ id: cell(row, "id"), title: cell(row, "title"), text: cell(row, "body") }));
}

export async function saveChatbotQuickReply(userId: string, title: string, text: string, replyId = "") {
  const cleanTitle = catalogName(title, 80);
  const cleanText = quickReplyText(text);
  if (!cleanTitle) fail("A resposta precisa de um título com 2 a 80 caracteres.");
  if (!cleanText) fail("A resposta precisa de um texto com 2 a 1000 caracteres.");
  const { organizationId } = await membership(userId, "settings");
  const id = replyId.trim();
  if (id) {
    const current = await table("chatbot_quick_replies").select("id").eq("id", id).eq("organization_id", organizationId).maybeSingle();
    if (current.error) fail(schemaMessage(current.error.message));
    if (!current.data) fail("Essa resposta não pertence à sua empresa.");
    const updated = await table("chatbot_quick_replies")
      .update({ title: cleanTitle, body: cleanText })
      .eq("id", id)
      .eq("organization_id", organizationId)
      .select("id")
      .maybeSingle();
    if (duplicate(updated.error)) fail("Já existe uma resposta com esse título.");
    if (updated.error) fail(schemaMessage(updated.error.message));
    if (!updated.data) fail("Não foi possível gravar a resposta.");
    return { id, title: cleanTitle, text: cleanText };
  }
  const inserted = await table("chatbot_quick_replies")
    .insert({ organization_id: organizationId, title: cleanTitle, body: cleanText })
    .select("id")
    .maybeSingle();
  if (duplicate(inserted.error)) fail("Já existe uma resposta com esse título.");
  if (inserted.error) fail(schemaMessage(inserted.error.message));
  if (!inserted.data) fail("Não foi possível gravar a resposta.");
  return { id: cell(inserted.data, "id"), title: cleanTitle, text: cleanText };
}

export async function deleteChatbotQuickReply(userId: string, replyId: string) {
  const { organizationId } = await membership(userId, "settings");
  const current = await table("chatbot_quick_replies").select("id").eq("id", replyId).eq("organization_id", organizationId).maybeSingle();
  if (current.error) fail(schemaMessage(current.error.message));
  if (!current.data) fail("Essa resposta não pertence à sua empresa.");
  await done(table("chatbot_quick_replies").delete().eq("id", replyId).eq("organization_id", organizationId));
  return { deleted: true as const };
}

export async function listChatbotProducts(userId: string): Promise<ChatbotCatalogItem[]> {
  const { organizationId } = await membership(userId, "settings");
  const products = await rows(table("chatbot_products").select("id, name").eq("organization_id", organizationId).order("name", { ascending: true }));
  return products.map((row) => ({ id: cell(row, "id"), name: cell(row, "name") }));
}

export async function saveChatbotProduct(userId: string, name: string) {
  const clean = catalogName(name, 80);
  if (!clean) fail("Informe o produto ou serviço.");
  const { organizationId } = await membership(userId, "settings");
  const inserted = await table("chatbot_products")
    .insert({ organization_id: organizationId, name: clean })
    .select("id")
    .maybeSingle();
  if (duplicate(inserted.error)) fail("Já existe um produto com esse nome.");
  if (inserted.error) fail(schemaMessage(inserted.error.message));
  if (!inserted.data) fail("Não foi possível gravar o produto.");
  return { id: cell(inserted.data, "id"), name: clean };
}

export async function deleteChatbotProduct(userId: string, productId: string) {
  const { organizationId } = await membership(userId, "settings");
  const current = await table("chatbot_products").select("id").eq("id", productId).eq("organization_id", organizationId).maybeSingle();
  if (current.error) fail(schemaMessage(current.error.message));
  if (!current.data) fail("Esse produto não pertence à sua empresa.");
  await done(table("chatbot_products").delete().eq("id", productId).eq("organization_id", organizationId));
  return { deleted: true as const };
}

function stageRows(rowsToMap: Record<string, unknown>[]) {
  return [...rowsToMap]
    .sort((left, right) => Number(cell(left, "position")) - Number(cell(right, "position")))
    .map((row) => ({ id: cell(row, "id"), name: cell(row, "name") }));
}

export async function listChatbotStages(userId: string) {
  const { organizationId } = await membership(userId, stageMenus);
  const loaded = await rowsOrMissing(
    table("chatbot_stages").select("id, name, position").eq("organization_id", organizationId).order("position", { ascending: true }),
  );
  if (loaded.missing) {
    return { ready: false, stages: defaultKanbanStages.map((name) => ({ id: "", name })) };
  }
  if (!loaded.rows.length) {
    for (let position = 0; position < defaultKanbanStages.length; position += 1) {
      const inserted = await table("chatbot_stages")
        .insert({ organization_id: organizationId, name: defaultKanbanStages[position], position })
        .select("id")
        .maybeSingle();
      if (inserted.error && !duplicate(inserted.error)) fail(schemaMessage(inserted.error.message));
    }
  } else if (!loaded.rows.some((row) => protectedKanbanStage(cell(row, "name")))) {
    const inserted = await table("chatbot_stages")
      .insert({ organization_id: organizationId, name: wonKanbanStage, position: loaded.rows.length })
      .select("id")
      .maybeSingle();
    if (inserted.error && !duplicate(inserted.error)) fail(schemaMessage(inserted.error.message));
  }
  const stages = await rows(
    table("chatbot_stages").select("id, name, position").eq("organization_id", organizationId).order("position", { ascending: true }),
  );
  return { ready: true, stages: stageRows(stages) };
}

export async function saveChatbotStages(userId: string, names: string[]) {
  const clean = withWonKanbanStage(names.map((name) => kanbanStageName(name)).filter((name) => name));
  if (!clean.length || clean.length > 13 || clean.some((name) => !name)) fail("O kanban precisa de etapas com 2 a 40 caracteres. A etapa Sucesso permanece no quadro.");
  const unique = new Set(clean.map((name) => name.toLowerCase()));
  if (unique.size !== clean.length) fail("Cada etapa precisa de um nome diferente.");
  const { organizationId } = await membership(userId, "settings");
  await done(table("chatbot_stages").delete().eq("organization_id", organizationId));
  for (let position = 0; position < clean.length; position += 1) {
    const inserted = await table("chatbot_stages")
      .insert({ organization_id: organizationId, name: clean[position], position })
      .select("id")
      .maybeSingle();
    if (inserted.error) fail(schemaMessage(inserted.error.message));
  }
  const stages = await rows(
    table("chatbot_stages").select("id, name, position").eq("organization_id", organizationId).order("position", { ascending: true }),
  );
  return stageRows(stages);
}

export async function chatbotOverview(userId: string, filters?: OverviewFilters) {
  const { organizationId, admin } = await membership(userId, "overview");
  const [
    masterView,
    stageState,
    conversations,
    contacts,
    ratings,
    connections,
    profiles,
    members,
    teams,
    products,
    productLinks,
  ] = await Promise.all([
    mmsMasterActor(organizationId, admin),
    rowsOrMissing(
      table("chatbot_stages")
        .select("id, name, position")
        .eq("organization_id", organizationId)
        .order("position", { ascending: true }),
    ),
    (async () => {
      const credited = await rowsOrMissing(
        table("chatbot_conversations")
          .select("id, contact_id, connection_id, assignee_id, assumed_by, finished_count, created_at")
          .eq("organization_id", organizationId),
      );
      if (!credited.missing) return credited.rows;
      return rows(
        table("chatbot_conversations")
          .select("id, contact_id, connection_id, assignee_id, finished_count, created_at")
          .eq("organization_id", organizationId),
      );
    })(),
    (async () => {
      const credited = await rowsOrMissing(
        table("chatbot_contacts")
          .select("id, negotiated_cents, stage_name, stage_set_by, client_owner_id")
          .eq("organization_id", organizationId),
      );
      if (!credited.missing) return credited.rows;
      return rows(
        table("chatbot_contacts")
          .select("id, negotiated_cents, stage_name, client_owner_id")
          .eq("organization_id", organizationId),
      );
    })(),
    rowsOrMissing(
      table("chatbot_ratings")
        .select("conversation_id, score, created_at")
        .eq("organization_id", organizationId),
    ),
    rows(
      table("chatbot_connections")
        .select("id, display_name, phone")
        .eq("organization_id", organizationId)
        .order("created_at", { ascending: true }),
    ),
    supabaseAdmin
      .from("profiles")
      .select("id, full_name")
      .eq("organization_id", organizationId)
      .order("full_name", { ascending: true }),
    rowsOrMissing(table("chatbot_team_members").select("team_id, user_id").eq("organization_id", organizationId)),
    rowsOrMissing(table("chatbot_teams").select("id, name").eq("organization_id", organizationId)),
    rowsOrMissing(
      table("chatbot_products").select("id, name").eq("organization_id", organizationId).order("name", { ascending: true }),
    ),
    rowsOrMissing(
      table("chatbot_contact_products").select("contact_id, product_id").eq("organization_id", organizationId),
    ),
  ]);
  if (profiles.error) fail(schemaMessage(profiles.error.message));
  const profileIds = (profiles.data ?? []).map((row) => row.id);
  const roles = profileIds.length
    ? await supabaseAdmin.from("user_roles").select("user_id, role").in("user_id", profileIds)
    : { data: [], error: null };
  if (roles.error) fail(schemaMessage(roles.error.message));
  const attendantIds = new Set((roles.data ?? []).filter((row) => row.role === "client_user").map((row) => row.user_id));
  const ownerIds = new Set((roles.data ?? []).filter((row) => row.role === "master" || row.role === "client_admin").map((row) => row.user_id));
  const memberIds = new Set(members.rows.map((row) => cell(row, "user_id")));
  const teamName = new Map(teams.rows.map((row) => [cell(row, "id"), cell(row, "name")]));
  const teamsOf = new Map<string, string[]>();
  for (const member of members.rows) {
    const name = teamName.get(cell(member, "team_id"));
    const memberId = cell(member, "user_id");
    if (!name || !memberId) continue;
    teamsOf.set(memberId, [...(teamsOf.get(memberId) ?? []), name]);
  }
  const stageNames = stageState.missing
    ? defaultKanbanStages
    : stageState.rows.map((row) => cell(row, "name")).filter(Boolean);
  const board: OverviewBoard = {
    userId,
    admin,
    mmsMaster: masterView,
    stages: stageNames.length ? stageNames : defaultKanbanStages,
    channels: connections.map((row) => ({
      id: cell(row, "id"),
      name: cell(row, "display_name") || cell(row, "phone") || "Canal sem nome",
    })),
    attendants: (profiles.data ?? [])
      .filter((row) => attendantIds.has(row.id) || (ownerIds.has(row.id) && memberIds.has(row.id)))
      .map((row) => ({
        id: row.id,
        name: String(row.full_name ?? "").trim() || "Atendente",
        team: (teamsOf.get(row.id) ?? []).join(", "),
      })),
    conversations: conversations.map((row) => ({
      id: cell(row, "id"),
      contactId: cell(row, "contact_id"),
      connectionId: cell(row, "connection_id"),
      assigneeId: cell(row, "assignee_id"),
      assumedBy: cell(row, "assumed_by"),
      finishedCount: Number(row["finished_count"]) || 0,
      createdAt: cell(row, "created_at"),
    })),
    contacts: contacts.map((row) => {
      const raw = row["negotiated_cents"];
      const amount = raw == null || raw === "" ? null : Number(raw);
      return {
        id: cell(row, "id"),
        negotiatedCents: amount != null && Number.isFinite(amount) ? Math.trunc(amount) : null,
        stage: cell(row, "stage_name"),
        stageSetBy: cell(row, "stage_set_by"),
        ownerId: cell(row, "client_owner_id"),
      };
    }),
    ratings: ratings.rows.map((row) => ({
      conversationId: cell(row, "conversation_id"),
      score: Number(row["score"]) || 0,
      createdAt: cell(row, "created_at"),
    })),
    products: products.rows.map((row) => ({ id: cell(row, "id"), name: cell(row, "name") })).filter((item) => item.id && item.name),
    productLinks: productLinks.rows.map((row) => ({ contactId: cell(row, "contact_id"), productId: cell(row, "product_id") })),
  };
  const safe: OverviewFilters = {
    period: filters?.period.mode === "custom" ? filters.period : { mode: "total" },
    attendantId: filters?.attendantId ?? "",
    channelId: filters?.channelId ?? "",
  };
  const previousPeriod = previousOverviewPeriod(safe.period);
  return {
    attendants: board.attendants,
    channels: board.channels,
    view: applyOverviewFilters(board, safe),
    previous: previousPeriod ? applyOverviewFilters(board, { ...safe, period: previousPeriod }) : null,
  };
}

async function setMemberTeams(organizationId: string, attendantId: string, teamIds: string[], replace: boolean) {
  if (replace) await done(table("chatbot_team_members").delete().eq("user_id", attendantId).eq("organization_id", organizationId));
  for (const teamId of teamIds) {
    const inserted = await table("chatbot_team_members")
      .insert({ team_id: teamId, user_id: attendantId, organization_id: organizationId })
      .select("team_id")
      .maybeSingle();
    if (inserted.error && !duplicate(inserted.error)) fail(schemaMessage(inserted.error.message));
  }
}
