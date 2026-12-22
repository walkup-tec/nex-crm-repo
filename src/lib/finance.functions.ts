import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { ChargePix, MasterFinance, OwnFinance } from "@/lib/finance-access";

type Result<T> = { ok: true; data: T } | { ok: false; message: string };

function publicMessage(error: unknown) {
  const message = error instanceof Error ? error.message : "";
  console.error(error);
  if (message.includes("SUPABASE_SERVICE_ROLE_KEY")) return "O servidor ainda não tem a chave de administração do Supabase.";
  if (/\$aact|access_token|ASAAS_API_KEY/i.test(message)) return "Não foi possível consultar o Asaas.";
  if (!message || /postgres|PGRST|violates|duplicate key|JWT|fetch failed/i.test(message)) return "Não foi possível concluir. Tente de novo.";
  return message;
}

async function guard<T>(work: () => Promise<T>): Promise<Result<T>> {
  try {
    return { ok: true, data: await work() };
  } catch (error) {
    return { ok: false, message: publicMessage(error) };
  }
}

export const refreshMasterPaymentsFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: { force: boolean }) => ({ force: data.force === true }))
  .handler(async ({ context, data }): Promise<Result<MasterFinance>> => {
    const { refreshMasterPayments } = await import("@/server/finance.server");
    return guard(() => refreshMasterPayments(context.userId, data.force));
  });

export const listMasterFinanceFn = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((data?: { refresh?: boolean }) => data ?? {})
  .handler(async ({ context, data }): Promise<Result<MasterFinance>> => {
    const { listMasterFinance } = await import("@/server/finance.server");
    return guard(() => listMasterFinance(context.userId, { refresh: data.refresh === true }));
  });

export const listOwnFinanceFn = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<Result<OwnFinance>> => {
    const { listOwnFinance } = await import("@/server/finance.server");
    return guard(() => listOwnFinance(context.userId));
  });

export const syncFinanceFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: { organizationId?: string }) => data)
  .handler(async ({ context, data }): Promise<Result<string>> => {
    const { syncFinance } = await import("@/server/finance.server");
    return guard(() => syncFinance(context.userId, data.organizationId));
  });

export const negotiateChargeFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: { invoiceId: string; waiveFine: boolean; waiveInterest: boolean }) => data)
  .handler(async ({ context, data }): Promise<Result<true>> => {
    const { negotiateCharge } = await import("@/server/finance.server");
    return guard(async () => {
      await negotiateCharge(context.userId, data);
      return true as const;
    });
  });

export const chargePixFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: { invoiceId: string }) => data)
  .handler(async ({ context, data }): Promise<Result<ChargePix>> => {
    const { chargePix } = await import("@/server/finance.server");
    return guard(() => chargePix(context.userId, data.invoiceId));
  });

export const changeInvoiceDueDateFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: { invoiceId: string; dueDate: string }) => data)
  .handler(async ({ context, data }): Promise<Result<true>> => {
    const { changeInvoiceDueDate } = await import("@/server/finance.server");
    return guard(async () => {
      await changeInvoiceDueDate(context.userId, data);
      return true as const;
    });
  });

export const cancelMasterChargeFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: { invoiceId: string }) => data)
  .handler(async ({ context, data }): Promise<Result<true>> => {
    const { cancelMasterCharge } = await import("@/server/finance.server");
    return guard(async () => {
      await cancelMasterCharge(context.userId, data.invoiceId);
      return true as const;
    });
  });

export const markManualChargePaidFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: { invoiceId: string }) => data)
  .handler(async ({ context, data }): Promise<Result<true>> => {
    const { markManualChargePaid } = await import("@/server/finance.server");
    return guard(async () => {
      await markManualChargePaid(context.userId, data.invoiceId);
      return true as const;
    });
  });

export const createManualChargeFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: { organizationId: string; dueDate: string; amountCents?: number }) => data)
  .handler(async ({ context, data }): Promise<Result<{ id: string; dueDate: string; billingProvider: "cora" | "manual" }>> => {
    const { createAdHocCharge } = await import("@/server/finance.server");
    return guard(() => createAdHocCharge(context.userId, data));
  });

export const resendChargeDueWhatsappFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: { invoiceId: string }) => data)
  .handler(async ({ context, data }): Promise<Result<true>> => {
    const { resendChargeDueWhatsapp } = await import("@/server/finance.server");
    return guard(async () => {
      await resendChargeDueWhatsapp(context.userId, data.invoiceId);
      return true as const;
    });
  });
