-- Aplicação manual antes de publicar a versão que usa o seletor.
BEGIN;
CREATE TABLE public.nex_system_sender (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  manager_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  connection_id uuid REFERENCES public.chatbot_connections(id) ON DELETE SET NULL
);
ALTER TABLE public.nex_system_sender ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.nex_system_sender FROM PUBLIC, anon, authenticated;
GRANT SELECT, UPDATE (connection_id) ON public.nex_system_sender TO service_role;

-- Identifica o responsável uma vez. Mudanças de nome não transferem a permissão.
DO $$
DECLARE
  org uuid;
  manager uuid;
  channel uuid;
BEGIN
  SELECT id INTO STRICT org FROM public.organizations
    WHERE legal_name ILIKE 'MMS MARKETING E SISTEMAS DIGITAIS LTDA';
  SELECT p.id INTO STRICT manager FROM public.profiles p
    JOIN public.user_roles r ON r.user_id = p.id
    WHERE p.organization_id = org AND r.role = 'client_admin' AND lower(trim(p.full_name)) = 'mms master';
  SELECT id INTO STRICT channel FROM public.chatbot_connections
    WHERE organization_id = org AND display_name ILIKE 'Nex';
  INSERT INTO public.nex_system_sender (organization_id, manager_id, connection_id)
    VALUES (org, manager, channel);
END $$;

CREATE TABLE public.nex_balance_dispatch (
  organization_id uuid PRIMARY KEY REFERENCES public.organizations(id) ON DELETE CASCADE,
  reserved_at timestamptz NOT NULL
);
ALTER TABLE public.nex_balance_dispatch ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.nex_balance_dispatch FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.nex_balance_dispatch TO service_role;

CREATE FUNCTION public.claim_nex_balance_alert(target_org uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
BEGIN
  INSERT INTO public.nex_balance_dispatch AS d (organization_id, reserved_at)
    VALUES (target_org, now())
    ON CONFLICT (organization_id) DO UPDATE SET reserved_at = excluded.reserved_at
      WHERE d.reserved_at <= now() - interval '2 minutes';
  RETURN FOUND;
END $$;
REVOKE ALL ON FUNCTION public.claim_nex_balance_alert(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_nex_balance_alert(uuid) TO service_role;
COMMIT;
