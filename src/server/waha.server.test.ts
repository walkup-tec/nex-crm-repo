import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { evolutionMessageContent, evolutionQuotedContext, evolutionReactionPayload, evolutionEditedMessage } from "../lib/chatbot-evo";
import * as waha from "./waha.server";

const before = { ...process.env };
const original = globalThis.fetch;
const instance = "testA";
const session = "nex-testA";
const phone = "5511999999999";
const chatId = phone + "@c.us";
const key = crypto.randomUUID();
const calls: { path: string; method: string; body: Record<string, unknown> }[] = [];
const base = "https://test.invalid";
let state = "";
async function run() {
  process.env["WAHA_API_URL"] = base;
  process.env["WAHA_API_KEY"] = key;
  process.env["WAHA_WEBHOOK_BASE_URL"] = "https://nex.invalid";
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    assert.equal(new URL(url).origin, base);
    assert.equal(new Headers(init.headers).get("X-Api-Key"), key);
    assert.equal(init.redirect, "error");
    const path = new URL(url).pathname;
    const body = JSON.parse(String(init.body ?? "{}"));
    calls.push({ path, method: init.method || "", body });
    if (path === "/api/sessions/" + session && init.method === "GET") {
      return state ? Response.json({ name: session, status: state }) : new Response(null, { status: 404 });
    }
    if (path === "/api/sessions" && init.method === "POST") {
      assert.equal(body.name, session);
      assert.equal(body.config.webhooks[0].url, "https://nex.invalid/api/chatbot/waha");
      state = "SCAN_QR_CODE";
    }
    if (path === "/api/contacts/check-exists") {
      const query = new URL(url).searchParams;
      assert.equal(init.method, "GET");
      assert.equal(query.get("session"), session);
      const number = query.get("phone");
      if (number === "5551998765432") return Response.json({ numberExists: true, chatId: "555198765432@c.us" });
      if (number === "5511999999998") return Response.json({ numberExists: true, chatId: "987654321@lid" });
      if (number === "5511999999997") return Response.json({ numberExists: false });
      if (number === "5511999999996") return Response.json({ numberExists: true });
      assert.equal(number, phone);
      return Response.json({ numberExists: true, chatId });
    }
    if (body.text === "rejected") return Response.json({ id: "failed", ack: -1 });
    if (path.endsWith("/auth/qr")) return Response.json({ data: "YWJj", mimetype: "image/png" });
    if (path.startsWith("/api/files/")) return new Response("abc");
    if (body.text === "fail") return new Response(key, { status: 401 });
    return Response.json({ id: "test-id" });
  }) as typeof fetch;
  assert.equal(await waha.openQr(instance), "data:image/png;base64,YWJj");
  state = "WORKING";
  assert.equal(await waha.openQr(instance), "");
  assert.equal(calls.filter(c => c.method === "POST").length, 1);
  assert.equal(waha.status(state), "connected");
  assert.equal(waha.status("SCAN_QR_CODE"), "qr");
  assert.equal(waha.status("FAILED"), "disconnected");
  assert.throws(() => waha.sessionName("../other"));
  assert.equal(waha.chatId("123456789000@g.us"), "123456789000@g.us");
  assert.equal(waha.chatId("123456789000@lid"), "123456789000@lid");
  const payload = { from: chatId, body: "Olá", id: "m", timestamp: 1700000000, replyTo: { id: "p", body: "Mensagem" } };
  const raw = JSON.stringify({ session, event: "message", payload });
  const secret = waha.sessionConfig(instance).webhooks[0]!.hmac.key;
  assert.notEqual(secret, key);
  assert.notEqual(secret, waha.sessionConfig("testB").webhooks[0]!.hmac.key);
  const headers = new Headers({ "X-Webhook-Hmac": createHmac("sha512", secret).update(raw).digest("hex"), "X-Webhook-Hmac-Algorithm": "sha512" });
  assert.equal(waha.verifyEvent(raw, headers)?.instance, instance);
  assert.equal(waha.verifyEvent(raw + " ", headers), null);
  assert.equal(waha.verifyEvent(raw, new Headers()), null);
  const msg = waha.inbound(payload);
  assert.equal(evolutionMessageContent(msg).text, "Olá");
  assert.ok(evolutionQuotedContext(msg));
  assert.equal(waha.inbound({ ...payload, fromMe: true }), null);
  assert.equal(waha.inbound({ ...payload, from: "status@broadcast" }), null);
  assert.equal(evolutionReactionPayload(waha.inbound({ ...payload, reaction: { messageId: "p", text: "👍" } }, "message.reaction"))?.targetId, "p");
  assert.equal(evolutionEditedMessage(waha.inbound(payload, "message.edited"))?.text, "Olá");
  const sent = await waha.send(instance, { number: phone, text: "Oi", quoted: { key: { id: "p" } } });
  assert.equal(sent.key.id, "test-id");
  assert.deepEqual(calls.at(-1)?.body, { session, chatId, text: "Oi", linkPreview: false, reply_to: "p" });
  for (const [kind, mime, endpoint] of [["image","image/png","sendImage"],["video","video/mp4","sendVideo"],["document","application/pdf","sendFile"],["audio","audio/webm","sendVoice"]] as const) {
    const media = { url: "http://localhost:3000/api/files/test.jpg", mimetype: mime };
    const item = waha.inbound({ ...payload, media, hasMedia: true });
    assert.equal(evolutionMessageContent(item).mediaKind, kind);
    assert.equal((await waha.download(instance, "m", chatId, item))?.base64, "YWJj");
    await waha.send(instance, { number: phone, mimetype: mime, ...(kind === "audio" ? { audio: "YWJj" } : { mediatype: kind, media: "YWJj" }) });
    assert.equal(calls.at(-1)?.path, "/api/" + endpoint);
  }
  assert.equal(await waha.download(instance, "m", chatId, { media: { url: "https://other.invalid/api/sessions" } }), null);
  await assert.rejects(waha.send(instance, { number: phone, text: "fail" }), /HTTP 401/);
  await waha.send(instance, { number: "5551998765432", text: "teste" });
  assert.equal(calls.at(-1)?.body["chatId"], "555198765432@c.us");
  await waha.send(instance, { number: "5511999999998", audio: "YWJj" });
  assert.equal(calls.at(-1)?.body["chatId"], "987654321@lid");
  const count = calls.length;
  await waha.send(instance, { number: "123456789000@g.us", text: "grupo" });
  assert.equal(calls.length, count + 1);
  assert.equal(calls.at(-1)?.body["chatId"], "123456789000@g.us");
  await assert.rejects(waha.send(instance, { number: "5511999999997", text: "não enviar" }), /não encontrado/);
  await assert.rejects(waha.send(instance, { number: "5511999999996", text: "não enviar" }), /não confirmou/);
  assert.equal(calls.slice(count + 1).filter(c => c.method === "POST").length, 0);
  await assert.rejects(waha.send(instance, { number: phone, text: "rejected" }), /recusou/);
  await waha.remove(instance, true);
  assert.equal(calls.at(-1)?.path, "/api/sessions/nex-testA/logout");
  await waha.remove(instance);
  assert.equal(calls.at(-1)?.method, "DELETE");
}

try {
  await run();
  console.log("WAHA: contratos simulados validados");
} finally {
  globalThis.fetch = original;
  for (const name of ["WAHA_API_URL", "WAHA_API_KEY", "WAHA_WEBHOOK_BASE_URL"]) {
    if (before[name] === undefined) delete process.env[name];
    else process.env[name] = before[name];
  }
}
