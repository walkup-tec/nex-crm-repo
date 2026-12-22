// Mantém o caminho dos consumidores existentes. Todo envio institucional usa a WAHA.
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { sameWhatsappAccount } from "@/lib/chatbot-evo";
import { inviteAccessLink, invitePasswordButton, inviteSubject, inviteWhatsappDescription } from "@/lib/invite-message";
import {
  lowBalanceCreditUrl,
  lowBalanceFollowupButtonLabel,
  lowBalanceFollowupWhatsappText,
  lowBalanceFollowupWhatsappTitle,
  lowBalanceWhatsappText,
  lowBalanceWhatsappTitle,
  whatsappNumber,
} from "@/lib/low-balance";
import * as waha from "./waha.server";

export const financeOffline = "Nenhuma instância do WhatsApp financeiro está conectada.";

const systemDb = () => supabaseAdmin as unknown as import("@supabase/supabase-js").SupabaseClient;

export async function senderForManager(organizationId: string, userId: string) {
  const result = await systemDb().from("nex_system_sender").select("connection_id")
    .eq("organization_id", organizationId).eq("manager_id", userId).maybeSingle();
  return result.error || !result.data ? null : String(result.data.connection_id ?? "");
}

async function verifiedInstance(organizationId: string, connectionId: string) {
  const channel = await systemDb().from("chatbot_connections").select("instance_name, phone")
    .eq("organization_id", organizationId).eq("id", connectionId).eq("status", "connected").maybeSingle();
  if (channel.error || !channel.data?.instance_name || !channel.data.phone) return null;
  const instance: string = channel.data.instance_name;
  const session = await waha.session(instance);
  const me = session?.["me"] as { id?: string } | undefined;
  const phone = me?.id?.split(/[:@]/)[0];
  if (session?.["status"] !== "WORKING" || !phone || !sameWhatsappAccount(channel.data.phone, phone)) return null;
  return instance;
}

async function systemChannel() {
  const selected = await systemDb().from("nex_system_sender").select("organization_id, connection_id").maybeSingle();
  if (selected.error || !selected.data?.connection_id) return null;
  return verifiedInstance(selected.data.organization_id, selected.data.connection_id);
}

export async function changeSystemSender(organizationId: string, userId: string, connectionId: string) {
  if (await senderForManager(organizationId, userId) === null) throw Error("Sem permissão para alterar o número principal.");
  if (!await verifiedInstance(organizationId, connectionId).catch(() => null)) throw Error("Confirme a conexão do número na WAHA.");
  const saved = await systemDb().from("nex_system_sender").update({ connection_id: connectionId })
    .eq("organization_id", organizationId).eq("manager_id", userId).select("connection_id").single();
  if (saved.error || saved.data?.connection_id !== connectionId) throw Error("Não foi possível salvar o número principal.");
  return { connectionId };
}

const failure = (error: string) => ({ ok: false as const, messageId: "", error });

async function deliver(phone: string, text: string, imagePng?: Uint8Array) {
  const number = whatsappNumber(phone);
  if (!number) return failure(imagePng ? "Telefone financeiro inválido." : "Telefone WhatsApp do cliente inválido.");
  if (!text.trim()) return failure("Mensagem vazia.");
  if (imagePng && !imagePng.byteLength) return failure("A imagem da fatura não foi gerada.");
  const instance = await systemChannel().catch(() => null);
  if (!instance) return failure(imagePng ? financeOffline : "Número principal do MMS Master indisponível.");
  let messageId: string;
  try {
    const sent = await waha.send(instance, { number, text: text.trim() });
    messageId = sent.key.id;
  } catch (error) {
    if (error instanceof Error && error.message.startsWith("Número não encontrado")) {
      return failure(imagePng ? "O telefone financeiro não está no WhatsApp ou está inválido." : error.message);
    }
    return failure("O WhatsApp não confirmou a mensagem.");
  }

  // O texto com Pix já foi aceito. Não repetir a cobrança se apenas a imagem falhar.
  if (imagePng) {
    try {
      await waha.send(instance, {
        number, mediatype: "image", mimetype: "image/png", caption: "Fatura para pagamento",
        media: Buffer.from(imagePng).toString("base64"), fileName: "cobranca.png",
      }, 60000);
    } catch {
      return { ok: true as const, messageId, error: "A mensagem foi enviada, mas a imagem da fatura não foi confirmada." };
    }
  }
  return { ok: true as const, messageId, error: "" };
}

export async function sendLowBalanceWhatsapp(organizationId: string, phone: string, name: string, notice: "first" | "followup" = "first") {
  const claim = await systemDb().rpc("claim_nex_balance_alert", { target_org: organizationId });
  if (claim.error) return false;
  if (claim.data !== true) return "recent" as const;
  const followup = notice === "followup";
  const title = followup ? lowBalanceFollowupWhatsappTitle : lowBalanceWhatsappTitle;
  const description = followup ? lowBalanceFollowupWhatsappText() : lowBalanceWhatsappText(name);
  const label = followup ? lowBalanceFollowupButtonLabel : "Adicionar Saldo";
  return (await deliver(phone, `*${title}*\n\n${description}\n\n${label}\n${lowBalanceCreditUrl}`)).ok;
}

export async function sendInviteWhatsapp(phone: string, name: string, email: string) {
  if (!email.trim()) return false;
  const base = (process.env["APP_URL"] || "https://app.nexmeta.com.br").replace(/\/$/, "");
  const link = inviteAccessLink(base, email);
  const description = inviteWhatsappDescription(name, email);
  return (await deliver(phone, `*${inviteSubject}*\n\n${description}\n\n${invitePasswordButton}\n${link}`)).ok;
}

export function sendPlainWhatsapp(input: { phone: string; text: string }) {
  return deliver(input.phone, input.text);
}

export function sendFinanceWhatsapp(input: { phone: string; text: string; imagePng: Uint8Array }) {
  return deliver(input.phone, input.text, input.imagePng);
}
