import { createFileRoute } from "@tanstack/react-router";
import { AppShell } from "@/components/nex/AppShell";
import { FinanceAdmin } from "@/components/nex/FinanceAdmin";

function financeSearch(search: Record<string, unknown>): { cliente?: string } {
  const cliente = typeof search.cliente === "string" ? search.cliente.trim() : "";
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(cliente)) return {};
  return { cliente };
}

export const Route = createFileRoute("/_authenticated/master/financeiro")({
  validateSearch: financeSearch,
  head: () => ({
    meta: [
      { title: "Contas a Receber — NEX Ads" },
      { name: "description", content: "Acompanhe cobranças, recebimentos e inadimplência." },
      { property: "og:title", content: "Contas a Receber — NEX Ads" },
      { property: "og:description", content: "Acompanhe cobranças, recebimentos e inadimplência." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: FinancePage,
});

function FinancePage() {
  const { cliente = "" } = Route.useSearch();
  return (
    <AppShell
      live
      notes={false}
      master
      title="Contas a Receber"
      subtitle="Acompanhe cobranças, recebimentos e inadimplência."
    >
      <FinanceAdmin clientId={cliente} />
    </AppShell>
  );
}
