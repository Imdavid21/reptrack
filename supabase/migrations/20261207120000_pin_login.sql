-- 6-digit PIN sign-in. Everything here is service-role only: the browser never
-- reads or writes PIN hashes or attempt counters directly.
CREATE TABLE IF NOT EXISTS public.user_pins (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  pin_hash text NOT NULL,
  failed_attempts integer NOT NULL DEFAULT 0,
  locked_until timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.user_pins ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.user_pins FROM anon, authenticated;
GRANT ALL ON public.user_pins TO service_role;

CREATE TABLE IF NOT EXISTS public.pin_login_ip_attempts (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  ip text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS pin_login_ip_attempts_lookup ON public.pin_login_ip_attempts (ip, created_at DESC);
ALTER TABLE public.pin_login_ip_attempts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.pin_login_ip_attempts FROM anon, authenticated;
GRANT ALL ON public.pin_login_ip_attempts TO service_role;

CREATE OR REPLACE FUNCTION public.pin_user_id_by_email(p_email text)
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, auth AS $$
  SELECT id FROM auth.users WHERE lower(email) = lower(p_email) LIMIT 1;
$$;
REVOKE ALL ON FUNCTION public.pin_user_id_by_email(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.pin_user_id_by_email(text) TO service_role;

-- Lets the signed-in user see whether a PIN is set, nothing more.
CREATE OR REPLACE FUNCTION public.has_pin()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_pins WHERE user_id = auth.uid());
$$;
REVOKE ALL ON FUNCTION public.has_pin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_pin() TO authenticated;
