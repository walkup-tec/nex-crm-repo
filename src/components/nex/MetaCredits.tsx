import { Check, CreditCard, ExternalLink, RefreshCw } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import stepAccount from "@/assets/meta-saldo-etapa-1.webp";
import stepPayment from "@/assets/meta-saldo-etapa-2.webp";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { normalizeBalanceLink } from "@/lib/balance-link";
import { isLowMetaBalance } from "@/lib/low-balance";
import { applyMask } from "@/lib/masks";
import {
  currentCreditSnapshotFn,
  getMetaCreditFn,
  registerMetaCreditTopupFn,
} from "@/lib/meta-credit.functions";
import { centsFromMoneyInput, type MetaCreditView } from "@/lib/meta-credit";
import { metaCreditChangedEvent } from "@/components/nex/use-low-balance";

const guide = [
  {
    step: "1",
    title: "Acesse a conta de anúncios",
    text: "Na página da sua conta de anúncios, clique em “Adicionar fundos” para iniciar a recarga do saldo.",
    image: stepAccount,
    width: 1541,
    height: 1020,
    alt: "Conta de anúncios da Meta, com a seta indicando o botão Adicionar fundos.",
  },
  {
    step: "2",
    title: "Escolha o valor e a forma de pagamento",
    text: "Defina o valor que deseja adicionar, selecione a forma de pagamento e clique em “Avançar” para concluir.",
    image: stepPayment,
    width: 1012,
    height: 1555,
    alt: "Tela Adicionar fundos da Meta, com o valor, o Pix e o botão Avançar.",
  },
] as const;

function money(cents: number | null, currency: string) {
  if (cents == null || !Number.isFinite(cents)) return "—";
  try {
    return new Intl.NumberFormat("pt-BR", { style: "currency", currency }).format(cents / 100);
  } catch {
    return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(
      cents / 100,
    );
  }
}

const readSteps = ["NEX Ads", "Conta Meta"] as const;

function MetaAccountReading({ connected = false }: { connected?: boolean }) {
  return (
    <div
      className="mt-4 rounded-lg border bg-background px-3 py-3 sm:px-4"
      role="status"
      aria-live="polite"
    >
      <div className="flex items-center" aria-hidden>
        {readSteps.map((label, index) => (
          <div
            key={label}
            className={index === 0 ? "flex items-center" : "flex min-w-0 flex-1 items-center"}
          >
            {index > 0 && (
              <span className="relative mx-1 h-0.5 min-w-1 flex-1 overflow-hidden rounded-full bg-muted sm:mx-2 sm:min-w-3">
                <span
                  className={
                    connected
                      ? "absolute inset-0 rounded-full bg-nex-gradient"
                      : "absolute inset-y-0 left-0 w-2/5 rounded-full bg-nex-gradient animate-meta-link"
                  }
                  style={connected ? undefined : { animationDelay: `${index * 0.55}s` }}
                />
              </span>
            )}
            <span
              className={
                connected
                  ? "inline-flex shrink-0 items-center gap-1 rounded-full border border-primary/60 bg-primary/15 px-1.5 py-1 text-[11px] font-medium text-foreground sm:px-2.5 sm:text-xs"
                  : "shrink-0 rounded-full border border-border px-2 py-1 text-[11px] font-medium text-muted-foreground animate-meta-node sm:px-2.5 sm:text-xs"
              }
              style={connected ? undefined : { animationDelay: `${index * 0.55}s` }}
            >
              {connected ? <Check className="size-3 text-primary sm:size-3.5" /> : null}
              {label}
            </span>
          </div>
        ))}
      </div>
      <p className="mt-3 text-sm text-muted-foreground">
        {connected ? "Conta de anúncio pronta para recarga." : "Carregando a conta de anúncio..."}
      </p>
    </div>
  );
}

function PixMark() {
  return (
    <svg viewBox="0 0 24 24" className="size-5 shrink-0" aria-hidden="true">
      <path
        fill="currentColor"
        d="M4 7.25A2.25 2.25 0 0 1 6.25 5h11.5A2.25 2.25 0 0 1 20 7.25V9H4V7.25ZM4 10.5h16v6.25A2.25 2.25 0 0 1 17.75 19h-11.5A2.25 2.25 0 0 1 4 16.75V10.5Zm11.25 2.15c0-.48.4-.86.9-.86h1.2c.5 0 .9.38.9.86s-.4.86-.9.86h-1.2c-.5 0-.9-.38-.9-.86Z"
      />
    </svg>
  );
}

export function MetaCredits() {
  const [view, setView] = useState<MetaCreditView | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [showReads, setShowReads] = useState(false);
  const [amountText, setAmountText] = useState("");
  const [waitingPayment, setWaitingPayment] = useState(false);
  const [showPaymentDone, setShowPaymentDone] = useState(false);
  const [savingTopup, setSavingTopup] = useState(false);
  const [topupNote, setTopupNote] = useState("");
  const paymentTimerRef = useRef<number | null>(null);

  const amountCents = centsFromMoneyInput(amountText);

  const load = useCallback(async (quiet = false) => {
    if (!quiet) setLoading(true);
    setError("");
    try {
      const result = await getMetaCreditFn();
      if (!result.ok) {
        setError(result.message);
        return;
      }
      setView(result.data);
    } catch {
      setError("Não foi possível carregar o saldo. Tente de novo.");
    } finally {
      if (!quiet) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    return () => {
      if (paymentTimerRef.current) window.clearTimeout(paymentTimerRef.current);
    };
  }, []);

  useEffect(() => {
    const accountId = view?.accountId;
    if (!accountId || savingTopup || !/^(act_)?\d+$/.test(accountId)) return;
    let active = true;
    let running = false;
    const refresh = async () => {
      if (running || document.hidden) return;
      running = true;
      try {
        const result = await currentCreditSnapshotFn();
        if (!active || !result.ok || !result.data) return;
        const next = result.data;
        if (next.accountId !== accountId) return;
        if (next.balanceCents === view.balanceCents && next.creditTopupAt === view.creditTopupAt) return;
        setView((prev) => prev?.accountId === accountId
          ? { ...prev, ...next, balanceKind: next.balanceCents == null ? "unknown" : "prepaid" }
          : prev);
        window.dispatchEvent(new Event(metaCreditChangedEvent));
      } catch {
        // A próxima consulta recupera mudanças perdidas durante desconexões.
      } finally {
        running = false;
      }
    };
    const channel = supabase.channel("credit-" + accountId)
      .on("postgres_changes", {
        event: "UPDATE", schema: "public", table: "meta_accounts",
        filter: "external_account_id=eq." + accountId,
      }, () => void refresh())
      .subscribe();
    const timer = window.setInterval(refresh, 5000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      active = false;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
      void supabase.removeChannel(channel);
    };
  }, [view?.accountId, view?.balanceCents, view?.creditTopupAt, savingTopup]);

  const clearPaymentWait = () => {
    if (paymentTimerRef.current) window.clearTimeout(paymentTimerRef.current);
    paymentTimerRef.current = null;
    setWaitingPayment(false);
  };

  const startPaymentWait = () => {
    clearPaymentWait();
    setShowPaymentDone(false);
    setTopupNote("");
    setWaitingPayment(true);
    paymentTimerRef.current = window.setTimeout(() => {
      setWaitingPayment(false);
      setShowPaymentDone(true);
      paymentTimerRef.current = null;
    }, 15000);
  };

  const href = normalizeBalanceLink(view?.balanceUrl ?? "");
  const lowBalance =
    isLowMetaBalance(view?.balanceCents) ||
    view?.paymentError === true ||
    (view != null && view.creditTopupCents == null);
  const canOpen = Boolean(
    view?.canAdd && view.accountId && href && amountCents != null && !waitingPayment && !showPaymentDone,
  );

  const openAddBalance = () => {
    if (!href || amountCents == null) return;
    window.open(href, "_blank", "noopener,noreferrer");
    startPaymentWait();
  };

  const finishPayment = () => {
    if (amountCents == null) {
      setTopupNote("Informe o valor da recarga antes de finalizar.");
      return;
    }
    setSavingTopup(true);
    setTopupNote("");
    void (async () => {
      try {
        const result = await registerMetaCreditTopupFn({ data: { cents: amountCents } });
        if (!result.ok) {
          setTopupNote(result.message);
          return;
        }
        setView((current) =>
          current
            ? {
                ...current,
                balanceCents: result.data.balanceCents,
                balanceKind: "prepaid",
                creditTopupAt: result.data.creditTopupAt,
                creditTopupCents: result.data.creditTopupCents,
                paymentError: result.data.paymentError === true,
              }
            : current,
        );
        window.dispatchEvent(
          new CustomEvent(metaCreditChangedEvent, {
            detail: {
              low: result.data.low === true,
              missingTopup: result.data.missingTopup === true,
              balanceLow: result.data.balanceLow === true,
              paymentError: result.data.paymentError === true,
            },
          }),
        );
        setShowPaymentDone(false);
        clearPaymentWait();
        await load(true);
        setTopupNote("Pagamento registrado.");
      } catch (error) {
        const detail = error instanceof Error ? error.message.trim() : "";
        setTopupNote(
          detail && detail.length < 220 && !/html|<!doctype/i.test(detail)
            ? detail
            : "Não foi possível registrar o pagamento. Tente de novo.",
        );
      } finally {
        setSavingTopup(false);
      }
    })();
  };

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
      <section className="order-1 rounded-lg border bg-card p-5 lg:col-start-1 lg:row-start-1">
        <h2 className="font-display text-lg font-semibold">Adicionar saldo</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Informe o valor, abra o link de pagamento da Meta e, depois do pagamento, confirme em
          Pagamento Finalizado.
        </p>
        <div className="mt-5 max-w-xs">
          <label className="text-sm font-medium" htmlFor="meta-credit-amount">
            Informe o valor
          </label>
          <Input
            id="meta-credit-amount"
            className="mt-2"
            inputMode="numeric"
            placeholder="R$ 0,00"
            value={amountText}
            disabled={!view?.canAdd || loading || savingTopup || waitingPayment}
            onChange={(event) => setAmountText(applyMask("money", event.target.value))}
          />
        </div>
        <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
          {canOpen && (
            <Button
              type="button"
              variant={lowBalance ? "destructive" : "default"}
              onClick={openAddBalance}
              disabled={savingTopup}
              className={lowBalance ? "animate-balance-wave" : ""}
            >
              <ExternalLink />
              Adicionar saldo
            </Button>
          )}
          {waitingPayment && (
            <p className="self-center text-sm text-muted-foreground">
              Aguarde 15 segundos para confirmar o pagamento...
            </p>
          )}
          {showPaymentDone && amountCents != null && (
            <Button
              type="button"
              onClick={finishPayment}
              disabled={!view?.canAdd || savingTopup}
            >
              {savingTopup ? "Registrando..." : "Pagamento Finalizado"}
            </Button>
          )}
        </div>
        {topupNote && (
          <p
            className={
              topupNote === "Pagamento registrado."
                ? "mt-4 text-sm text-muted-foreground"
                : "mt-4 text-sm text-destructive"
            }
          >
            {topupNote}
          </p>
        )}
        {view && !view.canAdd && (
          <p className="mt-4 text-sm text-muted-foreground">
            Seu acesso pode consultar o saldo, mas não pode adicionar saldo.
          </p>
        )}
        {!loading && view?.accountId && view.canAdd && !href && (
          <p className="mt-4 text-sm text-muted-foreground">
            O link de saldo desta conta de anúncio ainda não foi informado no cadastro.
          </p>
        )}
        {!loading && view && !view.accountId && (
          <p className="mt-4 text-sm text-muted-foreground">
            Nenhuma conta de anúncio está integrada a este acesso.
          </p>
        )}
        {error && <p className="mt-4 text-sm text-destructive">{error}</p>}
        {loading && <MetaAccountReading />}
        {!loading && !error && view?.accountId && <MetaAccountReading connected />}
      </section>

      <section className="order-3 rounded-lg border bg-card p-5 lg:order-none lg:col-start-2 lg:row-start-1">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-display text-lg font-semibold">Saldo Meta</h2>
          <Button
            type="button"
            variant="outline"
            size="icon"
            aria-label="Atualizar saldo"
            onClick={() => void load()}
            disabled={loading}
          >
            <RefreshCw className={loading ? "animate-spin" : ""} />
          </Button>
        </div>
        <div
          className={
            lowBalance
              ? "mt-4 rounded-lg bg-destructive p-5 text-destructive-foreground"
              : "mt-4 rounded-lg bg-brand-gradient p-5 text-primary-foreground"
          }
        >
          <p className="flex items-center gap-2 text-sm font-medium">
            <PixMark />
            Saldo disponível
          </p>
          <strong className="mt-2 block font-display text-3xl">
            {money(view?.balanceCents ?? null, view?.currency || "BRL")}
          </strong>
          <p className="mt-2 text-xs opacity-80">
            {view?.creditTopupCents != null
              ? "Recarga registrada menos o gasto das campanhas ativas."
              : "Sem recarga registrada."}
          </p>
          <p className="mt-4 flex items-center gap-2 text-sm opacity-80">
            <CreditCard className="size-4" />
            Saldo a cobrar
          </p>
          <strong className="mt-1 block font-display text-2xl">
            {money(view?.chargeCents ?? null, view?.currency || "BRL")}
          </strong>
          <p className="mt-4 truncate text-xs opacity-80">
            {view?.accountName
              ? `${view.accountName}${view.accountId ? ` · ${view.accountId}` : ""}`
              : "Nenhuma conta de anúncio integrada"}
          </p>
        </div>
        {view?.canDebug ? (
          <div className="mt-4">
            <Button type="button" variant="outline" onClick={() => setShowReads((open) => !open)}>
              {showReads ? "Ocultar resposta da Meta" : "Ver resposta da Meta"}
            </Button>
            {showReads ? (
              <div className="mt-4 space-y-3">
                {(view.fieldReads ?? []).map((read) => (
                  <article key={read.name} className="rounded-lg border bg-background p-3">
                    <p className="text-sm font-medium">{read.name}</p>
                    <pre className="mt-2 overflow-x-auto whitespace-pre-wrap break-all text-xs">
                      {read.text}
                    </pre>
                  </article>
                ))}
              </div>
            ) : null}
          </div>
        ) : null}
      </section>

      <section className="order-2 rounded-lg border bg-card p-5 lg:order-none lg:col-span-2 lg:row-start-2">
        <p className="text-xs font-semibold uppercase tracking-[.16em] text-primary">
          Na página da Meta
        </p>
        <h2 className="mt-2 font-display text-lg font-semibold">O que fazer no link de pagamento</h2>
        <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
          Depois de abrir Adicionar saldo, na conta de anúncios da Meta siga estes dois passos. Ao
          concluir o pagamento, volte e clique em Pagamento Finalizado.
        </p>
        <ol className="mt-5 grid grid-cols-1 items-start gap-4 md:grid-cols-12">
          {guide.map((item) => (
            <li
              key={item.step}
              className={
                item.step === "2"
                  ? "w-1/2 max-w-full overflow-hidden rounded-lg border bg-background md:col-span-3 md:w-auto"
                  : "w-full overflow-hidden rounded-lg border bg-background md:col-span-9"
              }
            >
              <div className="flex gap-3 p-4">
                <span
                  className={
                    item.step === "1"
                      ? "grid size-8 shrink-0 place-items-center rounded-full bg-cyan font-display text-sm font-bold text-navy"
                      : "grid size-8 shrink-0 place-items-center rounded-full bg-primary font-display text-sm font-bold text-primary-foreground"
                  }
                >
                  {item.step}
                </span>
                <div className="min-w-0">
                  <p className="font-display text-sm font-semibold">{item.title}</p>
                  <p className="mt-1 text-sm leading-6 text-muted-foreground">{item.text}</p>
                </div>
              </div>
              <img
                src={item.image}
                width={item.width}
                height={item.height}
                alt={item.alt}
                className="h-auto w-full border-t"
              />
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
