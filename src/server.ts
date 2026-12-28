import { startMetaConnectionMonitor } from "./server/meta.server";
import { startBillingNoticeRunner } from "./server/billing-notices.server";
import { startChatbotReturnRunner } from "./server/chatbot.server";
import { runMetaBalanceProbe } from "./server/meta-balance-probe.server";
import { runTransactionsDiagnose } from "./server/meta-transactions-diagnose.server";
import "./lib/error-capture";

import { consumeLastCapturedError } from "./lib/error-capture";
import { renderErrorPage } from "./lib/error-page";
import { nexDeployStatus } from "./lib/nex-deploy";

type ServerEntry = {
  fetch: (request: Request, env: unknown, ctx: unknown) => Promise<Response> | Response;
};

let serverEntryPromise: Promise<ServerEntry> | undefined;

async function getServerEntry(): Promise<ServerEntry> {
  if (!serverEntryPromise) {
    serverEntryPromise = import("@tanstack/react-start/server-entry").then(
      (m) => (m.default ?? m) as ServerEntry,
    );
  }
  return serverEntryPromise;
}

// h3 swallows in-handler throws into a normal 500 Response with body
// {"unhandled":true,"message":"HTTPError"} — try/catch alone never fires for those.
async function normalizeCatastrophicSsrResponse(response: Response): Promise<Response> {
  if (response.status < 500) return response;
  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) return response;

  const body = await response.clone().text();
  if (!isH3SwallowedErrorBody(body)) return response;

  console.error(consumeLastCapturedError() ?? new Error(`h3 swallowed SSR error: ${body}`));
  return new Response(renderErrorPage(), {
    status: 500,
    headers: { "content-type": "text/html; charset=utf-8" },
  });
}

function isH3SwallowedErrorBody(body: string): boolean {
  try {
    const payload = JSON.parse(body) as { unhandled?: unknown; message?: unknown };
    return payload.unhandled === true && payload.message === "HTTPError";
  } catch {
    return false;
  }
}

function deployProbeResponse(pathname: string): Response | null {
  if (pathname !== "/health" && pathname !== "/ready") return null;
  const status = nexDeployStatus();
  const unavailable = pathname === "/health" ? status.shuttingDown : !status.ready;
  return new Response(JSON.stringify(status), {
    status: unavailable ? 503 : 200,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
    },
  });
}

/** OAuth discovery (RFC 8414 / 9728) — garante /.well-known mesmo se o file router falhar no ponto. */
async function careerOAuthWellKnownResponse(request: Request, pathname: string): Promise<Response | null> {
  const isPrm =
    pathname === "/.well-known/oauth-protected-resource" ||
    pathname.startsWith("/.well-known/oauth-protected-resource/");
  const isAs = pathname === "/.well-known/oauth-authorization-server";
  if (!isPrm && !isAs) return null;
  const oauth = await import("./server/chatgpt-career-oauth.server");
  if (isAs) return oauth.handleCareerAuthorizationServerMetadata(request);
  return oauth.handleCareerProtectedResourceMetadata(request);
}

const maintenance =
  process.env.NODE_ENV === "production" && process.env.NEX_CUTOVER_MODE !== "live";

export default {
  async fetch(request: Request, env: unknown, ctx: unknown) {
    try {
      if (maintenance && !["/health", "/ready"].includes(new URL(request.url).pathname)) {
        return new Response("Manutenção programada", {
          status: 503,
          headers: { "Retry-After": "300", "Cache-Control": "no-store" },
        });
      }
      const pathname = new URL(request.url).pathname.replace(/\/+$/, "") || "/";
      if (request.method === "GET" || request.method === "HEAD") {
        const probe = deployProbeResponse(pathname);
        if (probe) return request.method === "HEAD" ? new Response(null, { status: probe.status, headers: probe.headers }) : probe;
        const wellKnown = await careerOAuthWellKnownResponse(request, pathname);
        if (wellKnown) {
          return request.method === "HEAD"
            ? new Response(null, { status: wellKnown.status, headers: wellKnown.headers })
            : wellKnown;
        }
      }
      const handler = await getServerEntry();
      const response = await handler.fetch(request, env, ctx);
      return await normalizeCatastrophicSsrResponse(response);
    } catch (error) {
      console.error(error);
      return new Response(renderErrorPage(), {
        status: 500,
        headers: { "content-type": "text/html; charset=utf-8" },
      });
    }
  },
};

const metaBalanceProbeOnly = process.argv.includes("--meta-balance-probe");
const transactionsDiagnoseOnly = process.argv.includes("--meta-transactions-diagnose");

if (
  !maintenance &&
  process.env.NEX_AUTOMATIONS_ENABLED === "true" &&
  !metaBalanceProbeOnly &&
  !transactionsDiagnoseOnly
) {
  startMetaConnectionMonitor();
  try {
    startBillingNoticeRunner();
  } catch (error) {
    console.error("billing_notices", error instanceof Error ? error.message : "falha");
  }

  try {
    startChatbotReturnRunner();
  } catch (error) {
    console.error("chatbot_return", error instanceof Error ? error.message : "falha");
  }

  // Análise diária desativada na UI; runner permanece no código para reativação futura.
  // try {
  //   startIntelligenceDailyRunner();
  // } catch (error) {
  //   console.error("intelligence_daily", error instanceof Error ? error.message : "falha");
  // }
}

if (metaBalanceProbeOnly) {
  void runMetaBalanceProbe().finally(() => {
    setTimeout(() => process.exit(0), 200);
  });
}

if (transactionsDiagnoseOnly) {
  void runTransactionsDiagnose().finally(() => {
    setTimeout(() => process.exit(0), 200);
  });
}
