import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { normalizeBalanceLink } from "@/lib/balance-link";
import {
  isLowMetaBalance,
  dueLowBalanceFollowup,
  lowBalanceAlertStamp,
  lowBalanceAlreadyDelivered,
  lowBalanceLimitCents,
  shouldSendLowBalanceWhatsapp,
  whatsappNumber,
} from "@/lib/low-balance";
import { requireMaster } from "@/server/clients.server";
import { sendLowBalanceWhatsapp } from "@/server/evo.server";
import { mmsMasterAutomation } from "@/lib/google-calendar";
import { formatMetaFieldRead, type MetaFieldReport } from "@/lib/meta-balance-debug";
import { moneyCents, type MetaCreditView } from "@/lib/meta-credit";
import {
  correctedCredit,
  appendCreditTopup,
  availableFromRegisteredCredit,
  creditTopupLedger,
  encodePrepaidSyncStatus,
  mergeOrgLowBalanceFlag,
  metaCreditAlertState,
  readCreditTopup,
  resolveCreditTopup,
  todayDate,
  topupSinceDate,
} from "@/lib/meta-credit-topup";
import {
  activeCampaignSpendCents,
  debugMetaRead,
  hasBillingPaymentError,
  readAdAccountNode,
} from "@/server/meta.server";

type Role = "master" | "client_admin" | "client_user";

function fail(message: string): never {
  throw new Error(message);
}

async function actorOf(userId: string) {
  const [
    { data: profile, error: profileError },
    { data: roles, error: roleError },
    { data: perms, error: permError },
  ] = await Promise.all([
    supabaseAdmin
      .from("profiles")
      .select("id, organization_id, is_blocked")
      .eq("id", userId)
      .maybeSingle(),
    supabaseAdmin.from("user_roles").select("role").eq("user_id", userId),
    supabaseAdmin
      .from("user_permissions")
      .select("can_view_meta_balance, can_add_meta_credit")
      .eq("user_id", userId)
      .maybeSingle(),
  ]);
  if (profileError || roleError || permError) fail("Não foi possível confirmar o acesso.");
  if (!profile) fail("Seu perfil ainda não está ligado a um acesso.");
  if (profile.is_blocked) fail("Este acesso está bloqueado.");
  const role: Role | null = (roles ?? []).some((item) => item.role === "master")
    ? "master"
    : (roles ?? []).some((item) => item.role === "client_admin")
      ? "client_admin"
      : (roles ?? []).some((item) => item.role === "client_user")
        ? "client_user"
        : null;
  if (!role) fail("Você não pode consultar os créditos Meta.");
  if (!profile.organization_id) fail("Sua conta ainda não está ligada a uma empresa.");
  const canView =
    role !== "client_user" ||
    perms?.can_view_meta_balance === true ||
    perms?.can_add_meta_credit === true;
  const canAdd = role !== "client_user" || perms?.can_add_meta_credit === true;
  if (!canView) fail("Você não tem permissão para ver os créditos Meta.");
  return { organizationId: profile.organization_id, canAdd, role };
}

async function mmsMaster(organizationId: string, role: Role) {
  const { data, error } = await supabaseAdmin
    .from("organizations")
    .select("legal_name")
    .eq("id", organizationId)
    .maybeSingle();
  if (error || !data) return false;
  return mmsMasterAutomation(data.legal_name ?? "", role === "master" || role === "client_admin");
}

async function selectedAccount(organizationId: string) {
  const columns =
    "id, external_account_id, name, currency, portfolio_id, balance_url, prepaid_ledger, sync_status, balance_cents, last_synced_at";
  const query = await supabaseAdmin
    .from("meta_accounts")
    .select(columns)
    .eq("organization_id", organizationId)
    .eq("selected", true)
    .limit(1);
  if (query.error && /prepaid_ledger/i.test(query.error.message)) {
    const plain = await supabaseAdmin
      .from("meta_accounts")
      .select(
        "id, external_account_id, name, currency, portfolio_id, balance_url, sync_status, balance_cents, last_synced_at",
      )
      .eq("organization_id", organizationId)
      .eq("selected", true)
      .limit(1);
    if (plain.error) fail("Não foi possível ler a conta de anúncio.");
    const row = plain.data?.[0];
    return row ? { ...row, prepaid_ledger: null } : null;
  }
  if (query.error) fail("Não foi possível ler a conta de anúncio.");
  return query.data?.[0] ?? null;
}

async function rememberBalance(
  accountRowId: string,
  cents: number | null,
  ledger: ReturnType<typeof creditTopupLedger> | { manualCredit: false; entries: [] },
  expectedStatus: string | null,
  required = false,
) {
  const topup = readCreditTopup(ledger);
  const syncedAt = topup?.at ?? new Date().toISOString();
  const syncStatus = topup ? encodePrepaidSyncStatus(topup.cents, topup.at) : "synced";
  const update: {
    prepaid_ledger: typeof ledger;
    last_synced_at: string;
    sync_status: string;
    balance_cents?: number;
  } = {
    prepaid_ledger: ledger,
    last_synced_at: syncedAt,
    sync_status: syncStatus,
  };
  if (cents != null) update.balance_cents = cents;
  // Uma sincronização em andamento não pode desfazer uma edição ou recarga.
  const save = async (values: Omit<typeof update, "prepaid_ledger">) => {
    let query = supabaseAdmin.from("meta_accounts").update(values).eq("id", accountRowId);
    if (required) query = query.eq("selected", true);
    query = expectedStatus == null
      ? query.is("sync_status", null)
      : query.eq("sync_status", expectedStatus);
    const result = await query.select("id").maybeSingle();
    if (!result.error && !result.data && required) fail("Saldo alterado. Atualize a tela e tente novamente.");
    return result;
  };
  const { error } = await save(update);
  if (!error) return;
  if (/prepaid_ledger/i.test(error.message)) {
    // Production may not have run 0006_meta_prepaid_ledger.sql yet.
    const fallbackUpdate: {
      last_synced_at: string;
      sync_status: string;
      balance_cents?: number;
    } = {
      last_synced_at: syncedAt,
      sync_status: syncStatus,
    };
    if (cents != null) fallbackUpdate.balance_cents = cents;
    const fallback = await save(fallbackUpdate);
    if (!fallback.error) return;
    console.error("meta_prepaid_ledger", fallback.error.code ?? "error", fallback.error.message);
    if (required) fail(publicTopupWriteError(fallback.error.message));
    return;
  }
  console.error("meta_prepaid_ledger", error.code ?? "error", error.message);
  if (required) fail(publicTopupWriteError(error.message));
}

function publicTopupWriteError(detail: string) {
  const text = detail.trim();
  if (!text || /access_token|service_role|EAA[A-Za-z0-9]/i.test(text)) {
    return "Não foi possível gravar o saldo da recarga.";
  }
  if (/postgres|PGRST|violates|duplicate key|JWT|fetch failed/i.test(text)) {
    return "Não foi possível gravar o saldo da recarga. Verifique a migração prepaid_ledger.";
  }
  return `Não foi possível gravar o saldo da recarga. (${text.slice(0, 160)})`;
}

async function readFields(organizationId: string, accountId: string, fields: string) {
  try {
    return (await readAdAccountNode(organizationId, accountId, fields)) as Record<string, unknown>;
  } catch (error) {
    console.error("meta_account_fields", error instanceof Error ? error.name : "error");
    return null;
  }
}

async function spentSinceTopup(organizationId: string, accountId: string, creditedAt: string) {
  const since = topupSinceDate(creditedAt);
  const until = todayDate();
  if (!since || !until) return 0;
  try {
    return await activeCampaignSpendCents(organizationId, accountId, since, until);
  } catch (error) {
    console.error("meta_campaign_spend", error instanceof Error ? error.name : "error");
    fail("Não foi possível consultar o consumo na Meta. Tente novamente.");
  }
}

async function readBalance(
  organizationId: string,
  accountId: string,
  accountRowId: string,
  prepaidLedger: unknown,
  syncStatus: string | null,
  cachedBalance: number,
) {
  const topup = resolveCreditTopup(prepaidLedger, syncStatus);
  const [account, paymentError] = await Promise.all([
    readFields(organizationId, accountId, "name,account_id,currency,balance,is_prepay_account"),
    hasBillingPaymentError(organizationId, accountId),
  ]);
  const chargeCents = moneyCents(account?.["balance"]);
  if (!topup) {
    const prepayFlag = account?.["is_prepay_account"];
    const prepay = typeof prepayFlag === "boolean" ? prepayFlag : null;
    return { availableCents: null as number | null, chargeCents, prepay, paymentError, topup: null };
  }
  const spentCents = await spentSinceTopup(organizationId, accountId, topup.at).catch(() => null);
  if (spentCents == null) {
    return { availableCents: cachedBalance, chargeCents, prepay: null, paymentError, topup };
  }
  const availableCents = availableFromRegisteredCredit(topup.cents, spentCents);
  await rememberBalance(accountRowId, availableCents, creditTopupLedger(topup.cents, topup.at), syncStatus);
  const prepayFlag = account?.["is_prepay_account"];
  const prepay = typeof prepayFlag === "boolean" ? prepayFlag : null;
  return { availableCents, chargeCents, prepay, paymentError, topup };
}

function emptyView(canAdd: boolean): MetaCreditView {
  return {
    accountName: null,
    accountId: null,
    currency: "BRL",
    balanceCents: null,
    balanceKind: "unknown",
    chargeCents: null,
    thresholdCents: null,
    canAdd,
    canDebug: false,
    fieldReads: null,
    syncedAt: null,
    prepay: null,
    balanceUrl: null,
    paymentError: false,
    creditTopupAt: null,
    creditTopupCents: null,
  };
}

export async function getMetaCredit(userId: string): Promise<MetaCreditView> {
  const actor = await actorOf(userId);
  const canDebug = await mmsMaster(actor.organizationId, actor.role);
  const account = await selectedAccount(actor.organizationId);
  if (!account) return { ...emptyView(actor.canAdd), canDebug };
  const { availableCents, chargeCents, prepay, paymentError, topup } = await readBalance(
    actor.organizationId,
    account.external_account_id,
    account.id,
    account.prepaid_ledger,
    account.sync_status,
    Number(account.balance_cents),
  );
  return {
    accountName: account.name,
    accountId: account.external_account_id,
    currency: account.currency || "BRL",
    balanceCents: availableCents,
    balanceKind: availableCents != null ? "prepaid" : "unknown",
    chargeCents,
    thresholdCents: null,
    canAdd: actor.canAdd,
    canDebug,
    fieldReads: canDebug
      ? await readMetaFields(actor.organizationId, account.external_account_id)
      : null,
    syncedAt: new Date().toISOString(),
    prepay,
    balanceUrl: normalizeBalanceLink(account.balance_url ?? ""),
    paymentError,
    creditTopupAt: topup?.at ?? null,
    creditTopupCents: topup?.cents ?? null,
  };
}

const metaReads = [
  ["Saldo disponível · total_prepay_balance", "total_prepay_balance", ""],
  ["Saldo disponível · prepay_account_balance", "prepay_account_balance", ""],
  [
    "Saldo disponível · funding_source_details",
    "funding_source_details{type,amount,currency,display_amount,display_string,coupons{amount}}",
    "",
  ],
  ["Será cobrado · current_unbilled_spend", "current_unbilled_spend", ""],
  ["Será cobrado · balance", "balance", ""],
  [
    "A Meta cobra ao chegar a · adspaymentcycle",
    "threshold_amount,requested_threshold_amount",
    "adspaymentcycle",
  ],
] as const;

async function readMetaFields(organizationId: string, accountId: string): Promise<MetaFieldReport[]> {
  return Promise.all(
    metaReads.map(async ([name, field, edge]) => {
      try {
        const read = await debugMetaRead(organizationId, accountId, field, edge);
        return formatMetaFieldRead({
          name,
          field,
          ok: read.ok,
          status: read.status,
          code: read.code,
          body: read.body,
        });
      } catch {
        return { name, text: "Meta recusou\nA leitura deste campo não voltou." };
      }
    }),
  );
}

export async function registerMetaCreditTopup(userId: string, cents: number) {
  const actor = await actorOf(userId);
  if (!actor.canAdd) fail("Você não tem permissão para adicionar saldo.");
  const amount = Math.round(Number(cents));
  if (!Number.isInteger(amount) || amount <= 0) fail("Informe o valor da recarga.");
  const account = await selectedAccount(actor.organizationId);
  if (!account) fail("Nenhuma conta de anúncio está integrada a este acesso.");
  const previous = resolveCreditTopup(account.prepaid_ledger, account.sync_status);
  const topup = appendCreditTopup(previous, amount);
  const ledger = creditTopupLedger(topup.cents, topup.at);
  const spentCents = await spentSinceTopup(
    actor.organizationId,
    account.external_account_id,
    topup.at,
  );
  const availableCents = availableFromRegisteredCredit(topup.cents, spentCents) ?? amount;
  await rememberBalance(account.id, availableCents, ledger, account.sync_status, true);
  let paymentError = false;
  try {
    paymentError = await hasBillingPaymentError(
      actor.organizationId,
      account.external_account_id,
    );
  } catch {
    paymentError = false;
  }
  const alert = metaCreditAlertState({
    topup,
    availableCents,
    paymentError,
  });
  try {
    await syncLowBalanceWhatsapp(actor.organizationId, alert.low);
  } catch (error) {
    console.error("meta_low_balance", error instanceof Error ? error.name : "error");
  }
  return {
    balanceCents: availableCents,
    creditTopupAt: topup.at,
    creditTopupCents: topup.cents,
    low: alert.low,
    missingTopup: alert.missingTopup,
    balanceLow: alert.balanceLow,
    paymentError: alert.paymentError,
  };
}

export async function getClientBalanceAlert(userId: string) {
  const empty = {
    low: false,
    cents: null as number | null,
    missingTopup: false,
    balanceLow: false,
    paymentError: false,
  };
  const { data: profile, error: profileError } = await supabaseAdmin
    .from("profiles")
    .select("organization_id, is_blocked")
    .eq("id", userId)
    .maybeSingle();
  if (profileError || !profile?.organization_id || profile.is_blocked) return empty;
  const { data: roles, error: roleError } = await supabaseAdmin
    .from("user_roles")
    .select("role")
    .eq("user_id", userId);
  const admin = (roles ?? []).some((row) => row.role === "client_admin" || row.role === "master");
  const attendant = (roles ?? []).some((row) => row.role === "client_user");
  if (roleError || (!admin && !attendant)) return empty;
  if (!admin && attendant) {
    const { data: perms, error: permError } = await supabaseAdmin
      .from("user_permissions")
      .select("can_view_meta_balance, can_add_meta_credit")
      .eq("user_id", userId)
      .maybeSingle();
    if (permError || (perms?.can_view_meta_balance !== true && perms?.can_add_meta_credit !== true)) {
      return empty;
    }
  }
  const { data: accounts, error: accountError } = await supabaseAdmin
    .from("meta_accounts")
    .select("id, external_account_id, balance_cents, last_synced_at, prepaid_ledger, sync_status")
    .eq("organization_id", profile.organization_id)
    .eq("selected", true)
    .limit(1);
  let account = accounts?.[0] as
    | {
        id: string;
        external_account_id: string;
        balance_cents: number | null;
        last_synced_at: string | null;
        prepaid_ledger: unknown;
        sync_status?: string | null;
      }
    | undefined;
  if (accountError) {
    if (!/prepaid_ledger/i.test(accountError.message)) return empty;
    const plain = await supabaseAdmin
      .from("meta_accounts")
      .select("id, external_account_id, balance_cents, last_synced_at, sync_status")
      .eq("organization_id", profile.organization_id)
      .eq("selected", true)
      .limit(1);
    if (plain.error || !plain.data?.[0]) return empty;
    account = { ...plain.data[0], prepaid_ledger: null };
  }
  if (!account) return empty;
  const topup = resolveCreditTopup(account.prepaid_ledger, account.sync_status);
  let availableCents =
    topup && account.last_synced_at && Number.isFinite(Number(account.balance_cents))
      ? Number(account.balance_cents)
      : topup
        ? topup.cents
        : null;
  let paymentError = false;
  try {
    paymentError = await hasBillingPaymentError(
      profile.organization_id,
      account.external_account_id,
    );
  } catch {
    paymentError = false;
  }
  if (topup) {
    try {
      const spentCents = await spentSinceTopup(
        profile.organization_id,
        account.external_account_id,
        topup.at,
      );
      availableCents = availableFromRegisteredCredit(topup.cents, spentCents);
      await rememberBalance(
        account.id,
        availableCents,
        creditTopupLedger(topup.cents, topup.at),
        account.sync_status ?? null,
      );
    } catch (error) {
      console.error("meta_balance_alert", error instanceof Error ? error.name : "error");
    }
  }
  const alert = metaCreditAlertState({
    topup,
    availableCents,
    paymentError,
  });
  // WhatsApp: qualquer conta da org com recarga e saldo baixo dispara alerta
  // (não só a conta selected — evita silêncio quando outra conta zera).
  let whatsappLow = alert.low;
  if (!whatsappLow) {
    try {
      const siblings = await supabaseAdmin
        .from("meta_accounts")
        .select("id, balance_cents, prepaid_ledger, sync_status")
        .eq("organization_id", profile.organization_id)
        .neq("id", account.id);
      if (!siblings.error) {
        for (const row of siblings.data ?? []) {
          const siblingTopup = resolveCreditTopup(row.prepaid_ledger, row.sync_status);
          if (!siblingTopup) continue;
          const cents = Number(row.balance_cents);
          if (Number.isFinite(cents) && cents <= lowBalanceLimitCents) {
            whatsappLow = true;
            break;
          }
        }
      }
    } catch (error) {
      console.error("meta_low_balance", error instanceof Error ? error.name : "error");
    }
  }
  try {
    await syncLowBalanceWhatsapp(profile.organization_id, whatsappLow);
  } catch (error) {
    console.error("meta_low_balance", error instanceof Error ? error.name : "error");
  }
  return {
    low: alert.low,
    cents: availableCents,
    missingTopup: alert.missingTopup,
    balanceLow: alert.balanceLow,
    paymentError: alert.paymentError,
  };
}

const lowBalanceOrgColumns =
  "responsible_name, responsible_phone, finance_phone, legal_name, meta_low_balance_alerted_at, meta_low_balance_followup_hours";

async function syncLowBalanceWhatsapp(organizationId: string, low: boolean) {
  const loaded = await loadLowBalanceOrg(organizationId);
  if (!loaded) return;
  const { org, followups } = loaded;
  const alertedAt = org.meta_low_balance_alerted_at;
  const alreadySent = lowBalanceAlreadyDelivered(alertedAt);
  if (!low) {
    if (!alertedAt && org.meta_low_balance_followup_hours == null) return;
    const cleared = await supabaseAdmin
      .from("organizations")
      .update(
        followups
          ? { meta_low_balance_alerted_at: null, meta_low_balance_followup_hours: null }
          : { meta_low_balance_alerted_at: null },
      )
      .eq("id", organizationId);
    if (cleared.error) console.error("meta_low_balance", cleared.error.code ?? "error");
    return;
  }
  const followup = followups
    ? dueLowBalanceFollowup({
        low: true,
        firstAlertAt: alertedAt,
        followupHours: org.meta_low_balance_followup_hours,
      })
    : null;
  if (!shouldSendLowBalanceWhatsapp(true, alreadySent) && !followup) return;
  const phone = await alertPhone(organizationId, org.responsible_phone, org.finance_phone);
  const name = org.responsible_name?.trim() || org.legal_name || "";
  if (followup) {
    const previous = org.meta_low_balance_followup_hours;
    let claim = supabaseAdmin
      .from("organizations")
      .update({ meta_low_balance_followup_hours: followup })
      .eq("id", organizationId)
      .eq("meta_low_balance_alerted_at", alertedAt ?? "")
      .select("id");
    claim = previous == null ? claim.is("meta_low_balance_followup_hours", null) : claim.eq("meta_low_balance_followup_hours", previous);
    const claimed = await claim;
    if (claimed.error || !claimed.data?.length) {
      if (claimed.error) console.error("meta_low_balance", claimed.error.code ?? "error");
      return;
    }
    const sent = await sendLowBalanceWhatsapp(organizationId, phone, name, "followup");
    if (sent === true) return;
    const released = await supabaseAdmin
      .from("organizations")
      .update({ meta_low_balance_followup_hours: previous })
      .eq("id", organizationId)
      .eq("meta_low_balance_followup_hours", followup);
    if (released.error) console.error("meta_low_balance", released.error.code ?? "error");
    return;
  }
  const stamp = lowBalanceAlertStamp();
  let claim = supabaseAdmin
    .from("organizations")
    .update(
      followups
        ? { meta_low_balance_alerted_at: stamp, meta_low_balance_followup_hours: null }
        : { meta_low_balance_alerted_at: stamp },
    )
    .eq("id", organizationId)
    .select("id");
  claim = alertedAt ? claim.eq("meta_low_balance_alerted_at", alertedAt) : claim.is("meta_low_balance_alerted_at", null);
  const claimed = await claim;
  if (claimed.error || !claimed.data?.length) {
    if (claimed.error) console.error("meta_low_balance", claimed.error.code ?? "error");
    return;
  }
  const sent = await sendLowBalanceWhatsapp(organizationId, phone, name);
  if (sent === true) return;
  const released = await supabaseAdmin
    .from("organizations")
    .update({ meta_low_balance_alerted_at: alertedAt })
    .eq("id", organizationId)
    .eq("meta_low_balance_alerted_at", stamp);
  if (released.error) console.error("meta_low_balance", released.error.code ?? "error");
}

async function loadLowBalanceOrg(organizationId: string) {
  const full = await supabaseAdmin
    .from("organizations")
    .select(lowBalanceOrgColumns)
    .eq("id", organizationId)
    .maybeSingle();
  if (!full.error) {
    return {
      followups: true,
      org: {
        responsible_name: full.data?.responsible_name ?? null,
        responsible_phone: full.data?.responsible_phone ?? null,
        finance_phone: full.data?.finance_phone ?? null,
        legal_name: full.data?.legal_name ?? null,
        meta_low_balance_alerted_at: full.data?.meta_low_balance_alerted_at ?? null,
        meta_low_balance_followup_hours:
          typeof full.data?.meta_low_balance_followup_hours === "number"
            ? full.data.meta_low_balance_followup_hours
            : null,
      },
    };
  }
  if (!/meta_low_balance_followup_hours/i.test(full.error.message)) {
    if (!/meta_low_balance_alerted_at/i.test(full.error.message)) {
      console.error("meta_low_balance", full.error.code ?? "error");
    }
    return null;
  }
  const basic = await supabaseAdmin
    .from("organizations")
    .select("responsible_name, responsible_phone, finance_phone, legal_name, meta_low_balance_alerted_at")
    .eq("id", organizationId)
    .maybeSingle();
  if (basic.error) {
    if (!/meta_low_balance_alerted_at/i.test(basic.error.message)) {
      console.error("meta_low_balance", basic.error.code ?? "error");
    }
    return null;
  }
  return {
    followups: false,
    org: {
      responsible_name: basic.data?.responsible_name ?? null,
      responsible_phone: basic.data?.responsible_phone ?? null,
      finance_phone: basic.data?.finance_phone ?? null,
      legal_name: basic.data?.legal_name ?? null,
      meta_low_balance_alerted_at: basic.data?.meta_low_balance_alerted_at ?? null,
      meta_low_balance_followup_hours: null as number | null,
    },
  };
}

async function alertPhone(
  organizationId: string,
  responsible: string | null | undefined,
  finance: string | null | undefined,
) {
  const direct = [responsible, finance].find((phone) => phone && whatsappNumber(phone));
  if (direct) return direct;
  const people = await supabaseAdmin
    .from("profiles")
    .select("whatsapp")
    .eq("organization_id", organizationId);
  if (people.error) return "";
  return (
    (people.data ?? []).find((row) => row.whatsapp && whatsappNumber(row.whatsapp))?.whatsapp ?? ""
  );
}

type MasterCreditAccountRow = {
  id: string;
  organization_id: string;
  external_account_id: string;
  prepaid_ledger: unknown;
  sync_status: string | null;
  selected: boolean | null;
};

async function listMasterCreditAccounts(): Promise<MasterCreditAccountRow[]> {
  const columns = "id, organization_id, external_account_id, prepaid_ledger, sync_status, selected";
  let rows: Array<Record<string, unknown>> = [];
  const withLedger = await supabaseAdmin.from("meta_accounts").select(columns);
  if (withLedger.error && /prepaid_ledger/i.test(withLedger.error.message)) {
    const plain = await supabaseAdmin
      .from("meta_accounts")
      .select("id, organization_id, external_account_id, sync_status, selected");
    if (plain.error) fail("Não foi possível listar as contas de anúncio.");
    rows = (plain.data ?? []) as Array<Record<string, unknown>>;
  } else if (withLedger.error) {
    fail("Não foi possível listar as contas de anúncio.");
  } else {
    rows = (withLedger.data ?? []) as Array<Record<string, unknown>>;
  }

  return rows.map((row) => ({
    id: String(row["id"] ?? ""),
    organization_id: String(row["organization_id"] ?? ""),
    external_account_id: String(row["external_account_id"] ?? ""),
    prepaid_ledger: "prepaid_ledger" in row ? row["prepaid_ledger"] : null,
    sync_status: typeof row["sync_status"] === "string" ? row["sync_status"] : null,
    selected: row["selected"] === true,
  }));
}

let pendingCreditScan: ReturnType<typeof runCreditScan> | null = null;

/**
 * Recalcula saldos com recarga registrada e dispara WhatsApp por organização
 * quando qualquer conta fica baixa — sem depender do cliente abrir a NEX.
 */
export function scanMetaCreditBalancesAndAlert() {
  // A abertura da tela, o botão e a rotina agendada podem coincidir.
  pendingCreditScan ??= runCreditScan().finally(() => {
    pendingCreditScan = null;
  });
  return pendingCreditScan;
}

async function runCreditScan() {
  const accounts = await listMasterCreditAccounts();
  let synced = 0;
  let skipped = 0;
  let failed = 0;
  let alertsLow = 0;
  const orgFlags = new Map<string, { low: boolean; checked: boolean }>();

  for (const account of accounts) {
    if (!account.id || !account.organization_id || !account.external_account_id) {
      skipped += 1;
      continue;
    }
    const topup = resolveCreditTopup(account.prepaid_ledger, account.sync_status);
    if (!topup) {
      skipped += 1;
      continue;
    }
    try {
      const spentCents = await spentSinceTopup(
        account.organization_id,
        account.external_account_id,
        topup.at,
      );
      const availableCents = availableFromRegisteredCredit(topup.cents, spentCents);
      await rememberBalance(
        account.id,
        availableCents,
        creditTopupLedger(topup.cents, topup.at),
        account.sync_status ?? null,
      );
      let paymentError = false;
      try {
        paymentError = await hasBillingPaymentError(
          account.organization_id,
          account.external_account_id,
        );
      } catch {
        paymentError = false;
      }
      const alert = metaCreditAlertState({
        topup,
        availableCents,
        paymentError,
      });
      orgFlags.set(
        account.organization_id,
        mergeOrgLowBalanceFlag(orgFlags.get(account.organization_id), alert.low),
      );
      synced += 1;
    } catch (error) {
      failed += 1;
      console.error(
        "meta_master_credit_refresh",
        account.external_account_id,
        error instanceof Error ? error.name : "error",
      );
    }
  }

  for (const [organizationId, flag] of orgFlags) {
    if (!flag.checked) continue;
    if (flag.low) alertsLow += 1;
    try {
      await syncLowBalanceWhatsapp(organizationId, flag.low);
    } catch (error) {
      console.error("meta_low_balance", organizationId, error instanceof Error ? error.name : "error");
    }
  }

  return {
    synced,
    skipped,
    failed,
    total: accounts.length,
    orgsChecked: orgFlags.size,
    orgsLow: alertsLow,
  };
}

export async function refreshMasterMetaCredits(userId: string) {
  await requireMaster(userId);
  return scanMetaCreditBalancesAndAlert();
}

const manualAlerts = new Set<string>();

export async function sendMasterLowBalanceAlert(userId: string, organizationId: string, accountId: string) {
  await requireMaster(userId);
  if (manualAlerts.has(organizationId)) fail("Já existe um envio em andamento para este cliente.");
  manualAlerts.add(organizationId);
  try {
    const [account, client, profiles] = await Promise.all([
      selectedAccount(organizationId),
      supabaseAdmin.from("organizations").select("status, responsible_phone, finance_phone, responsible_name, legal_name")
        .eq("id", organizationId).maybeSingle(),
      supabaseAdmin.from("profiles").select("id, is_blocked").eq("organization_id", organizationId),
    ]);
    if (!account || account.external_account_id.replace(/^act_/i, "") !== accountId) {
      fail("A conta selecionada mudou. Atualize a lista.");
    }
    if (!account.last_synced_at || account.balance_cents == null || !isLowMetaBalance(Number(account.balance_cents))) {
      fail("Saldo baixo não confirmado. Atualize a lista.");
    }
    if (client.error || profiles.error) fail("Não foi possível verificar o cadastro do cliente.");
    const org = client.data;
    if (!org || (org.status !== "active" && org.status !== "overdue")) fail("Cliente inativo.");
    const people = profiles.data ?? [];
    if (people.some(person => person.is_blocked)) {
      const roles = await supabaseAdmin.from("user_roles").select("user_id")
        .eq("role", "client_admin").in("user_id", people.map(person => person.id));
      if (roles.error) fail("Não foi possível verificar os administradores do cliente.");
      const admins = new Set(roles.data?.map(role => role.user_id));
      if (admins.size && !people.some(person => admins.has(person.id) && !person.is_blocked)) fail("Cliente bloqueado.");
    }
    const phone = await alertPhone(organizationId, org.responsible_phone, org.finance_phone);
    if (!phone) fail("Cliente sem telefone válido para WhatsApp.");
    const sent = await sendLowBalanceWhatsapp(organizationId, phone, org.responsible_name?.trim() || org.legal_name || "");
    if (sent === "recent") fail("Já houve uma tentativa para este cliente nos últimos 2 minutos. Confira a conversa.");
    if (!sent) fail("A WAHA não confirmou o envio. Verifique a conversa antes de tentar novamente.");
    // O primeiro aviso manual também conta para o ciclo automático.
    await supabaseAdmin.from("organizations").update({ meta_low_balance_alerted_at: lowBalanceAlertStamp() })
      .eq("id", organizationId).is("meta_low_balance_alerted_at", null);
    return { sent: true };
  } finally {
    manualAlerts.delete(organizationId);
  }
}

export async function setMasterBalance(userId: string, organizationId: string, accountId: string, cents: number) {
  await requireMaster(userId);
  if (!/^\d+$/.test(accountId) || !Number.isSafeInteger(cents) || cents < 0 || cents > 2147483647)
    fail("Conta ou saldo inválido.");
  const account = await selectedAccount(organizationId);
  if (!account || account.external_account_id.replace(/^act_/i, "") !== accountId)
    fail("A conta selecionada mudou. Atualize a tela.");
  const at = new Date().toISOString();
  const spent = await spentSinceTopup(organizationId, account.external_account_id, at);
  const credit = correctedCredit(cents, spent, at);
  await rememberBalance(account.id, cents, creditTopupLedger(credit.cents, at), account.sync_status, true);
  return { cents };
}

export async function currentCreditSnapshot(userId: string) {
  const actor = await actorOf(userId);
  const account = await selectedAccount(actor.organizationId);
  if (!account) return null;
  const topup = resolveCreditTopup(account.prepaid_ledger, account.sync_status);
  return {
    accountId: account.external_account_id,
    balanceCents: topup ? Number(account.balance_cents) : null,
    creditTopupAt: topup?.at ?? null,
    creditTopupCents: topup?.cents ?? null,
  };
}
