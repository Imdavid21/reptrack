import { cn } from '@/lib/utils';

/** A row of small bars without axes, the newest in full ink. A missing value is a bare baseline, not a bar of no height. */
export function MiniBars({ values, className = 'h-7' }: { values: (number | null)[]; className?: string }) {
  const top = Math.max(...values.map(value => value ?? 0));
  return (
    <span aria-hidden className={cn('flex w-full items-end', values.length > 20 ? 'gap-px' : 'gap-[3px]', className)}>
      {values.map((value, i) => (
        <span
          key={i}
          className={value ? cn('min-h-[3px] flex-1 rounded-t-[2px]', i === values.length - 1 ? 'bg-foreground' : 'bg-foreground/25') : 'h-px flex-1 bg-border'}
          style={value ? { height: `${value / top * 100}%` } : undefined}
        />
      ))}
    </span>
  );
}

export interface Bar {
  label: string;
  /** Null when there is nothing to compare. */
  value: number | null;
  /** The value as it is read, such as "4 / 8". */
  text: string;
  /** Marked on the bar as a line. */
  target?: number;
}

/** A handful of things against each other on one scale, with every value written out. */
export function BarList({ label, bars }: { /** Names the comparison. */ label: string; bars: Bar[] }) {
  const top = Math.max(...bars.flatMap(bar => [bar.value ?? 0, bar.target ?? 0])) || 1;
  return (
    <table aria-label={label} className="w-full">
      <tbody>
        {bars.map(bar => (
          <tr key={bar.label}>
            <th scope="row" className="whitespace-nowrap py-1.5 pr-4 text-left text-sm font-medium">{bar.label}</th>
            <td className="w-full" aria-hidden>
              <div className="relative h-2 rounded-full bg-foreground/10">
                {bar.value !== null && bar.value > 0 && <div className="h-full min-w-2 rounded-full bg-foreground" style={{ width: `${bar.value / top * 100}%` }} />}
                {bar.target !== undefined && <div className="absolute -bottom-[3px] -top-[3px] w-0.5 -translate-x-1/2 rounded-full bg-foreground outline outline-2 outline-background" style={{ left: `${bar.target / top * 100}%` }} />}
              </div>
            </td>
            <td className={cn('whitespace-nowrap py-1.5 pl-4 text-right text-sm tabular-nums', bar.value === null ? 'text-muted-foreground' : 'font-semibold')}>{bar.text}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** The course of a value in the space of a word. Read the figure beside it; the line only shows its direction. */
export function Sparkline({ points }: { points: { x: number; y: number }[] }) {
  if (points.length < 2) return null;
  const width = 64, height = 24, inset = 3;
  const xs = points.map(point => point.x), ys = points.map(point => point.y);
  const left = Math.min(...xs), right = Math.max(...xs), low = Math.min(...ys), high = Math.max(...ys);
  const at = ({ x, y }: { x: number; y: number }) => [
    inset + (x - left) / (right - left || 1) * (width - 2 * inset),
    high === low ? height / 2 : inset + (high - y) / (high - low) * (height - 2 * inset),
  ];
  const [endX, endY] = at(points[points.length - 1]);
  return (
    <svg width={width} height={height} className="shrink-0" aria-hidden>
      <polyline points={points.map(point => at(point).map(value => value.toFixed(1)).join(',')).join(' ')} fill="none" stroke="currentColor" strokeOpacity={0.45} strokeWidth={1.5} strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={endX} cy={endY} r={2.5} fill="currentColor" />
    </svg>
  );
}
