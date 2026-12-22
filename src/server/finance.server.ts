import { resendDueBillingWhatsappByInvoice, stopOpenBillingNotices } from "@/server/billing-notices.server";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import {
  centsFromReais,
  chargeActionFlags,
  chargeQuote,
  chargeStatus,
  resolveChargeBillingProvider,
  competenceLabel,
  competenceOf,
  daysPast,
  countsInMasterFinance,
  excludedFromMasterFinance,
  keepsNominalValue,
  dropsLocalCharge,
  keepsAccessWithoutPayment,
  preservesLocalPayment,
  unpaidChargeBlocksClient,
  monthKey,
  nominalPaymentId,
  penaltiesRemain,
  replacementPayment,
  todayKey,
  waivedOnCharge,
  asaasSyncMonitor,
  coraChargeStatus,
  coraPaidAtIso,
  coraSyncInvoiceEligible,
  type FinanceCharge,
  type FinanceMonitorItem,
  type MasterFinance,
  type OwnFinance,
} from "@/lib/finance-access";
import type { InvoiceStatus } from "@/lib/client-access";
import {
  assertCoraAmounts,
  coraDelinquencyFine,
  coraNegotiationDue,
  coraNegotiatedTerms,
  coraPaymentTerms,
  noticeSchedule,
} from "@/lib/billing-plan";
import {
  cancelCoraInvoice,
  createCoraInvoice,
  ensureCoraPaidWebhook,
  probeCora,
  readCoraInvoice,
} from "@/server/cora.server";
import {
  asaasConfigured,
  createNominalPix,
  deletePayment,
  getPayment,
  listSubscriptionPayments,
  probeAsaas,
  readPaymentPix,
  updatePaymentDueDate,
  waivePaymentPenalties,
  type AsaasPayment,
} from "@/server/asaas.server";
import { keepDemoClientActive } from "@/server/clients.server";

type Role = "master" | "client_admin" | "client_user";
type Actor = { id: string; role: Role; organizationId: string | null; fullName: string };
type ContractRow = {
  id: string;
  organization_id: string;
  external_subscription_id: string | null;
  monthly_fee_cents: number;
  starts_on: string;
  ends_on: string | null;
  billing_provider: string | null;
  fine_percent: number | null;
  interest_percent_monthly: number | null;
  delinquency_mode: string | null;
  delinquency_amount_cents: number | null;
  promo_enabled: boolean;
  after_promo_cents: number | null;
};
type InvoiceRow = {
  id: string;
  organization_id: string;
  competence: string;
  due_date: string;
  base_amount_cents: number;
  total_amount_cents: number;
  status: InvoiceStatus;
  paid_at: string | null;
  invoice_url: string | null;
  external_charge_id: string | null;
  pix_code: string | null;
};

function fail(message: string): never {
  throw new Error(message);
}

async function actorOf(userId: string): Promise<Actor> {
  const [{ data: profile, error: profileError }, { data: roles, error: roleError }] =
    await Promise.all([
      supabaseAdmin
        .from("profiles")
        .select("id, full_name, organization_id, is_blocked")
        .eq("id", userId)
        .maybeSingle(),
      supabaseAdmin.from("user_roles").select("role").eq("user_id", userId),
    ]);
  if (profileError) fail(profileError.message);
  if (roleError) fail(roleError.message);
  if (!profile) fail("Seu perfil ainda não está ligado a um acesso.");
  if (profile.is_blocked) fail("Este acesso está bloqueado.");
  const role = (roles ?? []).some((row) => row.role === "master")
    ? "master"
    : (roles ?? []).some((row) => row.role === "client_admin")
      ? "client_admin"
      : (roles ?? []).some((row) => row.role === "client_user")
        ? "client_user"
        : null;
  if (!role) fail("Você não pode consultar o financeiro.");
  return {
    id: profile.id,
    role,
    organizationId: profile.organization_id,
    fullName: profile.full_name,
  };
}

async function contractsOf(organizationId?: string) {
  let query = supabaseAdmin
    .from("contracts")
    .select(
      "id, organization_id, external_subscription_id, monthly_fee_cents, starts_on, ends_on, billing_provider, fine_percent, interest_percent_monthly, delinquency_mode, delinquency_amount_cents, promo_enabled, after_promo_cents",
    );
  if (organizationId) query = query.eq("organization_id", organizationId);
  const { data, error } = await query;
  if (error) fail(error.message);
  return (data ?? []) as ContractRow[];
}

async function droppedLocally(organizationId: string, due: string, totalCents: number) {
  const competence = competenceOf(due);
  if (competence !== "2026-10-01" || due !== "2026-10-27" || totalCents !== 140000) return false;
  const { data, error } = await supabaseAdmin
    .from("organizations")
    .select("legal_name")
    .eq("id", organizationId)
    .maybeSingle();
  if (error || !data?.legal_name) return false;
  return dropsLocalCharge({ legalName: data.legal_name, competence, dueDate: due, totalCents });
}

async function removeDroppedInvoice() {
  const { data: orgs, error } = await supabaseAdmin
    .from("organizations")
    .select("id, legal_name")
    .ilike("legal_name", "MMS MARKETING E SISTEMAS DIGITAIS LTDA");
  if (error) return;
  for (const org of orgs ?? []) {
    if (
      !dropsLocalCharge({
        legalName: org.legal_name,
        competence: "2026-10-01",
        dueDate: "2026-10-27",
        totalCents: 140000,
      })
    ) {
      continue;
    }
    await supabaseAdmin
      .from("invoices")
      .delete()
      .eq("organization_id", org.id)
      .eq("competence", "2026-10-01")
      .eq("due_date", "2026-10-27")
      .or("total_amount_cents.eq.140000,base_amount_cents.eq.140000");
    await supabaseAdmin.from("billing_notices").delete().eq("organization_id", org.id).eq("due_date", "2026-10-27");
  }
}

async function keptLocally(organizationId: string, due: string) {
  const competence = competenceOf(due);
  if (competence !== "2026-06-01" || due !== "2026-06-27") return false;
  const { data, error } = await supabaseAdmin
    .from("organizations")
    .select("legal_name")
    .eq("id", organizationId)
    .maybeSingle();
  if (error || !data?.legal_name) return false;
  return preservesLocalPayment({ legalName: data.legal_name, competence, dueDate: due });
}

async function markPreservedInvoicePaid() {
  const { data: orgs, error } = await supabaseAdmin
    .from("organizations")
    .select("id, legal_name")
    .ilike("legal_name", "MMS MARKETING E SISTEMAS DIGITAIS LTDA");
  if (error) return;
  for (const org of orgs ?? []) {
    if (
      !preservesLocalPayment({
        legalName: org.legal_name,
        competence: "2026-06-01",
        dueDate: "2026-06-27",
      })
    )
      continue;
    const { data: invoice, error: invoiceError } = await supabaseAdmin
      .from("invoices")
      .select("id, status")
      .eq("organization_id", org.id)
      .eq("competence", "2026-06-01")
      .eq("due_date", "2026-06-27")
      .maybeSingle();
    if (invoiceError || !invoice || invoice.status === "paid" || invoice.status === "cancelled")
      continue;
    await supabaseAdmin
      .from("invoices")
      .update({
        status: "paid",
        paid_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq("id", invoice.id)
      .neq("status", "paid");
  }
}

async function savePayment(
  contract: ContractRow,
  payment: AsaasPayment,
): Promise<"inserted" | "updated" | "skipped"> {
  if (!payment.id || !payment.dueDate || typeof payment.value !== "number") return "skipped";
  const due = payment.dueDate.slice(0, 10);
  if (await keptLocally(contract.organization_id, due)) return "skipped";
  if (await droppedLocally(contract.organization_id, due, centsFromReais(payment.value))) return "skipped";
  const today = todayKey();
  const status = chargeStatus(payment.status ?? "", due, today);
  const base = typeof payment.originalValue === "number" ? payment.originalValue : payment.value;
  const paidOn = payment.clientPaymentDate || payment.paymentDate || null;
  const row = {
    organization_id: contract.organization_id,
    contract_id: contract.id,
    competence: competenceOf(due),
    due_date: due,
    base_amount_cents: centsFromReais(base),
    total_amount_cents: centsFromReais(payment.value),
    status,
    paid_at:
      status === "paid"
        ? paidOn
          ? new Date(`${paidOn.slice(0, 10)}T12:00:00Z`).toISOString()
          : new Date().toISOString()
        : null,
    external_charge_id: payment.id,
    invoice_url: payment.invoiceUrl || null,
    updated_at: new Date().toISOString(),
  };
  const { data: current, error: readError } = await supabaseAdmin
    .from("invoices")
    .select("id, pix_code, status, base_amount_cents")
    .eq("external_charge_id", payment.id)
    .maybeSingle();
  if (readError) fail(readError.message);
  if (current) {
    if (current.status === "paid") return "updated";
    if (replacementPayment(current.pix_code)) return "updated";
    if (keepsNominalValue(current.pix_code))
      row.total_amount_cents = Number(current.base_amount_cents);
    const { error } = await supabaseAdmin.from("invoices").update(row).eq("id", current.id);
    if (error) fail(error.message);
    return "updated";
  }
  const { error } = await supabaseAdmin.from("invoices").insert(row);
  if (!error) return "inserted";
  if (!/duplicate|unique|23505/i.test(error.message)) fail(error.message);
  const { data: sameMonth } = await supabaseAdmin
    .from("invoices")
    .select("id, pix_code, status, base_amount_cents")
    .eq("organization_id", contract.organization_id)
    .eq("competence", row.competence)
    .maybeSingle();
  if (sameMonth?.status === "paid" || replacementPayment(sameMonth?.pix_code ?? null))
    return "skipped";
  if (sameMonth && keepsNominalValue(sameMonth.pix_code))
    row.total_amount_cents = Number(sameMonth.base_amount_cents);
  const { error: updateError } = await supabaseAdmin
    .from("invoices")
    .update(row)
    .eq("organization_id", contract.organization_id)
    .eq("competence", row.competence);
  if (updateError) return "skipped";
  return "updated";
}

async function audit(
  actorId: string,
  organizationId: string | null,
  action: string,
  entityId: string | null,
  details: {
    count?: number;
    clientName?: string;
    waiveFine?: boolean;
    waiveInterest?: boolean;
    competence?: string;
  },
) {
  await supabaseAdmin.from("audit_logs").insert({
    organization_id: organizationId,
    actor_id: actorId,
    action,
    entity_type: "invoice",
    entity_id: entityId,
    details,
  });
}

export async function syncFinance(userId: string, organizationId?: string) {
  const actor = await actorOf(userId);
  const target = actor.role === "master" ? organizationId : (actor.organizationId ?? undefined);
  if (actor.role !== "master" && !target) fail("Sua conta ainda não está ligada a uma empresa.");
  if (actor.role !== "master" && organizationId && organizationId !== actor.organizationId)
    fail("Você não pode sincronizar o financeiro deste cliente.");
  const synced = await runFinanceSync(actor, target);
  invalidateMasterFinanceCache();
  return synced.notice;
}

async function runFinanceSync(actor: Actor, target?: string) {
  await markPreservedInvoicePaid();
  await removeDroppedInvoice();
  try {
    const { ensureMissingCoraCharges, ensureMissingManualCharges } = await import("@/server/clients.server");
    await ensureMissingCoraCharges(target);
    await ensureMissingManualCharges(target);
  } catch (ensureError) {
    console.error("ensure_charges", ensureError instanceof Error ? ensureError.message : "falha");
  }
  const contracts = await contractsOf(target);
  const coraSync = await (target ? syncCoraCharges(target) : reconcileMasterCora());
  void ensureCoraPaidWebhook().catch(() => console.error("cora_webhook_register", "falha"));
  const linked = contracts.filter((contract) => contract.external_subscription_id);
  if (!asaasConfigured()) {
    return {
      notice: linked.length
        ? "O Asaas ainda não está configurado no servidor. As cobranças já gravadas continuam visíveis."
        : "Nenhum contrato integrado ao Asaas.",
      coraSync,
    };
  }
  if (!linked.length) {
    return {
      notice: contracts.some((contract) => contract.billing_provider === "cora")
        ? ""
        : "Nenhum contrato integrado ao Asaas. A cobrança entra depois da integração.",
      coraSync,
    };
  }
  let inserted = 0;
  let problem = "";
  for (const contract of linked) {
    try {
      const payments = await listSubscriptionPayments(contract.external_subscription_id ?? "");
      for (const payment of payments) {
        const saved = await savePayment(contract, payment);
        if (saved === "inserted") inserted += 1;
      }
    } catch (error) {
      if (!problem)
        problem =
          error instanceof Error ? error.message : "Não foi possível consultar o Asaas agora.";
    }
  }
  if (inserted > 0) {
    await audit(actor.id, target ?? null, "finance.sync", null, { count: inserted });
  }
  await settleNominalPayments(target);
  await markPreservedInvoicePaid();
  return { notice: problem, coraSync };
}

async function syncCoraCharges(organizationId?: string): Promise<{ ok: boolean; detail: string }> {
  const probe = await probeCora();
  if (!probe.ok) return { ok: false, detail: probe.detail };
  const contracts = await contractsOf(organizationId);
  const organizationIds = [
    ...new Set(contracts.filter((contract) => contract.billing_provider === "cora").map((contract) => contract.organization_id)),
  ];
  let failed = 0;
  for (const organization of organizationIds) {
    const refreshed = await refreshCoraPayments(organization);
    failed += refreshed.failed;
  }
  if (failed <= 0) return { ok: true, detail: "OK" };
  return { ok: false, detail: failed === 1 ? "1 falha" : `${failed} falhas` };
}

const paidAsaas = new Set(["RECEIVED", "CONFIRMED", "RECEIVED_IN_CASH", "DUNNING_RECEIVED"]);

function pixRefused(error: unknown) {
  const message = error instanceof Error ? error.message : "";
  return /não permite pagamentos via pix/i.test(message);
}

async function issueReplacementPix(
  invoice: {
    id: string;
    competence: string;
    external_charge_id: string | null;
    pix_code: string | null;
  },
  input: { cents: number; nominal: boolean },
) {
  const current = replacementPayment(invoice.pix_code);
  if (current && (input.nominal ? current.cents == null : current.cents === input.cents))
    return current.id;
  if (current) {
    try {
      const existing = await getPayment(current.id);
      if (existing.status && paidAsaas.has(existing.status)) return current.id;
      await deletePayment(current.id);
    } catch (deleteError) {
      console.error(
        "asaas_replace_pix",
        deleteError instanceof Error ? deleteError.message : "error",
      );
    }
  }
  if (!invoice.external_charge_id) fail("Esta cobrança não está ligada ao Asaas.");
  const source = await getPayment(invoice.external_charge_id);
  if (!source.customer) fail("A cobrança do Asaas não informa o cliente para gerar o Pix.");
  const created = await createNominalPix({
    customer: source.customer,
    value: Number((input.cents / 100).toFixed(2)),
    dueDate: todayKey(),
    description: input.nominal
      ? `Mensalidade ${competenceLabel(invoice.competence)} — valor nominal`
      : `Mensalidade ${competenceLabel(invoice.competence)} — com multa e juros`,
    externalReference: `nex-${invoice.id}-${input.cents}`,
  });
  if (!created.id)
    fail(
      input.nominal
        ? "O Asaas não devolveu o Pix do valor nominal."
        : "O Asaas não devolveu o Pix com multa e juros.",
    );
  const pixCode = input.nominal ? `nex-pay:${created.id}` : `nex-calc:${created.id}:${input.cents}`;
  const { error } = await supabaseAdmin
    .from("invoices")
    .update({
      pix_code: pixCode,
      total_amount_cents: input.cents,
      updated_at: new Date().toISOString(),
    })
    .eq("id", invoice.id);
  if (error) fail(error.message);
  return created.id;
}

async function issueNominalPix(invoice: {
  id: string;
  competence: string;
  base_amount_cents: number;
  external_charge_id: string | null;
  pix_code: string | null;
}) {
  return issueReplacementPix(invoice, { cents: Number(invoice.base_amount_cents), nominal: true });
}

async function settleNominalPayments(organizationId?: string) {
  let query = supabaseAdmin
    .from("invoices")
    .select("id, organization_id, external_charge_id, pix_code, base_amount_cents, status")
    .like("pix_code", "nex-%")
    .in("status", ["pending", "overdue"]);
  if (organizationId) query = query.eq("organization_id", organizationId);
  const { data, error } = await query;
  if (error) fail(error.message);
  for (const invoice of data ?? []) {
    const replacement = replacementPayment(invoice.pix_code);
    const waived = invoice.pix_code === waivedOnCharge;
    if ((!replacement && !waived) || !invoice.external_charge_id) continue;
    const payableId = replacement?.id ?? invoice.external_charge_id;
    let payment: AsaasPayment;
    try {
      payment = await getPayment(payableId);
    } catch {
      continue;
    }
    if (!payment.status || !paidAsaas.has(payment.status)) continue;
    if (payableId !== invoice.external_charge_id) {
      try {
        await deletePayment(invoice.external_charge_id);
      } catch (deleteError) {
        console.error(
          "asaas_delete_overdue",
          deleteError instanceof Error ? deleteError.message : "error",
        );
      }
    }
    const paidOn = payment.clientPaymentDate || payment.paymentDate;
    const paidCents =
      typeof payment.value === "number"
        ? centsFromReais(payment.value)
        : (replacement?.cents ?? Number(invoice.base_amount_cents));
    await supabaseAdmin
      .from("invoices")
      .update({
        status: "paid",
        total_amount_cents: paidCents,
        paid_at: paidOn
          ? new Date(`${paidOn.slice(0, 10)}T12:00:00Z`).toISOString()
          : new Date().toISOString(),
        ...(replacement?.cents == null ? { penalties_waived: true } : {}),
        updated_at: new Date().toISOString(),
      })
      .eq("id", invoice.id);
  }
}

async function invoicesOf(organizationId?: string) {
  let query = supabaseAdmin
    .from("invoices")
    .select(
      "id, organization_id, competence, due_date, base_amount_cents, total_amount_cents, status, paid_at, invoice_url, external_charge_id, pix_code",
    )
    .order("due_date", { ascending: true });
  if (organizationId) query = query.eq("organization_id", organizationId);
  const { data, error } = await query;
  if (error) fail(error.message);
  return (data ?? []) as InvoiceRow[];
}

function toCharge(
  row: InvoiceRow,
  names: Map<string, { legalName: string; document: string }>,
  providers: Map<string, "cora" | "asaas" | "manual" | "">,
): FinanceCharge {
  const org = names.get(row.organization_id);
  const provider = providers.get(row.organization_id) ?? "";
  const billingProvider = resolveChargeBillingProvider({
    billingProvider: provider,
    externalChargeId: row.external_charge_id,
  });
  const actions = chargeActionFlags({
    status: row.status,
    dueDate: row.due_date,
    today: todayKey(),
    billingProvider,
    externalChargeId: row.external_charge_id,
  });
  return {
    id: row.id,
    organizationId: row.organization_id,
    clientName: org?.legalName ?? "Cliente",
    clientDocument: org?.document ?? "",
    competence: row.competence,
    dueDate: row.due_date,
    totalCents: Number(row.total_amount_cents),
    baseCents: Number(row.base_amount_cents),
    status: row.status,
    paidAt: row.paid_at,
    invoiceUrl: row.invoice_url,
    pixCode: row.pix_code,
    ...actions,
    billingProvider,
  };
}

async function providersOf(ids: string[]) {
  const providers = new Map<string, "cora" | "asaas" | "manual" | "">();
  if (!ids.length) return providers;
  const { data, error } = await supabaseAdmin
    .from("contracts")
    .select("organization_id, billing_provider")
    .in("organization_id", ids);
  if (error) return providers;
  for (const row of data ?? []) {
    providers.set(
      row.organization_id,
      row.billing_provider === "cora" ||
        row.billing_provider === "asaas" ||
        row.billing_provider === "manual"
        ? row.billing_provider
        : "",
    );
  }
  return providers;
}

async function namesOf(ids: string[]) {
  if (!ids.length) return new Map<string, { legalName: string; document: string }>();
  const { data, error } = await supabaseAdmin
    .from("organizations")
    .select("id, legal_name, document")
    .in("id", ids);
  if (error) fail(error.message);
  return new Map(
    (data ?? []).map((row) => [row.id, { legalName: row.legal_name, document: row.document ?? "" }]),
  );
}

async function financeMonitorOf(
  notice: string,
  coraSync: { ok: boolean; detail: string },
): Promise<FinanceMonitorItem[]> {
  const [asaas, cora] = await Promise.all([probeAsaas(), probeCora()]);
  const asaasSync = asaasSyncMonitor(notice, asaas.ok);
  return [
    { id: "cora", label: "Integração", ok: cora.ok, detail: cora.detail },
    { id: "cora_sync", label: "Cobranças", ok: coraSync.ok, detail: coraSync.detail },
    { id: "asaas", label: "Integração", ok: asaas.ok, detail: asaas.detail },
    { id: "asaas_sync", label: "Cobranças", ok: asaasSync.ok, detail: asaasSync.detail },
  ];
}

const idleMonitor: FinanceMonitorItem[] = [
  { id: "cora", label: "Integração", ok: true, detail: "OK" },
  { id: "cora_sync", label: "Cobranças", ok: true, detail: "consulta local" },
  { id: "asaas", label: "Integração", ok: true, detail: "OK" },
  { id: "asaas_sync", label: "Cobranças", ok: true, detail: "consulta local" },
];

type MasterFinanceMemory = {
  at: number;
  data: MasterFinance;
  monitor: FinanceMonitorItem[];
};

let masterFinanceMemory: MasterFinanceMemory | null = null;
let masterFinanceSyncAt = 0;
let masterFinanceSyncing: Promise<void> | null = null;
const MASTER_FINANCE_TTL_MS = 12_000;
const MASTER_FINANCE_SYNC_EVERY_MS = 120_000;

let coraCheckedAt = 0;
let coraChecking: ReturnType<typeof syncCoraCharges> | null = null;
let financeRevision = 0;

function reconcileMasterCora() {
  if (!coraChecking) {
    coraChecking = syncCoraCharges().finally(() => {
      coraCheckedAt = Date.now();
      coraChecking = null;
    });
  }
  return coraChecking;
}

export async function refreshMasterPayments(userId: string, force: boolean) {
  const actor = await actorOf(userId);
  if (actor.role !== "master") fail("Só o Master consulta o financeiro geral.");
  const now = Date.now();
  const check = force || now - coraCheckedAt >= 90_000;
  if (!check && masterFinanceMemory && now - masterFinanceMemory.at < MASTER_FINANCE_TTL_MS) {
    return masterFinanceMemory.data;
  }
  // Consulta pagamentos existentes sem emitir parcelas nem sincronizar assinaturas.
  const monitor = masterFinanceMemory?.monitor ?? idleMonitor;
  const result = check ? await reconcileMasterCora() : null;
  const updated = result ? monitor.map(item => item.id === "cora_sync" ? { ...item, ...result } : item) : monitor;
  return readMasterSnapshot(updated);
}

export function invalidateMasterFinanceCache() {
  financeRevision++;
  masterFinanceMemory = null;
}

async function assembleMasterFinance(monitor: FinanceMonitorItem[]): Promise<MasterFinance> {
  const rows = await invoicesOf();
  const organizationIds = [...new Set(rows.map((row) => row.organization_id))];
  const [names, providers] = await Promise.all([namesOf(organizationIds), providersOf(organizationIds)]);
  const charges = rows
    .map((row) => toCharge(row, names, providers))
    .filter(
      (item) =>
        countsInMasterFinance(item.clientDocument) &&
        !excludedFromMasterFinance({
          clientName: item.clientName,
          clientDocument: item.clientDocument,
        }),
    )
    .sort((left, right) => left.dueDate.localeCompare(right.dueDate));
  const month = todayKey().slice(0, 7);
  return {
    receivableCents: charges
      .filter((item) => item.status === "pending" || item.status === "overdue")
      .reduce((sum, item) => sum + item.totalCents, 0),
    overdueCents: charges
      .filter((item) => item.status === "overdue")
      .reduce((sum, item) => sum + item.totalCents, 0),
    receivedThisMonthCents: charges
      .filter((item) => item.status === "paid" && item.paidAt && monthKey(item.paidAt) === month)
      .reduce((sum, item) => sum + item.totalCents, 0),
    charges,
    monitor,
    notice: "",
  };
}

async function readMasterSnapshot(monitor: FinanceMonitorItem[]) {
  const revision = financeRevision;
  const data = await assembleMasterFinance(monitor);
  // Um webhook pode confirmar o pagamento enquanto a lista está sendo montada.
  if (revision !== financeRevision) return assembleMasterFinance(monitor);
  masterFinanceMemory = { at: Date.now(), data, monitor };
  return data;
}

async function runMasterFinanceBackgroundSync(actor: Actor) {
  if (masterFinanceSyncing) return masterFinanceSyncing;
  masterFinanceSyncing = (async () => {
    try {
      const synced = await runFinanceSync(actor);
      const monitor = await financeMonitorOf(synced.notice, synced.coraSync);
      await readMasterSnapshot(monitor);
      masterFinanceSyncAt = Date.now();
    } catch (error) {
      console.error("master_finance_sync", error instanceof Error ? error.message : "falha");
    } finally {
      masterFinanceSyncing = null;
    }
  })();
  return masterFinanceSyncing;
}

export async function listMasterFinance(
  userId: string,
  input: { refresh?: boolean } = {},
): Promise<MasterFinance> {
  const actor = await actorOf(userId);
  if (actor.role !== "master") fail("Só o Master consulta o financeiro geral.");

  if (input.refresh) {
    const synced = await runFinanceSync(actor);
    const monitor = await financeMonitorOf(synced.notice, synced.coraSync);
    const data = await readMasterSnapshot(monitor);
    masterFinanceSyncAt = Date.now();
    return data;
  }

  const now = Date.now();
  if (masterFinanceMemory && now - masterFinanceMemory.at < MASTER_FINANCE_TTL_MS) {
    if (now - masterFinanceSyncAt > MASTER_FINANCE_SYNC_EVERY_MS) {
      void runMasterFinanceBackgroundSync(actor);
    }
    return masterFinanceMemory.data;
  }

  // Cache frio: espera o sync da Cora antes de montar a lista.
  // Sem isso, Pix pago ontem fica "em atraso" se o webhook não chegou.
  if (now - masterFinanceSyncAt > MASTER_FINANCE_SYNC_EVERY_MS) {
    await runMasterFinanceBackgroundSync(actor);
    if (masterFinanceMemory) return masterFinanceMemory.data;
  }

  const monitor = masterFinanceMemory?.monitor ?? idleMonitor;
  return readMasterSnapshot(monitor);
}

async function organizationBillingProfile(organizationId: string) {
  const full = await supabaseAdmin
    .from("organizations")
    .select("document, ads_meta, ads_google, product_hosting")
    .eq("id", organizationId)
    .maybeSingle();
  if (!full.error) {
    return {
      document: full.data?.document ?? "",
      adsMeta: full.data?.ads_meta !== false,
      adsGoogle: full.data?.ads_google === true,
      productHosting: full.data?.product_hosting === true,
    };
  }
  if (!/ads_meta|ads_google|product_hosting/i.test(full.error.message)) fail(full.error.message);
  const basic = await supabaseAdmin
    .from("organizations")
    .select("document")
    .eq("id", organizationId)
    .maybeSingle();
  if (basic.error) fail(basic.error.message);
  return { document: basic.data?.document ?? "", adsMeta: true, adsGoogle: false, productHosting: false };
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function readCoraInvoiceResilient(externalChargeId: string) {
  let lastError: unknown = null;
  for (let attempt = 0; attempt < 4; attempt += 1) {
    try {
      if (attempt > 0) await sleep(400 * attempt);
      return await readCoraInvoice(externalChargeId);
    } catch (error) {
      lastError = error;
      const message = error instanceof Error ? error.message : "";
      if (!/CORA_RATE_LIMIT/i.test(message)) throw error;
    }
  }
  throw lastError instanceof Error ? lastError : new Error("CORA_RATE_LIMIT");
}

async function refreshCoraPayments(organizationId: string): Promise<{ ok: boolean; failed: number }> {
  // syncCoraCharges já selecionou as organizações com contrato Cora.
  const today = todayKey();
  const { data: invoices, error: invoiceError } = await supabaseAdmin
    .from("invoices")
    .select("id, external_charge_id, due_date, status")
    .eq("organization_id", organizationId)
    .in("status", ["pending", "overdue"]);
  if (invoiceError) {
    console.error("cora_payment_list", invoiceError.message);
    return { ok: false, failed: 1 };
  }
  const eligible = (invoices ?? []).filter((invoice) =>
    coraSyncInvoiceEligible({
      externalChargeId: invoice.external_charge_id,
      dueDate: invoice.due_date,
      today,
    }),
  );
  let failed = 0;
  for (const invoice of eligible) {
    const external = String(invoice.external_charge_id ?? "");
    try {
      const remote = await readCoraInvoiceResilient(external);
      const next = coraChargeStatus(remote.status, invoice.due_date, today);
      if (next === invoice.status) {
        await sleep(120);
        continue;
      }
      if (next === "paid" || next === "cancelled" || (next === "overdue" && invoice.status === "pending")) {
        const changed = await supabaseAdmin
          .from("invoices")
          .update({
            status: next,
            ...(next === "paid" ? { paid_at: coraPaidAtIso(remote.paidAt) } : {}),
            updated_at: new Date().toISOString(),
          })
          .eq("id", invoice.id)
          .eq("external_charge_id", external)
          .in("status", ["pending", "overdue"])
          .select("id").maybeSingle();
        if (changed.error) fail(changed.error.message);
        if (changed.data) {
          invalidateMasterFinanceCache();
          if (next !== "overdue") {
            await stopOpenBillingNotices(organizationId, invoice.due_date,
              next === "paid" ? "Pagamento confirmado na Cora." : "Cobrança cancelada na Cora.");
          }
        }
      }
      await sleep(120);
    } catch (checkError) {
      failed += 1;
      console.error("cora_payment_check", checkError instanceof Error ? checkError.message : "falha");
      await sleep(250);
    }
  }
  return { ok: failed === 0, failed };
}

export async function applyCoraPaidNotice(externalChargeId: string) {
  const id = externalChargeId.trim();
  if (!id.startsWith("inv_")) return false;

  const { data, error } = await supabaseAdmin
    .from("invoices")
    .select("id, status, organization_id, due_date")
    .eq("external_charge_id", id)
    .maybeSingle();
  if (error) fail(error.message);
  if (!data) return false;
  const remote = await readCoraInvoiceResilient(id);
  if (remote.status !== "PAID") return false;
  if (data.status !== "paid") {
    const { data: updated, error: updateError } = await supabaseAdmin
      .from("invoices")
      .update({
        status: "paid",
        paid_at: coraPaidAtIso(remote.paidAt),
        updated_at: new Date().toISOString(),
      })
      .eq("id", data.id)
      .eq("external_charge_id", id)
      .select("id").maybeSingle();
    if (updateError) fail(updateError.message);
    if (!updated) return false;
    invalidateMasterFinanceCache();
  }
  await stopOpenBillingNotices(data.organization_id, data.due_date, "Pagamento confirmado na Cora.");
  return true;
}

export async function listOwnFinance(userId: string): Promise<OwnFinance> {
  const actor = await actorOf(userId);
  if (!actor.organizationId) fail("Sua conta ainda não está ligada a uma empresa.");
  const notice = await syncFinance(userId, actor.organizationId);
  const [contracts, rows, names, company, promotionResult] = await Promise.all([
    contractsOf(actor.organizationId),
    invoicesOf(actor.organizationId),
    namesOf([actor.organizationId]),
    organizationBillingProfile(actor.organizationId),
    supabaseAdmin
      .from("client_promotions")
      .select("starts_on, ends_on, amount_cents, nominal_cents")
      .eq("organization_id", actor.organizationId)
      .order("starts_on"),
  ]);
  if (promotionResult.error && !/client_promotions|schema cache|does not exist/i.test(promotionResult.error.message)) {
    fail(promotionResult.error.message);
  }
  const contract = contracts[0] ?? null;
  const clientName = names.get(actor.organizationId)?.legalName ?? actor.fullName;
  const demoAccess = keepsAccessWithoutPayment(clientName);
  if (demoAccess) await keepDemoClientActive();
  const providers = new Map<string, "cora" | "asaas" | "manual" | "">([
    [
      actor.organizationId,
      contract?.billing_provider === "cora" ||
      contract?.billing_provider === "asaas" ||
      contract?.billing_provider === "manual"
        ? contract.billing_provider
        : "",
    ],
  ]);
  const charges = rows.map((row) => toCharge(row, names, providers));
  const today = todayKey();
  const overdue = charges
    .filter((item) => unpaidChargeBlocksClient(item.status, item.dueDate, today))
    .sort((left, right) => left.dueDate.localeCompare(right.dueDate));
  const oldestOverdue = overdue[0] ?? null;
  const open = oldestOverdue ?? charges.find((item) => item.status === "pending") ?? null;
  const overdueDays = oldestOverdue ? Math.max(daysPast(oldestOverdue.dueDate, today), 1) : 0;
  const situation = overdueDays > 0 ? "Em atraso" : open ? "Em aberto" : "Em dia";
  return {
    clientName,
    monthlyFeeCents: contract ? Number(contract.monthly_fee_cents) : null,
    startsOn: contract?.starts_on ?? null,
    endsOn: contract?.ends_on ?? null,
    situation,
    nextCents: open?.totalCents ?? contract?.monthly_fee_cents ?? null,
    nextDue: open?.dueDate ?? null,
    overdueDays,
    charges,
    openChargeId: open?.id ?? null,
    overdueChargeId: demoAccess ? null : (oldestOverdue?.id ?? null),
    notice,
    billingProvider:
      contract?.billing_provider === "cora" ||
      contract?.billing_provider === "asaas" ||
      contract?.billing_provider === "manual"
        ? contract.billing_provider
        : "",
    clientDocument: company.document,
    adsMeta: company.adsMeta,
    adsGoogle: company.adsGoogle,
    productHosting: company.productHosting,
    promoMonthlyCents:
      contract?.promo_enabled && contract.after_promo_cents != null
        ? Number(contract.monthly_fee_cents)
        : null,
    nominalMonthlyCents:
      contract?.promo_enabled && contract.after_promo_cents != null
        ? Number(contract.after_promo_cents)
        : null,
    promotions: promotionResult.error
      ? []
      : (promotionResult.data ?? []).map((row) => ({
          startsOn: row.starts_on,
          endsOn: row.ends_on,
          amountCents: Number(row.amount_cents),
          nominalCents: Number(row.nominal_cents),
        })),
    delinquencyMode:
      contract?.delinquency_mode === "rate" || contract?.delinquency_mode === "amount"
        ? contract.delinquency_mode
        : "",
    finePercent: Number(contract?.fine_percent ?? 0),
    interestPercent: Number(contract?.interest_percent_monthly ?? 0),
    delinquencyAmountCents:
      contract?.delinquency_amount_cents == null ? null : Number(contract.delinquency_amount_cents),
  };
}

function chargeRail(provider: string | null, externalId: string) {
  if (externalId.startsWith("manual:")) return "manual";
  if (provider === "cora" || provider === "asaas" || provider === "manual") return provider;
  return externalId.startsWith("inv_") ? "cora" : "asaas";
}

export async function createAdHocCharge(
  userId: string,
  input: { organizationId: string; dueDate: string; amountCents?: number },
) {
  const actor = await actorOf(userId);
  if (actor.role !== "master") fail("Só o Master cria parcela avulsa.");
  const due = input.dueDate.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(due)) fail("Informe uma data de vencimento válida.");
  const [{ data: contract, error: contractError }, { data: org, error: orgError }] = await Promise.all([
    supabaseAdmin
      .from("contracts")
      .select(
        "id, billing_provider, monthly_fee_cents, ends_on, delinquency_mode, fine_percent, interest_percent_monthly, delinquency_amount_cents",
      )
      .eq("organization_id", input.organizationId)
      .maybeSingle(),
    supabaseAdmin
      .from("organizations")
      .select("legal_name, document, responsible_email")
      .eq("id", input.organizationId)
      .maybeSingle(),
  ]);
  if (contractError) fail(contractError.message);
  if (orgError) fail(orgError.message);
  if (!contract) fail("Este cliente ainda não tem contrato.");
  if (!org?.legal_name || !org.responsible_email) {
    fail("O cliente precisa de razão social e e-mail do responsável.");
  }
  const document = (org.document ?? "").replace(/\D/g, "");
  if (document.length !== 11 && document.length !== 14) {
    fail("O cliente precisa de CPF ou CNPJ para emitir na Cora.");
  }
  if (contract.ends_on && due > String(contract.ends_on).slice(0, 10)) {
    fail("O vencimento não pode passar do término do contrato.");
  }
  const amount =
    input.amountCents != null && Number.isInteger(input.amountCents) && input.amountCents > 0
      ? input.amountCents
      : Number(contract.monthly_fee_cents);
  if (!Number.isInteger(amount) || amount <= 0) fail("Informe um valor válido para a parcela.");

  const existing = await supabaseAdmin
    .from("invoices")
    .select("id, external_charge_id, status")
    .eq("organization_id", input.organizationId)
    .eq("due_date", due)
    .neq("status", "cancelled");
  if (existing.error) fail(existing.error.message);
  for (const row of existing.data ?? []) {
    const external = String(row.external_charge_id ?? "");
    if (external.startsWith("manual:")) {
      await supabaseAdmin.from("billing_notices").delete().eq("organization_id", input.organizationId).eq("due_date", due);
      const removed = await supabaseAdmin.from("invoices").delete().eq("id", row.id);
      if (removed.error) fail(removed.error.message);
      continue;
    }
    fail("Já existe cobrança com este vencimento.");
  }

  const status = due < todayKey() ? "overdue" : "pending";
  const provider = contract.billing_provider;

  if (provider === "cora") {
    const amountError = assertCoraAmounts([amount]);
    if (amountError) fail(amountError);
    const mode =
      contract.delinquency_mode === "amount" || contract.delinquency_mode === "rate"
        ? contract.delinquency_mode
        : "rate";
    const fineCents =
      mode === "amount"
        ? Math.max(
            0,
            coraDelinquencyFine(
              amount,
              contract.delinquency_amount_cents == null ? amount : Number(contract.delinquency_amount_cents),
            ),
          )
        : 0;
    const created = await createCoraInvoice({
      code: `${input.organizationId}:${due}:adhoc:${Date.now()}`.slice(0, 64),
      name: org.legal_name,
      email: org.responsible_email,
      document,
      amountCents: amount,
      paymentTerms: coraPaymentTerms(
        due,
        mode,
        Number(contract.fine_percent ?? 0),
        Number(contract.interest_percent_monthly ?? 0),
        fineCents,
      ),
    });
    const { data: inserted, error: insertError } = await supabaseAdmin
      .from("invoices")
      .insert({
        organization_id: input.organizationId,
        contract_id: contract.id,
        competence: due,
        due_date: due,
        base_amount_cents: amount,
        total_amount_cents: amount,
        status,
        external_charge_id: created.id,
        invoice_url: created.url || null,
        pix_code: created.pixCode || null,
      })
      .select("id")
      .maybeSingle();
    if (insertError) fail(insertError.message);
    if (!inserted) fail("Não foi possível gravar a parcela da Cora.");
    const notices = noticeSchedule(due).map((item) => ({
      organization_id: input.organizationId,
      due_date: due,
      kind: item.kind,
      send_on: item.sendOn,
      status: "pending",
      body: "",
    }));
    const savedNotices = await supabaseAdmin.from("billing_notices").insert(notices);
    if (savedNotices.error) fail(savedNotices.error.message);
    const names = await namesOf([input.organizationId]);
    await audit(actor.id, input.organizationId, "finance.cora_create", inserted.id, {
      clientName: names.get(input.organizationId)?.legalName ?? "cliente",
      due,
      amountCents: amount,
    });
    invalidateMasterFinanceCache();
    return { id: inserted.id, dueDate: due, billingProvider: "cora" as const };
  }

  if (provider !== "manual") {
    fail("Parcela avulsa só está disponível para contratos Cora ou Manual.");
  }

  const { data: inserted, error: insertError } = await supabaseAdmin
    .from("invoices")
    .insert({
      organization_id: input.organizationId,
      contract_id: contract.id,
      competence: due,
      due_date: due,
      base_amount_cents: amount,
      total_amount_cents: amount,
      status,
      external_charge_id: `manual:${input.organizationId}:${due}`,
      invoice_url: null,
      pix_code: null,
    })
    .select("id")
    .maybeSingle();
  if (insertError) fail(insertError.message);
  if (!inserted) fail("Não foi possível criar a parcela.");
  const names = await namesOf([input.organizationId]);
  await audit(actor.id, input.organizationId, "finance.manual_create", inserted.id, {
    clientName: names.get(input.organizationId)?.legalName ?? "cliente",
    due,
    amountCents: amount,
  });
  invalidateMasterFinanceCache();
  return { id: inserted.id, dueDate: due, billingProvider: "manual" as const };
}

/** @deprecated use createAdHocCharge */
export async function createManualCharge(
  userId: string,
  input: { organizationId: string; dueDate: string; amountCents?: number },
) {
  return createAdHocCharge(userId, input);
}

export async function markManualChargePaid(userId: string, invoiceId: string) {
  const actor = await actorOf(userId);
  if (actor.role !== "master") fail("Só o Master marca cobrança manual como paga.");
  const { data: invoice, error } = await supabaseAdmin
    .from("invoices")
    .select(
      "id, organization_id, competence, due_date, status, external_charge_id, paid_at",
    )
    .eq("id", invoiceId)
    .maybeSingle();
  if (error) fail(error.message);
  if (!invoice) fail("Cobrança não encontrada.");
  if (invoice.status === "paid") fail("Esta cobrança já está paga.");
  if (invoice.status === "cancelled") fail("Cobrança cancelada não pode ser marcada como paga.");
  const { data: contract, error: contractError } = await supabaseAdmin
    .from("contracts")
    .select("billing_provider")
    .eq("organization_id", invoice.organization_id)
    .maybeSingle();
  if (contractError) fail(contractError.message);
  const rail = chargeRail(contract?.billing_provider ?? null, invoice.external_charge_id ?? "");
  if (rail !== "manual") fail("Só cobranças manuais podem ser marcadas como pagas por aqui.");
  const paidAt = new Date().toISOString();
  const { error: updateError } = await supabaseAdmin
    .from("invoices")
    .update({
      status: "paid",
      paid_at: paidAt,
      updated_at: paidAt,
    })
    .eq("id", invoice.id);
  if (updateError) fail(updateError.message);
  const names = await namesOf([invoice.organization_id]);
  await audit(actor.id, invoice.organization_id, "finance.manual_paid", invoice.id, {
    clientName: names.get(invoice.organization_id)?.legalName ?? "cliente",
    competence: invoice.competence,
  });
  invalidateMasterFinanceCache();
}

async function negotiateCoraCharge(
  actorId: string,
  invoice: {
    id: string;
    organization_id: string;
    competence: string;
    due_date: string;
    base_amount_cents: number;
    external_charge_id: string;
    contract_id: string | null;
  },
  input: { waiveFine: boolean; waiveInterest: boolean },
  provider: string | null,
) {
  const mode = provider === "amount" || provider === "rate" ? provider : "";
  const [{ data: org, error: orgError }, { data: contract, error: contractError }] = await Promise.all([
    supabaseAdmin
      .from("organizations")
      .select("legal_name, responsible_email, document")
      .eq("id", invoice.organization_id)
      .maybeSingle(),
    invoice.contract_id
      ? supabaseAdmin
          .from("contracts")
          .select("delinquency_mode, fine_percent, interest_percent_monthly, delinquency_amount_cents")
          .eq("id", invoice.contract_id)
          .maybeSingle()
      : supabaseAdmin
          .from("contracts")
          .select("delinquency_mode, fine_percent, interest_percent_monthly, delinquency_amount_cents")
          .eq("organization_id", invoice.organization_id)
          .maybeSingle(),
  ]);
  if (orgError) fail(orgError.message);
  if (contractError) fail(contractError.message);
  if (!org?.legal_name || !org.responsible_email) fail("O cliente não tem nome e e-mail para reemitir a cobrança na Cora.");
  const document = (org.document ?? "").replace(/\D/g, "");
  if (document.length !== 11 && document.length !== 14) fail("O cliente não tem CPF ou CNPJ para reemitir a cobrança na Cora.");
  const amountCents = Number(invoice.base_amount_cents);
  if (!Number.isInteger(amountCents) || amountCents < 500) fail("Cada cobrança da Cora precisa ser de pelo menos R$ 5,00.");
  const due = coraNegotiationDue(invoice.due_date.slice(0, 10), todayKey());
  const delinquencyMode = contract?.delinquency_mode === "amount" || contract?.delinquency_mode === "rate" ? contract.delinquency_mode : mode;
  await cancelCoraInvoice(invoice.external_charge_id);
  let created;
  try {
    created = await createCoraInvoice({
      code: `${invoice.organization_id}:${invoice.due_date.slice(0, 10)}:neg:${input.waiveFine ? "m" : ""}${input.waiveInterest ? "j" : ""}:${Date.now()}`,
      name: org.legal_name,
      email: org.responsible_email,
      document,
      amountCents,
      paymentTerms: coraNegotiatedTerms({
        due,
        mode: delinquencyMode === "amount" || delinquencyMode === "rate" ? delinquencyMode : "",
        finePercent: Number(contract?.fine_percent ?? 0),
        interestPercent: Number(contract?.interest_percent_monthly ?? 0),
        chargeCents: amountCents,
        delinquencyAmountCents: contract?.delinquency_amount_cents == null ? null : Number(contract.delinquency_amount_cents),
        waiveFine: input.waiveFine,
        waiveInterest: input.waiveInterest,
      }),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Não foi possível gerar a cobrança na Cora.";
    fail(`A cobrança anterior foi cancelada na Cora, mas o novo Pix não foi gerado. ${message}`);
  }
  const { error: updateError } = await supabaseAdmin
    .from("invoices")
    .update({
      external_charge_id: created.id,
      pix_code: created.pixCode,
      invoice_url: created.url || null,
      due_date: due,
      total_amount_cents: amountCents,
      status: due < todayKey() ? "overdue" : "pending",
      penalties_waived: true,
      updated_at: new Date().toISOString(),
    })
    .eq("id", invoice.id);
  if (updateError) fail(updateError.message);
  const names = await namesOf([invoice.organization_id]);
  await audit(actorId, invoice.organization_id, "finance.negotiate", invoice.id, {
    clientName: names.get(invoice.organization_id)?.legalName ?? "cliente",
    waiveFine: input.waiveFine,
    waiveInterest: input.waiveInterest,
    competence: invoice.competence,
  });
}

export async function negotiateCharge(
  userId: string,
  input: { invoiceId: string; waiveFine: boolean; waiveInterest: boolean },
) {
  const actor = await actorOf(userId);
  if (actor.role !== "master") fail("Só o Master negocia cobranças.");
  if (!input.waiveFine && !input.waiveInterest)
    fail("Escolha remover a multa, os juros ou os dois.");
  const { data: invoice, error } = await supabaseAdmin
    .from("invoices")
    .select(
      "id, organization_id, competence, due_date, base_amount_cents, total_amount_cents, status, paid_at, invoice_url, external_charge_id, contract_id, pix_code",
    )
    .eq("id", input.invoiceId)
    .maybeSingle();
  if (error) fail(error.message);
  if (!invoice) fail("Cobrança não encontrada.");
  if (invoice.status === "paid" || invoice.status === "cancelled")
    fail("Esta cobrança não pode mais ser negociada.");
  if (!invoice.external_charge_id) fail("Esta cobrança não está ligada a um provedor.");
  const { data: contract, error: contractError } = await supabaseAdmin
    .from("contracts")
    .select("billing_provider, delinquency_mode")
    .eq("organization_id", invoice.organization_id)
    .maybeSingle();
  if (contractError) fail(contractError.message);
  if (chargeRail(contract?.billing_provider ?? null, invoice.external_charge_id) === "cora") {
    await negotiateCoraCharge(actor.id, { ...invoice, external_charge_id: invoice.external_charge_id }, input, contract?.delinquency_mode ?? "");
    return;
  }
  const nominal =
    input.waiveFine && input.waiveInterest ? Number(invoice.base_amount_cents) / 100 : null;
  const payment = await waivePaymentPenalties(invoice.external_charge_id, {
    waiveFine: input.waiveFine,
    waiveInterest: input.waiveInterest,
    nominal,
  });
  const previous = replacementPayment(invoice.pix_code);
  let pixCode: string | null =
    nominal != null
      ? previous?.cents == null && previous
        ? invoice.pix_code
        : waivedOnCharge
      : null;
  if (nominal != null && previous?.cents != null) {
    try {
      await deletePayment(previous.id);
    } catch (deleteError) {
      console.error(
        "asaas_replace_pix",
        deleteError instanceof Error ? deleteError.message : "error",
      );
    }
  }
  if (nominal != null && !(previous?.cents == null && previous)) {
    const refreshed = await getPayment(invoice.external_charge_id);
    if (penaltiesRemain(refreshed))
      pixCode = `nex-pay:${await issueNominalPix({ ...invoice, pix_code: null })}`;
  }
  const names = await namesOf([invoice.organization_id]);
  const due = (payment.dueDate || invoice.due_date).slice(0, 10);
  const status = chargeStatus(payment.status ?? invoice.status, due, todayKey());
  const total =
    nominal != null
      ? Number(invoice.base_amount_cents)
      : typeof payment.value === "number"
        ? centsFromReais(payment.value)
        : Number(invoice.total_amount_cents);
  const { error: updateError } = await supabaseAdmin
    .from("invoices")
    .update({
      total_amount_cents: total,
      status,
      penalties_waived: true,
      ...(pixCode ? { pix_code: pixCode } : {}),
      invoice_url: payment.invoiceUrl || invoice.invoice_url,
      updated_at: new Date().toISOString(),
    })
    .eq("id", invoice.id);
  if (updateError) fail(updateError.message);
  await audit(actor.id, invoice.organization_id, "finance.negotiate", invoice.id, {
    clientName: names.get(invoice.organization_id)?.legalName ?? "cliente",
    waiveFine: input.waiveFine,
    waiveInterest: input.waiveInterest,
    competence: invoice.competence,
  });
}

async function contractPenaltyRates(contractId: string | null) {
  if (!contractId) return { finePercent: 0, interestPercent: 0 };
  const { data, error } = await supabaseAdmin
    .from("contracts")
    .select("fine_percent, interest_percent_monthly")
    .eq("id", contractId)
    .maybeSingle();
  if (error) fail(error.message);
  return {
    finePercent: Number(data?.fine_percent ?? 0) || 0,
    interestPercent: Number(data?.interest_percent_monthly ?? 0) || 0,
  };
}

export async function chargePix(userId: string, invoiceId: string) {
  const actor = await actorOf(userId);
  if (actor.role !== "master" && !actor.organizationId)
    fail("Sua conta ainda não está ligada a uma empresa.");
  await settleNominalPayments(
    actor.role === "master" ? undefined : (actor.organizationId ?? undefined),
  );
  const { data: invoice, error } = await supabaseAdmin
    .from("invoices")
    .select(
      "id, organization_id, competence, due_date, base_amount_cents, total_amount_cents, status, external_charge_id, invoice_url, pix_code, contract_id, penalties_waived",
    )
    .eq("id", invoiceId)
    .maybeSingle();
  if (error) fail(error.message);
  if (!invoice) fail("Cobrança não encontrada.");
  if (actor.role !== "master" && invoice.organization_id !== actor.organizationId)
    fail("Você não pode abrir esta cobrança.");
  if (invoice.status === "paid" || invoice.status === "cancelled")
    fail("Esta cobrança não está em aberto.");
  if (!invoice.external_charge_id) fail("Esta cobrança não está ligada a um provedor.");
  const { data: billing } = await supabaseAdmin
    .from("contracts")
    .select("billing_provider")
    .eq("organization_id", invoice.organization_id)
    .limit(1);
  const rail = chargeRail(billing?.[0]?.billing_provider ?? null, invoice.external_charge_id);
  if (rail === "manual") {
    fail("Cobrança manual não tem Pix integrado. Marque como paga no financeiro quando receber.");
  }
  if (rail === "cora") {
    const payload = invoice.pix_code?.trim() ?? "";
    if (!payload.startsWith("000201")) fail("A Cora não devolveu o código Pix desta cobrança.");
    return {
      payload,
      image: "",
      invoiceUrl: invoice.invoice_url,
      totalCents: Number(invoice.total_amount_cents),
      nominal: true,
      fineCents: 0,
      interestCents: 0,
    };
  }
  const [payment, rates] = await Promise.all([
    getPayment(invoice.external_charge_id),
    contractPenaltyRates(invoice.contract_id),
  ]);
  const quote = chargeQuote({
    baseCents: Number(invoice.base_amount_cents),
    daysLate: daysPast(invoice.due_date, todayKey()),
    penaltiesWaived: invoice.penalties_waived,
    paymentFine: payment.fine ?? null,
    paymentInterest: payment.interest ?? null,
    contractFinePercent: rates.finePercent,
    contractInterestPercent: rates.interestPercent,
  });
  const nominalPixId = nominalPaymentId(invoice.pix_code);
  let payableId = invoice.external_charge_id;
  if (!quote.nominal) {
    payableId = await issueReplacementPix(invoice, { cents: quote.totalCents, nominal: false });
  } else if (nominalPixId) {
    payableId = nominalPixId;
  } else if (invoice.pix_code === waivedOnCharge && penaltiesRemain(payment)) {
    payableId = await issueNominalPix(invoice);
  } else if (replacementPayment(invoice.pix_code)?.cents != null) {
    payableId = await issueReplacementPix(invoice, { cents: quote.totalCents, nominal: true });
  }
  let pix = null;
  try {
    pix = await readPaymentPix(payableId);
  } catch (readError) {
    if (!pixRefused(readError) || !quote.nominal) throw readError;
    payableId = await issueNominalPix({
      ...invoice,
      pix_code: nominalPixId ? invoice.pix_code : null,
    });
    pix = await readPaymentPix(payableId);
  }
  if (!pix && !invoice.invoice_url) fail("O Asaas ainda não disponibilizou o Pix desta cobrança.");
  return {
    payload: pix?.payload ?? "",
    image: pix?.image ?? "",
    invoiceUrl: invoice.invoice_url,
    totalCents: quote.totalCents,
    nominal: quote.nominal,
    fineCents: quote.fineCents,
    interestCents: quote.interestCents,
  };
}

export async function changeInvoiceDueDate(
  userId: string,
  input: { invoiceId: string; dueDate: string },
) {
  const actor = await actorOf(userId);
  if (actor.role !== "master") fail("Só o Master altera o vencimento.");
  const due = input.dueDate.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(due)) fail("Informe uma data de vencimento válida.");
  if (due < todayKey()) fail("O vencimento não pode ser anterior a hoje.");
  const { data: invoice, error } = await supabaseAdmin
    .from("invoices")
    .select(
      "id, organization_id, competence, due_date, base_amount_cents, total_amount_cents, status, paid_at, invoice_url, external_charge_id, contract_id, pix_code",
    )
    .eq("id", input.invoiceId)
    .maybeSingle();
  if (error) fail(error.message);
  if (!invoice) fail("Cobrança não encontrada.");
  if (invoice.status === "paid" || invoice.status === "cancelled") {
    fail("Esta cobrança não pode mais ter o vencimento alterado.");
  }
  if (!invoice.external_charge_id) fail("Esta cobrança não está ligada a um provedor.");
  if (invoice.due_date.slice(0, 10) === due) fail("Informe um vencimento diferente do atual.");
  const { data: contract, error: contractError } = await supabaseAdmin
    .from("contracts")
    .select(
      "billing_provider, delinquency_mode, fine_percent, interest_percent_monthly, delinquency_amount_cents",
    )
    .eq("organization_id", invoice.organization_id)
    .maybeSingle();
  if (contractError) fail(contractError.message);
  const rail = chargeRail(contract?.billing_provider ?? null, invoice.external_charge_id);
  const names = await namesOf([invoice.organization_id]);
  const clientName = names.get(invoice.organization_id)?.legalName ?? "cliente";

  if (rail === "manual") {
    const { error: updateError } = await supabaseAdmin
      .from("invoices")
      .update({
        due_date: due,
        external_charge_id: `manual:${invoice.organization_id}:${due}`,
        status: due < todayKey() ? "overdue" : "pending",
        updated_at: new Date().toISOString(),
      })
      .eq("id", invoice.id);
    if (updateError) fail(updateError.message);
    await audit(actor.id, invoice.organization_id, "finance.due_change", invoice.id, {
      clientName,
      competence: invoice.competence,
      from: invoice.due_date.slice(0, 10),
      to: due,
    });
    return;
  }

  if (rail === "cora") {
    const [{ data: org, error: orgError }] = await Promise.all([
      supabaseAdmin
        .from("organizations")
        .select("legal_name, responsible_email, document")
        .eq("id", invoice.organization_id)
        .maybeSingle(),
    ]);
    if (orgError) fail(orgError.message);
    if (!org?.legal_name || !org.responsible_email) {
      fail("O cliente não tem nome e e-mail para reemitir a cobrança na Cora.");
    }
    const document = (org.document ?? "").replace(/\D/g, "");
    if (document.length !== 11 && document.length !== 14) {
      fail("O cliente não tem CPF ou CNPJ para reemitir a cobrança na Cora.");
    }
    const amountCents = Number(invoice.base_amount_cents);
    if (!Number.isInteger(amountCents) || amountCents < 500) {
      fail("Cada cobrança da Cora precisa ser de pelo menos R$ 5,00.");
    }
    const mode =
      contract?.delinquency_mode === "amount" || contract?.delinquency_mode === "rate"
        ? contract.delinquency_mode
        : "rate";
    const fineCents =
      mode === "amount"
        ? Math.max(
            0,
            coraDelinquencyFine(
              amountCents,
              contract?.delinquency_amount_cents == null
                ? amountCents
                : Number(contract.delinquency_amount_cents),
            ),
          )
        : 0;
    await cancelCoraInvoice(invoice.external_charge_id);
    let created;
    try {
      created = await createCoraInvoice({
        code: `${invoice.organization_id}:${due}:due:${Date.now()}`.slice(0, 64),
        name: org.legal_name,
        email: org.responsible_email,
        document,
        amountCents,
        paymentTerms: coraPaymentTerms(
          due,
          mode,
          Number(contract?.fine_percent ?? 0),
          Number(contract?.interest_percent_monthly ?? 0),
          fineCents,
        ),
      });
    } catch (createError) {
      const message =
        createError instanceof Error ? createError.message : "Não foi possível gerar a cobrança na Cora.";
      fail(`A cobrança anterior foi cancelada na Cora, mas o novo Pix não foi gerado. ${message}`);
    }
    const { error: updateError } = await supabaseAdmin
      .from("invoices")
      .update({
        external_charge_id: created.id,
        pix_code: created.pixCode,
        invoice_url: created.url || null,
        due_date: due,
        status: due < todayKey() ? "overdue" : "pending",
        updated_at: new Date().toISOString(),
      })
      .eq("id", invoice.id);
    if (updateError) fail(updateError.message);
  } else {
    await updatePaymentDueDate(invoice.external_charge_id, due);
    const { error: updateError } = await supabaseAdmin
      .from("invoices")
      .update({
        due_date: due,
        status: due < todayKey() ? "overdue" : "pending",
        updated_at: new Date().toISOString(),
      })
      .eq("id", invoice.id);
    if (updateError) fail(updateError.message);
  }

  await audit(actor.id, invoice.organization_id, "finance.due_change", invoice.id, {
    clientName,
    competence: invoice.competence,
    from: invoice.due_date.slice(0, 10),
    to: due,
  });
  invalidateMasterFinanceCache();
}

export async function resendChargeDueWhatsapp(userId: string, invoiceId: string) {
  const actor = await actorOf(userId);
  if (actor.role !== "master") fail("Só o Master reenvia a cobrança pelo WhatsApp.");
  return resendDueBillingWhatsappByInvoice(invoiceId);
}

export async function cancelMasterCharge(userId: string, invoiceId: string) {
  const actor = await actorOf(userId);
  if (actor.role !== "master") fail("Só o Master exclui cobranças.");
  const { data: invoice, error } = await supabaseAdmin
    .from("invoices")
    .select(
      "id, organization_id, competence, due_date, status, external_charge_id, pix_code",
    )
    .eq("id", invoiceId)
    .maybeSingle();
  if (error) fail(error.message);
  if (!invoice) fail("Cobrança não encontrada.");
  if (invoice.status === "paid") fail("Cobrança paga não pode ser excluída.");
  if (invoice.status === "cancelled") fail("Esta cobrança já está cancelada.");
  if (!invoice.external_charge_id) fail("Esta cobrança não está ligada a um provedor.");
  const { data: contract, error: contractError } = await supabaseAdmin
    .from("contracts")
    .select("billing_provider")
    .eq("organization_id", invoice.organization_id)
    .maybeSingle();
  if (contractError) fail(contractError.message);
  const rail = chargeRail(contract?.billing_provider ?? null, invoice.external_charge_id);
  if (rail === "cora") {
    await cancelCoraInvoice(invoice.external_charge_id);
  } else if (rail === "asaas") {
    await deletePayment(invoice.external_charge_id);
  } else if (rail !== "manual") {
    fail("Esta cobrança não pode ser excluída.");
  }
  const { error: updateError } = await supabaseAdmin
    .from("invoices")
    .update({
      status: "cancelled",
      pix_code: null,
      invoice_url: null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", invoice.id);
  if (updateError) fail(updateError.message);
  const names = await namesOf([invoice.organization_id]);
  await audit(actor.id, invoice.organization_id, "finance.cancel", invoice.id, {
    clientName: names.get(invoice.organization_id)?.legalName ?? "cliente",
    competence: invoice.competence,
    provider: rail,
  });
  invalidateMasterFinanceCache();
}
