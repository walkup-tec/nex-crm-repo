export type ClientStatus = "active" | "overdue" | "blocked" | "contract_ended" | "disabled";

export type InvoiceStatus = "pending" | "overdue" | "paid" | "cancelled";

export type ClientInvoice = {
  competence: string;
  dueDate: string;
  totalCents: number;
  status: InvoiceStatus;
  paidAt: string | null;
};

export type BillingProvider = "asaas" | "cora" | "manual";
export type DelinquencyMode = "rate" | "amount";

export function clientDisplayName(client: { legalName: string; commercialName?: string | null }) {
  const commercial = client.commercialName?.trim() ?? "";
  return commercial || client.legalName.trim();
}

export function hasClientProduct(flags: {
  adsMeta?: boolean;
  adsGoogle?: boolean;
  productHosting?: boolean;
}) {
  return flags.adsMeta === true || flags.adsGoogle === true || flags.productHosting === true;
}

export type ClientDraft = {
  legalName: string;
  commercialName: string;
  document: string;
  responsibleName: string;
  responsibleEmail: string;
  whatsapp: string;
  sameFinancePhone: boolean;
  billingProvider: BillingProvider | "";
  adsMeta: boolean;
  adsGoogle: boolean;
  productHosting: boolean;
  monthlyFee: string;
  dueDay: string;
  startsOn: string;
  endsOn: string;
  finePercent: string;
  interestPercent: string;
  asaasSubscriptionId: string;
  promoEnabled: boolean;
  promoStartsOn: string;
  promoEndsOn: string;
  afterPromoFee: string;
  delinquencyMode: DelinquencyMode | "";
  delinquencyAmount: string;
};

export type ClientPromotion = {
  id: string;
  startsOn: string;
  endsOn: string;
  amountCents: number;
  nominalCents: number;
};

export type ListedClient = {
  id: string;
  legalName: string;
  commercialName: string;
  document: string;
  responsibleName: string;
  responsibleEmail: string;
  whatsapp: string;
  sameFinancePhone: boolean;
  status: ClientStatus;
  createdAt: string | null;
  balanceCents: number;
  balanceKnown: boolean;
  financeLabel: string;
  monthlyFeeCents: number | null;
  dueDay: number | null;
  startsOn: string | null;
  endsOn: string | null;
  finePercent: number | null;
  interestPercent: number | null;
  asaasSubscriptionId: string;
  billingProvider: BillingProvider | "";
  adsMeta: boolean;
  adsGoogle: boolean;
  productHosting: boolean;
  promoEnabled: boolean;
  promoStartsOn: string | null;
  promoEndsOn: string | null;
  afterPromoCents: number | null;
  promotions: ClientPromotion[];
  delinquencyMode: DelinquencyMode | "";
  delinquencyAmountCents: number | null;
  portfolioId: string;
  balanceUrl: string;
  adAccountIds: string[];
  metaAccounts: { id: string; name: string; selected?: boolean; balanceCents?: number; balanceKnown?: boolean }[];
  accessBlocked?: boolean;
  accessEmail: string;
  accessUserId: string | null;
  invoices: ClientInvoice[];
};

export function adsPlatformLabel(client: {
  adsMeta: boolean;
  adsGoogle: boolean;
  productHosting?: boolean;
}) {
  const parts: string[] = [];
  if (client.adsMeta && client.adsGoogle) parts.push("Meta e Google Ads");
  else if (client.adsGoogle) parts.push("Google Ads");
  else if (client.adsMeta) parts.push("Meta Ads");
  if (client.productHosting) parts.push("Hospedagem");
  return parts.length ? parts.join(" · ") : "Não informado";
}

export function isHostingOnlyClient(client: {
  adsMeta?: boolean;
  adsGoogle?: boolean;
  productHosting?: boolean;
}) {
  return client.productHosting === true && client.adsMeta !== true && client.adsGoogle !== true;
}

/** Resumo à direita do card de cliente: saldo Meta/Google ou só Hospedagem. */
export function clientListBalanceSummary(client: {
  adsMeta?: boolean;
  adsGoogle?: boolean;
  productHosting?: boolean;
  balanceKnown: boolean;
  balanceCents: number;
}) {
  if (isHostingOnlyClient(client)) {
    return { label: "Hospedagem", value: "Hospedagem", low: false };
  }
  const googleOnly = client.adsGoogle === true && client.adsMeta !== true;
  return {
    label: googleOnly ? "Saldo Google" : "Saldo Meta",
    value: client.balanceKnown
      ? moneyFromCents(client.balanceCents)
      : googleOnly
        ? "Aguardando o Google"
        : "Aguardando a Meta",
    low: false,
  };
}

export function overdueAccessCopy(client: {
  adsMeta: boolean;
  adsGoogle: boolean;
  productHosting?: boolean;
}) {
  if (!client.adsMeta && !client.adsGoogle && client.productHosting) {
    return "Continue com nossos serviços de hospedagem. Regularize sua pendência para restabelecer o acesso.";
  }
  const channel =
    client.adsMeta && client.adsGoogle
      ? "anúncios na Meta e no Google"
      : client.adsGoogle
        ? "anúncios no Google"
        : "anúncios na Meta";
  return `Continue impulsionando o crescimento do seu negócio com ${channel}. Regularize sua pendência para restabelecer o acesso aos nossos serviços.`;
}

export function overduePixCopy(input: {
  provider: "cora" | "asaas" | "manual" | "";
  nominal: boolean | null;
}) {
  const closing =
    input.provider === "cora"
      ? "A cobrança vencida sai da Cora quando este pagamento for identificado."
      : input.provider === "asaas"
        ? "A cobrança vencida sai do Asaas quando este pagamento for identificado."
        : input.provider === "manual"
          ? "Esta parcela é de cobrança manual. O Master confirma o pagamento no financeiro."
          : "A cobrança vencida sai quando este pagamento for identificado.";
  if (input.nominal == null) return closing;
  if (input.nominal) return `Pix do valor nominal desta parcela. ${closing}`;
  return `Pix desta parcela com multa e juros calculados. ${closing}`;
}

export function promoChargeCopy(nominal: string, promotional: string, afterDue: string) {
  return {
    about: `Está ativa no seu cadastro a promoção que reduz a sua mensalidade nominal de ${nominal} para mensalidade promocional de ${promotional}.`,
    keep: `Mantenham suas mensalidades em dia para não perder a promoção. Após o vencimento, o valor da cobrança será de ${afterDue}.`,
  };
}

export function adsServiceDescription(client: {
  adsMeta: boolean;
  adsGoogle: boolean;
  productHosting?: boolean;
}) {
  if (!client.adsMeta && !client.adsGoogle && client.productHosting) {
    return "Mensalidade referente ao serviço de hospedagem.";
  }
  if (client.adsMeta && client.adsGoogle) {
    return "Mensalidade referente ao serviço de anúncios na plataforma Google e Meta Ads.";
  }
  if (client.adsGoogle) {
    return "Mensalidade referente ao serviço de anúncios na plataforma Google Ads.";
  }
  if (client.adsMeta) {
    return "Mensalidade referente ao serviço de anúncios na plataforma Meta Ads.";
  }
  return "Mensalidade referente aos serviços contratados.";
}

export function isInactiveClient(status: ClientStatus) {
  return status === "disabled" || status === "blocked" || status === "contract_ended";
}

export function clientStatusLabel(status: ClientStatus) {
  switch (status) {
    case "active":
      return "Ativo";
    case "overdue":
      return "Pagamento em atraso";
    case "blocked":
      return "Bloqueado";
    case "contract_ended":
      return "Contrato encerrado";
    case "disabled":
      return "Inativo";
  }
}

export function invoiceStatusLabel(status: InvoiceStatus) {
  switch (status) {
    case "paid":
      return "Pago";
    case "pending":
      return "Em aberto";
    case "overdue":
      return "Em atraso";
    case "cancelled":
      return "Cancelada";
  }
}

export function moneyFromCents(cents: number) {
  return (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

export function dateBr(iso: string | null, empty = "—") {
  if (!iso) return empty;
  const [year, month, day] = iso.slice(0, 10).split("-");
  if (!year || !month || !day) return empty;
  return `${day}/${month}/${year}`;
}

export function percentBr(value: number) {
  return `${value.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`;
}
