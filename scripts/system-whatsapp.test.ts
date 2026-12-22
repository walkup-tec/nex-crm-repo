import { mock, test, expect } from "bun:test";

test("avisos institucionais usam somente o principal da MMS e preservam as confirmações", async () => {
  const env = { ...process.env };
  const original = globalThis.fetch;
  const sender = "5511999990000";
  const phone = "11988887777";
  let status = "WORKING", identity = sender, duplicate = false, rejectImage = false, exists = true;
  const posts: { path: string; body: Record<string, unknown> }[] = [];
  let primary = "test";
  const claimed = new Set<string>();
  const filters: string[] = [];
  mock.module("@/integrations/supabase/client.server", () => ({
    supabaseAdmin: {
      async rpc(name: string, args: { target_org: string }) {
        expect(name).toBe("claim_nex_balance_alert");
        if (claimed.has(args.target_org)) return { data: false };
        claimed.add(args.target_org);
        return { data: true };
      },
      from(table: string) {
        const where: Record<string, string> = {};
        let next = "";
        return {
          select() { return this; },
          eq(field: string, value: string) { where[field] = value; filters.push(field + "=" + value); return this; },
          ilike(field: string, value: string) { return this.eq(field, value); },
          update(value: { connection_id: string }) { next = value.connection_id; return this; },
          async single() {
            if (where.manager_id !== "manager" || where.organization_id !== "org-mms") throw Error("invalid");
            primary = next;
            return { data: { connection_id: primary } };
          },
          async maybeSingle() {
            if (table === "nex_system_sender") {
              if (where.manager_id && where.manager_id !== "manager") return { data: null };
              return { data: { connection_id: primary, organization_id: "org-mms" } };
            }
            if (where.organization_id !== "org-mms" || !["test", "other"].includes(where.id)) return { data: null };
            if (duplicate) return { error: { code: "PGRST116" } };
            return { data: { instance_name: where.id, phone: sender } };
          },
        };
      },
    },
  }));
  process.env.WAHA_API_URL = "https://test.invalid";
  process.env.WAHA_API_KEY = "test";
  process.env.APP_URL = "https://app.invalid";
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    const { pathname, searchParams, host } = new URL(url);
    if (host !== "test.invalid") throw Error("Destino inesperado");
    if (pathname === "/api/sessions/nex-test" || pathname === "/api/sessions/nex-other") return Response.json({ name: pathname.split("/").pop(), status, me: { id: identity + "@c.us" } });
    if (pathname === "/api/contacts/check-exists" && ["nex-test", "nex-other"].includes(searchParams.get("session") ?? "")) {
      return Response.json({ numberExists: exists, chatId: "551188887777@c.us" });
    }
    posts.push({ path: pathname, body: JSON.parse(String(init.body)) });
    if (rejectImage && pathname === "/api/sendImage") return new Response(null, { status: 422 });
    return Response.json({ id: "id-" + posts.length });
  }) as typeof fetch;
  try {
    const api = await import("../src/server/evo.server");
    const bill = { phone, text: "Pix teste", imagePng: new Uint8Array([1, 2]) };
    expect(await api.sendInviteWhatsapp(phone, "Teste", "a@example.invalid")).toBe(true);
    expect(filters).toEqual(["organization_id=org-mms", "id=test", "status=connected"]);
    expect(posts[0]?.body['text']).toContain("https://app.invalid");
    for (const notice of ["first", "followup"] as const) {
      expect(await api.sendLowBalanceWhatsapp(notice, phone, "Teste", notice)).toBe(true);
      expect(posts.at(-1)?.body['text']).toContain("/creditos-meta");
    }
    expect((await api.sendPlainWhatsapp({ phone, text: "Teste" })).messageId).toBe("id-4");
    expect((await api.sendFinanceWhatsapp(bill)).messageId).toBe("id-5");
    expect(posts[4]?.body).toMatchObject({ text: bill.text, linkPreview: false });
    expect(posts[5]?.path).toBe("/api/sendImage");
    expect(posts[5]?.body['file']).toMatchObject({ data: "AQI=", mimetype: "image/png" });
    rejectImage = true;
    expect(await api.sendFinanceWhatsapp(bill)).toMatchObject({ ok: true, messageId: "id-7" });
    exists = false;
    expect((await api.sendFinanceWhatsapp(bill)).error).toContain("não está no WhatsApp");
    exists = true;
    status = "STOPPED";
    expect((await api.sendFinanceWhatsapp(bill)).error).toBe(api.financeOffline);
    status = "WORKING";
    identity = "5511977770000";
    expect(await api.sendLowBalanceWhatsapp("invalid", phone, "Teste")).toBe(false);
    identity = sender;
    duplicate = true;
    expect(await api.sendInviteWhatsapp(phone, "Teste", "a@example.invalid")).toBe(false);
    expect(posts.length).toBe(8);
    expect(posts.every(p => p.body['session'] === "nex-test" && p.body['chatId'] === "551188887777@c.us")).toBe(true);
    duplicate = false;
    await expect(api.changeSystemSender("org-mms", "outsider", "other")).rejects.toThrow();
    await expect(api.changeSystemSender("org-mms", "manager", "foreign")).rejects.toThrow();
    expect(primary).toBe("test");
    await api.changeSystemSender("org-mms", "manager", "other");
    const alerts = await Promise.all([1, 2].map(() => api.sendLowBalanceWhatsapp("same", phone, "Teste")));
    expect(alerts).toEqual([true, "recent"]);
    expect(posts.length).toBe(9);
    expect(posts.at(-1)?.body["session"]).toBe("nex-other");
    primary = "";
    expect((await api.sendPlainWhatsapp({ phone, text: "Sem principal" })).ok).toBe(false);
    expect(posts.length).toBe(9);
  } finally {
    globalThis.fetch = original;
    for (const key of ["WAHA_API_URL", "WAHA_API_KEY", "APP_URL"]) {
      if (env[key] === undefined) delete process.env[key];
      else process.env[key] = env[key];
    }
    mock.restore();
  }
});
