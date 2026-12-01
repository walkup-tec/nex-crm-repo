ALTER TABLE public.organizations
  ADD COLUMN IF NOT EXISTS meta_low_balance_followup_hours integer;

COMMENT ON COLUMN public.organizations.meta_low_balance_followup_hours IS
  'Último lembrete de saldo baixo já enviado depois do primeiro alerta: 24 ou 48 horas.';
