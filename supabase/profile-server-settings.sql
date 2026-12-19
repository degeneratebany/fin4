-- FIN4 profile descriptions, server avatars and ownership transfer.
-- Additive migration: preserves existing users, servers, messages and roles.

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS bio text NOT NULL DEFAULT '';

ALTER TABLE public.servers
  ADD COLUMN IF NOT EXISTS avatar_url text;

CREATE OR REPLACE FUNCTION public.fin4_transfer_server_ownership(
  target_server uuid,
  new_owner uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  actor uuid := auth.uid();
BEGIN
  IF actor IS NULL THEN
    RAISE EXCEPTION 'Нужно войти в аккаунт.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.servers s
    WHERE s.id = target_server AND s.owner_id = actor
  ) THEN
    RAISE EXCEPTION 'Передать владение может только текущий владелец.';
  END IF;

  IF new_owner IS NULL OR new_owner = actor THEN
    RAISE EXCEPTION 'Выбери другого участника.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.server_members sm
    WHERE sm.server_id = target_server AND sm.user_id = new_owner
  ) THEN
    RAISE EXCEPTION 'Новый владелец должен состоять на сервере.';
  END IF;

  UPDATE public.servers
  SET owner_id = new_owner
  WHERE id = target_server;
END;
$$;

REVOKE ALL ON FUNCTION public.fin4_transfer_server_ownership(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.fin4_transfer_server_ownership(uuid, uuid) TO authenticated;
