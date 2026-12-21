import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/chatbot/waha")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { ingestWahaWebhook } = await import("@/server/chatbot.server");
        return ingestWahaWebhook(request);
      },
    },
  },
});
