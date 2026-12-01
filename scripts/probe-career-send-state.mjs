/** Lê status das candidaturas/histórico sem enviar e-mail. Segredo via env. */
const secret = (process.env.CHATGPT_INTEGRATION_SECRET || "").trim();
const base = (process.env.APP_URL || "https://app.nexmeta.com.br").replace(/\/$/, "");
if (!secret) {
  console.error("missing_secret");
  process.exit(1);
}
const headers = { Authorization: `Bearer ${secret}`, Accept: "application/json" };

async function get(path) {
  const res = await fetch(`${base}${path}`, { headers });
  const json = await res.json();
  if (!res.ok) {
    console.error("fail", path, res.status, json);
    process.exit(1);
  }
  return json;
}

const health = await get("/api/integrations/chatgpt/career/health");
console.log("health", JSON.stringify(health));

const apps = await get("/api/integrations/chatgpt/career/applications");
const items = apps.items || [];
console.log(
  "applications",
  JSON.stringify(
    items.map((a) => ({
      id: a.id,
      status: a.status,
      job_id: a.job_id,
      updated_at: a.updated_at,
      guidance: String(a.guidance || "").slice(0, 160),
    })),
    null,
    2,
  ),
);

const hist = await get("/api/integrations/chatgpt/career/history");
const hitems = (hist.items || []).filter(
  (h) => String(h.kind).includes("application") || String(h.kind).includes("send"),
);
console.log(
  "history_application",
  JSON.stringify(
    (hitems.length ? hitems : (hist.items || []).slice(0, 8)).map((h) => ({
      id: h.id,
      kind: h.kind,
      status: h.status,
      error_message: h.error_message,
      summary_json: h.summary_json,
      created_at: h.created_at,
    })),
    null,
    2,
  ),
);
