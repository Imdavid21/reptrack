import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { WorkoutRating } from '@/lib/workoutRating';
import { Button } from '@/components/ui/button';

const CONFIDENCE_LABEL: Record<WorkoutRating['confidence'], string> = {
  high: 'High confidence',
  moderate: 'Moderate confidence',
  low: 'Low confidence',
};

export function SessionRatingCard({ rating }: { rating: WorkoutRating }) {
  const [showDimensions, setShowDimensions] = useState(false);
  const circumference = 2 * Math.PI * 42;
  const progress = Math.max(0, Math.min(100, rating.score)) / 100;
  const rawScore = rating.dimensions.reduce((sum, dimension) => sum + dimension.score, 0);
  const gaps = [...rating.dimensions].filter(dimension => dimension.score < dimension.max).sort((a, b) => (b.max - b.score) - (a.max - a.score));

  return (
    <section className="min-w-0 border-y border-border py-5 sm:py-6" aria-label="Session rating">
      <div className="flex items-center gap-4 sm:gap-5">
        <div className="relative h-[104px] w-[104px] shrink-0">
          <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90" aria-hidden="true">
            <circle cx="50" cy="50" r="42" fill="none" strokeWidth="8" className="stroke-muted" />
            <circle
              cx="50" cy="50" r="42" fill="none" strokeWidth="8" strokeLinecap="round"
              className="stroke-success motion-safe:transition-[stroke-dashoffset] motion-safe:duration-700"
              strokeDasharray={circumference}
              strokeDashoffset={circumference * (1 - progress)}
            />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <div className="text-3xl font-semibold tabular-nums leading-none">{rating.score}</div>
            <div className="type-caption mt-0.5">out of 100</div>
          </div>
        </div>
        <div className="min-w-0 flex-1">
          <h2 className="text-lg font-semibold leading-tight">{rating.label}</h2>
          <p className="mt-2 text-xs leading-relaxed text-muted-foreground">{CONFIDENCE_LABEL[rating.confidence]}{rating.provisional ? ' · Provisional' : ''}</p>
        </div>
      </div>

      <div className="mt-5 space-y-2" aria-label="Score explanation">
        <h3 className="text-sm font-semibold">Why {rating.score} out of 100</h3>
        <p className="text-sm leading-relaxed text-muted-foreground">Seven categories earned {rawScore} of 100 points.{rawScore > rating.score ? ` A safety cap reduced the final score to ${rating.score} because high pain was reported.` : ` ${100 - rawScore} points were not awarded.`}</p>
        <ul className="space-y-2">
          {gaps.slice(0, 3).map(dimension => <li key={dimension.key} className="grid grid-cols-[minmax(0,1fr)_auto] gap-3 text-sm leading-relaxed"><span className="min-w-0 break-words"><span className="font-medium">{dimension.label}</span><span className="text-muted-foreground">: {dimension.note}.</span></span><span className="shrink-0 tabular-nums text-muted-foreground">−{dimension.max - dimension.score} pts</span></li>)}
        </ul>
        {rating.provisional && <p className="text-xs leading-relaxed text-muted-foreground">Missing or inferred evidence makes this score provisional, not a verified technique assessment.</p>}
      </div>

      {(rating.wins.length > 0 || rating.issues.length > 0) && (
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          {rating.wins.length > 0 && (
            <div>
              <h3 className="type-caption">What worked</h3>
              <ul className="mt-1.5 space-y-1.5">
                {rating.wins.map(win => <li key={win} className="text-sm leading-snug">{win}</li>)}
              </ul>
            </div>
          )}
          {rating.issues.length > 0 && (
            <div>
              <h3 className="type-caption">What to watch</h3>
              <ul className="mt-1.5 space-y-1.5">
                {rating.issues.map(issue => <li key={issue} className="text-sm leading-snug">{issue}</li>)}
              </ul>
            </div>
          )}
        </div>
      )}

      {rating.correction && (
        <div className="mt-4 border-l-2 border-border pl-3">
          <h3 className="type-caption">Next session correction</h3>
          <p className="mt-1 text-sm font-medium leading-snug">{rating.correction}</p>
        </div>
      )}

      <Button
        variant="outline"
        type="button"
        onClick={() => setShowDimensions(value => !value)}
        aria-expanded={showDimensions}
        className="mt-4 flex min-h-11 w-full items-center justify-between rounded-xl border border-border px-3 text-sm font-semibold"
      >
        Score breakdown
        <ChevronDown className={cn('h-4 w-4 transition-transform', showDimensions && 'rotate-180')} />
      </Button>

      {showDimensions && (
        <ul className="mt-3 space-y-3">
          {rating.dimensions.map(dimension => (
            <li key={dimension.key}>
              <div className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-3">
                <span className="min-w-0 text-sm font-medium">{dimension.label}</span>
                <span className="shrink-0 text-sm font-semibold tabular-nums">{dimension.score}/{dimension.max}</span>
              </div>
              <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-muted">
                <div className="h-full rounded-full bg-foreground" style={{ width: `${(dimension.score / dimension.max) * 100}%` }} />
              </div>
              <p className="type-caption mt-1">{dimension.note}</p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
