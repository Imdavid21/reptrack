import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { GENERIC_FAILURE, IP_MAX_ATTEMPTS, IP_WINDOW_MINUTES, PIN_PATTERN, dummyVerify, lockMinutesFor, verifyPin } from "../_shared/pin.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
// Every failure looks identical (same status, message and rough timing) so the
// endpoint cannot be used to learn which emails exist or which are locked.
const fail = () => json({ error: GENERIC_FAILURE }, 401);

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const url = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const pepper = Deno.env.get("PIN_PEPPER");
  if (!url || !serviceKey || !pepper) return json({ error: "PIN sign-in is not configured." }, 503);

  let email = "";
  let pin = "";
  try {
    const body = await req.json();
    email = String(body?.email ?? "").trim().toLowerCase();
    pin = String(body?.pin ?? "");
  } catch { return fail(); }
  if (!email || email.length > 254 || !PIN_PATTERN.test(pin)) return fail();

  const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const ip = (req.headers.get("x-forwarded-for") ?? "unknown").split(",")[0].trim().slice(0, 64);

  const since = new Date(Date.now() - IP_WINDOW_MINUTES * 60_000).toISOString();
  const { count } = await admin.from("pin_login_ip_attempts").select("id", { count: "exact", head: true }).eq("ip", ip).gte("created_at", since);
  if ((count ?? 0) >= IP_MAX_ATTEMPTS) { await dummyVerify(pin, pepper); return fail(); }
  await admin.from("pin_login_ip_attempts").insert({ ip });

  const { data: userId } = await admin.rpc("pin_user_id_by_email", { p_email: email });
  const { data: record } = userId
    ? await admin.from("user_pins").select("pin_hash, failed_attempts, locked_until").eq("user_id", userId).maybeSingle()
    : { data: null };

  if (!userId || !record) { await dummyVerify(pin, pepper); return fail(); }
  if (record.locked_until && new Date(record.locked_until).getTime() > Date.now()) { await dummyVerify(pin, pepper); return fail(); }

  const ok = await verifyPin(pin, record.pin_hash, pepper);
  if (!ok) {
    const failed = (record.failed_attempts ?? 0) + 1;
    const lockMinutes = lockMinutesFor(failed);
    await admin.from("user_pins").update({
      failed_attempts: failed,
      locked_until: lockMinutes ? new Date(Date.now() + lockMinutes * 60_000).toISOString() : null,
    }).eq("user_id", userId);
    return fail();
  }

  await admin.from("user_pins").update({ failed_attempts: 0, locked_until: null }).eq("user_id", userId);
  // generateLink sends no email; it only returns a one-time token the browser exchanges for a session.
  const { data, error } = await admin.auth.admin.generateLink({ type: "magiclink", email });
  const tokenHash = data?.properties?.hashed_token;
  if (error || !tokenHash) return json({ error: "Could not start a session. Try your password instead." }, 500);
  return json({ token_hash: tokenHash });
});
