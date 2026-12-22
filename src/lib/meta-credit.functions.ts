import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { MetaCreditView } from "@/lib/meta-credit";

type Result<T> = { ok: true; data: T } | { ok: false; message: string };

function publicMessage(error: unknown) {
  const message = error instanceof Error ? error.message : "";
  console.error(
    "meta_credit",
    /access_token|client_secret|EAA[A-Za-z0-9]/i.test(message) ? "redacted" : message,
  );
  if (/access_token|client_secret|EAA[A-Za-z0-9]/i.test(message))
    return "Não foi possível consultar a conta na Meta.";
  if (message.includes("SUPABASE_SERVICE_ROLE_KEY"))
    return "O servidor ainda não tem a chave de administração do Supabase.";
  if (!message || /postgres|PGRST|violates|duplicate key|JWT|fetch failed/i.test(message))
    return "Não foi possível concluir. Tente de novo.";
  return message;
}

async function guard<T>(work: () => Promise<T>): Promise<Result<T>> {
  try {
    return { ok: true, data: await work() };
  } catch (error) {
    return { ok: false, message: publicMessage(error) };
  }
}

export const getMetaCreditFn = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<Result<MetaCreditView>> => {
    const { getMetaCredit } = await import("@/server/meta-credit.server");
    return guard(() => getMetaCredit(context.userId));
  });

export const getClientBalanceAlertFn = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { getClientBalanceAlert } = await import("@/server/meta-credit.server");
    return guard(() => getClientBalanceAlert(context.userId));
  });

export const registerMetaCreditTopupFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: { cents?: number } | null | undefined) => ({
    cents: Math.round(Number(data?.cents)),
  }))
  .handler(async ({ context, data }) => {
    return guard(async () => {
      const cents = Math.round(Number(data?.cents));
      if (!Number.isInteger(cents) || cents <= 0) {
        throw new Error("Informe o valor da recarga.");
      }
      const { registerMetaCreditTopup } = await import("@/server/meta-credit.server");
      return registerMetaCreditTopup(context.userId, cents);
    });
  });

export const refreshMasterMetaCreditsFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { refreshMasterMetaCredits } = await import("@/server/meta-credit.server");
    return guard(() => refreshMasterMetaCredits(context.userId));
  });

export const sendMasterLowBalanceAlertFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: { organizationId: string; accountId: string }) => {
    if (typeof data?.organizationId !== "string" || !data.organizationId.trim() ||
        typeof data.accountId !== "string" || !/^\d+$/.test(data.accountId)) throw new Error("Conta inválida.");
    return data;
  })
  .handler(async ({ context, data }) => {
    const { sendMasterLowBalanceAlert } = await import("@/server/meta-credit.server");
    return guard(() => sendMasterLowBalanceAlert(context.userId, data.organizationId, data.accountId));
  });

export const setMasterBalanceFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: { organizationId: string; accountId: string; cents: number }) => {
    if (typeof data?.organizationId !== "string" || typeof data.accountId !== "string")
      throw new Error("Conta inválida.");
    return data;
  })
  .handler(async ({ context, data }) => {
    const { setMasterBalance } = await import("@/server/meta-credit.server");
    return guard(() => setMasterBalance(context.userId, data.organizationId, data.accountId, data.cents));
  });

export const currentCreditSnapshotFn = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { currentCreditSnapshot } = await import("@/server/meta-credit.server");
    return guard(() => currentCreditSnapshot(context.userId));
  });
