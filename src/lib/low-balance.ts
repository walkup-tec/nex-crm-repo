export const lowBalanceLimitCents = 5000;

export const lowBalanceCreditUrl = "https://app.nexmeta.com.br/creditos-meta";

export function isLowMetaBalance(cents: number | null | undefined) {
  return typeof cents === "number" && Number.isFinite(cents) && cents <= lowBalanceLimitCents;
}

export function lowBalanceSignal(cents: number | null | undefined): "low" | "clear" | "unknown" {
  if (cents == null || !Number.isFinite(cents)) return "unknown";
  return isLowMetaBalance(cents) ? "low" : "clear";
}

export function shouldSendLowBalanceWhatsapp(low: boolean, alreadySent: boolean) {
  return low && !alreadySent;
}

const followupHourMs = 60 * 60 * 1000;

/** Próximo lembrete devido: 24 h e, depois, 48 h desde o primeiro alerta. Se os dois já venceram, envia só o de 48 h. */
export function dueLowBalanceFollowup(input: {
  low: boolean;
  firstAlertAt: string | null | undefined;
  followupHours: number | null | undefined;
  now?: number;
}): 24 | 48 | null {
  if (!input.low || !lowBalanceAlreadyDelivered(input.firstAlertAt)) return null;
  const elapsed = (input.now ?? Date.now()) - Date.parse(input.firstAlertAt ?? "");
  if (!Number.isFinite(elapsed) || elapsed < 0) return null;
  const sent = input.followupHours ?? 0;
  if (elapsed >= 48 * followupHourMs && sent < 48) return 48;
  if (elapsed >= 24 * followupHourMs && sent < 24) return 24;
  return null;
}

const lowBalanceWhatsappReliableAfter = Date.parse("2026-10-09T00:00:00.000Z");

export function lowBalanceAlertStamp(now = Date.now()) {
  return new Date(Math.max(now, lowBalanceWhatsappReliableAfter)).toISOString();
}

export function lowBalanceAlreadyDelivered(sentAt: string | null | undefined) {
  if (!sentAt) return false;
  const at = Date.parse(sentAt);
  return Number.isFinite(at) && at >= lowBalanceWhatsappReliableAfter;
}

export function whatsappNumber(phone: string) {
  const digits = phone.replace(/\D/g, "");
  const local =
    digits.startsWith("55") && (digits.length === 12 || digits.length === 13)
      ? digits.slice(2)
      : digits;
  if (local.length !== 10 && local.length !== 11) return null;
  const area = local.slice(0, 2);
  const subscriber = local.slice(2);
  const mobile =
    subscriber.length === 8 && /^[6-9]/.test(subscriber) ? `9${subscriber}` : subscriber;
  if (mobile.length !== 8 && mobile.length !== 9) return null;
  return `55${area}${mobile}`;
}

const senderPhone = "5197979224";

export function evolutionInstanceName(payload: unknown, preferred: string) {
  const wanted = whatsappNumber(senderPhone);
  const hits = instanceHits(payload);
  const matches = hits.filter((hit) => whatsappNumber(hit.number) === wanted);
  const open = matches.find((hit) => hit.open);
  if (open) return open.name;
  if (matches.length > 0) return null;
  const named = preferred.trim();
  if (!named) return null;
  const preferredHit = hits.find((hit) => hit.name === named);
  if (preferredHit && !preferredHit.open) return null;
  return named;
}

function instanceHits(payload: unknown) {
  const rows = instanceRows(payload);
  return rows.flatMap((row) => {
    const record = asRecord(row);
    if (!record) return [];
    const nested = asRecord(record["instance"]) ?? record;
    const name = textField(nested, "instanceName") || textField(nested, "name");
    const number =
      textField(nested, "number") ||
      textField(nested, "ownerJid") ||
      textField(nested, "owner") ||
      textField(nested, "wuid");
    const status =
      textField(nested, "connectionStatus") ||
      textField(nested, "status") ||
      textField(nested, "state");
    if (!name) return [];
    return [{ name, number, open: status === "open" }];
  });
}

function instanceRows(payload: unknown) {
  if (Array.isArray(payload)) return payload;
  const record = asRecord(payload);
  if (!record) return [];
  for (const key of ["data", "instances", "rows", "value"]) {
    if (Array.isArray(record[key])) return record[key] as unknown[];
  }
  return [];
}

function asRecord(value: unknown) {
  return value !== null && typeof value === "object" ? (value as Record<string, unknown>) : null;
}

function textField(record: Record<string, unknown>, key: string) {
  const value = record[key];
  if (typeof value === "string") return value;
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return "";
}

export const lowBalanceWhatsappTitle = "Saldo META baixo";

export function lowBalanceWhatsappText(name: string) {
  const who = name.trim() || "cliente";
  return `Olá ${who} o saldo de anúncio da plataforma META (Facebook e Instagram) está baixo.\nPara adicionar saldo e manter seus anúncios em veiculação, adicione saldo através do link a baixo`;
}

export const lowBalanceFollowupWhatsappTitle = "Saldo META baixo";
export const lowBalanceFollowupButtonLabel = "Créditos Meta";

export function lowBalanceFollowupWhatsappText() {
  return "Percebemos que, desde que o seu saldo ficou baixo, não foi adicionado saldo na META, caso já tenha feito a adição pela plataforma META, então acesse o link abaixo e informe o saldo atual no sistema NEX.";
}

export function isGhostButtonResponse(raw: unknown) {
  try {
    const serialized = JSON.stringify(raw ?? "");
    if (!serialized.includes("viewOnceMessage")) return false;
    return !(
      serialized.includes("nativeFlowMessage") ||
      serialized.includes("interactiveMessage") ||
      serialized.includes("cta_url")
    );
  } catch {
    return false;
  }
}
