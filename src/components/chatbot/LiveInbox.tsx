import { useQuery } from "@tanstack/react-query";
import {
  ArrowDown, ArrowLeft, ArrowRightLeft, CalendarDays, CalendarClock, CircleCheck, Funnel, Hourglass, Inbox, MoreVertical, Headset, Reply, Check, CheckCheck, Paperclip,
  Wrench, Palette, FileText, ScrollText, FormInput, FileSignature,
  MessageSquare, Bot, ExternalLink, PanelRight, SlidersHorizontal, Smartphone, MessageSquareQuote, Mic, Pause, Pin, Play, Plus, Search, SendHorizontal, Square, UserRound, X,
} from "lucide-react";
import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent } from "react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { ThemeToggle } from "@/components/nex/ThemeToggle";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import "./live-inbox.css";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  chatbotMessageMediaFn,
  chatbotSnapshotFn,
  listChatbotConversationMessagesFn,
  chatbotTransferTargetsFn,
  finishChatbotConversationFn,
  assumeChatbotConversationFn,
  markChatbotConversationReadFn,
  saveChatbotContactMediaFn,
  sendChatbotArtesFn,
  sendChatbotAssinaturaFn,
  sendChatbotCadastroFn,
  sendChatbotMinutaFn,
  sendChatbotPropostaFn,
  sendChatbotMediaFn,
  sendChatbotMessageFn,
  startChatbotConversationFn,
  startChatbotFlowFn,
  listChatbotQuickRepliesFn,
  listChatbotFlowsFn,
  listInboxBotsFn,
  setChatbotContactBotsFn,
  scheduleChatbotReturnFn,
  setChatbotConversationPinFn,
  transferChatbotConversationFn,
} from "@/lib/chatbot.functions";
import { ContactRecord, createContactCache } from "@/components/chatbot/ContactRecord";
import { WhatsAppChannelStatus } from "@/components/nex/WhatsAppChannelStatus";
import { MeetingDialog } from "@/components/chatbot/MeetingDialog";
import { contractingButtonText, contractingFormUrl } from "@/lib/contracting";
import {   stageTone, absorbInboxThreadUpdates, acceptSnapshot, addedLeadTag, attendanceLabel, attendanceMark, attendancePhone, audioDurationLabel, audioWaveBars, clientPhoneLabel, composerAttachmentMax, composerDraftAfterSend, composerDraftChange, composerMediaChoices, composerMediaFile, composerSendsOnEnter, inferComposerMediaKind, voiceNoteName, voiceRecorderMime, defaultReturnSlot, headerAttendant, inboxContactLane, inboxDocumentTitle, inboxFiltersActive, inboxHistoryInitial, inboxHistoryPage, inboxLaneAfterOpen, inboxList, inboxOrder, inboxPollIntervalMs, inboxPollNotice, inboxTabCounts, mergeInboxThreadMessages, messageHistoryScrollTop, minutaFileName, pendingOutgoing, propostaFileName, propostaMessages, returnInstant, returnMonthCells, saoPauloToday, stickToLatestMessage, tagInk, waitingForHuman, whatsappMask, type ChatbotQuickReply, type ChatbotSnapshot, type ComposerMediaKind, type InboxTab, type InboxListFilters } from "@/lib/chatbot-evo";

function startChannels(rows: ChatbotSnapshot["connections"] | undefined) {
  const all = rows ?? [];
  return [...all].sort((left, right) => Number(right.status === "connected") - Number(left.status === "connected"));
}

type InboxMessage = ChatbotSnapshot["messages"][number];
type OutgoingPreview = {
  id: string;
  conversationId: string;
  text: string;
  createdAt: string;
  mediaKind?: "" | "image" | "video" | "audio" | "document";
  sendStatus?: "uploading" | "sent" | "error";
};
type ComposerAttachment = {
  id: string;
  file: File;
  kind: ComposerMediaKind;
  previewUrl: string;
};
type LoadedMedia = { url: string; mime: string; base64: string; kind: "image" | "video" | "audio" | "document" };
const loadedMedia = new Map<string, LoadedMedia | { none: true }>();

function cacheLoadedMedia(
  messageId: string,
  file: { mime: string; base64: string; kind: LoadedMedia["kind"] },
) {
  const next: LoadedMedia = {
    url: `data:${file.mime};base64,${file.base64}`,
    mime: file.mime,
    base64: file.base64,
    kind: file.kind,
  };
  loadedMedia.set(messageId, next);
  return next;
}

function mediaCaption(text: string) {
  if (text === "[imagem]" || text === "[vídeo]" || text === "[áudio]" || text === "[documento]") {
    return "";
  }
  return text;
}

function expectsMedia(item: InboxMessage) {
  return (
    item.mediaKind === "image" ||
    item.mediaKind === "video" ||
    item.mediaKind === "audio" ||
    item.mediaKind === "document" ||
    item.text === "[imagem]" ||
    item.text === "[vídeo]" ||
    item.text === "[áudio]" ||
    item.text === "[documento]"
  );
}

function downloadMedia(file: LoadedMedia, name = "") {
  if (!file.base64) {
    if (file.url.startsWith("blob:")) {
      const link = document.createElement("a");
      link.href = file.url;
      link.download = file.kind === "document" ? (name.toLowerCase().endsWith(".pdf") ? name : "arquivo.pdf") : file.kind === "video" ? "video.mp4" : file.kind === "audio" ? "audio.ogg" : "imagem.jpg";
      link.click();
    }
    return;
  }
  const bytes = Uint8Array.from(atob(file.base64), (char) => char.charCodeAt(0));
  const url = URL.createObjectURL(new Blob([bytes], { type: file.mime }));
  const link = document.createElement("a");
  link.href = url;
  link.download = file.kind === "document" ? (name.toLowerCase().endsWith(".pdf") ? name : "arquivo.pdf") : file.kind === "video" ? "video.mp4" : file.kind === "audio" ? "audio.ogg" : "imagem.jpg";
  link.click();
  URL.revokeObjectURL(url);
}

function seedOutgoingBlob(messageId: string, file: File, kind: LoadedMedia["kind"]) {
  const previous = loadedMedia.get(messageId);
  if (previous && "url" in previous && previous.url.startsWith("blob:")) URL.revokeObjectURL(previous.url);
  const url = URL.createObjectURL(file);
  const next: LoadedMedia = { url, mime: file.type || "application/octet-stream", base64: "", kind };
  loadedMedia.set(messageId, next);
  return next;
}

function VoiceNote({ file, sentAt, outgoing }: { file: LoadedMedia; sentAt: string; outgoing: boolean }) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [duration, setDuration] = useState(0);
  const [current, setCurrent] = useState(0);
  const [bars, setBars] = useState<number[]>(() => Array.from({ length: 32 }, () => 0.22));

  useEffect(() => {
    let active = true;
    const bytes = Uint8Array.from(atob(file.base64), (char) => char.charCodeAt(0));
    const context = new AudioContext();
    void context
      .decodeAudioData(bytes.buffer.slice(0))
      .then((buffer) => {
        if (!active) return;
        setDuration(buffer.duration);
        setBars(audioWaveBars(buffer.getChannelData(0), 32));
      })
      .catch(() => undefined)
      .finally(() => void context.close().catch(() => undefined));
    return () => {
      active = false;
    };
  }, [file.base64]);

  const progress = duration > 0 ? Math.min(1, current / duration) : 0;
  const total = audioDurationLabel(duration);
  const elapsed = audioDurationLabel(current);

  function toggle() {
    const audio = audioRef.current;
    if (!audio) return;
    if (audio.paused) void audio.play();
    else audio.pause();
  }

  function seek(event: MouseEvent<HTMLButtonElement>) {
    const audio = audioRef.current;
    if (!audio || !Number.isFinite(audio.duration)) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
    audio.currentTime = ratio * audio.duration;
    setCurrent(audio.currentTime);
  }

  return (
    <div className={`voice-note${outgoing ? " out" : ""}`}>
      <button type="button" className={`voice-play${playing ? " playing" : ""}`} onClick={toggle} aria-label={playing ? "Pausar áudio" : "Reproduzir áudio"}>
        {playing ? <Pause size={15} fill="currentColor" /> : <Play size={15} fill="currentColor" />}
      </button>
      <button type="button" className="voice-wave" onClick={seek} aria-label="Posição do áudio">
        {bars.map((height, index) => (
          <span key={index} className={index / bars.length < progress ? "played" : ""} style={{ height: `${Math.round(4 + height * 18)}px` }} />
        ))}
      </button>
      <span className="voice-time">{playing ? `${elapsed} / ${total}` : total}</span>
      <audio
        ref={audioRef}
        src={file.url}
        preload="metadata"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => {
          setPlaying(false);
          setCurrent(0);
        }}
        onTimeUpdate={(event) => setCurrent(event.currentTarget.currentTime)}
        onLoadedMetadata={(event) => setDuration(event.currentTarget.duration)}
      />
      <time dateTime={sentAt}>{clockText(sentAt)}</time>
    </div>
  );
}

function Receipt({ item }: { item: InboxMessage & { sendStatus?: OutgoingPreview["sendStatus"] } }) {
  if (item.direction !== "out" || item.status === "failed" || (!item.externalId && item.sendStatus !== "sent")) return null;
  const delivered = item.recipientRead || item.recipientDelivered;
  const Icon = delivered ? CheckCheck : Check;
  const label = item.recipientRead ? "Lida pelo contato" : delivered ? "Entregue ao aparelho" : "Enviada";
  return <span title={label}><Icon size={delivered ? 16 : 14} style={{ color: item.recipientRead ? "#53bdeb" : "var(--subtle)" }} aria-label={label} /></span>;
}

function ChatMedia({
  item,
  onSaved,
  onLayout,
}: {
  item: InboxMessage;
  onSaved?: () => void;
  onLayout?: () => void;
}) {
  const cached = loadedMedia.get(item.id);
  const [file, setFile] = useState<LoadedMedia | null>(cached && !("none" in cached) ? cached : null);
  const [retry, setRetry] = useState(0);
  const [missing, setMissing] = useState(Boolean(cached && "none" in cached));
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(item.saved);

  useEffect(() => setSaved(item.saved), [item.saved]);

  useEffect(() => {
    const current = loadedMedia.get(item.id);
    if (current) {
      if ("none" in current) {
        // Cache negativo antigo: tenta de novo (áudio/mídia podem chegar atrasados na Evolution).
        loadedMedia.delete(item.id);
        setMissing(false);
      } else {
        setFile(current);
        return;
      }
    }
    let active = true;
    let retryTimer = 0;
    const maxAttempts = 3;
    const loadMedia = (attempt: number) => {
      void chatbotMessageMediaFn({ signal: AbortSignal.timeout(20000), data: { messageId: item.id } })
        .then((result) => {
          if (!active) return;
          if (!result.ok || !result.data.kind || !result.data.base64) {
            if (attempt < maxAttempts) {
              retryTimer = window.setTimeout(() => loadMedia(attempt + 1), Math.min(12_000, 900 + attempt * 1_400));
              return;
            }
            setMissing(true);
            return;
          }
          const next = {
            url: `data:${result.data.mime};base64,${result.data.base64}`,
            mime: result.data.mime,
            base64: result.data.base64,
            kind: result.data.kind,
          };
          loadedMedia.set(item.id, next);
          setMissing(false);
          setFile(next);
        })
        .catch(() => {
          if (!active) return;
          if (attempt < maxAttempts) {
            retryTimer = window.setTimeout(() => loadMedia(attempt + 1), Math.min(12_000, 900 + attempt * 1_400));
            return;
          }
          setMissing(true);
        });
    };
    loadMedia(0);
    return () => {
      active = false;
      if (retryTimer) window.clearTimeout(retryTimer);
    };
  }, [item.id, retry]);

  if (missing) return (
    <button type="button" onClick={() => { setMissing(false); setRetry((value) => value + 1); }}>
      Mídia indisponível. Tentar novamente
    </button>
  );
  if (!file) {
    const kind = item.mediaKind || (item.text === "[áudio]" ? "audio" : item.text === "[vídeo]" ? "video" : item.text === "[documento]" ? "document" : item.text === "[imagem]" ? "image" : "");
    const label =
      kind === "audio"
        ? "Carregando áudio"
        : kind === "video"
          ? "Carregando vídeo"
          : kind === "document"
            ? "Carregando documento"
            : kind === "image"
              ? "Carregando imagem"
              : "Carregando mídia";
    return (
      <div className={`message-bubble media media-pending ${kind === "audio" ? "voice" : ""} ${item.direction === "in" ? "in" : "out"}`}>
        <div className="media-pending-row" role="status" aria-live="polite">
          <span className="media-pending-spin" aria-hidden />
          <span className="media-pending-label">{label}</span>
          {item.createdAt ? <time className="message-when" dateTime={item.createdAt}>{clockText(item.createdAt)}<Receipt item={item} /></time> : null}
        </div>
      </div>
    );
  }
  if (file.kind === "audio") {
    if (!file.base64) {
      return (
        <div className={`message-bubble media media-pending voice ${item.direction}`}>
          <div className="media-pending-row" role="status" aria-live="polite">
            <span className="media-pending-spin" aria-hidden />
            <span className="media-pending-label">Enviando áudio</span>
          </div>
        </div>
      );
    }
    return (
      <div className={`message-bubble media voice ${item.direction}`}>
        <VoiceNote file={file} sentAt={item.createdAt} outgoing={item.direction === "out"} />
      </div>
    );
  }
  const caption = mediaCaption(item.text);
  const documentName = file.kind === "document" ? (item.text.toLowerCase().endsWith(".pdf") ? item.text : "PDF") : "";
  return (
    <div className={`message-bubble media ${item.direction}`}>
      {item.replyPreview ? (
        <div className="message-quote">
          <span>Respondendo</span>
          <p>{item.replyPreview}</p>
        </div>
      ) : null}
      {file.kind === "document" ? (
        <span className="message-text">{documentName}</span>
      ) : file.kind === "video" ? (
        <video src={file.url} controls onLoadedData={() => onLayout?.()} />
      ) : (
        <img src={file.url} alt="" onLoad={() => onLayout?.()} />
      )}
      {file.kind === "document" || !caption ? null : <p>{caption}</p>}
      <div className="media-actions">
        {file.kind === "document" ? null : (
        <Button type="button" size="sm" variant="ghost" onClick={() => setOpen(true)}>
          Abrir
        </Button>
        )}
        <Button
          type="button"
          size="sm"
          variant="ghost"
          disabled={saving || saved}
          onClick={() => {
            setSaving(true);
            void saveChatbotContactMediaFn({ data: { messageId: item.id } }).then((result) => {
              setSaving(false);
              if (!result.ok) return;
              setSaved(true);
              onSaved?.();
            });
          }}
        >
          {saved ? "Salvo no contato" : saving ? "Salvando" : "Salvar no contato"}
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={() => downloadMedia(file, documentName)}>
          Baixar
        </Button>
      </div>
      <time className="message-when" dateTime={item.createdAt}>{clockText(item.createdAt)}<Receipt item={item} /></time>
      {file.kind === "document" ? null : (
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-4xl">
          <DialogHeader>
            <DialogTitle>{file.kind === "video" ? "Vídeo" : "Imagem"}</DialogTitle>
          </DialogHeader>
          {file.kind === "video" ? <video className="media-frame" src={file.url} controls autoPlay /> : <img className="media-frame" src={file.url} alt="" />}
        </DialogContent>
      </Dialog>
      )}
    </div>
  );
}

const chatDay = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short" });
const chatTime = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" });

function clockText(iso: string) {
  const stamp = Date.parse(iso);
  return Number.isFinite(stamp) ? chatTime.format(stamp) : "";
}

function dayText(iso: string) {
  const stamp = Date.parse(iso);
  if (!Number.isFinite(stamp)) return "";
  const day = chatDay.format(stamp);
  if (day === chatDay.format(Date.now())) return "Hoje";
  if (day === chatDay.format(Date.now() - 86400000)) return "Ontem";
  return day;
}

function ContactAvatar({ name, avatarUrl }: { name: string; avatarUrl: string }) {
  const [hidden, setHidden] = useState(false);
  const initials = name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase();
  useEffect(() => setHidden(false), [avatarUrl]);
  if (!avatarUrl || hidden) return <span className="avatar" data-tone={name.length % 5}>{initials || "?"}</span>;
  return (
    <span className="avatar">
      <img src={avatarUrl} alt="" referrerPolicy="no-referrer" onError={() => setHidden(true)} />
    </span>
  );
}

function ReturnCalendar({ value, onChange }: { value: string; onChange: (day: string) => void }) {
  const [month, setMonth] = useState(() => (value || saoPauloToday()).slice(0, 7));
  const today = saoPauloToday();
  const cells = returnMonthCells(month);
  const title = new Date(`${month}-01T12:00:00-03:00`).toLocaleDateString("pt-BR", { month: "long", year: "numeric", timeZone: "America/Sao_Paulo" });
  function shift(delta: number) {
    const [year, mon] = month.split("-").map(Number);
    const next = new Date(Date.UTC(year ?? 2026, (mon ?? 1) - 1 + delta, 1));
    setMonth(`${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, "0")}`);
  }
  return (
    <div className="return-calendar">
      <div className="return-calendar-bar">
        <button type="button" onClick={() => shift(-1)} aria-label="Mês anterior">‹</button>
        <strong>{title}</strong>
        <button type="button" onClick={() => shift(1)} aria-label="Próximo mês">›</button>
      </div>
      <div className="return-week">
        {["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"].map((day) => (
          <span key={day}>{day}</span>
        ))}
      </div>
      <div className="return-days">
        {cells.map((day, index) =>
          day ? (
            <button key={day} type="button" disabled={day < today} aria-pressed={day === value} onClick={() => onChange(day)}>
              {Number(day.slice(-2))}
            </button>
          ) : (
            <span key={`vazio-${index}`} />
          ),
        )}
      </div>
    </div>
  );
}

export function LiveInbox({ expanded = false, conversationId = "" }: { expanded?: boolean; conversationId?: string }) {
  const [data, setData] = useState<ChatbotSnapshot | null>(null);
  const [selected, setSelected] = useState(conversationId);
  const [recordOpen, setRecordOpen] = useState(false);
  const [wideInbox, setWideInbox] = useState(false);
  const [awayFromEnd, setAwayFromEnd] = useState(false);
  const layoutRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const layout = layoutRef.current;
    if (!layout) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setWideInbox(entry.contentRect.width >= 1160);
    });
    observer.observe(layout);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    setAwayFromEnd(false);
    if (!selected) setRecordOpen(false);
  }, [selected]);
  const [draft, setDraft] = useState("");
  const [message, setMessage] = useState("");
  const [signatureError, setSignatureError] = useState("");
  const [signatureOpen, setSignatureOpen] = useState(false);
  const [signatureTermDays, setSignatureTermDays] = useState<30 | 60 | 90 | 180 | 365>(90);
  const [pending, setPending] = useState(false);
  const [finishingId, setFinishingId] = useState<string | null>(null);
  const [blockingBots, setBlockingBots] = useState(false);
  const [quickOpen, setQuickOpen] = useState(false);
  const [botsOpen, setBotsOpen] = useState(false);
  const [mediaOpen, setMediaOpen] = useState(false);
  const [recording, setRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [quickReplies, setQuickReplies] = useState<ChatbotQuickReply[]>([]);
  const [quickNote, setQuickNote] = useState("");
  const [toolsOpen, setToolsOpen] = useState(false);
  const bots = useQuery({
    queryKey: ["inbox-bots", data?.organizationId],
    enabled: Boolean(data?.organizationId && (toolsOpen || botsOpen)),
    staleTime: 15000,
    retry: false,
    queryFn: async ({ signal }) => {
      const result = await listInboxBotsFn({ signal });
      if (!result.ok) throw new Error(result.message);
      return result.data.filter((item) => item.name.trim()).sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
    },
  });
  const flows = bots.data ?? [];
  const botsNote = flows.length ? "" : bots.isError ? "Falha ao carregar bots. Abra novamente." : bots.isSuccess ? "Nenhum bot salvo." : "Carregando bots…";
  const [transferOpen, setTransferOpen] = useState(false);
  const [targets, setTargets] = useState<{ id: string; name: string }[]>([]);
  const [targetId, setTargetId] = useState("");
  const [note, setNote] = useState("");
  const [transferring, setTransferring] = useState(false);
  const [outgoing, setOutgoing] = useState<OutgoingPreview[]>([]);
  const [threadMessages, setThreadMessages] = useState<InboxMessage[]>([]);
  const [historyHasMore, setHistoryHasMore] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [attachments, setAttachments] = useState<ComposerAttachment[]>([]);
  const [dropActive, setDropActive] = useState(false);
  const [savedMedia, setSavedMedia] = useState(0);
  const historyLoadingRef = useRef(false);
  const emptyConversation = useRef("");
  const beforeCreation = useRef(0);
  const historyVersion = useRef(0);
  const [lane, setLane] = useState<InboxTab>("atendimento");
  const [newOpen, setNewOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [newPhone, setNewPhone] = useState("");
  const [newConnectionId, setNewConnectionId] = useState("");
  const [newTagIds, setNewTagIds] = useState<string[]>([]);
  const [newSaving, setNewSaving] = useState(false);
  const [newError, setNewError] = useState("");
  const [contactQuery, setContactQuery] = useState("");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [listFilters, setListFilters] = useState<InboxListFilters>({ products: [], tags: [], stages: [] });
  const [returnOpen, setReturnOpen] = useState(false);
  const [meetingOpen, setMeetingOpen] = useState(false);
  const [meetingTick, setMeetingTick] = useState(0);
  const [returnDate, setReturnDate] = useState("");
  const [returnHour, setReturnHour] = useState(9);
  const [returnMinute, setReturnMinute] = useState(0);
  const [returnFlowId, setReturnFlowId] = useState("");
  const [returnFlows, setReturnFlows] = useState<{ id: string; name: string }[]>([]);
  const [returnNote, setReturnNote] = useState("");
  const [returnSaving, setReturnSaving] = useState(false);
  const [replyTo, setReplyTo] = useState<InboxMessage | null>(null);
  const selectedRef = useRef("");
  const pendingOpen = useRef("");
  const snapshotRequest = useRef(0);
  const appliedSnapshot = useRef(0);
  const confirmedBots = useRef(new Map<string, { disabled: boolean; through: number }>());
  const pendingPins = useRef(new Map<string, { pinned: boolean; through: number }>());
  const reads = useRef(new Map<string, { updatedAt: string; through: number }>());
  const claims = useRef(new Map<string, { name: string; through: number }>());
  const inFlight = useRef(false);
  const loadAgain = useRef(false);
  const historyRef = useRef<HTMLDivElement>(null);
  const filterButtonRef = useRef<HTMLButtonElement>(null);
  const filterPanelRef = useRef<HTMLDivElement>(null);
  const composerRef = useRef<HTMLTextAreaElement>(null);
  const mediaInputRef = useRef<HTMLInputElement>(null);
  const mediaKind = useRef<ComposerMediaKind | "">("");
  const recorderRef = useRef<MediaRecorder | null>(null);
  const recordStreamRef = useRef<MediaStream | null>(null);
  const recordChunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef(0);
  const discardRecordRef = useRef(false);
  const recordConversationRef = useRef("");
  const recordingRef = useRef(false);
  const recordStartingRef = useRef(false);
  const finishRecordingRef = useRef<(send: boolean) => void>(() => {});
  const stickToBottom = useRef(true);
  const sending = useRef(false);
  const lastSent = useRef("");
  const hasSnapshot = useRef(false);
  selectedRef.current = selected;

  async function markRead(id: string, updatedAt: string) {
    const read = { updatedAt, through: Infinity };
    reads.current.set(id, read);
    const result = await markChatbotConversationReadFn({ data: { conversationId: id } }).catch(() => null);
    read.through = result?.ok ? snapshotRequest.current : 0;
  }

  async function load() {
    if (inFlight.current) {
      loadAgain.current = true;
      return;
    }
    inFlight.current = true;
    try {
      do {
        loadAgain.current = false;
        const requestId = snapshotRequest.current + 1;
        snapshotRequest.current = requestId;
        let result: Awaited<ReturnType<typeof chatbotSnapshotFn>>;
        try {
          result = await chatbotSnapshotFn({ signal: AbortSignal.timeout(20000) });
        } catch (error) {
          if (!acceptSnapshot(requestId, appliedSnapshot.current)) continue;
          appliedSnapshot.current = requestId;
          const notice = inboxPollNotice(error instanceof Error ? error.message : "", hasSnapshot.current);
          if (notice) setMessage(notice);
          continue;
        }
        if (!acceptSnapshot(requestId, appliedSnapshot.current)) continue;
        if (!result.ok) {
          appliedSnapshot.current = requestId;
          const notice = inboxPollNotice(result.message, hasSnapshot.current);
          if (notice) setMessage(notice);
          continue;
        }
        const openId = selectedRef.current;
        if (requestId <= beforeCreation.current) continue;
        // Só consultas iniciadas após a resposta da gravação podem substituir o pino.
        const pins = pendingPins.current;
        for (const [id, pin] of pins) {
          if (requestId > pin.through) pins.delete(id);
        }
        for (const pending of [reads.current, claims.current]) {
          for (const [id, change] of pending) {
            if (requestId > change.through) pending.delete(id);
          }
        }
        const merged = result.data.conversations.map((item) => {
          const pin = pins.get(item.id);
          const claim = claims.current.get(item.id);
          const read = reads.current.get(item.id);
          const alreadyRead = read && read.updatedAt === item.updatedAt;
          const viewing = item.id === openId && !document.hidden;
          if (viewing && item.unreadCount && !alreadyRead) void markRead(item.id, item.updatedAt);
          return {
            ...item,
            pinned: pin?.pinned ?? item.pinned,
            unreadCount: viewing || alreadyRead ? 0 : item.unreadCount,
            ...(claim && item.open && item.status !== "closed"
              ? { status: "active" as const, assigneeName: claim.name, mine: true, open: false, botPaused: true }
              : {}),
          };
        });
        const conversations = pins.size ? inboxOrder(merged) : merged;
        appliedSnapshot.current = requestId;
        // Uma leitura iniciada antes da confirmação ainda pode trazer o estado anterior.
        const bots = confirmedBots.current;
        for (const [id, change] of bots) {
          if (requestId > change.through) bots.delete(id);
        }
        const contacts = bots.size ? result.data.contacts.map(item => {
          const change = bots.get(item.id);
          return change ? { ...item, botsDisabled: change.disabled } : item;
        }) : result.data.contacts;
        const next = { ...result.data, conversations, contacts };
        const opening = pendingOpen.current;
        if (opening) {
          const opened = next.conversations.find((item) => item.id === opening);
          const openedLane = opened ? inboxContactLane(next.conversations, opened.contactId) : "";
          if (openedLane) setLane(openedLane);
        }
        setOutgoing((current) => pendingOutgoing(next.messages, current));
        hasSnapshot.current = true;
        setData(next);
        setMessage((current) => (sending.current ? current : ""));
        setSelected((current) => {
          const pending = pendingOpen.current;
          if (pending) {
            if (next.conversations.some((item) => item.id === pending)) pendingOpen.current = "";
            return pending;
          }
          return current && next.conversations.some((item) => item.id === current) ? current : "";
        });
      } while (loadAgain.current);
    } finally {
      inFlight.current = false;
    }
  }

  useEffect(() => {
    pendingOpen.current = sessionStorage.getItem("nex-kanban-conversation") || conversationId;
    if (pendingOpen.current) {
      sessionStorage.removeItem("nex-kanban-conversation");
      setSelected(pendingOpen.current);
    }
    let timer = 0;
    function schedulePoll() {
      window.clearInterval(timer);
      timer = window.setInterval(() => {
        void load();
      }, inboxPollIntervalMs(document.hidden));
    }
    void load();
    schedulePoll();
    function openStored() {
      const id = sessionStorage.getItem("nex-kanban-conversation") ?? "";
      if (!id) return;
      pendingOpen.current = id;
      setSelected(id);
    }
    function refreshNow() {
      void load();
    }
    function onVisibility() {
      schedulePoll();
      if (!document.hidden) refreshNow();
    }
    window.addEventListener("nex-open-conversation", openStored);
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("focus", refreshNow);
    window.addEventListener("pageshow", refreshNow);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("nex-open-conversation", openStored);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("focus", refreshNow);
      window.removeEventListener("pageshow", refreshNow);
    };
  }, []);

  useEffect(() => {
    stickToBottom.current = true;
    setTransferOpen(false);
    setQuickOpen(false);
    setBotsOpen(false);
    setMediaOpen(false);
    return () => finishRecordingRef.current(false);
  }, [selected]);

  useEffect(() => {
    const unread = (data?.conversations ?? []).reduce((total, item) => total + (item.unreadCount || 0), 0);
    const previous = document.title;
    document.title = inboxDocumentTitle(unread);
    return () => {
      document.title = previous.startsWith("(") ? "NEX Ads" : previous;
    };
  }, [data?.conversations]);

  useLayoutEffect(() => {
    if (!filtersOpen) return;
    const place = () => {
      const button = filterButtonRef.current;
      const panel = filterPanelRef.current;
      if (!button || !panel) return;
      const rect = button.getBoundingClientRect();
      const width = panel.offsetWidth || 240;
      const gap = 8;
      let left = rect.right + gap;
      if (left + width > window.innerWidth - 12) left = Math.max(12, window.innerWidth - width - 12);
      let top = rect.top;
      const height = panel.offsetHeight;
      if (top + height > window.innerHeight - 12) top = Math.max(12, window.innerHeight - height - 12);
      panel.style.top = `${top}px`;
      panel.style.left = `${left}px`;
    };
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [filtersOpen]);

  useEffect(() => {
    if (!newOpen) return;
    const channels = startChannels(data?.connections);
    setNewConnectionId((current) => (channels.some((item) => item.id === current) ? current : channels[0]?.id ?? ""));
  }, [newOpen, data]);

  const conversation = data?.conversations.find((item) => item.id === selected);
  const contact = data?.contacts.find((item) => item.id === conversation?.contactId);
  const channel = data?.connections.find((item) => item.id === conversation?.connectionId)?.name ?? "";
  const pendingPreviews = pendingOutgoing(data?.messages ?? [], outgoing).filter((item) => item.conversationId === selected);
  const messages: (InboxMessage & { sendStatus?: OutgoingPreview["sendStatus"] })[] = [
    ...threadMessages,
    ...pendingPreviews.map((item) => ({
      id: item.id,
      conversationId: item.conversationId,
      text: item.text,
      direction: "out" as const,
      status: "pending" as const,
      createdAt: item.createdAt,
      mediaKind: item.mediaKind ?? ("" as const),
      mediaMime: "",
      saved: false,
      internal: false,
      replyToExternalId: "",
      replyPreview: "",
      reactions: [] as InboxMessage["reactions"],
      externalId: "",
      sendStatus: item.sendStatus,
    })),
  ];

  const finishLabel = conversation?.status === "closed" ? "Finalizado" : finishingId === conversation?.id ? "Finalizando" : "Finalizar";
  const composerOpen = Boolean(conversation && (conversation.open || conversation.mine));
  useEffect(() => {
    setReplyTo(null);
    setAttachments((current) => {
      current.forEach((item) => URL.revokeObjectURL(item.previewUrl));
      return [];
    });
    setDropActive(false);
    setThreadMessages([]);
    setHistoryHasMore(false);
    setHistoryLoading(false);
    historyLoadingRef.current = false;
    const version = ++historyVersion.current;
    if (!selected) return;
    const empty = emptyConversation.current === selected;
    emptyConversation.current = "";
    if (empty) return;
    setHistoryLoading(true);
    historyLoadingRef.current = true;
    void listChatbotConversationMessagesFn({
      data: { conversationId: selected, limit: inboxHistoryInitial },
      signal: AbortSignal.timeout(15000),
    }).then((result) => {
      if (version !== historyVersion.current || !result.ok) return;
      setThreadMessages(current => mergeInboxThreadMessages(result.data.messages, current));
      setHistoryHasMore(result.data.hasMore);
    }).catch(() => {
      if (version === historyVersion.current) setMessage("Não foi possível consultar o histórico.");
    }).finally(() => {
      if (version !== historyVersion.current) return;
      historyLoadingRef.current = false;
      setHistoryLoading(false);
    });
    return () => { historyVersion.current++; };
  }, [selected]);

  useEffect(() => {
    if (!selected || !data?.messages) return;
    const fresh = data.messages.filter((item) => item.conversationId === selected);
    if (!fresh.length) return;
    setThreadMessages((current) => absorbInboxThreadUpdates(current, fresh));
  }, [data?.messages, selected]);

  async function loadOlderHistory() {
    if (!selected || historyLoadingRef.current || !historyHasMore || !threadMessages.length) return;
    const box = historyRef.current;
    const previousHeight = box?.scrollHeight ?? 0;
    const previousTop = box?.scrollTop ?? 0;
    historyLoadingRef.current = true;
    setHistoryLoading(true);
    const beforeCreatedAt = threadMessages[0]?.createdAt ?? "";
    const version = historyVersion.current;
    const result = await listChatbotConversationMessagesFn({
      data: { conversationId: selected, beforeCreatedAt, limit: inboxHistoryPage },
      signal: AbortSignal.timeout(15000),
    }).catch(() => null);
    if (version !== historyVersion.current) return;
    historyLoadingRef.current = false;
    setHistoryLoading(false);
    if (!result) return;
    if (!result.ok) {
      setHistoryHasMore(false);
      return;
    }
    setHistoryHasMore(result.data.hasMore);
    setThreadMessages((current) => mergeInboxThreadMessages(result.data.messages, current));
    requestAnimationFrame(() => {
      const next = historyRef.current;
      if (!next) return;
      next.scrollTop = next.scrollHeight - previousHeight + previousTop;
    });
  }
  useEffect(() => {
    if (!composerOpen && recordingRef.current) finishRecordingRef.current(false);
  }, [composerOpen]);

  useEffect(() => {
    const box = historyRef.current;
    if (!box || !stickToBottom.current) return;
    box.scrollTop = box.scrollHeight;
  }, [messages.length, selected, signatureError]);

  useEffect(() => {
    const box = historyRef.current;
    if (!box) return;
    let previousHeight = box.scrollHeight;
    const settle = () => {
      const nextHeight = box.scrollHeight;
      box.scrollTop = messageHistoryScrollTop({
        stickToBottom: stickToBottom.current,
        scrollTop: box.scrollTop,
        previousHeight,
        nextHeight,
      });
      previousHeight = nextHeight;
    };
    const observer = new ResizeObserver(() => settle());
    observer.observe(box);
    return () => observer.disconnect();
  }, [selected]);

  const settleHistoryAfterMedia = useCallback(() => {
    const box = historyRef.current;
    if (!box) return;
    if (stickToBottom.current) box.scrollTop = box.scrollHeight;
  }, []);

  const conversations = data?.conversations ?? [];
  const botSpokeByConversation = useMemo(() => {
    const spoken = new Set<string>();
    for (const item of data?.messages ?? []) {
      if (item.direction === "out") spoken.add(item.conversationId);
    }
    return spoken;
  }, [data?.messages]);
  const visibleConversations = useMemo(
    () => (data ? inboxList(conversations, data.contacts, lane, contactQuery, listFilters) : []),
    [data, conversations, lane, contactQuery, listFilters],
  );
  const laneCounts = useMemo(
    () => (data ? inboxTabCounts(conversations, data.contacts, contactQuery, listFilters) : { todos: 0, atendimento: 0, aguardando: 0, robo: 0 }),
    [data, conversations, contactQuery, listFilters],
  );
  const filtersOn = inboxFiltersActive(listFilters);
  const laneCount = (key: InboxTab) => laneCounts[key];

  function labelFor(conversationId: string) {
    const current = data?.conversations.find((item) => item.id === conversationId);
    if (!current) return "Em fila";
    return attendanceLabel({
      assigneeName: current.assigneeName,
      botPaused: current.botPaused,
      botSpoke: botSpokeByConversation.has(conversationId),
      closed: current.status === "closed",
    });
  }

  function markFor(conversationId: string) {
    const current = data?.conversations.find((item) => item.id === conversationId);
    if (!current) return "";
    return attendanceMark({
      assigneeName: current.assigneeName,
      botPaused: current.botPaused,
      botSpoke: botSpokeByConversation.has(conversationId),
      closed: current.status === "closed",
    });
  }

  function openConversation(id: string) {
    const current = data?.conversations.find((item) => item.id === id);
    const claiming = Boolean(
      current && current.status !== "closed" && !current.assigneeName.trim() && (current.open || !current.mine),
    );
    const attendantName =
      current?.assigneeName.trim() ||
      data?.conversations.find((item) => item.mine && item.assigneeName.trim())?.assigneeName.trim() ||
      "Atendente";
    selectedRef.current = id;
    setSelected(id);
    setLane(
      inboxLaneAfterOpen({
        assigneeName: claiming ? attendantName : (current?.assigneeName ?? ""),
        botPaused: claiming ? true : (current?.botPaused ?? true),
        closed: current?.status === "closed",
        claiming,
      }),
    );
    setData((snapshot) =>
      snapshot
        ? {
            ...snapshot,
            conversations: snapshot.conversations.map((item) => {
              if (item.id !== id) return item;
              if (!claiming) return { ...item, unreadCount: 0 };
              return {
                ...item,
                unreadCount: 0,
                status: "active",
                assigneeName: attendantName,
                mine: true,
                open: false,
                botPaused: true,
              };
            }),
          }
        : snapshot,
    );
    if (current) void markRead(id, current.updatedAt);
    if (claiming) {
      const claim = { name: attendantName, through: Infinity };
      claims.current.set(id, claim);
      void assumeChatbotConversationFn({ data: { conversationId: id } }).catch(() => ({
        ok: false as const, message: "Não foi possível confirmar o atendimento.",
      })).then((result) => {
        claim.through = result.ok ? snapshotRequest.current : 0;
        if (result.ok) return;
        setMessage(result.message);
        void load();
      });
    }
  }

  function showPin(id: string, nextPinned: boolean) {
    setData((current) =>
      current
        ? {
            ...current,
            conversations: inboxOrder(current.conversations.map((item) => (item.id === id ? { ...item, pinned: nextPinned } : item))),
          }
        : current,
    );
  }

  async function togglePin(id: string, pinned: boolean) {
    if (pendingPins.current.get(id)?.through === Infinity) return;
    const nextPinned = !pinned;
    pendingPins.current.set(id, { pinned: nextPinned, through: Infinity });
    showPin(id, nextPinned);
    const result = await setChatbotConversationPinFn({ data: { conversationId: id, pinned: nextPinned } })
      .catch(() => ({ ok: false as const, message: "Não foi possível confirmar a alteração do alfinete." }));
    pendingPins.current.set(id, { pinned: result.ok ? nextPinned : pinned, through: snapshotRequest.current });
    if (!result.ok) {
      showPin(id, pinned);
      setMessage(result.message);
      void load();
      return;
    }
    setMessage("");
  }

  async function openTransfer(id: string) {
    setTransferOpen(true);
    setNote("");
    setTargets([]);
    setTargetId("");
    const result = await chatbotTransferTargetsFn({ data: { conversationId: id } });
    if (selectedRef.current !== id) return;
    if (!result.ok) {
      setTransferOpen(false);
      setMessage(result.message);
      return;
    }
    setTargets(result.data);
    setTargetId(result.data[0]?.id ?? "");
  }

  async function transfer(id: string) {
    const clean = note.trim();
    if (!targetId || transferring) return;
    if (clean.length > 500) {
      setMessage("A nota interna pode ter no máximo 500 caracteres.");
      return;
    }
    setTransferring(true);
    const result = await transferChatbotConversationFn({ data: { conversationId: id, attendantId: targetId, note: clean } });
    setTransferring(false);
    if (!result.ok) {
      setMessage(result.message);
      return;
    }
    const attendant = targets.find((item) => item.id === targetId)?.name ?? "";
    setTransferOpen(false);
    setNote("");
    setTargets([]);
    setData((current) =>
      current
        ? {
            ...current,
            conversations: current.conversations.map((item) =>
              item.id === id ? { ...item, status: "active", assigneeName: attendant, mine: false, open: false, botPaused: true } : item,
            ),
          }
        : current,
    );
    setMessage("");
  }

  async function finish(id: string) {
    if (finishingId) return;
    setFinishingId(id);
    const result = await finishChatbotConversationFn({ data: { conversationId: id } }).catch(() => ({
      ok: false as const,
      message: "Não foi possível confirmar a finalização. Confira o estado da conversa.",
    }));
    setFinishingId(null);
    if (!result.ok) {
      setMessage(result.message);
      return;
    }
    setData((current) =>
      current
        ? {
            ...current,
            conversations: current.conversations.map((item) =>
              item.id === id ? { ...item, status: "closed", assigneeName: "", mine: false, open: true, botPaused: false } : item,
            ),
          }
        : current,
    );
    setMessage("");
  }

  async function toggleBots(contactId: string, disabled: boolean) {
    if (blockingBots) return;
    setBlockingBots(true);
    // Repetir o mesmo estado é seguro. Nunca inverta novamente na recuperação.
    const save = () => setChatbotContactBotsFn({ data: { contactId, disabled }, signal: AbortSignal.timeout(12000) });
    const result = await save().catch(() => save()).catch(() => ({
      ok: false as const, message: "Não foi possível confirmar a alteração dos bots deste contato.",
    }));
    setBlockingBots(false);
    if (!result.ok) {
      void load();
      setMessage(result.message);
      return;
    }
    confirmedBots.current.set(contactId, { disabled, through: snapshotRequest.current });
    setData((current) =>
      current
        ? {
            ...current,
            contacts: current.contacts.map((item) => (item.id === contactId ? { ...item, botsDisabled: disabled } : item)),
            conversations: current.conversations.map((item) => {
              if (item.contactId !== contactId) return item;
              if (disabled || !item.assigneeName.trim()) return { ...item, botPaused: disabled };
              return item;
            }),
          }
        : current,
    );
    if (disabled) setBotsOpen(false);
    setMessage("");
  }

  async function openQuickReplies() {
    setBotsOpen(false);
    setMediaOpen(false);
    const next = !quickOpen;
    setQuickOpen(next);
    if (!next) return;
    const result = await listChatbotQuickRepliesFn();
    if (!result.ok) {
      setQuickReplies([]);
      setQuickNote(result.message);
      return;
    }
    setQuickReplies(result.data);
    setQuickNote(result.data.length ? "" : "Nenhuma resposta rápida cadastrada.");
  }

  async function openReturn() {
    const slot = defaultReturnSlot();
    setReturnDate(slot.date);
    setReturnHour(slot.hour);
    setReturnMinute(slot.minute);
    setReturnFlowId("");
    setReturnNote("");
    setReturnOpen(true);
    const result = await listChatbotFlowsFn();
    if (!result.ok) {
      setReturnFlows([]);
      setReturnNote(result.message);
      return;
    }
    const saved = result.data
      .filter((item) => item.name.trim())
      .map((item) => ({ id: item.id, name: item.name }))
      .sort((left, right) => left.name.localeCompare(right.name, "pt-BR"));
    setReturnFlows(saved);
    if (!saved.length) setReturnNote("Nenhum bot salvo.");
  }

  async function saveReturn() {
    if (!selected || returnSaving) return;
    setReturnSaving(true);
    setReturnNote("");
    try {
      const result = await scheduleChatbotReturnFn({
        data: { conversationId: selected, flowId: returnFlowId, date: returnDate, hour: returnHour, minute: returnMinute },
      });
      if (!result.ok) {
        setReturnNote(result.message);
        return;
      }
      setReturnOpen(false);
      setMessage("Retorno agendado. O bot será enviado nesse horário.");
    } catch {
      setReturnNote("Não foi possível agendar o retorno.");
    } finally {
      setReturnSaving(false);
    }
  }

  async function openBots() {
    if (contact?.botsDisabled) return;
    setQuickOpen(false);
    setMediaOpen(false);
    setBotsOpen(!botsOpen);
  }

  async function startBot(flowId: string) {
    if (!selected || sending.current || blockingBots || contact?.botsDisabled) return;
    sending.current = true;
    setBotsOpen(false);
    setPending(true);
    const version = historyVersion.current;
    try {
      const result = await startChatbotFlowFn({ signal: AbortSignal.timeout(120000), data: { conversationId: selected, flowId } });
      if (selectedRef.current === selected) setMessage(result.ok ? "Bot enviado nesta conversa." : result.message);
    } catch {
      if (selectedRef.current === selected) setMessage("Não foi possível confirmar o envio. Confira o histórico.");
    } finally {
      // A consulta geral pode estar em andamento ou não incluir esta conversa.
      if (selectedRef.current === selected) {
        void listChatbotConversationMessagesFn({
          data: { conversationId: selected, limit: inboxHistoryInitial },
          signal: AbortSignal.timeout(15000),
        }).then(result => {
          if (!result.ok || version !== historyVersion.current || selectedRef.current !== selected) return;
          setThreadMessages(current => mergeInboxThreadMessages(current, result.data.messages));
        }).catch(() => { /* A atualização periódica continua ativa. */ });
      }
      void load();
      sending.current = false;
      setPending(false);
    }
  }

  async function sendArtes() {
    if (!selected || !contact || !data?.contractingForm || sending.current) return;
    setQuickOpen(false);
    setBotsOpen(false);
    const preview: OutgoingPreview = {
      id: `local-${Date.now()}`,
      conversationId: selected,
      text: "Artes",
      createdAt: new Date().toISOString(),
    };
    sending.current = true;
    setOutgoing((current) => [...current, preview]);
    setPending(true);
    try {
      const result = await sendChatbotArtesFn({ data: { conversationId: selected } });
      if (!result.ok) {
        setOutgoing((current) => current.filter((item) => item.id !== preview.id));
        setMessage(result.message);
        return;
      }
      setMessage("");
      void load();
    } catch {
      setOutgoing((current) => current.filter((item) => item.id !== preview.id));
      setMessage("Não foi possível enviar as artes.");
    } finally {
      sending.current = false;
      setPending(false);
      composerRef.current?.focus();
    }
  }

  async function watchAssinaturaResult(conversationId: string, startedAt: number, previewId: string) {
    const deadline = Date.now() + 4 * 60 * 1000;
    while (Date.now() < deadline) {
      await load();
      await new Promise((resolve) => window.setTimeout(resolve, 2500));
      const snap = await chatbotSnapshotFn();
      if (!snap.ok) continue;
      const msgs = snap.data.messages.filter((row) => row.conversationId === conversationId);
      const recent = msgs.filter((row) => new Date(row.createdAt).getTime() >= startedAt - 2000);
      const failure = recent.find((row) => /^Assinatura não enviada:/i.test(row.text));
      const success = recent.find(
        (row) =>
          /^Contrato enviado para assinatura/i.test(row.text) ||
          /^Os e-mails de assinatura foram reenviados/i.test(row.text),
      );
      if (failure || success) {
        if (failure) {
          setSignatureError(failure.text.replace(/^Assinatura não enviada:\s*/i, ""));
        } else {
          setSignatureError("");
        }
        setOutgoing((current) => current.filter((item) => item.id !== previewId));
        void load();
        return true;
      }
    }
    return false;
  }

  async function sendAssinatura(termDays: 30 | 60 | 90 | 180 | 365 = signatureTermDays) {
    if (!selected || !contact) {
      setSignatureError("Abra a conversa do contato antes de enviar o contrato para assinatura.");
      return;
    }
    if (!data?.contractingForm) {
      setSignatureError("A assinatura do contrato não está disponível nesta conta.");
      return;
    }
    if (sending.current) {
      setSignatureError("Aguarde o envio que já está em andamento.");
      return;
    }
    setSignatureOpen(false);
    setQuickOpen(false);
    setBotsOpen(false);
    const conversationId = selected;
    const preview: OutgoingPreview = {
      id: `local-${Date.now()}`,
      conversationId,
      text: `Gerando o contrato (${termDays} dias) e enviando para assinatura…`,
      createdAt: new Date().toISOString(),
    };
    sending.current = true;
    setOutgoing((current) => [...current, preview]);
    setPending(true);
    setSignatureError("");
    const startedAt = Date.now();
    try {
      const result = await Promise.race([
        sendChatbotAssinaturaFn({ data: { conversationId, termDays } }),
        new Promise<never>((_, reject) => {
          window.setTimeout(() => {
            reject(new Error("O início do envio demorou demais. Atualize a conversa e tente de novo."));
          }, 45000);
        }),
      ]);
      if (!result.ok) {
        setOutgoing((current) => current.filter((item) => item.id !== preview.id));
        setSignatureError(result.message || "Não foi possível enviar o contrato para assinatura.");
        void load();
        return;
      }
      setSignatureError("");
      setMessage("");
      // Trabalho pesado (PDF + Autentique) segue no servidor; acompanha a conversa.
      const settled = await watchAssinaturaResult(conversationId, startedAt, preview.id);
      if (!settled) {
        setOutgoing((current) => current.filter((item) => item.id !== preview.id));
        setSignatureError(
          "O envio ainda está em andamento no servidor. Atualize a conversa em alguns minutos — o resultado aparece como nota ou mensagem.",
        );
        void load();
      }
    } catch (error) {
      // Proxy/rede pode cair depois que o servidor já gravou a nota e concluiu o Autentique.
      await load();
      const snap = await chatbotSnapshotFn().catch(() => null);
      const msgs =
        snap && snap.ok
          ? snap.data.messages.filter((row) => row.conversationId === conversationId)
          : threadMessages.filter((row) => row.conversationId === conversationId);
      const recent = msgs.filter((row) => new Date(row.createdAt).getTime() >= startedAt - 5000);
      const success = recent.find(
        (row) =>
          /^Contrato enviado para assinatura/i.test(row.text) ||
          /^Os e-mails de assinatura foram reenviados/i.test(row.text),
      );
      const started = recent.find((row) => /^Gerando o contrato/i.test(row.text));
      if (success) {
        setSignatureError("");
        setOutgoing((current) => current.filter((item) => item.id !== preview.id));
        void load();
        return;
      }
      if (started) {
        setSignatureError("");
        const settled = await watchAssinaturaResult(conversationId, startedAt, preview.id);
        if (!settled) {
          setOutgoing((current) => current.filter((item) => item.id !== preview.id));
          setSignatureError(
            "O envio continua no servidor. Atualize a conversa em alguns minutos — o resultado aparece como nota.",
          );
          void load();
        }
        return;
      }
      setOutgoing((current) => current.filter((item) => item.id !== preview.id));
      const raw = error instanceof Error ? error.message : "";
      setSignatureError(
        /failed to fetch|networkerror|network request failed|load failed|fetch failed/i.test(raw)
          ? "A conexão caiu ao iniciar o envio. Atualize a conversa — se aparecer a nota de geração, aguarde o resultado."
          : raw || "Não foi possível enviar o contrato para assinatura.",
      );
      void load();
    } finally {
      sending.current = false;
      setPending(false);
      composerRef.current?.focus();
    }
  }

  async function sendProposta() {
    if (!selected || !contact || !data?.contractingForm || sending.current) return;
    setQuickOpen(false);
    setBotsOpen(false);
    const started = Date.now();
    const previews: OutgoingPreview[] = [propostaFileName, ...propostaMessages].map((text, index) => ({
      id: `local-${started}-${index}`,
      conversationId: selected,
      text,
      createdAt: new Date(started + index).toISOString(),
    }));
    sending.current = true;
    setOutgoing((current) => [...current, ...previews]);
    setPending(true);
    try {
      const result = await sendChatbotPropostaFn({ data: { conversationId: selected } });
      if (!result.ok) {
        setOutgoing((current) => current.filter((item) => !previews.some((preview) => preview.id === item.id)));
        setMessage(result.message);
        return;
      }
      setMessage("");
      void load();
    } catch {
      setOutgoing((current) => current.filter((item) => !previews.some((preview) => preview.id === item.id)));
      setMessage("Não foi possível enviar a proposta.");
    } finally {
      sending.current = false;
      setPending(false);
      composerRef.current?.focus();
    }
  }

  async function sendMinuta() {
    if (!selected || !contact || !data?.contractingForm || sending.current) return;
    setQuickOpen(false);
    setBotsOpen(false);
    const preview: OutgoingPreview = {
      id: `local-${Date.now()}`,
      conversationId: selected,
      text: minutaFileName,
      createdAt: new Date().toISOString(),
    };
    sending.current = true;
    setOutgoing((current) => [...current, preview]);
    setPending(true);
    try {
      const result = await sendChatbotMinutaFn({ data: { conversationId: selected } });
      if (!result.ok) {
        setOutgoing((current) => current.filter((item) => item.id !== preview.id));
        setMessage(result.message);
        return;
      }
      setMessage("");
      void load();
    } catch {
      setOutgoing((current) => current.filter((item) => item.id !== preview.id));
      setMessage("Não foi possível enviar a minuta.");
    } finally {
      sending.current = false;
      setPending(false);
      composerRef.current?.focus();
    }
  }

  async function sendForm() {
    if (!selected || !contact || !data?.contractingForm || sending.current) return;
    setQuickOpen(false);
    setBotsOpen(false);
    const url = contractingFormUrl("https://app.nexmeta.com.br", contact.id);
    const text = contractingButtonText(url);
    const preview: OutgoingPreview = {
      id: `local-${Date.now()}`,
      conversationId: selected,
      text,
      createdAt: new Date().toISOString(),
    };
    sending.current = true;
    setOutgoing((current) => [...current, preview]);
    setPending(true);
    try {
      const result = await sendChatbotCadastroFn({ data: { conversationId: selected } });
      if (!result.ok) {
        setOutgoing((current) => current.filter((item) => item.id !== preview.id));
        setMessage(result.message);
        return;
      }
      setMessage("");
      void load();
    } catch {
      setOutgoing((current) => current.filter((item) => item.id !== preview.id));
      setMessage("Não foi possível enviar a mensagem.");
    } finally {
      sending.current = false;
      setPending(false);
      composerRef.current?.focus();
    }
  }

  function restoreUnsent(clean: string) {
    lastSent.current = "";
    setDraft((current) => (current.trim() === "" || current.trim() === clean ? clean : current));
  }

  async function send(text = draft) {
    const clean = text.trim();
    if (!selected || !clean || sending.current) return false;
    const quoting = replyTo && replyTo.conversationId === selected ? replyTo : null;
    const preview: OutgoingPreview = {
      id: `local-${Date.now()}`,
      conversationId: selected,
      text: clean,
      createdAt: new Date().toISOString(),
    };
    sending.current = true;
    lastSent.current = clean;
    setOutgoing((current) => [...current, preview]);
    setDraft("");
    setReplyTo(null);
    setPending(true);
    if (composerRef.current) composerRef.current.value = "";
    composerRef.current?.focus();
    try {
      const result = await sendChatbotMessageFn({
        data: { conversationId: selected, text: clean, replyToMessageId: quoting?.id ?? "" },
      });
      if (!result.ok) {
        setOutgoing((current) => current.filter((item) => item.id !== preview.id));
        restoreUnsent(clean);
        if (quoting) setReplyTo(quoting);
        return false;
      }
      lastSent.current = clean;
      setDraft((current) => composerDraftAfterSend(current, clean));
      if (composerRef.current && composerRef.current.value.trim() === clean) composerRef.current.value = "";
      setMessage("");
      void load();
      return true;
    } catch {
      setOutgoing((current) => current.filter((item) => item.id !== preview.id));
      restoreUnsent(clean);
      return false;
    } finally {
      sending.current = false;
      setPending(false);
      composerRef.current?.focus();
    }
  }

  function readFileBase64(file: File) {
    return new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const value = typeof reader.result === "string" ? reader.result : "";
        const marker = value.indexOf(",");
        resolve(marker >= 0 ? value.slice(marker + 1) : value);
      };
      reader.onerror = () => reject(new Error("read"));
      reader.readAsDataURL(file);
    });
  }

  function chooseMedia(kind: ComposerMediaKind) {
    const choice = composerMediaChoices.find((item) => item.kind === kind);
    const input = mediaInputRef.current;
    if (!choice || !input || pending) return;
    mediaKind.current = kind;
    setMediaOpen(false);
    setQuickOpen(false);
    setBotsOpen(false);
    input.accept = choice.accept;
    input.multiple = true;
    input.value = "";
    input.click();
  }

  function queueComposerFiles(fileList: ArrayLike<File>, kindHint?: ComposerMediaKind | "") {
    const incoming = Array.from(fileList);
    if (!incoming.length) return [] as ComposerAttachment[];
    let accepted: ComposerAttachment[] = [];
    setAttachments((current) => {
      const room = Math.max(0, composerAttachmentMax - current.length);
      if (!room) return current;
      const next: ComposerAttachment[] = [];
      for (const file of incoming) {
        if (next.length >= room) break;
        const kind = kindHint || inferComposerMediaKind({ name: file.name, mime: file.type });
        const checked = composerMediaFile({ name: file.name, mime: file.type, size: file.size, kind });
        if (!checked.ok) continue;
        next.push({
          id: `attach-${Date.now()}-${next.length}-${Math.random().toString(36).slice(2, 8)}`,
          file,
          kind: checked.kind,
          previewUrl: URL.createObjectURL(file),
        });
      }
      accepted = next;
      return next.length ? [...current, ...next] : current;
    });
    return accepted;
  }

  function removeAttachment(id: string) {
    setAttachments((current) => {
      const target = current.find((item) => item.id === id);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return current.filter((item) => item.id !== id);
    });
  }

  function clearAttachments() {
    setAttachments((current) => {
      current.forEach((item) => URL.revokeObjectURL(item.previewUrl));
      return [];
    });
  }

  async function sendMedia(file: File, kindOverride?: ComposerMediaKind | "") {
    const kind = kindOverride || mediaKind.current;
    if (!selected || !kind) return false;
    while (sending.current) await new Promise((resolve) => window.setTimeout(resolve, 40));
    const checked = composerMediaFile({ name: file.name, mime: file.type, size: file.size, kind });
    if (!checked.ok) return false;
    const conversationId = selected;
    const localId = `local-media-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const text =
      checked.kind === "audio"
        ? "[áudio]"
        : checked.kind === "video"
          ? "[vídeo]"
          : checked.kind === "image"
            ? "[imagem]"
            : checked.name;
    const preview: OutgoingPreview = {
      id: localId,
      conversationId,
      text,
      createdAt: new Date().toISOString(),
      mediaKind: checked.kind,
      sendStatus: "uploading",
    };
    seedOutgoingBlob(localId, file, checked.kind);
    sending.current = true;
    setOutgoing((current) => [...current, preview]);
    setPending(true);
    setMediaOpen(false);
    try {
      const base64 = await readFileBase64(file);
      if (!selected || selected !== conversationId) {
        setOutgoing((current) => current.filter((item) => item.id !== localId));
        const cached = loadedMedia.get(localId);
        if (cached && "url" in cached && cached.url.startsWith("blob:")) URL.revokeObjectURL(cached.url);
        loadedMedia.delete(localId);
        return false;
      }
      cacheLoadedMedia(localId, { mime: checked.mime, base64, kind: checked.kind });
      const result = await sendChatbotMediaFn({
        data: { conversationId, kind: checked.kind, name: checked.name, mime: checked.mime, base64 },
      });
      if (!result.ok) {
        setOutgoing((current) => current.filter((item) => item.id !== localId));
        loadedMedia.delete(localId);
        return false;
      }
      setOutgoing((current) =>
        current.map((item) => (item.id === localId ? { ...item, sendStatus: "sent" as const } : item)),
      );
      const messageId = result.data?.messageId?.trim();
      if (messageId) cacheLoadedMedia(messageId, { mime: checked.mime, base64, kind: checked.kind });
      void load();
      return true;
    } catch {
      setOutgoing((current) => current.filter((item) => item.id !== localId));
      const cached = loadedMedia.get(localId);
      if (cached && "url" in cached && cached.url.startsWith("blob:")) URL.revokeObjectURL(cached.url);
      loadedMedia.delete(localId);
      return false;
    } finally {
      sending.current = false;
      setPending(false);
    }
  }

  async function sendMediaQueue(items: { file: File; kind: ComposerMediaKind }[]) {
    if (!items.length || !selected) return;
    for (const item of items) {
      const ok = await sendMedia(item.file, item.kind);
      if (!ok) break;
    }
  }

  async function sendComposer() {
    const staged = attachments;
    const text = draft.trim();
    if (!selected || pending || recording) return;
    if (!text && !staged.length) return;
    if (text) {
      const ok = await send(text);
      if (!ok) return;
    }
    if (!staged.length) return;
    clearAttachments();
    await sendMediaQueue(staged.map((item) => ({ file: item.file, kind: item.kind })));
  }

  function releaseRecorderStream() {
    recordStreamRef.current?.getTracks().forEach((track) => track.stop());
    recordStreamRef.current = null;
  }

  function finishRecording(send: boolean) {
    discardRecordRef.current = !send;
    window.clearInterval(recordTimerRef.current);
    recordingRef.current = false;
    recordStartingRef.current = false;
    setRecording(false);
    const recorder = recorderRef.current;
    if (!recorder || recorder.state === "inactive") {
      releaseRecorderStream();
      recorderRef.current = null;
      return;
    }
    recorder.stop();
  }
  finishRecordingRef.current = finishRecording;

  async function startRecording() {
    if (!selected || pending || sending.current || recordingRef.current || recordStartingRef.current) return;
    recordStartingRef.current = true;
    if (typeof MediaRecorder === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      recordStartingRef.current = false;
      setMessage("Este navegador não grava áudio.");
      return;
    }
    const conversationId = selected;
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (error) {
      const name = error instanceof DOMException ? error.name : "";
      recordStartingRef.current = false;
      setMessage(name === "NotAllowedError" || name === "SecurityError" ? "Permita o microfone para gravar o áudio." : name === "NotFoundError" ? "Nenhum microfone foi encontrado." : "Não foi possível gravar o áudio.");
      return;
    }
    if (selectedRef.current !== conversationId || recordingRef.current) {
      recordStartingRef.current = false;
      stream.getTracks().forEach((track) => track.stop());
      return;
    }
    const mime = voiceRecorderMime((value) => MediaRecorder.isTypeSupported(value));
    let recorder: MediaRecorder;
    try {
      recorder = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
    } catch {
      try {
        recorder = new MediaRecorder(stream);
      } catch {
        recordStartingRef.current = false;
        stream.getTracks().forEach((track) => track.stop());
        setMessage("Este navegador não grava áudio.");
        return;
      }
    }
    recordChunksRef.current = [];
    discardRecordRef.current = false;
    recordConversationRef.current = conversationId;
    recorder.ondataavailable = (event) => {
      if (event.data.size > 0) recordChunksRef.current.push(event.data);
    };
    recorder.onstop = () => {
      const chunks = recordChunksRef.current;
      recordChunksRef.current = [];
      const type = recorder.mimeType || mime || "audio/webm";
      releaseRecorderStream();
      recorderRef.current = null;
      if (discardRecordRef.current || selectedRef.current !== conversationId) return;
      const blob = new Blob(chunks, { type });
      if (blob.size <= 0) {
        setMessage("A gravação ficou vazia.");
        return;
      }
      mediaKind.current = "audio";
      void sendMedia(new File([blob], voiceNoteName(type), { type }));
    };
    recordStreamRef.current = stream;
    recorderRef.current = recorder;
    recordingRef.current = true;
    recordStartingRef.current = false;
    setRecording(true);
    setRecordSeconds(0);
    setMediaOpen(false);
    setQuickOpen(false);
    setBotsOpen(false);
    setMessage("");
    const started = Date.now();
    recordTimerRef.current = window.setInterval(() => {
      setRecordSeconds(Math.max(0, Math.floor((Date.now() - started) / 1000)));
    }, 250);
    try {
      recorder.start(200);
    } catch {
      recordingRef.current = false;
      recordStartingRef.current = false;
      setRecording(false);
      window.clearInterval(recordTimerRef.current);
      releaseRecorderStream();
      recorderRef.current = null;
      setMessage("Não foi possível gravar o áudio.");
    }
  }

  function toggleListFilter(kind: keyof InboxListFilters, name: string) {
    setListFilters((current) => {
      const values = current[kind];
      const next = values.includes(name) ? values.filter((item) => item !== name) : [...values, name];
      return { ...current, [kind]: next };
    });
  }

  function conversationCard(item: ChatbotSnapshot["conversations"][number]) {
    if (!data) return null;
    const person = data.contacts.find((contact) => contact.id === item.contactId);
    const channel = data.connections.find((connection) => connection.id === item.connectionId)?.name ?? "";
    const stageIndex = person?.stage ? data.catalogs.stages.indexOf(person.stage) : -1;
    const updated = dayText(item.updatedAt);
    const unread = item.unreadCount > 99 ? "99+" : String(item.unreadCount);
    const mark = markFor(item.id);
    const pending = waitingForHuman({
      assigneeName: item.assigneeName,
      botPaused: item.botPaused,
      closed: item.status === "closed",
      unreadCount: item.unreadCount,
    });
    return (
      <div
        key={item.id}
        role="button"
        tabIndex={0}
        className={`conversation-row${item.pinned ? " pinned" : ""}${item.id === selected ? " selected" : ""}${item.unreadCount ? " unread" : ""}${pending ? " waiting-human" : ""}`}
        aria-current={item.id === selected ? "true" : undefined}
        onClick={() => openConversation(item.id)}
        onKeyDown={(event) => {
          if (event.target !== event.currentTarget) return;
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            openConversation(item.id);
          }
        }}
      >
        <span className="inbox-avatar">
          <ContactAvatar name={person?.name ?? ""} avatarUrl={person?.avatarUrl ?? ""} />
          {mark === "bot" && <Bot size={16} aria-label="Atendido pelo bot" />}
        </span>
        <div className="conversation-main">
          <div className="conversation-name">
            <strong title={person?.phone}>{person?.name || clientPhoneLabel(person?.phone ?? "") || person?.phone}</strong>
            <button
              type="button"
              className={`pin-toggle${item.pinned ? " pinned" : ""}`}
              aria-label={item.pinned ? "Desafixar conversa" : "Fixar conversa"}
              aria-pressed={item.pinned}
              onClick={(event) => {
                event.stopPropagation();
                void togglePin(item.id, item.pinned);
              }}
            >
              <Pin size={13} />
            </button>
          </div>
          <div className="inbox-meta">
            {channel && <span title={channel}><Smartphone />{channel}</span>}
            <span title={labelFor(item.id)}><UserRound />{labelFor(item.id)}</span>
          </div>
          <div className="conversation-tags">
            {pending && <span className="status-pill waiting">Aguardando</span>}
            {(person?.tags ?? []).map((tag) => (
              <span key={tag.name} className="tag-chip conversation-tag" style={{ "--tag-color": tag.color } as React.CSSProperties}>
                {tag.name}
              </span>
            ))}
          </div>
          {person?.stage && (
            <div className="inbox-stage" style={{ "--stage": stageTone(person.stage, stageIndex) } as React.CSSProperties} title={person.stage}>
              <Funnel size={14} />
              {stageIndex >= 0 && (
                <span aria-hidden="true">
                  {data.catalogs.stages.map((stage, index) => <i key={stage} data-filled={index <= stageIndex} />)}
                </span>
              )}
              <span>{person.stage}</span>
            </div>
          )}
        </div>
        <div className="conversation-side">
          <time dateTime={item.updatedAt} title={item.updatedAt ? updated + " " + clockText(item.updatedAt) : ""}>{updated === "Hoje" ? clockText(item.updatedAt) : updated.slice(0, 5)}</time>
          {item.unreadCount > 0 ? <span className="unread-count">{unread}</span> : null}
        </div>
      </div>
    );
  }

  function openNewConversation() {
    const channels = startChannels(data?.connections);
    setNewName("");
    setNewPhone("");
    setNewConnectionId(channels[0]?.id ?? "");
    const added = data?.catalogs.tags.find((tag) => tag.id && tag.name.localeCompare(addedLeadTag, "pt-BR", { sensitivity: "accent" }) === 0);
    setNewTagIds(added?.id ? [added.id] : []);
    setNewError("");
    setNewOpen(true);
  }

  async function startNewConversation() {
    if (newSaving) return;
    setNewSaving(true);
    setNewError("");
    let result;
    try {
      result = await startChatbotConversationFn({ signal: AbortSignal.timeout(30000), data: { name: newName, phone: newPhone, connectionId: newConnectionId, tagIds: newTagIds } });
    } catch {
      setNewError("Não foi possível confirmar o cadastro. Confira a lista antes de tentar novamente.");
      void load();
      return;
    } finally {
      setNewSaving(false);
    }
    if (!result.ok) {
      setNewError(result.message);
      return;
    }
    const attendant = data?.conversations.find((item) => item.mine && item.assigneeName.trim())?.assigneeName ?? "";
    beforeCreation.current = snapshotRequest.current;
    emptyConversation.current = result.data.newConversation ? result.data.conversationId : "";
    pendingOpen.current = result.data.conversationId;
    selectedRef.current = result.data.conversationId;
    setSelected(result.data.conversationId);
    setLane(attendant ? "atendimento" : "aguardando");
    setDraft("");
    const chosenTags = (data?.catalogs.tags ?? []).filter((tag) => tag.id && newTagIds.includes(tag.id));
    setData((current) => {
      if (!current || current.conversations.some((item) => item.id === result.data.conversationId)) return current;
      const withTags = (tags: { id?: string; name: string; color: string }[]) => {
        const names = new Set(tags.map((tag) => tag.name));
        return [...tags, ...chosenTags.filter((tag) => !names.has(tag.name))];
      };
      const contacts = current.contacts.some((item) => item.id === result.data.contactId)
        ? current.contacts.map((item) => (item.id === result.data.contactId ? { ...item, tags: withTags(item.tags) } : item))
        : [
            {
              id: result.data.contactId,
              name: newName.trim(),
              phone: newPhone,
              avatarUrl: "",
              botsDisabled: result.data.botsDisabled,
              tags: chosenTags,
              products: [],
              stage: "Atendimento",
            },
            ...current.contacts,
          ];
      return {
        ...current,
        contacts,
        conversations: [
          {
            id: result.data.conversationId,
            contactId: result.data.contactId,
            connectionId: newConnectionId,
            status: "active",
            assigneeName: attendant,
            botPaused: true,
            updatedAt: new Date().toISOString(),
            unreadCount: 0,
            pinned: false,
            mine: true,
            open: false,
          },
          ...current.conversations,
        ],
      };
    });
    setNewOpen(false);
    setNewName("");
    setNewPhone("");
    await load();
    composerRef.current?.focus();
  }

  const availableChannels = startChannels(data?.connections);
  const showRecord = Boolean(contact && recordOpen);
  const contactCache = useMemo(createContactCache, [data?.organizationId]);
  const record = (
    <ContactRecord
      key={[data?.organizationId, contact?.id].join(":")}
      cache={contactCache}
      contactId={contact?.id ?? ""}
      tick={savedMedia}
      onMediaDeleted={(messageId) => {
        if (!messageId) return;
        const unsave = (item: InboxMessage) => item.id === messageId ? { ...item, saved: false } : item;
        setThreadMessages((current) => current.map(unsave));
        setData((current) => current ? { ...current, messages: current.messages.map(unsave) } : current);
      }}
      meetingTick={meetingTick}
      showMeetings={data?.contractingForm === true}
      preview={contact ? { name: contact.name, phone: contact.phone, avatarUrl: contact.avatarUrl, channel, agent: headerAttendant(conversation?.assigneeName ?? "") } : null}
      onRenamed={(contactId, name) =>
        setData((current) =>
          current
            ? { ...current, contacts: current.contacts.map((item) => (item.id === contactId ? { ...item, name } : item)) }
            : current,
        )
      }
    />
  );

  return (
    <main className="page live-inbox">
      {message ? <p className="info-note mb-5">{message}</p> : null}
      <div ref={layoutRef} className={`inbox-layout${selected ? " chat-selected" : ""}${showRecord && wideInbox ? " with-record" : ""}`}>
        <section className="conversation-list" aria-label="Conversas">
          {expanded && (
            <header className="inbox-brand">
              <span className="inline-flex items-center gap-2">
                  <span className="bg-brand flex size-7 items-center justify-center rounded-lg text-[11px] font-bold text-primary-foreground shadow-soft">N</span>
                  <span className="text-[15px] font-bold uppercase tracking-[0.12em] text-foreground">NEX</span>
                </span>
              <h1>Atendimento</h1>
              <ThemeToggle />
            </header>
          )}
          <div className="list-tools">
            <div className="list-head">
              <div className="list-title">
                <button type="button" className="list-add" aria-label="Nova conversa" onClick={openNewConversation}>
                  <Plus size={16} />
                </button>
                <h2>
                Conversas
                </h2>
              </div>
              <button
                ref={filterButtonRef}
                type="button"
                className={`list-filter${filtersOn ? " active" : ""}`}
                aria-label="Filtrar conversas"
                aria-expanded={filtersOpen}
                onClick={() => setFiltersOpen((open) => !open)}
              >
                <SlidersHorizontal size={18} />
              </button>
            </div>
            <label className="search-field list-search">
              <Search size={14} />
              <input
                value={contactQuery}
                onChange={(event) => setContactQuery(event.target.value)}
                placeholder="Buscar por nome ou WhatsApp"
                aria-label="Pesquisar contato por nome ou WhatsApp"
              />
              {contactQuery.trim() ? (
                <button
                  type="button"
                  className="search-clear"
                  aria-label="Limpar pesquisa"
                  title="Limpar pesquisa"
                  onClick={(event) => {
                    event.preventDefault();
                    setContactQuery("");
                  }}
                >
                  <X size={14} />
                </button>
              ) : null}
            </label>
            <div className="list-lanes" role="tablist" aria-label="Situação do atendimento">
              {([
                ["atendimento", "Atendendo", Headset],
                ["aguardando", "Aguardando", Hourglass],
                ["robo", "Robô", Bot],
                ["todos", "Todas", Inbox],
              ] as const).map(([key, label, Icon]) => (
                <button key={key} type="button" role="tab" aria-selected={lane === key}
                  className={key === "aguardando" && laneCounts.aguardando > 0 ? "has-waiting" : undefined}
                  onClick={() => setLane(key)}
                >
                  <span><Icon size={14} />{laneCount(key)}</span>
                  {label}
                </button>
              ))}
            </div>
            {filtersOpen ? (
              <div ref={filterPanelRef} className="list-filter-panel">
                {(
                  [
                    ["products", "Produto", data?.catalogs.products.map((name) => ({ name })) ?? []],
                    ["tags", "Etiqueta", data?.catalogs.tags ?? []],
                    ["stages", "Kanban", data?.catalogs.stages.map((name) => ({ name })) ?? []],
                  ] as const
                ).map(([kind, title, options]) => (
                  <div key={kind}>
                    <strong>{title}</strong>
                    {options.length ? (
                      options.map((option) => (
                        <label key={option.name}>
                          <input
                            type="checkbox"
                            checked={listFilters[kind].includes(option.name)}
                            onChange={() => toggleListFilter(kind, option.name)}
                          />
                          {option.name}
                        </label>
                      ))
                    ) : (
                      <p>Nenhum cadastrado</p>
                    )}
                  </div>
                ))}
                {filtersOn ? (
                  <button type="button" onClick={() => setListFilters({ products: [], tags: [], stages: [] })}>
                    Limpar
                  </button>
                ) : null}
              </div>
            ) : null}
          </div>
          {conversations.length ? (
            visibleConversations.length ? (
              <div className="conversation-scroll">{visibleConversations.map((item) => conversationCard(item))}</div>
            ) : (
              <div className="list-empty">
                <MessageSquare size={27} />
                <strong>{contactQuery.trim() || filtersOn ? "Nenhum contato encontrado" : "Nenhuma conversa nesta aba"}</strong>
                <p>{contactQuery.trim() || filtersOn ? "A pesquisa e os filtros valem para a aba selecionada." : "Os contatos desta situação aparecem aqui."}</p>
              </div>
            )
          ) : (
            <div className="list-empty">
              <MessageSquare size={27} />
              <strong>Nenhuma conversa por aqui</strong>
              <p>As mensagens aparecem quando um WhatsApp conectado receber um contato.</p>
            </div>
          )}
        </section>
        <section className="chat-area" aria-label="Atendimento">
          <div className="chat-top">
            <button className="inbox-back" type="button" aria-label="Voltar às conversas" onClick={() => setSelected("")}>
              <ArrowLeft size={18} />
            </button>
            {conversation ? (
              <div className="inbox-identity">
                  <span className="inbox-avatar">
                  <ContactAvatar name={contact?.name ?? ""} avatarUrl={contact?.avatarUrl ?? ""} />
                    {data?.connections.some((entry) => entry.id === conversation.connectionId && entry.status === "connected") &&
                      <i title="Canal conectado" />}
                  </span>
                <div>
                  <h2>{contact?.name || contact?.phone}</h2>
                  <div className="inbox-meta">
                    <span title={channel}><Smartphone />{channel || "Sem canal"}</span>
                    <span title={conversation.assigneeName}><UserRound />{headerAttendant(conversation.assigneeName)}</span>
                  </div>
                </div>
              </div>
            ) : (
              <span>
                <MessageSquare size={15} />
                Nenhuma conversa selecionada
              </span>
            )}
            <div className="chat-actions">
              {!expanded && (
                <a className="inbox-icon" title="Expandir atendimento" aria-label="Expandir atendimento"
                  href={selected ? `/chatbot/atendimento#${selected}` : "/chatbot/atendimento"}
                  target="_blank" rel="noreferrer">
                  <ExternalLink size={16} />
                </a>
              )}
              {conversation ? (
                <>
                  {contact && (
                    <button
                      type="button"
                      className={contact.botsDisabled ? "bot-block blocked" : "bot-block"}
                      aria-label="Bots deste contato"
                      aria-pressed={!contact.botsDisabled}
                      aria-busy={blockingBots}
                      title={contact.botsDisabled ? "Bots desativados · Clique para reativar" : "Bots ativos · Clique para desativar"}
                      disabled={blockingBots || pending}
                      onClick={() => void toggleBots(contact.id, !contact.botsDisabled)}
                    >
                      <Bot size={16} aria-hidden="true" />
                    </button>
                  )}
                  {conversation.mine ? (
                    <Button type="button" size="sm" variant="outline" title="Transferir" aria-label="Transferir" onClick={() => void openTransfer(conversation.id)}>
                      <ArrowRightLeft /><span>Transferir</span>
                    </Button>
                  ) : null}
                  <Button type="button" size="sm" className="inbox-brand-action" title={finishLabel} disabled={finishingId !== null || conversation.status === "closed"} onClick={() => void finish(conversation.id)}>
                    <CircleCheck /><span>{finishLabel}</span>
                  </Button>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <button type="button" className="inbox-icon" aria-label="Mais ações">
                        <MoreVertical size={18} />
                      </button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="rounded-xl">
                      <DropdownMenuItem onSelect={() => void openReturn()}>
                        <CalendarClock /> Agendar retorno
                      </DropdownMenuItem>
                      {data?.contractingForm && (
                        <DropdownMenuItem onSelect={() => setMeetingOpen(true)}>
                          <CalendarDays /> Agendar reunião
                        </DropdownMenuItem>
                      )}
                      <DropdownMenuItem disabled={blockingBots || pending || !contact}
                        onSelect={() => { if (contact) void toggleBots(contact.id, !contact.botsDisabled); }}>
                        <Bot /> {contact?.botsDisabled ? "Reativar bots deste contato" : "Desativar bots deste contato"}
                      </DropdownMenuItem>
                      <DropdownMenuItem onSelect={() => void togglePin(conversation.id, conversation.pinned)}>
                        <Pin /> {conversation.pinned ? "Desafixar conversa" : "Fixar conversa"}
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                  <button className="inbox-icon" type="button" disabled={!contact} title="Ficha do contato"
                    aria-label="Ficha do contato" aria-expanded={showRecord} onClick={() => setRecordOpen(!recordOpen)}>
                  <PanelRight size={18} />
                </button>
              </>
              ) : null}
              {expanded ? <WhatsAppChannelStatus enabled /> : null}
            </div>
          </div>
          {conversation ? (
            <>
              <div
                className="message-history"
                ref={historyRef}
                onScroll={(event) => {
                  const box = event.currentTarget;
                  stickToBottom.current = stickToLatestMessage(box.scrollHeight - box.scrollTop - box.clientHeight);
                  setAwayFromEnd(!stickToBottom.current);
                  if (box.scrollTop < 80) void loadOlderHistory();
                }}
              >
                {historyLoading ? (
                  <p className="message-history-loading" role="status">
                    Carregando...
                  </p>
                ) : null}
                {messages.map((item, index) => {
                  const previous = messages[index - 1];
                  const day = dayText(item.createdAt);
                  return (
                    <Fragment key={item.id}>
                      {day && (!previous || dayText(previous.createdAt) !== day) && (
                        <div className="inbox-day"><CalendarDays size={13} />{day}</div>
                      )}
                      {item.internal ? (
                        <div className="internal-note">
                          <span>Nota interna</span>
                          <p>{item.text}</p>
                          <time className="message-when" dateTime={item.createdAt}>{clockText(item.createdAt)}</time>
                        </div>
                      ) : (
                        <div className={`message-stack ${item.direction}`}>
                          {expectsMedia(item) ? (
                            <ChatMedia
                              item={item}
                              onSaved={() => {
                                setThreadMessages((current) => current.map((row) => row.id === item.id ? { ...row, saved: true } : row));
                                setSavedMedia((value) => value + 1);
                              }}
                              onLayout={settleHistoryAfterMedia}
                            />
                          ) : (
                            <div className={`message-bubble ${item.direction === "in" ? "in" : "out"}`}>
                              {item.replyPreview ? (
                                <div className="message-quote">
                                  <span>Respondendo</span>
                                  <p>{item.replyPreview}</p>
                                </div>
                              ) : null}
                              <span className="message-text">{item.text}</span>
                              <time className="message-when" dateTime={item.createdAt}>{clockText(item.createdAt)}<Receipt item={item} /></time>
                            </div>
                          )}
                          {item.direction === "out" && (item.sendStatus === "uploading" || (expectsMedia(item) && item.sendStatus === "sent")) ? (
                            <p
                              className={`message-send-status${item.sendStatus === "uploading" ? " loading" : " sent"}`}
                              role="status"
                            >
                              {item.sendStatus === "uploading" ? "Carregando" : "Enviado"}
                            </p>
                          ) : null}
                          {item.reactions?.length ? (
                            <div className={`message-reactions ${item.direction}`} aria-label="Reações">
                              {item.reactions.map((reaction) => (
                                <span key={`${reaction.emoji}-${reaction.fromMe ? "me" : "them"}`}>{reaction.emoji}</span>
                              ))}
                            </div>
                          ) : null}
                          {composerOpen && item.externalId ? (
                            <button
                              type="button"
                              aria-label="Responder"
                              className={`message-reply-btn ${item.direction}`}
                              onClick={() => {
                                setReplyTo(item);
                                composerRef.current?.focus();
                              }}
                            >
                              <Reply size={16} aria-label="Responder" />
                            </button>
                          ) : null}
                        </div>
                      )}
                    </Fragment>
                  );
                })}
                {signatureError ? (
                  <div className="internal-note signature-failure">
                    <span>Assinatura</span>
                    <p>{signatureError}</p>
                  </div>
                ) : null}
              </div>
              {awayFromEnd && (
                <button type="button" className="inbox-latest" onClick={() => {
                  const box = historyRef.current;
                  if (box) box.scrollTop = box.scrollHeight;
                  stickToBottom.current = true;
                  setAwayFromEnd(false);
                }}>
                  <ArrowDown size={14} /> Mais recentes
                </button>
              )}
              {conversation.open || conversation.mine ? (
              <form
                className={`composer${dropActive ? " drop-active" : ""}`}
                onSubmit={(event) => {
                  event.preventDefault();
                  void sendComposer();
                }}
                onDragEnter={(event) => {
                  if (!event.dataTransfer.types.includes("Files")) return;
                  event.preventDefault();
                  setDropActive(true);
                }}
                onDragOver={(event) => {
                  if (!event.dataTransfer.types.includes("Files")) return;
                  event.preventDefault();
                  event.dataTransfer.dropEffect = "copy";
                  setDropActive(true);
                }}
                onDragLeave={(event) => {
                  if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
                  setDropActive(false);
                }}
                onDrop={(event) => {
                  event.preventDefault();
                  setDropActive(false);
                  if (pending || recording) return;
                  queueComposerFiles(event.dataTransfer.files);
                }}
              >
                {replyTo ? (
                  <div className="composer-reply" role="status">
                    <div>
                      <strong>Respondendo</strong>
                      <p>{replyTo.replyPreview || replyTo.text || (replyTo.mediaKind ? `[${replyTo.mediaKind}]` : "Mensagem")}</p>
                    </div>
                    <button type="button" aria-label="Cancelar resposta" onClick={() => setReplyTo(null)}>
                      ×
                    </button>
                  </div>
                ) : null}
                {attachments.length ? (
                  <div className="composer-attachments" aria-label="Arquivos para enviar">
                    {attachments.map((item) => (
                      <div className="composer-attachment" key={item.id}>
                        {item.kind === "image" ? (
                          <img src={item.previewUrl} alt="" />
                        ) : (
                          <span className="composer-attachment-kind">
                            {item.kind === "video" ? "Vídeo" : item.kind === "audio" ? "Áudio" : "PDF"}
                          </span>
                        )}
                        <span className="composer-attachment-name" title={item.file.name}>
                          {item.file.name}
                        </span>
                        <button type="button" aria-label={`Remover ${item.file.name}`} onClick={() => removeAttachment(item.id)}>
                          ×
                        </button>
                      </div>
                    ))}
                  </div>
                ) : null}
                {recording ? (
                  <p className="composer-recording" role="status">
                    <span className="composer-recording-dot" aria-hidden="true" />
                    Gravando {audioDurationLabel(recordSeconds)}
                    <button type="button" onClick={() => finishRecording(false)}>
                      Cancelar
                    </button>
                  </p>
                ) : null}
                {quickOpen ? (
                  <div className="composer-menu" role="listbox" aria-label="Respostas rápidas">
                    {quickNote ? <p>{quickNote}</p> : null}
                    {quickReplies.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        role="option"
                        disabled={pending}
                        onClick={() => {
                          setQuickOpen(false);
                          void send(item.text);
                        }}
                      >
                        {item.title}
                      </button>
                    ))}
                  </div>
                ) : null}
                {botsOpen && contact?.botsDisabled !== true ? (
                  <div className="composer-menu" role="listbox" aria-label="Bots">
                    {botsNote ? <p>{botsNote}</p> : null}
                    {flows.map((item) => (
                      <button key={item.id} type="button" role="option" disabled={pending} onClick={() => void startBot(item.id)}>
                        {item.name}
                      </button>
                    ))}
                  </div>
                ) : null}
                {mediaOpen ? (
                  <div className="composer-menu" role="menu" aria-label="Enviar mídia">
                    {composerMediaChoices.map((item) => (
                      <button key={item.kind} type="button" role="menuitem" disabled={pending} onClick={() => chooseMedia(item.kind)}>
                        {item.label}
                      </button>
                    ))}
                  </div>
                ) : null}
                {signatureError ? <p className="composer-error">{signatureError}</p> : null}
                <footer className="composer-actions">
                  <div className="composer-tools">
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      className="composer-plus"
                      disabled={pending}
                      aria-expanded={mediaOpen}
                      aria-label="Enviar mídia"
                      title="Enviar mídia"
                      onClick={() => {
                        setQuickOpen(false);
                        setBotsOpen(false);
                        setMediaOpen((open) => !open);
                      }}
                    >
                      <Paperclip />
                    </Button>
                    <input
                      ref={mediaInputRef}
                      type="file"
                      multiple
                      hidden
                      onChange={(event) => {
                        const kind = mediaKind.current;
                        // Copiar antes de limpar: FileList é live e value="" esvazia a seleção no Chrome/Edge.
                        const picked = Array.from(event.target.files ?? []);
                        event.target.value = "";
                        if (!picked.length || !kind || pending || recording) return;
                        queueComposerFiles(picked, kind);
                      }}
                    />
                    <Button type="button" variant="ghost" size="icon" disabled={pending} aria-expanded={quickOpen}
                      aria-label="Respostas rápidas" title="Respostas rápidas" onClick={() => void openQuickReplies()}>
                      <MessageSquareQuote />
                    </Button>
                    <DropdownMenu onOpenChange={setToolsOpen}>
                      <DropdownMenuTrigger asChild>
                        <Button type="button" variant="ghost" size="icon" disabled={pending}
                          aria-label="Ferramentas" title="Ferramentas" onClick={() => {
                            setMediaOpen(false);
                            setBotsOpen(false);
                            setQuickOpen(false);
                          }}>
                          <Wrench />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="start" side="top" className="w-56 rounded-xl">
                        <DropdownMenuItem disabled={pending || blockingBots || contact?.botsDisabled === true}
                          onSelect={() => void openBots()}>
                          <Bot /> {contact?.botsDisabled ? "Bots desativados" : "Bots"}
                        </DropdownMenuItem>
                        {data?.contractingForm && (
                          <>
                            <DropdownMenuItem disabled={pending || !contact} onSelect={() => void sendArtes()}>
                              <Palette /> Artes
                            </DropdownMenuItem>
                            <DropdownMenuItem disabled={pending || !contact} onSelect={() => void sendProposta()}>
                              <FileText /> Proposta
                            </DropdownMenuItem>
                            <DropdownMenuItem disabled={pending || !contact} onSelect={() => void sendMinuta()}>
                              <ScrollText /> Minuta
                            </DropdownMenuItem>
                            <DropdownMenuItem disabled={pending || !contact} onSelect={() => void sendForm()}>
                              <FormInput /> Formulário
                            </DropdownMenuItem>
                            <DropdownMenuItem disabled={pending || !contact} onSelect={() => {
                              setSignatureError("");
                              setSignatureTermDays(90);
                              setSignatureOpen(true);
                            }}>
                              <FileSignature /> Assinatura de contrato
                            </DropdownMenuItem>
                          </>
                        )}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                  <textarea
                    ref={composerRef}
                    value={draft}
                    onChange={(event) => {
                      const sent = lastSent.current;
                      const next = composerDraftChange(event.target.value, sent);
                      if (next !== event.target.value) event.target.value = next;
                      if (sent && next.trim() !== sent.trim()) lastSent.current = "";
                      setDraft(next);
                    }}
                    onPaste={(event) => {
                      const files = Array.from(event.clipboardData?.files ?? []).filter((file) => file.type.startsWith("image/"));
                      if (!files.length) return;
                      event.preventDefault();
                      queueComposerFiles(files, "image");
                    }}
                    onKeyDown={(event) => {
                      if (recording || event.nativeEvent.isComposing) return;
                      const enter = event.key === "Enter" || event.code === "Enter" || event.code === "NumpadEnter";
                      if (enter && !event.shiftKey && !pending && attachments.length && !event.currentTarget.value.trim()) {
                        event.preventDefault();
                        void sendComposer();
                        return;
                      }
                      if (!composerSendsOnEnter({ key: event.key, code: event.code, shiftKey: event.shiftKey, pending, text: event.currentTarget.value })) return;
                      event.preventDefault();
                      void sendComposer();
                    }}
                    placeholder="Escreva uma mensagem…"
                    aria-label="Resposta"
                    rows={1}
                    title="Shift + Enter para nova linha"
                  />
                  <div className="composer-submit">
                    <Button
                      type="button"
                      variant={recording ? "default" : "outline"}
                      size="icon"
                      className="composer-mic"
                      disabled={pending}
                      aria-pressed={recording}
                      aria-label={recording ? "Parar e enviar áudio" : "Gravar áudio"}
                      title={recording ? "Parar e enviar áudio" : "Gravar áudio"}
                      onClick={() => {
                        if (recording) finishRecording(true);
                        else void startRecording();
                      }}
                    >
                      {recording ? <Square /> : <Mic />}
                    </Button>
                    <Button type="submit" className="inbox-brand-action" aria-label="Enviar" title="Enviar" disabled={pending || recording || (!draft.trim() && !attachments.length)}>
                      <SendHorizontal />
                      <span className="sr-only">Enviar</span>
                    </Button>
                  </div>
                </footer>
              </form>
              ) : (
                <p className="composer-locked">Esta conversa está com {conversation.assigneeName || "outro atendente"}.</p>
              )}
            </>
          ) : (
            <div className="chat-empty">
              <MessageSquare size={28} />
              <h2>{!data ? "Carregando conversas…" : data.connections.length ? "Selecione uma conversa" : "Conecte um WhatsApp para começar"}</h2>
              <p>{data?.connections.length ? "Escolha um contato na lista para abrir o atendimento." : data ? "O QR Code fica no menu Conexão." : ""}</p>
            </div>
          )}
        </section>
        {data?.contractingForm ? (
          <MeetingDialog
            open={meetingOpen}
            leadId={contact?.id ?? ""}
            leadName={contact?.name ?? ""}
            onOpenChange={setMeetingOpen}
            onSaved={() => setMeetingTick((value) => value + 1)}
          />
        ) : null}
        <Dialog open={signatureOpen} onOpenChange={setSignatureOpen}>
          <DialogContent className="chatbot-app sm:max-w-md">
            <DialogHeader>
              <DialogTitle>Vigência do contrato</DialogTitle>
            </DialogHeader>
            <p className="text-sm text-muted-foreground">
              Escolha o período inicial da minuta. Esse prazo também define a vigência e as cobranças Cora no cadastro do cliente.
            </p>
            <label className="grid gap-1.5 text-sm">
              <span className="font-medium">Vigência</span>
              <select
                className="contact-stage h-10 w-full"
                aria-label="Vigência do contrato"
                value={signatureTermDays}
                onChange={(event) => {
                  const days = Number(event.target.value);
                  if (days === 30 || days === 60 || days === 90 || days === 180 || days === 365) {
                    setSignatureTermDays(days);
                  }
                }}
              >
                <option value={30}>30 dias</option>
                <option value={60}>60 dias</option>
                <option value={90}>90 dias (padrão)</option>
                <option value={180}>180 dias</option>
                <option value={365}>365 dias</option>
              </select>
            </label>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setSignatureOpen(false)}>
                Cancelar
              </Button>
              <Button type="button" disabled={pending || !contact} onClick={() => void sendAssinatura(signatureTermDays)}>
                Enviar assinatura
              </Button>
            </div>
          </DialogContent>
        </Dialog>
        <Dialog open={returnOpen} onOpenChange={setReturnOpen}>
          <DialogContent className="chatbot-app return-dialog sm:max-w-md">
            <DialogHeader>
              <DialogTitle>Retorno</DialogTitle>
            </DialogHeader>
            <form
              className="return-form"
              onSubmit={(event) => {
                event.preventDefault();
                void saveReturn();
              }}
            >
              <ReturnCalendar value={returnDate} onChange={setReturnDate} />
              <div className="return-clock">
                <label>
                  Hora
                  <select aria-label="Hora" value={returnHour} onChange={(event) => setReturnHour(Number(event.target.value))}>
                    {Array.from({ length: 24 }, (_, hour) => (
                      <option key={hour} value={hour}>
                        {String(hour).padStart(2, "0")}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Minuto
                  <select aria-label="Minuto" value={returnMinute} onChange={(event) => setReturnMinute(Number(event.target.value))}>
                    {Array.from({ length: 60 }, (_, minute) => (
                      <option key={minute} value={minute}>
                        {String(minute).padStart(2, "0")}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <p className="return-when">
                {returnInstant({ date: returnDate, hour: returnHour, minute: returnMinute })
                  ? new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", weekday: "long", day: "2-digit", month: "long", hour: "2-digit", minute: "2-digit" }).format(new Date(returnInstant({ date: returnDate, hour: returnHour, minute: returnMinute })))
                  : "Escolha uma data e um horário que ainda não passaram."}
              </p>
              <label>
                Bot
                <select aria-label="Bot" value={returnFlowId} disabled={!returnFlows.length || returnSaving} onChange={(event) => setReturnFlowId(event.target.value)}>
                  <option value="">{returnFlows.length ? "Escolha o bot" : "Nenhum bot salvo"}</option>
                  {returnFlows.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
                </select>
              </label>
              {returnNote ? <p className="composer-error">{returnNote}</p> : null}
              <div className="modal-actions">
                <Button type="button" variant="outline" onClick={() => setReturnOpen(false)}>
                  Cancelar
                </Button>
                <Button type="submit" disabled={returnSaving || !returnFlowId || !returnInstant({ date: returnDate, hour: returnHour, minute: returnMinute })}>
                  {returnSaving ? "Agendando" : "Agendar retorno"}
                </Button>
              </div>
            </form>
          </DialogContent>
        </Dialog>
        <Dialog open={newOpen} onOpenChange={(open) => { if (!newSaving) setNewOpen(open); }}>
          <DialogContent className="chatbot-app sm:max-w-md">
            <DialogHeader>
              <DialogTitle>Nova conversa</DialogTitle>
            </DialogHeader>
            <form
              className="transfer-form"
              onSubmit={(event) => {
                event.preventDefault();
                void startNewConversation();
              }}
            >
              <label>
                Nome
                <input value={newName} maxLength={80} disabled={newSaving} placeholder="Nome do contato" aria-label="Nome do contato" onChange={(event) => setNewName(event.target.value)} />
              </label>
              <label>
                WhatsApp
                <input value={newPhone} inputMode="tel" disabled={newSaving} placeholder="(51) 99999-9999" aria-label="WhatsApp do contato" onChange={(event) => setNewPhone(whatsappMask(event.target.value))} />
              </label>
              {availableChannels.length > 1 ? (
                <label>
                  Canal
                  <select className="transfer-agent" aria-label="Canal de WhatsApp" value={newConnectionId} disabled={newSaving} onChange={(event) => setNewConnectionId(event.target.value)}>
                    {availableChannels.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.name || "Canal"} {clientPhoneLabel(item.phone)}
                      </option>
                    ))}
                  </select>
                </label>
              ) : null}
              <div className="new-lead-tags">
                <span>Etiquetas</span>
                {data?.catalogs.tags.length ? (
                  <div className="contact-tags">
                    {data.catalogs.tags.map((tag) => {
                      const tagId = tag.id ?? "";
                      const selected = Boolean(tagId && newTagIds.includes(tagId));
                      return (
                        <button
                          key={tagId || tag.name}
                          type="button"
                          className={`tag-chip${selected ? " selected" : ""}`}
                          aria-pressed={selected}
                          disabled={newSaving || !tagId}
                          style={selected ? { background: tag.color, color: tagInk(tag.color), borderColor: tag.color } : { color: tag.color, borderColor: tag.color }}
                          onClick={() => {
                            if (!tagId) return;
                            setNewTagIds((current) => (current.includes(tagId) ? current.filter((id) => id !== tagId) : [...current, tagId]));
                          }}
                        >
                          {tag.name}
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <p className="info-note">Nenhuma etiqueta cadastrada.</p>
                )}
              </div>
              {availableChannels.length ? null : <p className="info-note">Conecte um canal de WhatsApp antes de iniciar a conversa.</p>}
              {newError ? <p className="info-note">{newError}</p> : null}
              <div className="modal-actions">
                <Button type="button" variant="outline" disabled={newSaving} onClick={() => setNewOpen(false)}>
                  Cancelar
                </Button>
                <Button type="submit" disabled={newSaving || !availableChannels.length || !newConnectionId || newName.trim().length < 2 || !attendancePhone(newPhone)}>
                  {newSaving ? "Iniciando" : "Iniciar conversa"}
                </Button>
              </div>
            </form>
          </DialogContent>
        </Dialog>
        <Dialog open={transferOpen} onOpenChange={setTransferOpen}>
          <DialogContent className="chatbot-app sm:max-w-md">
            <DialogHeader>
              <DialogTitle>Transferir atendimento</DialogTitle>
            </DialogHeader>
            <form
              className="transfer-form"
              onSubmit={(event) => {
                event.preventDefault();
                if (conversation) void transfer(conversation.id);
              }}
            >
              <label>
                Atendente
                <select className="transfer-agent" aria-label="Atendente" value={targetId} disabled={!targets.length || transferring} onChange={(event) => setTargetId(event.target.value)}>
                  {targets.length ? null : <option value="">Nenhum atendente neste canal</option>}
                  {targets.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Nota interna
                <textarea
                  value={note}
                  maxLength={500}
                  rows={4}
                  disabled={transferring}
                  placeholder="Visível só para os atendentes"
                  aria-label="Nota interna"
                  onChange={(event) => setNote(event.target.value)}
                />
                <span className="note-count">{note.trim().length}/500</span>
              </label>
              <div className="modal-actions">
                <Button type="button" variant="outline" onClick={() => setTransferOpen(false)}>
                  Cancelar
                </Button>
                <Button type="submit" disabled={transferring || !targetId}>
                  {transferring ? "Transferindo" : "Transferir"}
                </Button>
              </div>
            </form>
          </DialogContent>
        </Dialog>
        {wideInbox ? (
          <div className="inbox-record" hidden={!showRecord}>
            <header>Ficha do contato
              <button type="button" aria-label="Fechar ficha" onClick={() => setRecordOpen(false)}><X size={16} /></button>
            </header>
            {record}
          </div>
        ) : (
          <Sheet open={showRecord} onOpenChange={setRecordOpen}>
            <SheetContent side="right" className="chatbot-app live-inbox inbox-sheet" aria-describedby={undefined}>
              <SheetTitle>Ficha do contato</SheetTitle>
              {record}
            </SheetContent>
          </Sheet>
        )}
      </div>
    </main>
  );
}
