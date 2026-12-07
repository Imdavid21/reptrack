import { useCallback, useEffect, useState } from 'react';
import { KeyRound, Loader2 } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

type Message = { kind: 'ok' | 'error'; text: string } | null;

async function callPinSet(body: Record<string, string>): Promise<{ ok: boolean; error?: string }> {
  const { data, error } = await supabase.functions.invoke('pin-set', { body });
  if (!error && (data as { ok?: boolean } | null)?.ok) return { ok: true };
  let message = 'Could not update your PIN. Try again.';
  const context = (error as { context?: Response } | null)?.context;
  if (context && typeof context.json === 'function') {
    try { message = (await context.json())?.error || message; } catch { /* keep default */ }
  }
  return { ok: false, error: message };
}

/** Set, change or remove the 6-digit PIN used for "Sign in with PIN". */
export function PinSettings() {
  const [hasPin, setHasPin] = useState<boolean | null>(null);
  const [open, setOpen] = useState(false);
  const [currentPin, setCurrentPin] = useState('');
  const [pin, setPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<Message>(null);

  const refresh = useCallback(async () => {
    const { data, error } = await (supabase.rpc as unknown as (name: string) => Promise<{ data: boolean | null; error: unknown }>)('has_pin');
    setHasPin(error ? null : !!data);
  }, []);
  useEffect(() => { void refresh(); }, [refresh]);

  const digits = (value: string) => value.replace(/\D/g, '').slice(0, 6);
  const reset = () => { setCurrentPin(''); setPin(''); setConfirmPin(''); setOpen(false); };

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (pin !== confirmPin) { setMessage({ kind: 'error', text: 'The two PINs do not match.' }); return; }
    setBusy(true);
    setMessage(null);
    const result = await callPinSet({ action: 'set', pin, ...(currentPin ? { current_pin: currentPin } : {}) });
    setBusy(false);
    if (!result.ok) { setMessage({ kind: 'error', text: result.error || 'Could not save PIN.' }); return; }
    reset();
    setMessage({ kind: 'ok', text: hasPin ? 'PIN changed.' : 'PIN set. You can now use "Sign in with PIN".' });
    void refresh();
  };

  const remove = async () => {
    setBusy(true);
    setMessage(null);
    const result = await callPinSet({ action: 'remove', ...(currentPin ? { current_pin: currentPin } : {}) });
    setBusy(false);
    if (!result.ok) { setMessage({ kind: 'error', text: result.error || 'Could not remove PIN.' }); setOpen(true); return; }
    reset();
    setMessage({ kind: 'ok', text: 'PIN removed.' });
    void refresh();
  };

  if (hasPin === null && !message) return null;

  return <div className="py-4">
    <div className="flex items-center justify-between gap-3">
      <div>
        <div className="flex items-center gap-2 text-sm font-semibold"><KeyRound className="h-4 w-4" aria-hidden="true" />PIN sign-in</div>
        <div className="type-caption mt-1">{hasPin ? 'A 6-digit PIN is set. Sign in with your email and PIN.' : 'Sign in with your email and a 6-digit PIN.'}</div>
      </div>
      {!open && <button type="button" onClick={() => { setOpen(true); setMessage(null); }} className="min-h-10 shrink-0 rounded-xl border border-border px-4 text-sm font-semibold">{hasPin ? 'Change' : 'Set PIN'}</button>}
    </div>
    {open && <form onSubmit={save} className="mt-4 space-y-3">
      {hasPin && <div><Label htmlFor="current-pin" className="type-caption">Current PIN</Label><Input id="current-pin" type="password" inputMode="numeric" autoComplete="off" maxLength={6} value={currentPin} onChange={event => setCurrentPin(digits(event.target.value))} className="mt-1 h-12 tracking-[0.4em]" /><p className="type-caption mt-1">Not needed if you signed in within the last 10 minutes.</p></div>}
      <div><Label htmlFor="new-pin" className="type-caption">New PIN</Label><Input id="new-pin" type="password" inputMode="numeric" autoComplete="off" maxLength={6} value={pin} onChange={event => setPin(digits(event.target.value))} className="mt-1 h-12 tracking-[0.4em]" /></div>
      <div><Label htmlFor="confirm-pin" className="type-caption">Confirm PIN</Label><Input id="confirm-pin" type="password" inputMode="numeric" autoComplete="off" maxLength={6} value={confirmPin} onChange={event => setConfirmPin(digits(event.target.value))} className="mt-1 h-12 tracking-[0.4em]" /></div>
      <p className="type-caption">Avoid repeats and sequences like 111111 or 123456. After 5 wrong attempts sign-in is locked for a while.</p>
      <div className="flex gap-2">
        <button type="submit" disabled={busy || pin.length !== 6 || confirmPin.length !== 6} className="min-h-11 flex-1 rounded-xl bg-foreground text-sm font-semibold text-background disabled:opacity-50">{busy ? <Loader2 className="mx-auto h-4 w-4 animate-spin" /> : 'Save PIN'}</button>
        <button type="button" onClick={reset} disabled={busy} className="min-h-11 rounded-xl border border-border px-4 text-sm font-semibold">Cancel</button>
      </div>
      {hasPin && <button type="button" onClick={() => void remove()} disabled={busy} className="text-sm font-semibold text-destructive">Remove PIN</button>}
    </form>}
    {message && <p role="status" className={`mt-3 text-sm ${message.kind === 'error' ? 'text-destructive' : 'text-muted-foreground'}`}>{message.text}</p>}
  </div>;
}
