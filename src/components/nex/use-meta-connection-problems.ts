import { createContext, useEffect, useState } from "react";
import { listMetaConnectionProblemsFn } from "@/lib/users.functions";
import type { MetaConnectionProblem } from "@/lib/user-access";

export const MetaProblemsContext = createContext<MetaConnectionProblem[] | null>(null);

export function useMetaConnectionProblems(enabled: boolean) {
  const [problems, setProblems] = useState<MetaConnectionProblem[] | null>(null);
  useEffect(() => {
    if (!enabled) {
      setProblems(null);
      return;
    }
    let active = true;
    let loading = false;
    async function load() {
      if (loading) return;
      loading = true;
      try {
        const result = await listMetaConnectionProblemsFn();
        if (active && result.ok) setProblems(result.data);
      } catch {
        // Preserve os últimos alertas durante uma interrupção de rede.
      } finally {
        loading = false;
      }
    }
    void load();
    window.addEventListener("online", load);
    window.addEventListener("focus", load);
    const timer = window.setInterval(() => void load(), 20000);
    return () => {
      active = false;
      window.removeEventListener("online", load);
      window.removeEventListener("focus", load);
      window.clearInterval(timer);
    };
  }, [enabled]);
  return enabled ? problems : null;
}
