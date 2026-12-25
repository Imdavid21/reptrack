import type { ReactNode } from 'react';
import { useKeptState } from '@/hooks/useReturn';
import { formatNumber, withUnit } from '@/lib/dataroom/format';
import type { Span } from '@/lib/dataroom/ranges';
import { cn } from '@/lib/utils';
import { TimeChart, type ChartMark } from './TimeChart';

export interface Metric {
  /** Under the number, such as "Calories a day". */
  label: string;
  /** Average or total over the range. Null when it is not known. */
  value: number | null;
  /** Said in place of the number when it is not known. "No data" unless something else fits better. */
  unknown?: string;
  unit?: string;
  /** The number without its unit. */
  format?: (value: number) => string;
  /** A value on the scale of the chart, when the number is written in another way than the scale. */
  tick?: (value: number) => string;
  /** The line below, such as "goal 2,000". */
  context?: string;
  goal?: number | null;
  marks: ChartMark[];
  kind?: 'bars' | 'line';
  dots?: { day: number; value: number }[];
  /** Names the chart, such as "Calories a day, by week". */
  chart: string;
  /** Said above the chart while nothing is inspected. */
  summary: ReactNode;
}

/** The headline numbers of a page. Each one is also the switch that puts its history in the chart below. */
export function MetricExplorer({ days, span, metrics }: { days: string[]; span: Span; metrics: Metric[] }) {
  const [selected, setSelected] = useKeptState('metric', 0);
  const metric = metrics[selected] ?? metrics[0];
  const format = metric.format ?? formatNumber;
  const many = metrics.length > 4;
  return (
    <div className={cn('lg:grid lg:items-start lg:gap-8', many ? 'lg:grid-cols-[22rem_minmax(0,1fr)]' : 'lg:grid-cols-[13rem_minmax(0,1fr)]')}>
      <div role="group" aria-label="What the chart shows" className={cn('grid gap-2', metrics.length % 3 ? 'grid-cols-2' : 'grid-cols-3', many ? 'lg:grid-cols-2' : 'lg:grid-cols-1')}>
        {metrics.map((item, i) => {
          const on = item === metric;
          const quiet = on ? 'text-background/70' : 'text-muted-foreground';
          return (
            <button
              key={item.label}
              type="button"
              aria-pressed={on}
              onClick={() => setSelected(i)}
              className={cn('surface-card interactive-surface flex min-w-0 flex-col items-start px-3 py-2.5 text-left', on && 'border-foreground bg-foreground text-background hover:bg-foreground')}
            >
              <span className="max-w-full truncate text-xl font-bold leading-7 tracking-tight tabular-nums">
                {item.value === null ? <span className="text-base">{item.unknown ?? 'No data'}</span> : <>{(item.format ?? formatNumber)(item.value)}{item.unit && <span className={cn('text-sm font-medium tracking-normal', item.unit !== '%' && 'ml-1', quiet)}>{item.unit}</span>}</>}
              </span>
              <span className="text-sm font-medium leading-5">{item.label}</span>
              {item.context && <span className={cn('text-xs leading-4', quiet)}>{item.context}</span>}
            </button>
          );
        })}
      </div>
      <div className="mt-5 lg:mt-1">
        <TimeChart label={metric.chart} days={days} span={span} marks={metric.marks} kind={metric.kind} dots={metric.dots} goal={metric.goal} show={value => withUnit(format(value), metric.unit)} tick={metric.tick} summary={metric.summary} />
      </div>
    </div>
  );
}
