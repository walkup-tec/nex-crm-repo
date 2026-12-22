import { mock, test, expect } from "bun:test";

test("avisos institucionais usam somente Nex da MMS e preservam as confirmações", async () => {
  const env = { ...process.env };
  const original = globalThis.fetch;
  const sender = "5511999990000";
  const phone = "11988887777";
  let status = "WORKING", identity = sender, duplicate = false, rejectImage = false, exists = true;
  const posts: { path: string; body: Record<string, unknown> }[] = [];
  const filters: string[] = [];
  mock.module("@/integrations/supabase/client.server", () => ({
    supabaseAdmin: {
      from(table: string) {
        return {
          select() { return this; },
          eq(field: string, value: string) { filters.push(field + "=" + value); return this; },
          ilike(field: string, value: string) { return this.eq(field, value); },
          async maybeSingle() {
            if (table === "organizations") return { data: { id: "org-mms" } };
            if (duplicate) return { error: { code: "PGRST116" } };
            return { data: { instance_name: "test", phone: sender } };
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
    if (pathname === "/api/sessions/nex-test") return Response.json({ name: "nex-test", status, me: { id: identity + "@c.us" } });
    if (pathname === "/api/contacts/check-exists" && searchParams.get("session") === "nex-test") {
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
    expect(filters).toEqual(["legal_name=MMS MARKETING E SISTEMAS DIGITAIS LTDA", "organization_id=org-mms", "display_name=Nex"]);
    expect(posts[0]?.body['text']).toContain("https://app.invalid");
    for (const notice of ["first", "followup"] as const) {
      expect(await api.sendLowBalanceWhatsapp(phone, "Teste", notice)).toBe(true);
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
    expect(await api.sendLowBalanceWhatsapp(phone, "Teste")).toBe(false);
    identity = sender;
    duplicate = true;
    expect(await api.sendInviteWhatsapp(phone, "Teste", "a@example.invalid")).toBe(false);
    expect(posts.length).toBe(8);
    expect(posts.every(p => p.body['session'] === "nex-test" && p.body['chatId'] === "551188887777@c.us")).toBe(true);
  } finally {
    globalThis.fetch = original;
    for (const key of ["WAHA_API_URL", "WAHA_API_KEY", "APP_URL"]) {
      if (env[key] === undefined) delete process.env[key];
      else process.env[key] = env[key];
    }
    mock.restore();
  }
});
