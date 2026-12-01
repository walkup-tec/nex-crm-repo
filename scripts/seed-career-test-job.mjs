/**
 * Cria 1 empresa + 1 vaga fictícias no Career (produção) para teste de candidatura.
 * Uso:
 *   $env:CHATGPT_INTEGRATION_SECRET="..."; node scripts/seed-career-test-job.mjs
 * Não imprime o segredo.
 */
import { randomUUID } from "node:crypto";

const secret = (process.env.CHATGPT_INTEGRATION_SECRET || "").trim();
const base = (process.env.APP_URL || "https://app.nexmeta.com.br").replace(/\/$/, "");
if (!secret) {
  console.error("missing_CHATGPT_INTEGRATION_SECRET");
  process.exit(1);
}

const headers = {
  Authorization: `Bearer ${secret}`,
  "Content-Type": "application/json",
  Accept: "application/json",
};

async function api(method, path, body) {
  const res = await fetch(`${base}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    json = { raw: text.slice(0, 400) };
  }
  if (!res.ok) {
    console.error("api_error", method, path, res.status, JSON.stringify(json));
    process.exit(1);
  }
  return json;
}

const stamp = new Date().toISOString().slice(0, 10);
const companyName = "Atlas Growth Lab (TESTE)";
const jobTitle = "Gerente de Performance Media / Head de Growth (TESTE)";
const jobUrl = `https://example.com/vagas/atlas-growth-lab-head-growth-teste-${stamp}`;

const health = await api("GET", "/api/integrations/chatgpt/career/health");
console.log(
  "health",
  JSON.stringify({
    deployMarker: health?.deployMarker ?? health?.marker ?? null,
    companies: health?.companies,
    jobs: health?.jobs,
  }),
);

const companyRes = await api("POST", "/api/integrations/chatgpt/career/companies/discover", {
  idempotency_key: `test-company-atlas-${stamp}`,
  companies: [
    {
      name: companyName,
      website: "https://atlasgrowthlab.example",
      linkedinUrl: "https://www.linkedin.com/company/atlas-growth-lab-teste",
      segment: "Marketing digital / Performance",
      category: "agency",
      city: "São Paulo",
      state: "SP",
      corporateEmail: "contato@atlasgrowthlab.example",
      hrEmail: "mozart.pmo@gmail.com",
      businessWhatsapp: "+5511999990000",
      recruiterNames: "Ana Recrutadora (TESTE)",
      source: "manual_test_seed",
      prospectStatus: "qualified",
    },
  ],
});
console.log("company_upsert", JSON.stringify(companyRes));

const companies = await api(
  "GET",
  `/api/integrations/chatgpt/career/companies?q=${encodeURIComponent("Atlas Growth Lab")}&limit=5`,
);
const companyList = companies?.items || [];
const company =
  companyList.find((c) => String(c.name || "").includes("Atlas Growth Lab")) || companyList[0];
console.log(
  "company",
  JSON.stringify({ id: company?.id, name: company?.name, hr_email: company?.hr_email }),
);

const jobRes = await api("POST", "/api/integrations/chatgpt/career/jobs/search", {
  idempotency_key: `test-job-atlas-${stamp}-${randomUUID().slice(0, 8)}`,
  jobs: [
    {
      companyId: company?.id,
      companyName,
      title: jobTitle,
      description:
        "Vaga FICTÍCIA para teste do fluxo de candidatura NEX.\n\n" +
        "Buscamos profissional sênior em mídia paga (Meta Ads, Google Ads), " +
        "gestão de funil, CRM e operação com times comerciais. " +
        "Experiência com PMO, processos e indicadores é diferencial.",
      url: jobUrl,
      platform: "linkedin",
      location: "São Paulo, SP (híbrido)",
      workMode: "hybrid",
      contractType: "clt",
      salaryRange: "R$ 18.000 – R$ 25.000",
      requirements:
        "Meta Ads, Google Ads, analytics, liderança de time, CRM, funil de vendas, comunicação executiva.",
      publishedAt: stamp,
      applicationChannel: "direct_contact",
      compatibilityScore: 88,
      compatibilityNotes:
        "Perfil alinhado a performance, operação de mídia e gestão — adequado para teste de e-mail/candidatura.",
      opportunityStatus: "reviewing",
      source: "manual_test_seed",
    },
  ],
});
console.log("job_upsert", JSON.stringify(jobRes));

const jobs = await api(
  "GET",
  `/api/integrations/chatgpt/career/jobs?q=${encodeURIComponent("TESTE")}&limit=20`,
);
const jobList = jobs?.items || [];
const job =
  jobList.find((j) => String(j.title || "").includes("Head de Growth (TESTE)")) ||
  jobList.find((j) => String(j.url || "").includes("atlas-growth-lab-head-growth-teste")) ||
  jobList[0];

console.log(
  JSON.stringify(
    {
      company: { id: company?.id, name: company?.name, hr_email: company?.hr_email },
      job: {
        id: job?.id,
        title: job?.title,
        company_name: job?.company_name,
        opportunity_status: job?.opportunity_status,
        compatibility_score: job?.compatibility_score,
        url: job?.url,
      },
    },
    null,
    2,
  ),
);

if (!job?.id) {
  console.error("job_not_found_after_upsert");
  process.exit(2);
}
console.log("OK", job.id);
