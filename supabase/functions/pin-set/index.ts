import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { PIN_PATTERN, RECENT_SIGN_IN_MINUTES, hashPin, isWeakPin, lockMinutesFor, verifyPin } from "../_shared/pin.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const url = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const pepper = Deno.env.get("PIN_PEPPER");
  if (!url || !serviceKey || !pepper) return json({ error: "PIN sign-in is not configured." }, 503);

  const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!token) return json({ error: "Not signed in." }, 401);
  const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: auth, error: authError } = await admin.auth.getUser(token);
  const user = auth?.user;
  if (authError || !user) return json({ error: "Not signed in." }, 401);

  let body: { action?: string; pin?: string; current_pin?: string };
  try { body = await req.json(); } catch { return json({ error: "Invalid request." }, 400); }
  const action = body.action;
  if (action !== "set" && action !== "remove") return json({ error: "Invalid request." }, 400);

  const { data: existing } = await admin.from("user_pins").select("pin_hash, failed_attempts, locked_until").eq("user_id", user.id).maybeSingle();

  // Changing or removing an existing PIN needs proof: the current PIN, or a sign-in in the last few minutes.
  if (existing) {
    const recent = user.last_sign_in_at && Date.now() - new Date(user.last_sign_in_at).getTime() < RECENT_SIGN_IN_MINUTES * 60_000;
    if (!recent) {
      const locked = existing.locked_until && new Date(existing.locked_until).getTime() > Date.now();
      const current = String(body.current_pin ?? "");
      if (locked || !PIN_PATTERN.test(current)) return json({ error: "Enter your current PIN, or sign in again first." }, 403);
      if (!(await verifyPin(current, existing.pin_hash, pepper))) {
        const failed = (existing.failed_attempts ?? 0) + 1;
        const lockMinutes = lockMinutesFor(failed);
        await admin.from("user_pins").update({ failed_attempts: failed, locked_until: lockMinutes ? new Date(Date.now() + lockMinutes * 60_000).toISOString() : null }).eq("user_id", user.id);
        return json({ error: "Enter your current PIN, or sign in again first." }, 403);
      }
    }
  }

  if (action === "remove") {
    await admin.from("user_pins").delete().eq("user_id", user.id);
    return json({ ok: true });
  }

  const pin = String(body.pin ?? "");
  if (!PIN_PATTERN.test(pin)) return json({ error: "PIN must be exactly 6 digits." }, 400);
  if (isWeakPin(pin)) return json({ error: "That PIN is too easy to guess. Avoid repeats and sequences." }, 400);

  const pinHash = await hashPin(pin, pepper);
  const { error } = await admin.from("user_pins").upsert({ user_id: user.id, pin_hash: pinHash, failed_attempts: 0, locked_until: null, updated_at: new Date().toISOString() }, { onConflict: "user_id" });
  if (error) return json({ error: "Could not save PIN." }, 500);
  return json({ ok: true });
});
