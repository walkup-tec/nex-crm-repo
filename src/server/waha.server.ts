import { createHmac, timingSafeEqual } from "node:crypto";

type Row = Record<string, unknown>;
const row = (x: unknown): Row => x && typeof x === "object" && !Array.isArray(x) ? x as Row : {};
const str = (x: unknown) => typeof x === "string" ? x : "";
const enc = encodeURIComponent;

function runtime() {
  const base = process.env["WAHA_API_URL"]?.trim().replace(/\/+$/, "");
  const key = process.env["WAHA_API_KEY"]?.trim();
  if (!base || !key || !/^https:\/\/[a-z0-9.-]+(:\d+)?$/i.test(base)) throw Error("Verifique a configuração da WAHA no servidor.");
  return { base, key };
}

// Só operamos sobre as sessões da NEX neste serviço compartilhado.
export function sessionName(instance: string) {
  if (!/^[a-z0-9_-]{1,80}$/i.test(instance)) throw Error("Identificador de conexão inválido.");
  return "nex-" + instance;
}

function hookKey(session: string) {
  return createHmac("sha256", runtime().key).update("nex-webhook:" + session).digest("hex");
}

export function sessionConfig(instance: string) {
  const session = sessionName(instance);
  const url = new URL("/api/chatbot/waha", process.env["WAHA_WEBHOOK_BASE_URL"] || "https://app.nexmeta.com.br");
  if (url.protocol !== "https:") throw Error("Endereço de recebimento inválido.");
  return {
    noweb: { store: { enabled: true, fullSync: false } },
    webhooks: [{
      url: url.href, events: ["message.any", "message.ack", "session.status", "message.reaction", "message.edited"],
      hmac: { key: hookKey(session) },
      retries: { policy: "constant", delaySeconds: 3, attempts: 5 },
    }],
  };
}

export function verifyEvent(raw: string, headers: Headers) {
  const signature = headers.get("x-webhook-hmac") || "";
  if (!/^[0-9a-f]{128}$/i.test(signature) || headers.get("x-webhook-hmac-algorithm")?.toLowerCase() !== "sha512") return null;
  let event: Row;
  try { event = row(JSON.parse(raw)); } catch { return null; }
  const session = str(event["session"]);
  if (!/^nex-[a-z0-9_-]{1,80}$/i.test(session)) return null;
  const expected = createHmac("sha512", hookKey(session)).update(raw).digest();
  if (!timingSafeEqual(expected, Buffer.from(signature, "hex"))) return null;
  return { instance: session.slice(4), event: str(event["event"]), payload: row(event["payload"]), sender: str(row(event["me"])["id"]) };
}

async function request(path: string, method = "GET", body?: unknown, timeout = 12000) {
  const { base, key } = runtime();
  try {
    return await fetch(base + "/api/" + path, {
      method, redirect: "error", signal: AbortSignal.timeout(timeout),
      headers: { "X-Api-Key": key, Accept: "application/json", "Content-Type": "application/json" },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  } catch {
    throw Error("Não foi possível comunicar com a WAHA.");
  }
}

async function api(path: string, method = "GET", body?: unknown, timeout?: number, optional = false): Promise<unknown> {
  const res = await request(path, method, body, timeout);
  if (optional && res.status === 404) return null;
  if (!res.ok) throw Error("A WAHA não concluiu a operação (HTTP " + res.status + ").");
  const text = await res.text();
  if (!text) return {};
  try { return JSON.parse(text); } catch { throw Error("Resposta inválida da WAHA."); }
}

export function status(value: unknown) {
  switch (value) {
    case "WORKING": return "connected";
    case "SCAN_QR_CODE": return "qr";
    case "STARTING": return "connecting";
    case "FAILED":
    case "STOPPED": return "disconnected";
    default: return "waiting";
  }
}

export async function session(instance: string) {
  const name = sessionName(instance);
  const value = await api("sessions/" + name, "GET", undefined, 8000, true);
  if (value === null) return null;
  const info = row(value);
  if (info["name"] !== name || !info["status"]) throw Error("Sessão WAHA inválida.");
  return info;
}


// Sessões criadas antes de message.any continuam com o webhook antigo após o deploy.
// Atualize apenas a assinatura da NEX, mantendo toda a configuração da sessão.
export function messageReceipt(payload: Row) {
  const id = str(payload["id"]);
  if (!id || payload["fromMe"] !== true) return null;
  const name = str(payload["ackName"]).toUpperCase();
  const ack = name || Number(payload["ack"]);
  const read = ack === "READ" || ack === "PLAYED" || ack === 3 || ack === 4;
  if (!read && ack !== "DEVICE" && ack !== 2) return null;
  return { id, read };
}

const checkedHooks = new Set<string>();

export async function syncAppMessages(instance: string) {
  const name = sessionName(instance);
  if (checkedHooks.has(name)) return;
  const info = await session(instance);
  if (info?.["status"] !== "WORKING") return;
  const config = row(info["config"]);
  const hooks = config["webhooks"];
  const expected = sessionConfig(instance).webhooks[0]!;
  if (!Array.isArray(hooks)) return;
  const index = hooks.findIndex(hook => row(hook)["url"] === expected.url);
  if (index < 0) return;
  const hook = row(hooks[index]);
  const events = hook["events"];
  if (!Array.isArray(events)) return;
  if (!events.includes("*") && (!events.includes("message.ack") || events.includes("message"))) {
    const webhooks = [...hooks];
    webhooks[index] = { ...hook, hmac: expected.hmac,
      events: [...new Set([...events.map(event => event === "message" ? "message.any" : event), "message.ack"])] };
    await api("sessions/" + name, "PUT", { name, config: { ...config, webhooks } }, 20000);
  }
  checkedHooks.add(name);
}

export async function numberInUse(phone: string) {
  const items = await api("sessions?all=true");
  if (!Array.isArray(items)) throw Error("Não foi possível consultar os números.");
  return items.some((item) => row(item)["status"] === "WORKING" && str(row(row(item)["me"])["id"]).split(/[:@]/)[0] === phone);
}

export async function openQr(instance: string) {
  const name = sessionName(instance);
  const path = "sessions/" + name;
  const current = await session(instance);
  if (current?.["status"] === "WORKING") return "";
  if (!current) {
    await api("sessions", "POST", { name, start: true, config: sessionConfig(instance) }, 20000);
  } else if (current["status"] === "STOPPED" || current["status"] === "FAILED") {
    await api(path + (current["status"] === "STOPPED" ? "/start" : "/restart"), "POST", {});
  }
  for (let i = 0; i < 12; i++) {
    const state = (await session(instance))?.["status"];
    if (state === "WORKING" || state === "FAILED") break;
    if (state === "SCAN_QR_CODE") {
      const qr = row(await api(name + "/auth/qr"));
      if (str(qr["data"])) return "data:image/png;base64," + str(qr["data"]);
    }
    await new Promise(resolve => setTimeout(resolve, 650));
  }
  return "";
}

export async function remove(instance: string, logoutOnly = false) {
  const path = "sessions/" + sessionName(instance);
  if (logoutOnly) await api(path + "/logout", "POST", {}, 15000, true);
  else await api(path, "DELETE", undefined, 15000, true);
}

export function chatId(phone: string) {
  if (/^\d+@(lid|g\.us|c\.us)$/.test(phone)) return phone;
  const digits = phone.replace(/@s\.whatsapp\.net$/, "").replace(/^\+/, "");
  if (!/^\d{6,20}$/.test(digits)) throw Error("Destino do WhatsApp inválido.");
  return digits + "@c.us";
}

export async function profileName(instance: string, name: string) {
  await api(sessionName(instance) + "/profile/name", "PUT", { name });
}

export async function picture(instance: string, phone: string) {
  const query = new URLSearchParams({ session: sessionName(instance), contactId: chatId(phone) });
  return str(row(await api("contacts/profile-picture?" + query))["profilePictureURL"]);
}

export async function group(instance: string, jid: string) {
  const value = row(await api(sessionName(instance) + "/groups/" + enc(chatId(jid))));
  return str(value["subject"]) || str(value["name"]);
}

export async function resolveLid(instance: string, lid: string) {
  const info = row(await api(sessionName(instance) + "/lids/" + enc(chatId(lid))));
  return str(info["pn"]).split("@")[0] || "";
}

// O nono dígito brasileiro pode diferir do número registrado no WhatsApp.
// Use o identificador que a própria sessão resolveu, inclusive quando for um LID.
async function recipient(session: string, number: string) {
  const address = chatId(number);
  if (!address.endsWith("@c.us")) return address;
  const phone = address.split("@")[0]!;
  const query = new URLSearchParams({ session, phone });
  const contact = row(await api("contacts/check-exists?" + query));
  const resolved = str(contact["chatId"]);
  if (contact["numberExists"] === false) throw Error("Número não encontrado no WhatsApp. Confira o telefone do contato.");
  if (contact["numberExists"] !== true || !/^\d+@(c\.us|lid|s\.whatsapp\.net)$/.test(resolved)) {
    throw Error("A WAHA não confirmou o destino da mensagem.");
  }
  return chatId(resolved);
}

export async function presence(instance: string, number: string, presence: string, delay: number) {
  const path = sessionName(instance) + "/presence";
  const id = chatId(number);
  await api(path, "POST", { chatId: id, presence: presence === "recording" ? "recording" : "typing" });
  await new Promise(resolve => setTimeout(resolve, Math.min(delay, 5000)));
  await api(path, "POST", { chatId: id, presence: "paused" });
}

export async function send(instance: string, input: Row, timeout = 20000) {
  const session = sessionName(instance);
  const to = await recipient(session, str(input["number"]));
  const quoted = str(row(row(input["quoted"])["key"])["id"]);
  const common = { session, chatId: to, ...(quoted ? { reply_to: quoted } : {}) };
  const kind = input["audio"] ? "audio" : str(input["mediatype"]);
  const method = kind === "audio" ? "sendVoice" : kind === "image" ? "sendImage" : kind === "video" ? "sendVideo" : kind ? "sendFile" : "sendText";
  const payload = kind ? {
    ...common, caption: str(input["caption"]),
    file: { data: str(input["audio"] || input["media"]), mimetype: str(input["mimetype"]) || "audio/webm", filename: str(input["fileName"]) || "audio.webm" },
    ...(kind === "audio" ? { convert: true } : {}),
  } : { ...common, text: str(input["text"]), linkPreview: false };
  const result = row(await api(method, "POST", payload, timeout));
  if (result["ack"] === -1 || result["ackName"] === "ERROR") throw Error("O WhatsApp recusou a mensagem.");
  const id = str(result["id"]) || str(row(result["id"])["_serialized"]) || str(row(result["key"])["id"]);
  if (!id) throw Error("A WAHA não confirmou o identificador da mensagem.");
  return { key: { id } };
}

export function inbound(payload: Row, event = "message"): Row | null {
  const raw = row(payload["_data"]);
  const fromMe = payload["fromMe"] === true;
  // A NEX já gravou o envio da API. O nome e o campo "from" são do próprio canal.
  if (fromMe && payload["source"] === "api" && (event === "message.any" || event === "message")) return null;
  const rawKey = row(raw["key"]);
  const peer = fromMe ? str(payload["to"]) || str(rawKey["remoteJid"]) : str(payload["from"]);
  const id = str(payload["id"]);
  if (!id || !/^\d+@(c\.us|s\.whatsapp\.net|lid|g\.us)$/.test(peer)) return null;
  const key = {
    id, fromMe, remoteJid: peer.replace("@c.us", "@s.whatsapp.net"),
    remoteJidAlt: str(rawKey["remoteJidAlt"]), participant: fromMe ? "" : str(payload["participant"]),
  };
  const body = str(payload["body"]);
  if (event === "message.reaction") {
    const reaction = row(payload["reaction"]);
    return { key, message: { reactionMessage: { key: { id: str(reaction["messageId"]) }, text: str(reaction["text"]) } } };
  }
  if (event === "message.edited") {
    return { key: { ...key, id: str(payload["editedMessageId"]) || id }, type: "MESSAGE_EDIT", editedMessage: { conversation: body } };
  }
  if (event !== "message.any" && event !== "message") return null;
  const media = row(payload["media"]);
  const mime = str(media["mimetype"]) || str(payload["mimetype"]);
  const kind = mime.startsWith("image/") ? "image" : mime.startsWith("audio/") ? "audio" :
    mime.startsWith("video/") ? "video" : payload["hasMedia"] || mime ? "document" : "";
  const reply = row(payload["replyTo"]);
  const contextInfo = reply["id"] ? { stanzaId: reply["id"], quotedMessage: { conversation: str(reply["body"]) } } : undefined;
  const message = kind ? { [kind + "Message"]: { caption: body, mimetype: mime, fileName: str(media["filename"]), contextInfo } }
    : { extendedTextMessage: { text: body, contextInfo } };
  return { key, message, messageTimestamp: payload["timestamp"], pushName: fromMe ? "" : str(raw["pushName"]) || str(payload["pushName"]), media };
}

export async function download(instance: string, id: string, remote: string, raw: unknown) {
  const name = sessionName(instance);
  let media = row(row(raw)["media"]);
  if (!media["url"]) {
    const addr = str(row(row(raw)["key"])["remoteJid"]) || remote;
    if (!addr || !id || id === "." || id === "..") return null;
    const path = name + "/chats/" + enc(chatId(addr)) + "/messages/" + enc(id) + "?downloadMedia=true";
    media = row(row(await api(path, "GET", undefined, 25000))["media"]);
  }
  if (!str(media["url"])) return null;
  // O host da URL do webhook pode ser interno. A chave só vai ao servidor configurado.
  const path = new URL(str(media["url"]), runtime().base).pathname;
  if (!path.startsWith("/api/files/") || /%2f|%5c|%2e|%25/i.test(path)) return null;
  const res = await request(path.slice(5), "GET", undefined, 35000);
  const limit = 32 * 1024 * 1024;
  if (!res.ok || !res.body || Number(res.headers.get("content-length")) > limit) return null;
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) { await reader.cancel(); return null; }
    chunks.push(value);
  }
  return { mimetype: str(media["mimetype"]) || res.headers.get("content-type"), base64: Buffer.concat(chunks).toString("base64") };
}

export async function recent(instance: string) {
  const name = sessionName(instance);
  const chats = await api(name + "/chats/overview?limit=20&offset=0");
  if (!Array.isArray(chats)) return [];
  return chats.map(chat => {
    const last = row(row(chat)["lastMessage"]);
    return inbound({ ...last, to: last["to"] || row(chat)["id"] }, "message.any");
  }).filter((item): item is Row => !!item);
}
