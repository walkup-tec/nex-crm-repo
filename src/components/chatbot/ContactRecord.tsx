import { Trash2, Check, ChevronDown, BadgeCheck, FileText, MessageCircle, NotebookPen, Package, Tags, Funnel, Smartphone, UserRound, Copy } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import {
  chatbotContactFileUrlFn,
  chatbotContactProfileFn,
  registerChatbotClientFn,
  registerChatbotNexClientFn,
  deleteChatbotContactFileFn,
  renameChatbotContactFileFn,
  renameChatbotContactFn,
  setChatbotContactDealFn,
  setChatbotContactIdentityFn,
  setChatbotContactNoteFn,
  setChatbotContactProductsFn,
  setChatbotContactStageFn,
  listLeadOriginCampaignsFn,
  setChatbotContactOriginFn,
  setChatbotContactTagsFn,
} from "@/lib/chatbot.functions";
import { contractingFormUrl } from "@/lib/contracting";
import { applyMask, documentDigits, rgDigits } from "@/lib/masks";
import { LeadMeetings } from "@/components/chatbot/CalendarMeetings";
import { stageTone, clientPhoneLabel, contactExtraDataCount, leadOriginChoices, leadOriginValue, messageClock, negotiatedCents, negotiatedLabel, savedMediaTitle, type ChatbotContactProfile, type LeadOriginChoice } from "@/lib/chatbot-evo";

const contactProfileCache = new Map<string, ChatbotContactProfile>();
let leadOriginsCache: LeadOriginChoice[] | null = null;

function rememberContactProfile(data: ChatbotContactProfile) {
  contactProfileCache.set(data.id, data);
  return data;
}

function RegisteredMark({ label }: { label: string }) {
  return (
    <p className="contact-registered">
      <span className="contact-registered-mark" aria-hidden="true">
        <Check strokeWidth={3} />
      </span>
      {label}
    </p>
  );
}

function SavedMediaName({
  file,
  onRenamed,
}: {
  file: ChatbotContactProfile["files"][number];
  onRenamed: (fileId: string, name: string) => void;
}) {
  const title = savedMediaTitle(file.mime, file.name);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(title);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function save() {
    const name = draft.trim().replace(/\s+/g, " ");
    if (saving) return;
    if (name.length < 2) {
      setError("Informe o nome da mídia.");
      return;
    }
    setSaving(true);
    const result = await renameChatbotContactFileFn({ data: { fileId: file.id, name } });
    setSaving(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    setError("");
    setEditing(false);
    onRenamed(file.id, result.data.name);
  }

  if (editing) {
    return (
      <>
        <div className="contact-name-edit">
          <input
            value={draft}
            autoFocus
            aria-label="Nome da mídia"
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                void save();
              }
              if (event.key === "Escape") {
                setDraft(title);
                setEditing(false);
                setError("");
              }
            }}
          />
          <button type="button" className="contact-check" aria-label="Salvar nome da mídia" disabled={saving} onClick={() => void save()}>
            <Check />
          </button>
        </div>
        {error ? <span className="contact-file-error">{error}</span> : null}
      </>
    );
  }

  return (
    <button
      type="button"
      className="contact-name"
      onClick={() => {
        setDraft(title);
        setEditing(true);
      }}
    >
      {title}
    </button>
  );
}

function SavedMediaRow({
  file,
  contactId,
  onDeleted,
  onRenamed,
}: {
  contactId: string;
  onDeleted: (messageId: string) => void;
  file: ChatbotContactProfile["files"][number];
  onRenamed: (fileId: string, name: string) => void;
}) {
  const [opening, setOpening] = useState(false);
  const [openError, setOpenError] = useState("");

  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);

  async function deleteFile() {
    if (deleting || opening) return;
    setDeleting(true);
    setOpenError("");
    try {
      const result = await deleteChatbotContactFileFn({ data: { contactId, fileId: file.id } });
      if (!result.ok) {
        setOpenError(result.message);
        return;
      }
      contactProfileCache.delete(contactId);
      onDeleted(result.data.messageId);
    } catch {
      // A resposta pode ter se perdido depois da exclusão. Repetir somente a leitura.
      contactProfileCache.delete(contactId);
      for (const delay of [1000, 3000]) {
        await new Promise((resolve) => window.setTimeout(resolve, delay));
        const check = await chatbotContactProfileFn({ data: { contactId } }).catch(() => null);
        if (!check?.ok || check.data.id !== contactId) continue;
        if (!check.data.files.some((row) => row.id === file.id)) {
          onDeleted(file.messageId ?? "");
          return;
        }
      }
      setConfirming(false);
      setOpenError("A conexão com a NEX falhou. Atualize a ficha para conferir se a mídia ainda está salva.");
    } finally {
      setDeleting(false);
    }
  }

  async function openFile() {
    if (opening) return;
    setOpening(true);
    setOpenError("");
    const result = await chatbotContactFileUrlFn({ data: { fileId: file.id } });
    setOpening(false);
    if (!result.ok) {
      setOpenError(result.message);
      return;
    }
    window.open(result.data.url, "_blank", "noopener,noreferrer");
  }

  return (
    <li className="saved-media-row">
      <SavedMediaName file={file} onRenamed={onRenamed} />
      <time dateTime={file.createdAt}>{messageClock(file.createdAt)}</time>
      <button type="button" className="contact-file-open" disabled={opening || deleting} onClick={() => void openFile()}>
        {opening ? "Abrindo" : "Abrir"}
      </button>
      <button type="button" className="saved-media-delete" disabled={opening || deleting}
        aria-label={`Excluir ${savedMediaTitle(file.mime, file.name)} de ${messageClock(file.createdAt)}`}
        title="Excluir mídia" aria-expanded={confirming}
        onClick={() => { setOpenError(""); setConfirming(!confirming); }}>
        <Trash2 size={16} />
      </button>
      {confirming && (
        <div className="saved-media-confirm" role="group" aria-label="Confirmar exclusão">
          <p>Excluir permanentemente o arquivo salvo e seu registro na ficha? A mensagem original será mantida.</p>
          <Button type="button" size="sm" variant="outline" disabled={deleting} onClick={() => setConfirming(false)}>Cancelar</Button>
          <Button type="button" size="sm" variant="destructive" disabled={deleting} onClick={() => void deleteFile()}>
            {deleting ? "Excluindo…" : "Excluir"}
          </Button>
        </div>
      )}
      {openError ? <span role="alert" className="contact-file-error">{openError}</span> : null}
    </li>
  );
}

function ExtraCount({ count, label }: { count: number; label: string }) {
  return (
    <span className={`contact-extra-count${count ? " has-items" : ""}`} aria-label={`${count} ${label}`}>
      {count}
    </span>
  );
}

function ProfileAvatar({ name, avatarUrl }: { name: string; avatarUrl: string }) {
  const [hidden, setHidden] = useState(false);
  const initials = name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase() || "?";
  useEffect(() => setHidden(false), [avatarUrl]);
  if (!avatarUrl || hidden) return <span className="avatar" data-tone={name.length % 5}>{initials}</span>;
  return (
    <span className="avatar">
      <img src={avatarUrl} alt="" referrerPolicy="no-referrer" onError={() => setHidden(true)} />
    </span>
  );
}

export function ContactRecord({
  contactId,
  tick,
  onMediaDeleted,
  meetingTick = 0,
  showMeetings = false,
  preview,
  onRenamed,
}: {
  contactId: string;
  tick: number;
  onMediaDeleted?: (messageId: string) => void;
  meetingTick?: number;
  showMeetings?: boolean;
  preview: { name: string; phone: string; avatarUrl: string; channel?: string; agent?: string } | null;
  onRenamed: (contactId: string, name: string) => void;
}) {
  const [profile, setProfile] = useState<ChatbotContactProfile | null>(null);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [savingName, setSavingName] = useState(false);
  const [savingLinks, setSavingLinks] = useState(false);
  const [origins, setOrigins] = useState<LeadOriginChoice[]>([]);
  const [creatingClient, setCreatingClient] = useState(false);
  const [deal, setDeal] = useState("");
  const [documentDraft, setDocumentDraft] = useState("");
  const [rgDraft, setRgDraft] = useState("");
  const [noteDraft, setNoteDraft] = useState("");
  const noteRef = useRef<HTMLTextAreaElement>(null);
  const contactRef = useRef(contactId);
  contactRef.current = contactId;
  const selectedTagIdsRef = useRef<string[]>([]);
  const selectedProductIdsRef = useRef<string[]>([]);
  const tagSaveChain = useRef(Promise.resolve());
  const productSaveChain = useRef(Promise.resolve());
  const [extraOpen, setExtraOpen] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);
  const [idCopied, setIdCopied] = useState(false);
  const [copiedPhone, setCopiedPhone] = useState("");
  const [contractingUrl, setContractingUrl] = useState("");
  const [mediaOpen, setMediaOpen] = useState(false);
  const [registering, setRegistering] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshed, setRefreshed] = useState(false);

  useEffect(() => {
    setContractingUrl(contactId ? contractingFormUrl(window.location.origin, contactId) : "");
  }, [contactId]);

  function applyProfile(data: ChatbotContactProfile) {
    rememberContactProfile(data);
    selectedTagIdsRef.current = data.tags.filter((item) => item.selected).map((item) => item.id);
    selectedProductIdsRef.current = data.products.filter((item) => item.selected).map((item) => item.id);
    setProfile(data);
    setDraft(data.name);
    setDocumentDraft(applyMask("doc", data.document));
    setRgDraft(applyMask("rg", data.rg));
    setNoteDraft(data.note.replace(/\s+/g, " ").trim().slice(0, 300));
    setDeal(negotiatedLabel(data.negotiatedCents));
    setLinkCopied(false);
    setIdCopied(false);
  }

  function commitProfile(data: ChatbotContactProfile) {
    rememberContactProfile(data);
    setProfile(data);
  }

  useEffect(() => {
    setEditing(false);
    setExtraOpen(false);
    setLinkCopied(false);
    setIdCopied(false);
    setMediaOpen(false);
    setRefreshing(false);
    setRefreshed(false);
    setError("");
    if (!contactId) {
      setProfile(null);
      setOrigins([]);
      return;
    }
    const cached = contactProfileCache.get(contactId);
    if (cached) {
      applyProfile(cached);
    } else {
      setProfile(null);
      setDocumentDraft("");
      setRgDraft("");
      setNoteDraft("");
      setDeal("");
      setDraft(preview?.name ?? "");
    }
    if (leadOriginsCache) setOrigins(leadOriginsCache);
    else setOrigins([]);
    let active = true;
    void chatbotContactProfileFn({ data: { contactId } }).then((result) => {
      if (!active) return;
      if (!result.ok) {
        if (!contactProfileCache.has(contactId)) setError(result.message);
        return;
      }
      applyProfile(result.data);
    }).catch(() => {
      if (active) setError("Não foi possível atualizar a ficha. Verifique a conexão.");
    });
    void listLeadOriginCampaignsFn().then((result) => {
      if (!active || !result.ok) return;
      const choices = leadOriginChoices(result.data);
      leadOriginsCache = choices;
      setOrigins(choices);
    }).catch(() => {
      if (active && !leadOriginsCache) setOrigins([]);
    });
    return () => {
      active = false;
    };
  }, [contactId]);

  useEffect(() => {
    if (!contactId || !tick) return;
    let active = true;
    void chatbotContactProfileFn({ data: { contactId } }).then((result) => {
      if (!active || !result.ok) return;
      rememberContactProfile(result.data);
      selectedTagIdsRef.current = result.data.tags.filter((item) => item.selected).map((item) => item.id);
      selectedProductIdsRef.current = result.data.products.filter((item) => item.selected).map((item) => item.id);
      setProfile(result.data);
    }).catch(() => {
      if (active) setError("Falha de conexão ao atualizar as mídias.");
    });
    return () => {
      active = false;
    };
  }, [contactId, tick]);

  useEffect(() => {
    if (!refreshed) return;
    const timer = window.setTimeout(() => setRefreshed(false), 1600);
    return () => window.clearTimeout(timer);
  }, [refreshed]);

  useEffect(() => {
    const element = noteRef.current;
    if (!element) return;
    element.style.height = "0px";
    element.style.height = `${element.scrollHeight}px`;
  }, [noteDraft, profile?.id]);

  async function refreshExtras() {
    if (!profile || refreshing) return;
    setRefreshing(true);
    setRefreshed(false);
    setError("");
    const requestedId = profile.id;
    const result = await chatbotContactProfileFn({ data: { contactId: requestedId } }).catch(() => null);
    if (contactRef.current !== requestedId) return;
    setRefreshing(false);
    if (!result) {
      setError("Não foi possível atualizar a ficha. Verifique a conexão.");
      return;
    }
    if (!result.ok) {
      setError(result.message);
      return;
    }
    const data = result.data;
    setProfile((current) => {
      if (!current) return current;
      const updated = {
        ...current,
        files: data.files,
        contracting: data.contracting,
        contractingLink: data.contractingLink,
        contractSigned: data.contractSigned,
        stage: data.stage,
        nexClientId: data.nexClientId,
        document: data.document,
        rg: data.rg,
        showDocument: data.showDocument,
        showRg: data.showRg,
        agendaEmails: data.agendaEmails,
      };
      rememberContactProfile(updated);
      return updated;
    });
    setDocumentDraft(applyMask("doc", data.document));
    setRgDraft(applyMask("rg", data.rg));
    setRefreshed(true);
  }

  async function saveName() {
    if (!profile || savingName) return;
    const name = draft.trim().replace(/\s+/g, " ");
    if (name.length < 2) {
      setError("Informe o nome do contato.");
      return;
    }
    setSavingName(true);
    const result = await renameChatbotContactFn({ data: { contactId: profile.id, name } });
    setSavingName(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    setError("");
    setEditing(false);
    commitProfile({ ...profile, name: result.data.name });
    setDraft(result.data.name);
    onRenamed(profile.id, result.data.name);
  }

  async function saveNote() {
    if (!profile) return;
    const note = noteDraft.replace(/\s+/g, " ").trim().slice(0, 300);
    const current = profile.note.replace(/\s+/g, " ").trim().slice(0, 300);
    if (note === current) return;
    const result = await setChatbotContactNoteFn({ data: { contactId: profile.id, note } });
    if (!result.ok) {
      setError(result.message);
      return;
    }
    setError("");
    setNoteDraft(result.data.note);
    commitProfile({ ...profile, note: result.data.note });
  }

  async function saveIdentity(field: "document" | "rg") {
    if (!profile) return;
    const draft = field === "document" ? documentDraft : rgDraft;
    const stored = draft.trim() ? (field === "document" ? documentDigits(draft) : rgDigits(draft)) : "";
    const current = field === "document" ? profile.document : profile.rg;
    if (draft.trim() && !stored) {
      setError(field === "document" ? "Informe um CPF com 11 dígitos ou um CNPJ com 14." : "Informe um RG com pelo menos 7 dígitos.");
      return;
    }
    if (stored === current) {
      setError("");
      return;
    }
    const result = await setChatbotContactIdentityFn({ data: { contactId: profile.id, field, value: draft } });
    if (!result.ok) {
      setError(result.message);
      return;
    }
    setError("");
    if (field === "document") {
      commitProfile({ ...profile, document: result.data.value });
      setDocumentDraft(applyMask("doc", result.data.value));
      return;
    }
    commitProfile({ ...profile, rg: result.data.value });
    setRgDraft(applyMask("rg", result.data.value));
  }

  async function saveDeal() {
    if (!profile || !profile.dealReady || savingLinks) return;
    const cents = negotiatedCents(deal);
    if (cents === profile.negotiatedCents) return;
    setSavingLinks(true);
    const result = await setChatbotContactDealFn({ data: { contactId: profile.id, cents } });
    setSavingLinks(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    setError("");
    commitProfile({ ...profile, negotiatedCents: result.data.cents });
    setDeal(negotiatedLabel(result.data.cents));
  }

  async function registerClient() {
    if (!profile || !profile.dealReady || registering || profile.clientOwnerId) return;
    setRegistering(true);
    const result = await registerChatbotClientFn({ data: { contactId: profile.id } });
    setRegistering(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    setError("");
    commitProfile({ ...profile, clientOwnerId: result.data.ownerId });
  }

  async function createNexClient() {
    if (!profile || !profile.contractingLink || !profile.contracting || !profile.contractSigned || !profile.dealReady || creatingClient || profile.nexClientId) return;
    setCreatingClient(true);
    const result = await registerChatbotNexClientFn({ data: { contactId: profile.id } });
    setCreatingClient(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    const notes = [
      result.data.accessEmail ? "" : "O e-mail de acesso não foi enviado.",
      result.data.accessWhatsapp ? "" : "O WhatsApp de acesso não foi enviado.",
      result.data.noticeSent ? "" : "O aviso de agendamento não foi enviado no WhatsApp.",
    ].filter(Boolean);
    setError(notes.join(" "));
    commitProfile({ ...profile, nexClientId: result.data.organizationId });
  }

  async function saveStage(stage: string) {
    if (!profile || savingLinks) return;
    const previous = profile;
    commitProfile({ ...profile, stage });
    setSavingLinks(true);
    const result = await setChatbotContactStageFn({ data: { contactId: profile.id, stage } });
    setSavingLinks(false);
    if (!result.ok) {
      setProfile(previous);
      setError(result.message);
      return;
    }
    setError("");
    const granted = result.data.tag;
    if (granted && !selectedTagIdsRef.current.includes(granted.id)) {
      selectedTagIdsRef.current = [...selectedTagIdsRef.current, granted.id];
    }
    const selected = new Set(selectedTagIdsRef.current);
    setProfile((current) => {
      const base = current ?? previous;
      const catalog = granted && !base.tags.some((item) => item.id === granted.id)
        ? [...base.tags, { id: granted.id, name: granted.name, color: granted.color, selected: true }]
        : base.tags;
      return {
        ...base,
        stage: result.data.stage,
        tags: catalog.map((item) => ({ ...item, selected: selected.has(item.id) || item.id === granted?.id })),
      };
    });
  }

  async function saveOrigin(value: string) {
    if (!profile || savingLinks) return;
    const previous = profile;
    const selected = origins.find((item) => leadOriginValue(item) === value);
    commitProfile({
      ...profile,
      origin: selected ? { id: selected.id, platform: selected.platform, name: selected.name } : null,
    });
    setSavingLinks(true);
    const result = await setChatbotContactOriginFn({ data: { contactId: profile.id, origin: value } });
    setSavingLinks(false);
    if (!result.ok) {
      commitProfile(previous);
      setError(result.message);
      return;
    }
    setError("");
    commitProfile({ ...previous, origin: result.data.origin });
  }

  function toggleTag(tagId: string) {
    if (!profile || !tagId) return;
    const contactId = profile.id;
    const next = selectedTagIdsRef.current.includes(tagId)
      ? selectedTagIdsRef.current.filter((id) => id !== tagId)
      : [...selectedTagIdsRef.current, tagId];
    selectedTagIdsRef.current = next;
    setError("");
    setProfile((current) => {
      if (!current) return current;
      const updated = {
        ...current,
        tags: current.tags.map((item) => ({ ...item, selected: next.includes(item.id) })),
      };
      rememberContactProfile(updated);
      return updated;
    });
    tagSaveChain.current = tagSaveChain.current
      .catch(() => undefined)
      .then(async () => {
        if (contactRef.current !== contactId) return;
        const tagIds = selectedTagIdsRef.current;
        const result = await setChatbotContactTagsFn({ data: { contactId, tagIds } });
        if (contactRef.current !== contactId) return;
        if (result.ok) {
          setError("");
          return;
        }
        setError(result.message);
        const refreshed = await chatbotContactProfileFn({ data: { contactId } });
        if (contactRef.current !== contactId || !refreshed.ok) return;
        selectedTagIdsRef.current = refreshed.data.tags.filter((item) => item.selected).map((item) => item.id);
        rememberContactProfile(refreshed.data);
        setProfile((current) => (current ? { ...current, tags: refreshed.data.tags } : current));
      });
  }

  function toggleProduct(productId: string) {
    if (!profile || !productId) return;
    const contactId = profile.id;
    const next = selectedProductIdsRef.current.includes(productId)
      ? selectedProductIdsRef.current.filter((id) => id !== productId)
      : [...selectedProductIdsRef.current, productId];
    selectedProductIdsRef.current = next;
    setError("");
    setProfile((current) => {
      if (!current) return current;
      const updated = {
        ...current,
        products: current.products.map((item) => ({ ...item, selected: next.includes(item.id) })),
      };
      rememberContactProfile(updated);
      return updated;
    });
    productSaveChain.current = productSaveChain.current
      .catch(() => undefined)
      .then(async () => {
        if (contactRef.current !== contactId) return;
        const productIds = selectedProductIdsRef.current;
        const result = await setChatbotContactProductsFn({ data: { contactId, productIds } });
        if (contactRef.current !== contactId) return;
        if (result.ok) {
          setError("");
          return;
        }
        setError(result.message);
        const refreshed = await chatbotContactProfileFn({ data: { contactId } });
        if (contactRef.current !== contactId || !refreshed.ok) return;
        selectedProductIdsRef.current = refreshed.data.products.filter((item) => item.selected).map((item) => item.id);
        rememberContactProfile(refreshed.data);
        setProfile((current) => (current ? { ...current, products: refreshed.data.products } : current));
      });
  }

  return (
    <aside className="contact-panel" aria-label="Cadastro do contato">
      {!contactId ? (
        <div className="contact-placeholder">
          <strong>Nenhum contato selecionado</strong>
          <p>Abra uma conversa para ver o cadastro.</p>
        </div>
      ) : !profile ? (
        <>
          {preview ? (
            <>
              <section className="contact-section contact-identity">
                <ProfileAvatar name={preview.name} avatarUrl={preview.avatarUrl} />
                <span className="contact-name">{preview.name}</span>
              </section>
              <section className="contact-section">
                <h3><MessageCircle />WhatsApp</h3>
                <p className="contact-phone">{clientPhoneLabel(preview.phone) || preview.phone}</p>
              </section>
            </>
          ) : null}
          <div className="contact-placeholder">
            <p>{error || "Carregando o contato..."}</p>
          </div>
        </>
      ) : (
        <>
          {error ? <p className="contact-error">{error}</p> : null}
          <section className="contact-section contact-identity">
            <ProfileAvatar name={profile.name} avatarUrl={profile.avatarUrl} />
            <div className="contact-heading">
              {editing ? (
                <div className="contact-name-edit">
                  <input
                    value={draft}
                    autoFocus
                    aria-label="Nome do contato"
                    onChange={(event) => setDraft(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") {
                        event.preventDefault();
                        void saveName();
                      }
                      if (event.key === "Escape") {
                        setDraft(profile.name);
                        setEditing(false);
                      }
                    }}
                  />
                  <button type="button" className="contact-check" aria-label="Salvar nome" disabled={savingName} onClick={() => void saveName()}>
                    <Check />
                  </button>
                </div>
              ) : (
                <button type="button" className="contact-name" onClick={() => { setDraft(profile.name); setEditing(true); }}>
                  {profile.name}
                </button>
              )}
              {profile.contractSigned ? (
                <div className="contact-signed-block">
                  <p className="contact-signed">
                    <BadgeCheck />
                    Contrato assinado
                  </p>
                </div>
              ) : null}
            </div>
            <div className="inbox-meta">
              {preview?.channel && <span><Smartphone />{preview.channel}</span>}
              {preview?.agent && <span><UserRound />{preview.agent}</span>}
            </div>
            {profile.contractSigned && (
              <div className="contact-reference">
                <small><FileText size={12} />ID do contato</small>
                  <p className="contact-signed-id">
                    <span>{profile.id}</span>
                    <button
                      type="button"
                      aria-label={idCopied ? "ID copiado" : "Copiar ID do contato"}
                      onClick={() => {
                        void navigator.clipboard.writeText(profile.id).then(() => {
                          setIdCopied(true);
                          window.setTimeout(() => setIdCopied(false), 1600);
                        }).catch(() => setIdCopied(false));
                      }}
                    >
                      {idCopied ? <Check /> : <Copy />}
                    </button>
                  </p>
              </div>
            )}
          </section>
          <section className="contact-section">
            <h3><MessageCircle />WhatsApp</h3>
            <p className="contact-phone">{clientPhoneLabel(profile.phone) || profile.phone}
              <button type="button" aria-label="Copiar WhatsApp" onClick={() => {
                void navigator.clipboard.writeText(profile.phone).then(() => {
                  setCopiedPhone(profile.phone);
                  window.setTimeout(() => setCopiedPhone(""), 1600);
                }).catch(() => setCopiedPhone(""));
              }}>
                {copiedPhone === profile.phone ? <Check /> : <Copy />}
              </button>
            </p>
          </section>
          <section className="contact-section">
            <h3><NotebookPen />Observação<small>{noteDraft.length}/300</small></h3>
            <textarea
              ref={noteRef}
              className="contact-note-field"
              maxLength={300}
              rows={1}
              aria-label="Observação"
              placeholder="Observação"
              value={noteDraft}
              onChange={(event) => setNoteDraft(event.target.value.slice(0, 300))}
              onBlur={() => void saveNote()}
            />
          </section>
          {showMeetings ? <LeadMeetings leadId={profile.id} tick={meetingTick} /> : null}
          <section className="contact-section">
            <h3><Package />Produtos e serviços</h3>
            {profile.catalogReady && profile.products.length ? (
              <div className="contact-choices">
                {profile.products.map((item) => (
                  <label className="contact-choice" key={item.id}>
                    <input type="checkbox" checked={item.selected} onChange={() => void toggleProduct(item.id)} />
                    <span>{item.name}</span>
                  </label>
                ))}
              </div>
            ) : (
              <p>
                {profile.catalogReady ? "Nenhum produto cadastrado. " : "O cadastro de produtos ainda não está disponível. "}
                <Link to="/chatbot/produtos">Abrir Produtos</Link>
              </p>
            )}
          </section>
          {origins.length > 1 ? (
            <section className="contact-section">
              <h3>Origem</h3>
              {profile.originReady ? (
                <select
                  className="contact-stage"
                  aria-label="Origem da campanha"
                  value={profile.origin ? leadOriginValue(profile.origin) : ""}
                  disabled={savingLinks}
                  onChange={(event) => void saveOrigin(event.target.value)}
                >
                  <option value="">Escolher campanha</option>
                  {profile.origin && !origins.some((item) => leadOriginValue(item) === leadOriginValue(profile.origin!)) ? (
                    <option value={leadOriginValue(profile.origin)}>{profile.origin.name}</option>
                  ) : null}
                  {origins.map((item) => (
                    <option key={leadOriginValue(item)} value={leadOriginValue(item)}>
                      {item.label}
                    </option>
                  ))}
                </select>
              ) : (
                <p>A origem do lead ainda não está disponível.</p>
              )}
            </section>
          ) : null}
          <section className="contact-section">
            <h3><Tags />Etiquetas</h3>
            {profile.catalogReady && profile.tags.length ? (
              <div className="contact-tags">
                {profile.tags.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className={`tag-chip${item.selected ? " selected" : ""}`}
                    aria-pressed={item.selected}
                    style={{ "--tag-color": item.color } as React.CSSProperties}
                    onClick={() => void toggleTag(item.id)}
                  >
                    {item.name}
                  </button>
                ))}
              </div>
            ) : (
              <p>
                {profile.catalogReady ? "Nenhuma etiqueta cadastrada. " : "O cadastro de etiquetas ainda não está disponível. "}
                <Link to="/chatbot/configuracoes" hash="etiquetas">Abrir Etiquetas</Link>
              </p>
            )}
          </section>
          <div className="contact-divider"><Funnel size={13} />Funil de atendimento</div>
          <section className="contact-section">
            <h3 className="inbox-stage" style={{ "--stage": stageTone(profile.stage || "", profile.stages.indexOf(profile.stage)) } as React.CSSProperties}><Funnel />{profile.stage || "Kanban"}</h3>
            {profile.stageReady ? (
              <select className="contact-stage" aria-label="Etapa do kanban" value={profile.stage} disabled={savingLinks} onChange={(event) => void saveStage(event.target.value)}>
                <option value="">Sem etapa</option>
                {(profile.stage && !profile.stages.includes(profile.stage) ? [...profile.stages, profile.stage] : profile.stages).map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
            ) : (
              <p>A etapa do kanban ainda não está disponível.</p>
            )}
          </section>
          <section className="contact-section">
            <h3>Valor negociado</h3>
            {profile.dealReady ? (
              <input
                className="contact-deal"
                inputMode="numeric"
                aria-label="Valor negociado"
                value={deal}
                disabled={savingLinks}
                placeholder="R$ 0,00"
                onChange={(event) => setDeal(applyMask("money", event.target.value))}
                onBlur={() => void saveDeal()}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    void saveDeal();
                  }
                }}
              />
            ) : (
              <p>O valor negociado ainda não está disponível.</p>
            )}
          </section>
          <section className="contact-section contact-refresh-section">
            <Button type="button" variant="outline" className="contact-refresh" disabled={refreshing} aria-label="Atualizar mídias e outros dados" onClick={() => void refreshExtras()}>
              {refreshing ? "Atualizando" : refreshed ? "Atualizado" : "Atualizar"}
            </Button>
          </section>
          {profile.showDocument || profile.showRg || profile.contractingLink || profile.agendaEmails.length > 0 ? (
            <section className={`contact-section${extraOpen ? "" : " is-collapsed"}`}>
              <Collapsible open={extraOpen} onOpenChange={setExtraOpen}>
                <CollapsibleTrigger className="contact-extra">
                  <span className="contact-extra-title">
                    Outros dados
                    <ExtraCount count={contactExtraDataCount(profile)} label="dados" />
                  </span>
                  <ChevronDown />
                </CollapsibleTrigger>
                <CollapsibleContent className="contact-extra-body">
                  {profile.contractingLink ? (
                    <div className="contact-contracting-link">
                      <p>Link de contratação</p>
                      <button
                        type="button"
                        onClick={() => {
                          if (!contractingUrl) return;
                          void navigator.clipboard.writeText(contractingUrl).then(() => setLinkCopied(true)).catch(() => setLinkCopied(false));
                        }}
                      >
                        {linkCopied ? "Link copiado" : "Copiar link"}
                      </button>
                      {contractingUrl ? <span>{contractingUrl}</span> : null}
                    </div>
                  ) : null}
                  {profile.contracting ? (
                    <dl className="contact-contracting">
                      <div>
                        <dt>Cliente</dt>
                        <dd>
                          {profile.name} (ID: {profile.contracting.protocol})
                        </dd>
                      </div>
                      <div>
                        <dt>CNPJ</dt>
                        <dd>{profile.contracting.cnpj}</dd>
                      </div>
                      <div>
                        <dt>Razão social</dt>
                        <dd>{profile.contracting.legalName}</dd>
                      </div>
                      <div>
                        <dt>Endereço</dt>
                        <dd>{profile.contracting.address}</dd>
                      </div>
                      <div>
                        <dt>Representante legal</dt>
                        <dd>
                          {profile.contracting.representativeName}
                          <span>{[profile.contracting.representativeDocument, profile.contracting.representativeEmail].filter(Boolean).join(" — ")}</span>
                        </dd>
                      </div>
                      <div>
                        <dt>Testemunha</dt>
                        <dd>
                          {profile.contracting.witnessName}
                          <span>
                            {profile.contracting.witnessDocument} — {profile.contracting.witnessEmail}
                          </span>
                        </dd>
                      </div>
                    </dl>
                  ) : null}
                  {profile.agendaEmails.length ? (
                    <dl className="contact-contracting">
                      <div>
                        <dt>E-mail Agenda</dt>
                        <dd>{profile.agendaEmails.join(", ")}</dd>
                      </div>
                    </dl>
                  ) : null}
                  {profile.showDocument ? (
                    <label>
                      CPF/CNPJ
                      <input
                        className="contact-deal"
                        inputMode="numeric"
                        aria-label="CPF ou CNPJ"
                        placeholder="000.000.000-00"
                        value={documentDraft}
                        onChange={(event) => setDocumentDraft(applyMask("doc", event.target.value))}
                        onBlur={() => void saveIdentity("document")}
                      />
                    </label>
                  ) : null}
                  {profile.showRg ? (
                    <label>
                      RG
                      <input
                        className="contact-deal"
                        aria-label="RG"
                        placeholder="00.000.000-0"
                        value={rgDraft}
                        onChange={(event) => setRgDraft(applyMask("rg", event.target.value))}
                        onBlur={() => void saveIdentity("rg")}
                      />
                    </label>
                  ) : null}
                </CollapsibleContent>
              </Collapsible>
            </section>
          ) : null}
          <section className={`contact-section${mediaOpen ? "" : " is-collapsed"}`}>
            <Collapsible open={mediaOpen} onOpenChange={setMediaOpen}>
              <CollapsibleTrigger className="contact-extra">
                <span className="contact-extra-title">
                  Mídias salvas
                  <ExtraCount count={profile.files.length} label="mídias" />
                </span>
                <ChevronDown />
              </CollapsibleTrigger>
              <CollapsibleContent className="contact-extra-body">
                {profile.files.length ? (
                  <ul className="contact-files">
                    {profile.files.map((file) => (
                      <SavedMediaRow
                        key={file.id}
                        file={file}
                        contactId={profile.id}
                        onDeleted={(messageId) => {
                          setProfile((current) => current?.id === profile.id
                            ? { ...current, files: current.files.filter((item) => item.id !== file.id) }
                            : current);
                          onMediaDeleted?.(messageId);
                        }}
                        onRenamed={(fileId, name) =>
                          setProfile((current) =>
                            current
                              ? {
                                  ...current,
                                  files: current.files.map((item) =>
                                    item.id === fileId ? { ...item, name } : item,
                                  ),
                                }
                              : current,
                          )
                        }
                      />
                    ))}
                  </ul>
                ) : (
                  <p>Nenhuma mídia salva neste contato.</p>
                )}
              </CollapsibleContent>
            </Collapsible>
            {profile.dealReady && profile.contractingLink ? (
              <div className="contact-register-row">
                {profile.clientOwnerId ? (
                  <RegisteredMark label="Lead Cadastrado" />
                ) : (
                  <Button type="button" className="contact-register" disabled={registering || creatingClient} onClick={() => void registerClient()}>
                    {registering ? "Cadastrando" : "Cadastro Lead"}
                  </Button>
                )}
                {profile.nexClientId ? (
                  <RegisteredMark label="Cliente Cadastrado" />
                ) : (
                  <Button type="button" className="contact-register" title={!profile.contracting ? "Grave o formulário de contratação neste contato." : profile.contractSigned ? undefined : "O cadastro libera depois que o cliente e a testemunha assinarem o contrato."} disabled={registering || creatingClient || !profile.contracting || !profile.contractSigned} onClick={() => void createNexClient()}>
                    {creatingClient ? "Cadastrando" : "Cadastro Clientes"}
                  </Button>
                )}
              </div>
            ) : profile.dealReady ? (
              profile.clientOwnerId ? (
                <RegisteredMark label="Cliente Cadastrado" />
              ) : (
                <Button type="button" className="contact-register" disabled={registering} onClick={() => void registerClient()}>
                  {registering ? "Cadastrando" : "Cadastrar cliente"}
                </Button>
              )
            ) : null}
          </section>
        </>
      )}
    </aside>
  );
}
