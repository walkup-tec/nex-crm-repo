import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";

const env = process.env;
const building = process.argv[2] === "--build";
const prefix = building ? "VITE_" : "";
function requireValue(name, expected) {
  if (env[name] !== expected) throw new Error("Configuração inválida: " + name);
}
function validateRole(name, role) {
  try {
    const parts = env[name].split(".");
    if (parts.length === 3 && JSON.parse(Buffer.from(parts[1], "base64url")).role === role) return;
  } catch { /* Falhar sem imprimir a chave. */ }
  throw new Error("Chave inválida: " + name);
}
requireValue(prefix + "SUPABASE_URL", "https://supabase.nexmeta.com.br");
requireValue(prefix + "SUPABASE_PROJECT_ID", "nexads-temp");
validateRole(prefix + "SUPABASE_PUBLISHABLE_KEY", "anon");
const digest = createHash("sha256").update(env[prefix + "SUPABASE_PUBLISHABLE_KEY"]).digest("hex");
if (building) {
  if (env.SUPABASE_SERVICE_ROLE_KEY) throw new Error("Credencial administrativa no build");
  writeFileSync("nex-public.sha256", digest);
} else {
  requireValue("APP_URL", "https://app.nexmeta.com.br");
  requireValue("SUPABASE_INTERNAL_URL", "http://nexads-gateway:8000");
  validateRole("SUPABASE_SERVICE_ROLE_KEY", "service_role");
  if (readFileSync("nex-public.sha256", "utf8") !== digest) throw new Error("Chave pública divergente");
}