import { Link, useLocation, useNavigate, useRouteContext } from "@tanstack/react-router";
import { BarChart3, Bot, Briefcase, BriefcaseBusiness, CalendarDays, ChevronDown, CircleAlert, CircleDollarSign, Columns3, CreditCard, FileImage, Gauge, LayoutDashboard, LogOut, Menu, MessageSquare, PanelLeftClose, PanelLeftOpen, RefreshCw, Settings, ShieldCheck, Smartphone, Sparkles, Users, UsersRound, WalletCards, Workflow } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Sheet, SheetContent, SheetTrigger } from "@/components/ui/sheet";
import { Brand } from "./Brand";
import { ThemeToggle } from "./ThemeToggle";
import { supabase } from "@/integrations/supabase/client";
import { LowBalanceBell } from "./LowBalanceAlert";
import { WhatsAppChannelStatus } from "./WhatsAppChannelStatus";
import { useLowBalance } from "./use-low-balance";
import { MetaProblemsContext, useMetaConnectionProblems } from "./use-meta-connection-problems";
import { OverdueAccess } from "./OverdueAccess";
import { RequestMeetingButton } from "./RequestMeetingButton";
import { clientUserCanSee, noClientPermissions } from "@/lib/client-permissions";
import { allChatbotMenus, type ChatbotMenuMap } from "@/lib/chatbot-menus";
import { careerAccessFn } from "@/lib/career.functions";
import { clientNavPaths } from "@/lib/master-role";
import type { UserPermissions } from "@/lib/user-access";
import { cn } from "@/lib/utils";

const navOpenKey = "nex-nav-open";

function readNavOpen() {
  if (typeof window === "undefined") return true;
  try {
    const value = window.localStorage.getItem(navOpenKey);
    if (value === "0") return false;
    if (value === "1") return true;
  } catch {
    /* ignore */
  }
  return true;
}

function MetaMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <path
        fill="currentColor"
        d="M7.05 8.05c1.28 0 2.38.72 3.48 2.12.62.8 1.08 1.78 1.47 2.38.39-.6.85-1.58 1.47-2.38 1.1-1.4 2.2-2.12 3.48-2.12 2.16 0 3.7 1.72 3.7 4.45 0 2.68-1.62 5.05-3.82 5.05-1.28 0-2.34-.82-3.52-2.36L12 13.55l-1.31 1.64c-1.18 1.54-2.24 2.36-3.52 2.36-2.2 0-3.82-2.37-3.82-5.05 0-2.73 1.54-4.45 3.7-4.45Zm.05 1.62c-1.08 0-2.02.92-2.02 2.83 0 1.74.84 3.43 2.18 3.43.68 0 1.4-.58 2.36-1.86l.86-1.22-1.02-1.42c-.78-1.02-1.52-1.76-2.36-1.76Zm9.8 0c-.84 0-1.58.74-2.36 1.76l-1.02 1.42.86 1.22c.96 1.28 1.68 1.86 2.36 1.86 1.34 0 2.18-1.69 2.18-3.43 0-1.91-.94-2.83-2.02-2.83Z"
      />
    </svg>
  );
}

const clientNav = [
  ["/dashboard", "Anúncios", Gauge],
  ["/campanhas", "Campanhas", BarChart3],
  ["/creditos-meta", "Créditos Meta", WalletCards],
  ["/criativos", "Criativos", FileImage],
  ["/financeiro", "Financeiro", CreditCard],
  ["/usuarios", "Usuários", Users],
  ["/minha-conta", "Minha conta", Settings],
  ["/chatbot", "Caixa de Entrada", MessageSquare],
  ["/chatbot/visao-geral", "Chatbot", Bot],
  ["/chatbot/kanban", "Kanban", Columns3],
  ["/chatbot/clientes", "Clientes", Users],
  ["/chatbot/agendamentos", "Agendamentos", CalendarDays],
  ["/chatbot/automacoes", "Criação Bots", Workflow],
  ["/chatbot/equipes", "Time", UsersRound],
  ["/chatbot/whatsapps", "Conexão", Smartphone],
  ["/chatbot/configuracoes", "Configurações", Settings],
] as const;

const clientSections = [
  {
    label: "Dashboards",
    icon: LayoutDashboard,
    paths: ["/dashboard", "/chatbot/visao-geral"],
  },
  {
    label: "META Ads",
    icon: MetaMark,
    paths: ["/campanhas", "/creditos-meta", "/criativos"],
  },
  {
    label: "Chatbot",
    icon: Bot,
    paths: ["/chatbot", "/chatbot/kanban", "/chatbot/clientes", "/chatbot/agendamentos", "/chatbot/automacoes", "/chatbot/equipes", "/chatbot/whatsapps", "/chatbot/configuracoes"],
  },
  {
    label: "Configurações",
    icon: Settings,
    paths: ["/financeiro", "/usuarios", "/minha-conta"],
  },
] as const;
const masterNav = [["/master", "Dashboard", Gauge], ["/master/clientes", "Clientes", BriefcaseBusiness], ["/usuarios", "Usuários", Users], ["/master/campanhas", "Campanhas", BarChart3], ["/master/analytic-meta-ia", "META IA Analytics", Sparkles], ["/master/candidatura", "Candidatura", Briefcase], ["/master/creditos-meta", "Créditos Meta", WalletCards], ["/master/financeiro", "Financeiro", CircleDollarSign], ["/master/criativos", "Criativos", FileImage], ["/master/configuracoes", "Configurações", Settings]] as const;
const careerNavPath = "/master/candidatura";
function useSignedInName() {
  const [name, setName] = useState("");
  useEffect(() => {
    let active = true;
    void (async () => {
      const { data } = await supabase.auth.getUser();
      const id = data.user?.id;
      if (!id) return;
      const { data: profile } = await supabase
        .from("profiles")
        .select("full_name")
        .eq("id", id)
        .maybeSingle();
      const fullName = profile?.full_name?.trim() ?? "";
      if (active && fullName) setName(fullName);
    })();
    return () => {
      active = false;
    };
  }, []);
  return name;
}

const clientsEntry = ["/master/clientes", "Clientes", BriefcaseBusiness] as const;
function clientItems(showClients: boolean) {
  const order = clientNavPaths(
    clientNav.map(([to]) => to),
    showClients,
  );
  const entries = new Map<string, (typeof clientNav)[number] | typeof clientsEntry>(
    clientNav.map((item) => [item[0], item]),
  );
  entries.set(clientsEntry[0], clientsEntry);
  return order.flatMap((to) => {
    const item = entries.get(to);
    return item ? [item] : [];
  });
}
function Nav({
  master,
  close,
  demoPath,
  onDemoNavigate,
  lowBalance = false,
  showClients = false,
  restricted = null,
  menus = null,
  calendarMenu = false,
  metaProblem = false,
  showCareer = false,
}: {
  master: boolean;
  close?: () => void;
  demoPath?: string | undefined;
  onDemoNavigate?: ((to: string) => void) | undefined;
  lowBalance?: boolean;
  showClients?: boolean;
  restricted?: UserPermissions | null;
  menus?: ChatbotMenuMap | null;
  calendarMenu?: boolean;
  metaProblem?: boolean;
  showCareer?: boolean;
}) {
  const loc = useLocation().pathname;
  const path = demoPath ?? loc;
  const allowed = (to: string) => {
    if (to === "/chatbot/agendamentos" && !calendarMenu) return false;
    return !restricted || clientUserCanSee(to, restricted, menus ?? allChatbotMenus(false));
  };
  const entries = master ? masterNav : clientItems(showClients);
  const masterEntries = masterNav.filter(([to]) => to !== careerNavPath || showCareer);
  const link = (to: string, label: string, Icon: (typeof entries)[number][2], nested = false) => (
    <Link
      key={to}
      to={onDemoNavigate ? "/demo" : to}
      onClick={(event) => {
        if (onDemoNavigate) {
          event.preventDefault();
          onDemoNavigate(to);
        }
        close?.();
      }}
      className={`flex items-center gap-3 rounded-lg text-sm font-medium whitespace-normal text-left leading-snug transition ${nested ? "h-auto min-h-11 py-2 pr-3 pl-9" : "h-auto min-h-11 px-3 py-2"} ${path === to ? "bg-sidebar-accent text-sidebar-primary" : "text-sidebar-foreground/65 hover:bg-sidebar-accent/60 hover:text-sidebar-foreground"}`}
    >
      <Icon className="size-[18px]" />
      {label}
      {to === "/usuarios" && metaProblem ? (
        <span className="relative ml-auto inline-flex size-4 shrink-0 items-center justify-center text-warning" aria-label="Conexão da Meta com problema">
          <span className="absolute inset-0 rounded-full animate-warning-wave" />
          <CircleAlert className="relative size-3.5" />
        </span>
      ) : null}
      {to === "/creditos-meta" && lowBalance ? (
        <span className="relative ml-auto inline-flex size-4 shrink-0 items-center justify-center text-destructive" aria-label="Saldo baixo">
          <span className="absolute inset-0 rounded-full animate-balance-wave" />
          <CircleAlert className="relative size-3.5" />
        </span>
      ) : null}
    </Link>
  );
  if (master) {
    return (
      <nav className="space-y-1">{masterEntries.map(([to, label, Icon]) => link(to, label, Icon))}</nav>
    );
  }
  const items = clientItems(showClients);
  const clients = items.find((item) => item[0] === "/master/clientes");
  const [dashboards, ...sections] = clientSections;
  const sectionBlock = (section: (typeof clientSections)[number]) => {
    const paths = section.paths.filter((to) => allowed(to));
    if (!paths.length) return null;
    const SectionIcon = section.icon;
    return (
      <Collapsible key={section.label} defaultOpen>
        <div
          role="group"
          aria-label={section.label}
          className="mt-4 rounded-xl border border-sidebar-foreground/15 bg-sidebar-foreground/[0.04] px-1 py-2"
        >
          <CollapsibleTrigger className="group flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[11px] font-bold uppercase tracking-[.12em] text-sidebar-foreground hover:bg-sidebar-accent/60 data-[state=open]:mb-1">
            <SectionIcon className={section.icon === MetaMark ? "size-[1.3rem]" : "size-4"} />
            <span className="flex-1">{section.label}</span>
            <ChevronDown className="size-3.5 shrink-0 transition-transform group-data-[state=closed]:-rotate-90" />
          </CollapsibleTrigger>
          <CollapsibleContent>
            {paths.map((to) => {
              const item = clientNav.find((entry) => entry[0] === to);
              return item ? link(item[0], item[1], item[2], true) : null;
            })}
          </CollapsibleContent>
        </div>
      </Collapsible>
    );
  };
  return (
    <nav className="mt-8 min-h-0 flex-1 space-y-1 overflow-y-auto" aria-label="Menu principal">
      {sectionBlock(dashboards)}
      {clients ? link(clients[0], clients[1], clients[2]) : null}
      {sections.map((section) => sectionBlock(section))}
    </nav>
  );
}
export function AppShell({
  children,
  title,
  subtitle,
  master = false,
  demoPath,
  onDemoNavigate,
  live = false,
  notes = true,
}: {
  children: React.ReactNode;
  title: string;
  subtitle: string;
  master?: boolean;
  demoPath?: string | undefined;
  onDemoNavigate?: ((to: string) => void) | undefined;
  live?: boolean;
  notes?: boolean;
}) {
  const navigate = useNavigate();
  const [syncing, setSyncing] = useState(false);
  const [navOpen, setNavOpen] = useState(true);
  const sync = () => {
    setSyncing(true);
    setTimeout(() => setSyncing(false), 1200);
  };
  const signOut = async () => {
    await supabase.auth.signOut();
    navigate({ to: "/auth" });
  };
  const userName = useSignedInName();
  const session = useRouteContext({ strict: false }) as
    | {
        master?: boolean;
        role?: string;
        permissions?: UserPermissions | null;
        chatbotMenus?: ChatbotMenuMap | null;
        calendarMenu?: boolean;
        requestMeeting?: boolean;
      }
    | undefined;
  const showClients = !master && !onDemoNavigate && session?.master === true;
  const restricted = !master && !onDemoNavigate && session?.role === "client_user" ? session.permissions ?? noClientPermissions : null;
  const menus = restricted ? session?.chatbotMenus ?? allChatbotMenus(false) : null;
  const calendarMenu = !master && !onDemoNavigate && session?.calendarMenu === true;
  const requestMeeting = !master && !onDemoNavigate && session?.requestMeeting === true;
  const balanceAlert = useLowBalance(live && !master && !onDemoNavigate && (!restricted || restricted.balance || restricted.credit));
  const lowBalance = balanceAlert.low;
  const liveProblems = useMetaConnectionProblems(master && !onDemoNavigate);
  const connectionProblems = liveProblems ?? [];
  const metaProblem = connectionProblems.length > 0;
  const [showCareer, setShowCareer] = useState(false);

  useEffect(() => {
    setNavOpen(readNavOpen());
  }, []);

  useEffect(() => {
    if (!master || onDemoNavigate) {
      setShowCareer(false);
      return;
    }
    let active = true;
    void careerAccessFn().then((result) => {
      if (active) setShowCareer(Boolean(result.ok && result.data.allowed));
    });
    return () => {
      active = false;
    };
  }, [master, onDemoNavigate]);

  function toggleNav() {
    setNavOpen((open) => {
      const next = !open;
      try {
        window.localStorage.setItem(navOpenKey, next ? "1" : "0");
      } catch {
        /* ignore */
      }
      return next;
    });
  }

  const navProps = {
    master,
    demoPath,
    onDemoNavigate,
    lowBalance,
    showClients,
    restricted,
    menus,
    calendarMenu,
    metaProblem,
    showCareer,
  };

  const shell = (
    <div className="min-h-screen bg-background text-foreground">
      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-30 w-64 overflow-hidden border-r bg-sidebar p-5 transition-[padding] duration-200",
          navOpen ? "hidden lg:flex lg:flex-col" : "hidden",
        )}
      >
        <div className="min-w-0">
          <Brand />
        </div>
        {master ? (
          <div className="mt-8 mb-3 flex items-center gap-2 px-3 text-[10px] font-bold uppercase tracking-[.15em] text-muted-foreground">
            <ShieldCheck className="size-3" />
            Ambiente Master
          </div>
        ) : null}
        <Nav {...navProps} />
      </aside>

      <div className={cn("transition-[padding] duration-200 ease-out", navOpen ? "lg:pl-64" : "lg:pl-0")}>
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b bg-background/90 px-4 backdrop-blur-md sm:px-6">
          <div className="flex items-center gap-3">
            <Sheet>
              <SheetTrigger asChild>
                <Button variant="ghost" size="icon" className="lg:hidden" aria-label="Abrir menu">
                  <Menu />
                </Button>
              </SheetTrigger>
              <SheetContent side="left" className="w-72">
                <Brand />
                <div className="mt-8 max-h-[calc(100dvh-8rem)] overflow-y-auto">
                  <Nav {...navProps} />
                </div>
              </SheetContent>
            </Sheet>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="hidden lg:inline-flex"
              aria-label={navOpen ? "Esconder menu" : "Mostrar menu"}
              title={navOpen ? "Esconder menu" : "Mostrar menu"}
              onClick={toggleNav}
            >
              {navOpen ? <PanelLeftClose className="size-4" /> : <PanelLeftOpen className="size-4" />}
            </Button>
            <div className="lg:hidden">
              <Brand compact />
            </div>
            {!live && (
              <div className="hidden sm:block">
                <p className="text-sm font-semibold">Vértice Crédito</p>
                <p className="text-xs text-muted-foreground">Conta Meta principal</p>
              </div>
            )}
          </div>
          <div className="flex items-center gap-1">
            {requestMeeting ? <RequestMeetingButton /> : null}
            <WhatsAppChannelStatus enabled={live && !master && !onDemoNavigate && (!menus || Object.values(menus).some(Boolean))} />
            <LowBalanceBell
              low={lowBalance}
              missingTopup={balanceAlert.missingTopup}
              balanceLow={balanceAlert.balanceLow}
              paymentError={balanceAlert.paymentError}
              supervisor={live && !master && !onDemoNavigate && !restricted}
              connectionProblems={connectionProblems}
            />
            <ThemeToggle />
            <div className="mx-2 hidden h-6 w-px bg-border sm:block" />
            {userName ? (
              <p className="hidden max-w-48 truncate px-2 text-sm font-medium sm:block" title={`Olá ${userName}!`}>
                Olá {userName}!
              </p>
            ) : null}
            <Button variant="ghost" onClick={signOut} className="hidden sm:flex">
              <LogOut />
              Sair
            </Button>
            {!live && <div className="grid size-9 place-items-center rounded-full bg-secondary text-xs font-bold">MC</div>}
          </div>
        </header>
        <main className="px-4 py-6 sm:px-6 lg:px-8">
          <div className="mb-6 flex flex-col justify-between gap-4 md:flex-row md:items-end">
            <div>
              {notes ? (
                <div className="mb-2 flex items-center gap-2">
                  {!live && <span className="rounded-md bg-accent px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-accent-foreground">Demonstração</span>}
                  {master && <span className="text-xs text-muted-foreground">Acesso global protegido</span>}
                </div>
              ) : null}
              <h1 className="font-display text-2xl font-bold sm:text-3xl">{title}</h1>
              <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p>
            </div>
            {title === "Dashboard Anúncios" && !live && (
              <div className="flex items-center gap-2">
                <Button variant="outline" className="flex-1 sm:flex-none">
                  Últimos 30 dias
                  <ChevronDown />
                </Button>
                <Button onClick={sync} disabled={syncing} className="flex-1 sm:flex-none">
                  <RefreshCw className={syncing ? "animate-spin" : ""} />
                  {syncing ? "Sincronizando" : "Atualizar dados"}
                </Button>
              </div>
            )}
          </div>
          <MetaProblemsContext.Provider value={liveProblems}>{children}</MetaProblemsContext.Provider>
        </main>
      </div>
    </div>
  );

  if (master || onDemoNavigate) return shell;
  return <OverdueAccess>{shell}</OverdueAccess>;
}
