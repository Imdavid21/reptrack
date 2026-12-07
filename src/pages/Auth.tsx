import { useState, useEffect } from 'react';
import { useLocation, useNavigate, useSearchParams, Link } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { supabase } from '@/integrations/supabase/client';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { toast } from '@/lib/toast';
import { motion, AnimatePresence } from 'framer-motion';
import { Eye, EyeOff, Loader2, Mail, User, Sun, Moon, KeyRound } from 'lucide-react';
import { useTheme } from '@/hooks/useTheme';

type AuthStep = 'email' | 'password' | 'reset' | 'pin';
type AccountStatus = 'unknown' | 'existing' | 'new';
function getPasswordStrength(pw: string): { label: string; color: string; percent: number } {
  if (pw.length === 0) return { label: '', color: '', percent: 0 };
  const hasMixed = /[a-z]/.test(pw) && /[A-Z]/.test(pw);
  const hasNum = /\d/.test(pw);
  if (pw.length >= 10 && hasMixed && hasNum) return { label: 'Strong', color: 'bg-energy', percent: 100 };
  if (pw.length >= 8) return { label: 'Medium', color: 'bg-fuel', percent: 66 };
  return { label: 'Weak', color: 'bg-destructive', percent: 33 };
}

export default function Auth() {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const redirectAfterAuth = searchParams.get('redirect');
  const { isDark, toggleTheme } = useTheme();
  const { user, loading: authLoading, signIn, signUp } = useAuth();

  const isRecoveryPage = location.pathname === '/reset-password';
  const [hasRecoveryLink] = useState(() => new URLSearchParams(window.location.hash.slice(1)).get('type') === 'recovery');
  const [step, setStep] = useState<AuthStep>(isRecoveryPage ? 'reset' : 'email');
  const [accountStatus, setAccountStatus] = useState<AccountStatus>('unknown');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [pin, setPin] = useState('');
  const [pinError, setPinError] = useState('');
  useEffect(() => {
    if (!authLoading && user && !isRecoveryPage) {
      const destination = redirectAfterAuth?.startsWith('/') && !redirectAfterAuth.startsWith('//')
        ? redirectAfterAuth : '/app';
      navigate(destination, { replace: true });
    }
  }, [user, authLoading, navigate, redirectAfterAuth, isRecoveryPage]);

  const handleEmailContinue = async (e: React.FormEvent) => {
    e.preventDefault();
    const normalizedEmail = email.trim().toLowerCase();
    if (!normalizedEmail) return;
    setEmail(normalizedEmail);
    setLoading(true);
    try {
      const { data, error } = await supabase.rpc('check_email_exists', {
        email_input: normalizedEmail,
      });
      if (error) throw error;
      setAccountStatus(data ? 'existing' : 'new');
      setStep('password');
    } catch (error) {
      // Never silently turn a failed account lookup into a sign-in attempt.
      // Respect the route the user deliberately chose and keep the error visible.
      const intendedStatus = location.pathname === '/signup' ? 'new' : 'existing';
      setAccountStatus(intendedStatus);
      setStep('password');
      console.error('Unable to check account status:', error);
      toast.error(
        intendedStatus === 'new'
          ? 'Account check was interrupted. You can still create your account.'
          : 'Account check was interrupted. You can still try signing in.'
      );
    } finally {
      setLoading(false);
    }
  };

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const isNew = accountStatus === 'new';
    if (password.length < (isNew ? 8 : 6)) {
      toast.error(isNew ? 'Password must be at least 8 characters' : 'Password must be at least 6 characters');
      return;
    }
    setLoading(true);
    try {
      if (isNew) {
        const { data, error } = await signUp(email, password);
        if (error) {
          const msg = error.message?.toLowerCase() ?? '';
          if (msg.includes('weak') || msg.includes('pwned')) {
            toast.error('That password has appeared in a data breach. Pick a different one.');
          } else if (msg.includes('already registered') || msg.includes('already been registered')) {
            toast.error('An account already exists for this email. Try signing in.');
            setAccountStatus('existing');
          } else {
            throw error;
          }
        } else if (data.session?.user) {
          toast.success('Account created! Welcome to Reptrack.');
          localStorage.setItem('just_signed_up', 'true');
          navigate(redirectAfterAuth?.startsWith('/') && !redirectAfterAuth.startsWith('//') ? redirectAfterAuth : '/app', { replace: true });
        } else {
          // Email confirmation is expected to be off (no mail provider). If it is
          // still on, say so plainly instead of implying an email was sent.
          toast.error('Account created, but email confirmation is still enabled on the server, so you cannot sign in yet.');
          setAccountStatus('existing');
        }
      } else {
        const { error } = await signIn(email, password);
        if (error) {
          if (error.message?.toLowerCase().includes('invalid')) {
            toast.error('Wrong password. Try again, or sign in with your PIN.');
          } else {
            throw error;
          }
        } else {
          toast.success('Welcome back!');
          navigate(redirectAfterAuth?.startsWith('/') && !redirectAfterAuth.startsWith('//') ? redirectAfterAuth : '/app', { replace: true });
        }
      }
    } catch (error: any) {
      toast.error(error.message || 'Something went wrong');
    } finally {
      setLoading(false);
    }
  };


  const handleResetSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hasRecoveryLink || !user) {
      toast.error('This reset link is invalid or expired. Request a new one.');
      return;
    }
    if (password !== confirmPassword) {
      toast.error('Passwords do not match');
      return;
    }
    if (password.length < 6) {
      toast.error('Password must be at least 6 characters');
      return;
    }
    setLoading(true);
    try {
      const { error } = await supabase.auth.updateUser({ password });
      if (error) throw error;
      toast.success('Password updated!');
      navigate('/app', { replace: true });
    } catch (error: any) {
      toast.error(error.message || 'Failed to update password');
    } finally {
      setLoading(false);
    }
  };

  const handlePinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    if (!/^\d{6}$/.test(pin)) { setPinError('Enter your 6-digit PIN.'); return; }
    setLoading(true);
    setPinError('');
    try {
      const { data, error } = await supabase.functions.invoke('pin-login', { body: { email: email.trim(), pin } });
      const tokenHash = (data as { token_hash?: string } | null)?.token_hash;
      if (error || !tokenHash) {
        let message = 'Invalid email or PIN. After several wrong attempts PIN sign-in is temporarily locked.';
        const context = (error as { context?: Response } | null)?.context;
        if (context && typeof context.json === 'function') {
          try { message = (await context.json())?.error || message; } catch { /* keep generic message */ }
        }
        setPinError(message);
        setPin('');
        return;
      }
      const { error: verifyError } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type: 'magiclink' });
      if (verifyError) { setPinError('Could not start a session. Try your password instead.'); setPin(''); return; }
    } catch {
      setPinError('Could not reach the server. Check your connection and try again.');
    } finally {
      setLoading(false);
    }
  };

  const goBackToEmail = () => {
    setStep('email');
    setAccountStatus('unknown');
    setPassword('');
    setPin('');
    setPinError('');
  };

  const strength = getPasswordStrength(password);

  if (authLoading && (!isRecoveryPage || hasRecoveryLink)) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="text-2xl font-bold tracking-tight animate-pulse">
          REPTRACK<span className="text-muted-foreground"> </span>FITNESS
        </div>
      </div>
    );
  }

  const containerVariants = {
    hidden: { opacity: 0 },
    visible: {
      opacity: 1,
      transition: { staggerChildren: 0.1, delayChildren: 0.05 },
    },
  };

  const itemVariants = {
    hidden: { opacity: 0, y: 16 },
    visible: { opacity: 1, y: 0, transition: { duration: 0.4, ease: "easeOut" as const } },
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-6 bg-background relative">
      <button
        type="button"
        onClick={toggleTheme}
        className="fixed top-[calc(1rem+env(safe-area-inset-top))] right-4 p-2.5 rounded-xl border border-border/60 bg-card/80 backdrop-blur-sm hover:bg-accent text-muted-foreground hover:text-foreground transition-all active:scale-95 z-50 shadow-sm"
        aria-label="Toggle theme"
      >
        {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
      </button>
      <motion.div
        className="w-full max-w-sm space-y-8"
        variants={containerVariants}
        initial="hidden"
        animate="visible"
      >
        {/* Header */}
        <motion.div variants={itemVariants} className="text-center space-y-2">
          <Link to="/" className="text-2xl font-bold tracking-tight inline-block hover:opacity-80 transition-opacity">
            REPTRACK<span className="text-muted-foreground"> </span>FITNESS
          </Link>
          <p className="type-caption">
            {step === 'email' && 'Enter your email to get started'}
            {step === 'pin' && 'Sign in with your 6-digit PIN'}
            {step === 'password' && accountStatus === 'new' && 'Create a password'}
            {step === 'password' && accountStatus !== 'new' && 'Welcome back'}
            {step === 'reset' && 'Set a new password'}
          </p>
        </motion.div>

        <motion.div variants={itemVariants}>
        <AnimatePresence mode="wait">
          {/* Step 1: Email */}
          {step === 'email' && (
            <motion.div
              key="email"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.2 }}
              className="space-y-5"
            >
              {/* Email form */}
              <form onSubmit={handleEmailContinue} className="space-y-4">
                <div className="relative">
                  <Label className="type-caption">Email</Label>
                  <div className="relative mt-1.5">
                    <Mail className="absolute left-4 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
                    <Input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@example.com"
                      required
                      autoFocus
                      className="h-14 rounded-2xl border-2 border-border bg-background pl-11 pr-4 text-sm focus:border-foreground transition-colors"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full h-14 rounded-2xl bg-foreground text-background text-sm font-semibold hover:opacity-90 transition-all active:scale-[0.98] disabled:opacity-50 flex items-center justify-center gap-2"
                >
                  {loading && <Loader2 className="h-4 w-4 animate-spin" />}
                  {loading ? 'Checking...' : 'Continue with Email'}
                </button>
                <button
                  type="button"
                  onClick={() => { setPinError(''); setStep('pin'); }}
                  className="w-full text-center text-sm text-muted-foreground hover:text-foreground transition-colors flex items-center justify-center gap-2"
                >
                  <KeyRound className="h-4 w-4" aria-hidden="true" />
                  Sign in with PIN
                </button>
              </form>
            </motion.div>
          )}

          {/* PIN sign-in */}
          {step === 'pin' && (
            <motion.form
              key="pin"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.2 }}
              onSubmit={handlePinSubmit}
              className="space-y-4"
            >
              <div>
                <Label htmlFor="pin-email" className="type-caption">Email</Label>
                <div className="relative mt-1.5">
                  <Mail className="absolute left-4 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
                  <Input
                    id="pin-email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    autoComplete="username"
                    required
                    className="h-14 rounded-2xl border-2 border-border bg-background pl-11 pr-4 text-sm focus:border-foreground transition-colors"
                  />
                </div>
              </div>
              <div>
                <Label htmlFor="pin-code" className="type-caption">6-digit PIN</Label>
                <Input
                  id="pin-code"
                  type="password"
                  inputMode="numeric"
                  pattern="\d{6}"
                  maxLength={6}
                  autoComplete="one-time-code"
                  value={pin}
                  onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="••••••"
                  autoFocus={!!email}
                  required
                  className="mt-1.5 h-14 rounded-2xl border-2 border-border bg-background px-4 text-center text-lg tracking-[0.5em] focus:border-foreground transition-colors"
                />
              </div>
              {pinError && <p role="alert" className="text-sm text-destructive">{pinError}</p>}
              <button
                type="submit"
                disabled={loading || pin.length !== 6 || !email}
                className="w-full h-14 rounded-2xl bg-foreground text-background text-sm font-semibold hover:opacity-90 transition-all active:scale-[0.98] disabled:opacity-50 flex items-center justify-center gap-2"
              >
                {loading && <Loader2 className="h-4 w-4 animate-spin" />}
                {loading ? 'Signing in...' : 'Sign in'}
              </button>
              <button
                type="button"
                onClick={goBackToEmail}
                className="w-full text-center text-sm text-muted-foreground hover:text-foreground transition-colors"
              >
                Use password instead
              </button>
            </motion.form>
          )}

          {/* Step 2: Password */}
          {step === 'password' && (
            <motion.form
              key="password"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.2 }}
              onSubmit={handlePasswordSubmit}
              className="space-y-4"
            >
              <div className="flex items-center gap-2">
                <div className="flex-1 px-4 py-3 rounded-2xl bg-muted text-sm truncate flex items-center gap-2">
                  <User className="h-4 w-4 text-muted-foreground shrink-0" />
                  {email}
                </div>
                <button
                  type="button"
                  onClick={goBackToEmail}
                  className="text-xs text-muted-foreground hover:text-foreground transition-colors shrink-0 px-2"
                >
                  Change
                </button>
              </div>

              <div>
                <Label className="type-caption">
                  {accountStatus === 'new' ? 'Create a password' : 'Password'}
                </Label>
                <div className="relative">
                  <Input
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    required
                    autoFocus
                    minLength={accountStatus === 'new' ? 8 : 6}
                    className="mt-1.5 h-14 rounded-2xl border-2 border-border bg-background px-4 pr-12 text-sm focus:border-foreground transition-colors"
                  />
                  <button
                    type="button"
                    onClick={(e) => { e.preventDefault(); e.stopPropagation(); setShowPassword(!showPassword); }}
                    className="absolute right-4 top-1/2 -translate-y-1/2 mt-0.5 z-10 text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
                {accountStatus === 'new' && password.length > 0 && (
                  <div className="mt-2 space-y-1">
                    <div className="h-1.5 w-full rounded-full bg-muted overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${strength.color}`}
                        style={{ width: `${strength.percent}%` }}
                      />
                    </div>
                    <p className="text-xs text-muted-foreground">{strength.label} password</p>
                  </div>
                )}
                {accountStatus === 'new' && password.length === 0 && (
                  <p className="text-xs text-muted-foreground mt-1.5">Minimum 8 characters</p>
                )}
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full h-14 rounded-2xl bg-foreground text-background text-sm font-semibold hover:opacity-90 transition-all active:scale-[0.98] disabled:opacity-50 flex items-center justify-center gap-2"
              >
                {loading && <Loader2 className="h-4 w-4 animate-spin" />}
                {loading
                  ? 'Please wait...'
                  : accountStatus === 'new'
                    ? 'Create Account'
                    : 'Sign In'
                }
              </button>
            </motion.form>
          )}

          {/* Reset password */}
          {step === 'reset' && hasRecoveryLink && user && (
            <motion.form
              key="reset"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.2 }}
              onSubmit={handleResetSubmit}
              className="space-y-4"
            >
              <div>
                <Label className="type-caption">New password</Label>
                <div className="relative">
                  <Input
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    required
                    minLength={6}
                    className="mt-1.5 h-14 rounded-2xl border-2 border-border bg-background px-4 pr-12 text-sm focus:border-foreground transition-colors"
                  />
                  <button
                    type="button"
                    onClick={(e) => { e.preventDefault(); e.stopPropagation(); setShowPassword(!showPassword); }}
                    className="absolute right-4 top-1/2 -translate-y-1/2 mt-0.5 z-10 text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>
              <div>
                <Label className="type-caption">Confirm password</Label>
                <div className="relative">
                  <Input
                    type={showPassword ? 'text' : 'password'}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="••••••••"
                    required
                    minLength={6}
                    className="mt-1.5 h-14 rounded-2xl border-2 border-border bg-background px-4 pr-12 text-sm focus:border-foreground transition-colors"
                  />
                  <button
                    type="button"
                    onClick={(e) => { e.preventDefault(); e.stopPropagation(); setShowPassword(!showPassword); }}
                    className="absolute right-4 top-1/2 -translate-y-1/2 mt-0.5 z-10 text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full h-14 rounded-2xl bg-foreground text-background text-sm font-semibold hover:opacity-90 transition-all active:scale-[0.98] disabled:opacity-50 flex items-center justify-center gap-2"
              >
                {loading && <Loader2 className="h-4 w-4 animate-spin" />}
                {loading ? 'Updating...' : 'Update Password'}
              </button>
            </motion.form>
          )}
          {step === 'reset' && (!hasRecoveryLink || !user) && !authLoading && (
            <div role="alert" className="space-y-4 text-center">
              <p className="type-supporting">This reset link is invalid or expired. Sign in with your PIN and change your password in Settings.</p>
              <Link to="/signin" className="inline-block text-sm font-semibold text-foreground underline">Back to sign in</Link>
            </div>
          )}
        </AnimatePresence>
        </motion.div>

        {/* Bottom actions */}
        <motion.div variants={itemVariants} className="space-y-3">
          {step === 'password' && accountStatus !== 'new' && (
            <>
              <button
                onClick={() => { setPinError(''); setStep('pin'); }}
                className="w-full text-center text-sm text-muted-foreground hover:text-foreground transition-colors"
              >
                Forgot password? Sign in with your PIN
              </button>
              <button
                onClick={goBackToEmail}
                className="w-full text-center text-sm text-muted-foreground hover:text-foreground transition-colors"
              >
                Not you? Use a different email
              </button>
            </>
          )}

          {step === 'password' && accountStatus === 'new' && (
            <button
              onClick={goBackToEmail}
              className="w-full text-center text-sm text-muted-foreground hover:text-foreground transition-colors"
            >
              Wrong email? Try again
            </button>
          )}

          {(step === 'reset' && !isRecoveryPage) && (
            <button
              onClick={() => setStep(email ? 'password' : 'email')}
              className="w-full text-center text-sm text-muted-foreground hover:text-foreground transition-colors"
            >
              Back
            </button>
          )}
        </motion.div>

        <motion.div variants={itemVariants} className="space-y-3">
          <div className="text-center">
            <Link
              to="/"
              className="text-sm text-muted-foreground hover:text-foreground transition-colors"
            >
              Back to home
            </Link>
          </div>

          <p className="text-xs text-center text-muted-foreground">
            By continuing, you agree to our Terms of Service and Privacy Policy.
          </p>
        </motion.div>
      </motion.div>
    </div>
  );
}
