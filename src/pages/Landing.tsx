import { useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Check,
  ChevronRight,
  Dumbbell,
  Moon,
  Settings,
  Sun,
} from 'lucide-react';
import { Logo } from '@/components/layout/Logo';
import { useAuth } from '@/hooks/useAuth';
import { useTheme } from '@/contexts/ThemeContext';

function ProductFrame({ children, label }: { children: React.ReactNode; label: string }) {
  return (
    <div className="panel overflow-hidden">
      <div className="h-11 px-4 border-b border-border flex items-center justify-between text-xs text-muted-foreground">
        <span className="text-foreground">{label}</span>
        <span>RepTrack<span className="sep" />live preview</span>
      </div>
      {children}
    </div>
  );
}

function MetricRow({ label, value, detail }: { label: string; value: string; detail?: string }) {
  return (
    <div className="min-h-14 flex items-center justify-between gap-4 border-b border-border last:border-0">
      <div>
        <div className="text-sm text-foreground">{label}</div>
        {detail ? <div className="text-xs text-muted-foreground mt-0.5">{detail}</div> : null}
      </div>
      <div className="text-sm font-medium tabular-nums text-right">{value}</div>
    </div>
  );
}

function TodayPreview() {
  return (
    <ProductFrame label="Today">
      <div className="p-5 md:p-6">
        <div className="flex items-center justify-between mb-5">
          <div>
            <div className="text-xs text-muted-foreground">Sunday<span className="sep" />23 August</div>
            <h2 className="mt-1 text-2xl">Today</h2>
          </div>
          <div className="h-10 w-10 rounded-md border border-border flex items-center justify-center text-muted-foreground">
            <Settings className="h-4 w-4" />
          </div>
        </div>

        <div className="rounded-md border border-border bg-background p-5 mb-5">
          <div className="text-xs text-muted-foreground">Next workout</div>
          <div className="mt-2 flex items-end justify-between gap-4">
            <div>
              <div className="metric-hero">Pull A</div>
              <div className="text-sm text-muted-foreground mt-2">Back + biceps<span className="sep" />about 70 min</div>
            </div>
            <div className="h-11 px-4 rounded-md bg-energy text-energy-foreground flex items-center gap-2 text-sm font-semibold shrink-0">
              Start <ArrowRight className="h-4 w-4" />
            </div>
          </div>
        </div>

        <div className="rounded-md border border-border px-4">
          <MetricRow label="Sleep" value="7 h 21 m" />
          <MetricRow label="Weight" value="72.45 kg" />
          <MetricRow label="Water" value="1.25 / 3.0 L" detail="+250 ml | +500 ml" />
          <MetricRow label="Food" value="1,640 kcal" detail="128 g protein" />
        </div>
      </div>
    </ProductFrame>
  );
}

function TrainPreview() {
  return (
    <ProductFrame label="Train">
      <div className="p-5 md:p-6">
        <div className="flex items-center justify-between mb-5">
          <div>
            <div className="text-xs text-muted-foreground">Pull A</div>
            <h3 className="mt-1">Chest supported row</h3>
          </div>
          <div className="text-sm tabular-nums text-muted-foreground">21:42</div>
        </div>

        <div className="h-1.5 rounded-progress bg-muted overflow-hidden mb-6">
          <div className="h-full w-[38%] rounded-progress bg-energy" />
        </div>

        <div className="grid grid-cols-3 gap-3 text-xs mb-6">
          <div>
            <div className="text-muted-foreground">Previous</div>
            <div className="font-medium mt-1 tabular-nums">80 kg × 8</div>
          </div>
          <div>
            <div className="text-muted-foreground">Target</div>
            <div className="font-medium mt-1 tabular-nums">82.5 kg × 8</div>
          </div>
          <div>
            <div className="text-muted-foreground">Set</div>
            <div className="font-medium mt-1 tabular-nums">2 / 3</div>
          </div>
        </div>

        <div className="rounded-md border border-border p-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <div className="text-xs text-muted-foreground mb-2">Weight</div>
              <div className="h-14 rounded-md border border-border bg-background flex items-center justify-center metric-hero !text-2xl">82.5<span className="metric-unit ml-1">kg</span></div>
            </div>
            <div>
              <div className="text-xs text-muted-foreground mb-2">Reps</div>
              <div className="h-14 rounded-md border border-border bg-background flex items-center justify-center metric-hero !text-2xl">8</div>
            </div>
          </div>
          <div className="mt-4 h-12 rounded-md bg-energy text-energy-foreground flex items-center justify-center text-sm font-semibold">Log set</div>
        </div>

        <div className="mt-4 flex items-center justify-between text-sm">
          <span className="text-muted-foreground">Rest</span>
          <span className="font-medium tabular-nums">01:27</span>
          <span className="text-muted-foreground">-15 s<span className="sep" />Skip<span className="sep" />+15 s</span>
        </div>
      </div>
    </ProductFrame>
  );
}

function ProgressPreview() {
  return (
    <ProductFrame label="Progress">
      <div className="p-5 md:p-6">
        <div className="text-xs text-muted-foreground">Last 30 days</div>
        <div className="grid grid-cols-2 border border-border rounded-md mt-4 overflow-hidden">
          <div className="p-4 border-r border-b border-border">
            <div className="metric-hero">72.45<span className="metric-unit ml-1">kg</span></div>
            <div className="metric-context mt-2">Bodyweight</div>
          </div>
          <div className="p-4 border-b border-border">
            <div className="metric-hero">21</div>
            <div className="metric-context mt-2">Workouts</div>
          </div>
          <div className="p-4 border-r border-border">
            <div className="metric-hero !text-2xl text-energy-ink">-0.6<span className="metric-unit ml-1">kg / week</span></div>
            <div className="metric-context mt-2">Current trend</div>
          </div>
          <div className="p-4">
            <div className="metric-hero !text-2xl">5.1<span className="metric-unit ml-1">/ week</span></div>
            <div className="metric-context mt-2">Training frequency</div>
          </div>
        </div>

        <div className="mt-6 pt-5 border-t border-border">
          <h4>Your approach is working.</h4>
          <div className="text-sm text-muted-foreground mt-1">Weight is trending down while training frequency stays consistent.</div>
        </div>

        <div className="mt-6 space-y-3">
          {[['Back', 88], ['Chest', 64], ['Quads', 55]].map(([label, width]) => (
            <div key={label as string}>
              <div className="flex items-center justify-between text-xs mb-1.5">
                <span>{label}</span>
                <span className="text-muted-foreground tabular-nums">{width}%</span>
              </div>
              <div className="h-1.5 rounded-progress bg-muted overflow-hidden">
                <div className="h-full rounded-progress bg-foreground" style={{ width: `${width}%` }} />
              </div>
            </div>
          ))}
        </div>
      </div>
    </ProductFrame>
  );
}

const principles = [
  'One obvious next action instead of a dashboard full of choices.',
  'Previous performance, targets and PR context where you actually need them.',
  'Training, nutrition, weight, sleep, water and activity in one daily system.',
  'Progress shown as trends and comparisons instead of noisy scores.',
];

export default function Landing() {
  const navigate = useNavigate();
  const { user, loading } = useAuth();
  const { isDark, toggleTheme } = useTheme();

  useEffect(() => {
    if (!loading && user) navigate('/app', { replace: true });
  }, [user, loading, navigate]);

  if (loading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="h-7 w-7 rounded-full border border-foreground border-t-transparent animate-spin" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="sticky top-0 z-50 border-b border-border bg-background/90 backdrop-blur supports-[backdrop-filter]:bg-background/80">
        <div className="mx-auto max-w-6xl h-16 px-5 md:px-6 flex items-center justify-between">
          <Logo size="md" />
          <div className="flex items-center gap-2">
            <button
              onClick={toggleTheme}
              className="h-10 w-10 rounded-md border border-border flex items-center justify-center text-muted-foreground hover:text-foreground hover:border-foreground transition-colors"
              aria-label="Toggle theme"
            >
              {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            <Link to="/signin" className="h-10 px-4 rounded-md bg-energy text-energy-foreground inline-flex items-center gap-2 text-sm font-semibold hover:brightness-105 transition">
              Open RepTrack
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </header>

      <main>
        <section className="px-5 md:px-6 pt-16 md:pt-24 pb-16 md:pb-24">
          <div className="mx-auto max-w-6xl grid lg:grid-cols-[0.95fr_1.05fr] gap-12 lg:gap-16 items-center">
            <div>
              <h1 className="text-[44px] leading-[1] md:text-6xl lg:text-[68px] max-w-[760px]">
                RepTrack already <em>knows the plan.</em>
              </h1>
              <p className="mt-7 text-sm md:text-base leading-relaxed text-muted-foreground max-w-xl">
                Train, eat, recover and log what actually happened. RepTrack handles the administration underneath and keeps the next decision obvious.
              </p>

              <div className="mt-8 flex flex-col sm:flex-row gap-3">
                <Link to="/signin" className="min-h-12 px-5 rounded-md bg-energy text-energy-foreground inline-flex items-center justify-center gap-2 text-sm font-semibold hover:brightness-105 transition">
                  Start using RepTrack
                  <ArrowRight className="h-4 w-4" />
                </Link>
                <a href="#product" className="min-h-12 px-5 rounded-md border border-input inline-flex items-center justify-center gap-2 text-sm font-semibold hover:border-foreground transition-colors">
                  See how it works
                  <ChevronRight className="h-4 w-4" />
                </a>
              </div>

              <div className="mt-10 max-w-xl">
                <div className="edge mb-6" aria-hidden />
                <div className="grid sm:grid-cols-2 gap-3 text-sm text-muted-foreground">
                  <div className="flex items-center gap-2"><Check className="h-4 w-4 text-energy-ink" /> Fast set logging</div>
                  <div className="flex items-center gap-2"><Check className="h-4 w-4 text-energy-ink" /> Adaptive training context</div>
                  <div className="flex items-center gap-2"><Check className="h-4 w-4 text-energy-ink" /> Nutrition and recovery tracking</div>
                  <div className="flex items-center gap-2"><Check className="h-4 w-4 text-energy-ink" /> PWA with offline resilience</div>
                </div>
              </div>
            </div>

            <div className="relative">
              <TodayPreview />
            </div>
          </div>
        </section>

        <section className="border-y border-border px-5 md:px-6">
          <div className="mx-auto max-w-6xl grid md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-border">
            {[
              ['Today', 'What should I do now?'],
              ['Train', 'What is my next set?'],
              ['Progress', 'Is what I am doing working?'],
            ].map(([title, question], i) => (
              <div key={title} className={`py-6 md:px-8 ${i === 0 ? 'md:pl-0' : ''} ${i === 2 ? 'md:pr-0' : ''}`}>
                <div className="text-sm font-medium">{title}</div>
                <div className="serif text-2xl mt-2">{question}</div>
              </div>
            ))}
          </div>
        </section>

        <section id="product" className="px-5 md:px-6 py-20 md:py-28 scroll-mt-20">
          <div className="mx-auto max-w-6xl">
            <div className="max-w-2xl mb-12 md:mb-16">
              <h2 className="text-4xl md:text-5xl">Less software to manage. <em>More context when it matters.</em></h2>
              <p className="mt-6 text-sm md:text-base leading-relaxed text-muted-foreground">
                The app can know a lot without showing all of it at once. Each surface is designed around one immediate question.
              </p>
            </div>

            <div className="grid lg:grid-cols-2 gap-8 md:gap-10 items-start">
              <div>
                <h3 className="text-3xl mb-3">The next set stays obvious.</h3>
                <p className="text-sm text-muted-foreground leading-relaxed mb-6 max-w-lg">
                  Previous performance, today's target, actual values, PR context and rest timing stay in the same flow. You should not need to remember what the app already knows.
                </p>
                <TrainPreview />
              </div>

              <div className="lg:pt-20">
                <h3 className="text-3xl mb-3">Progress starts with an answer.</h3>
                <p className="text-sm text-muted-foreground leading-relaxed mb-6 max-w-lg">
                  Trends, workout comparisons, exercise progression, nutrition, sleep and activity are organized around whether the current approach is working.
                </p>
                <ProgressPreview />
              </div>
            </div>
          </div>
        </section>

        <section className="border-y border-border px-5 md:px-6 py-20 md:py-24">
          <div className="mx-auto max-w-6xl grid lg:grid-cols-[0.8fr_1.2fr] gap-10 lg:gap-20">
            <div>
              <h2 className="text-4xl">An autopilot <em>with a log underneath.</em></h2>
              <p className="mt-6 text-sm text-muted-foreground leading-relaxed">
                RepTrack proposes the sensible default, keeps control close and gets out of the way when nothing needs attention.
              </p>
            </div>

            <div className="divide-y divide-border border-y border-border">
              {principles.map((principle, i) => (
                <div key={principle} className="min-h-16 py-4 flex items-start gap-4">
                  <span className="text-xs text-muted-foreground tabular-nums w-5 pt-1">{String(i + 1).padStart(2, '0')}</span>
                  <span className="text-sm md:text-base leading-relaxed">{principle}</span>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="px-5 md:px-6 py-20 md:py-28">
          <div className="mx-auto max-w-3xl text-center">
            <Dumbbell className="h-6 w-6 mx-auto text-muted-foreground" />
            <h2 className="mt-6 text-4xl md:text-5xl">Your fitness data should reduce decisions, <em>not create more of them.</em></h2>
            <p className="mt-6 text-sm md:text-base text-muted-foreground max-w-2xl mx-auto leading-relaxed">
              Open RepTrack, see what matters now, log reality and move on.
            </p>
            <Link to="/signin" className="mt-8 min-h-12 px-6 rounded-md bg-energy text-energy-foreground inline-flex items-center justify-center gap-2 text-sm font-semibold hover:brightness-105 transition">
              Open RepTrack
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </section>
      </main>

      <footer className="px-5 md:px-6 pb-8">
        <div className="edge mx-auto max-w-6xl mb-8" aria-hidden />
        <div className="mx-auto max-w-6xl flex flex-col sm:flex-row items-center justify-between gap-4">
          <Logo size="sm" />
          <nav className="flex items-center gap-6 text-xs text-muted-foreground">
            <Link to="/privacy" className="u hover:text-foreground transition-colors">Privacy</Link>
            <Link to="/changelog" className="u hover:text-foreground transition-colors">Changelog</Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
