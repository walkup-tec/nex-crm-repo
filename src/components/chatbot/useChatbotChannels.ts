import { useCallback, useMemo } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouteContext } from "@tanstack/react-router";
import { listChatbotChannelsFn } from "@/lib/chatbot.functions";
import type { ChatbotConnectionStatus } from "@/lib/chatbot-evo";

const statusValues = new Set<ChatbotConnectionStatus>([
  "waiting",
  "qr",
  "connecting",
  "connected",
  "disconnected",
  "error",
]);

export type Connection = {
  id: string;
  name: string;
  phone: string;
  status: ChatbotConnectionStatus;
  error: string;
  systemPrimary?: boolean | null;
};

function asStatus(value: string): ChatbotConnectionStatus {
  return statusValues.has(value as ChatbotConnectionStatus)
    ? (value as ChatbotConnectionStatus)
    : "disconnected";
}

export function useChatbotChannels(enabled = true, monitor = false) {
  const session = useRouteContext({ strict: false }) as { user?: { id: string }; organizationId?: string | null };
  const userId = session?.user?.id;
  const organizationId = session?.organizationId;
  const queryKey = useMemo(() => ["chatbot-channels", userId, organizationId] as const, [userId, organizationId]);
  const client = useQueryClient();
  const query = useQuery({
    queryKey,
    enabled: enabled && Boolean(userId && organizationId),
    staleTime: 5000,
    gcTime: 60000,
    refetchInterval: monitor ? 10000 : false,
    retry: 2,
    retryDelay: attempt => 500 * (attempt + 1),
    queryFn: async ({ signal }): Promise<Connection[]> => {
      const result = await listChatbotChannelsFn({ signal: AbortSignal.any([signal, AbortSignal.timeout(10000)]) });
      if (!result.ok) throw new Error(result.message);
      return result.data.map(row => ({ ...row, status: asStatus(row.status), error: "" }));
    },
  });
  const setRows = useCallback((update: (current: Connection[]) => Connection[]) => {
    client.setQueryData<Connection[]>(queryKey, current => update(current ?? []));
  }, [client, queryKey]);
  return { ...query, setRows };
}
