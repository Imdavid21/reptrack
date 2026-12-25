import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { dateLabels, niceTicks } from '@/lib/dataroom/axis';
import { capitalise, formatNumber } from '@/lib/dataroom/format';
import { formatSpan, type Span } from '@/lib/dataroom/ranges';
import { cn } from '@/lib/utils';
import { useSize } from './useSize';

export interface ChartMark extends Span {
  /** Null when it is not known. The chart leaves a gap there. */
  value: number | null;
  /** Said while the mark is inspected: after its value, such as "6 of 7 days logged", or why there is none. */
  note?: string;
}

interface TimeChartProps {
  /** Names the chart, such as "Calories a day, by week". */
  label: string;
  days: string[];
  /** Oldest first. A bar for each step of time, or a point for each reading of a line. */
  marks: ChartMark[];
  /** Time covered by the plot. Needed when readings do not fill the range. */
  span?: Span;
  kind?: 'bars' | 'line';
  /** Single readings behind a line. */
  dots?: { day: number; value: number }[];
  goal?: number | null;
  /** A value with its unit. */
  show: (value: number) => string;
  /** A value on the scale, without its unit. */
  tick?: (value: number) => string;
  /** Said above the plot while nothing is inspected. */
  summary: ReactNode;
  /** Sets the height of the plot. */
  className?: string;
}

const plain = (value: number) => formatNumber(value, 2);
const TOP = 8, LABELS = 22;
/** Closer than this to the goal, a number on the scale would run into the goal's own. */
const LABEL_ROOM = 14;
/** A goal far outside the values would flatten them, so it is left to the text. */
const GOAL_REACH = { bars: 2.5, line: 0.6 };

/**
 * One series over time. Point, tap, drag or use the arrow keys to read any value in the line above the plot, which a
 * finger never covers.
 */
export function TimeChart({ label, days, marks, span, kind = 'bars', dots, goal, show, tick = plain, summary, className = 'h-52 lg:h-72' }: TimeChartProps) {
  const box = useRef<HTMLDivElement>(null);
  const { width, height } = useSize(box);
  const readout = useId();
  const [picked, setPicked] = useState<number | null>(null);
  useEffect(() => setPicked(null), [marks]);
  const active = picked !== null && picked < marks.length ? picked : null;

  // A finger leaves its reading on screen, so a tap anywhere else has to clear it.
  useEffect(() => {
    if (active === null) return;
    const clear = (event: globalThis.PointerEvent) => { if (!box.current?.contains(event.target as Node)) setPicked(null); };
    document.addEventListener('pointerdown', clear);
    return () => document.removeEventListener('pointerdown', clear);
  }, [active]);

  const plot = useMemo(() => {
    const values = [...marks.flatMap(mark => mark.value ?? []), ...(dots ?? []).map(dot => dot.value)];
    if (!values.length || !width) return null;
    // Bars that are all zero still need room above them.
    const top = Math.max(...values) || Number(kind === 'bars'), bottom = kind === 'bars' ? 0 : Math.min(...values);
    const reach = kind === 'bars' ? top * GOAL_REACH.bars : (top - bottom || 1) * GOAL_REACH.line;
    const goalFits = goal != null && (kind === 'bars' ? goal <= reach : goal >= bottom - reach && goal <= top + reach);
    const reached = goalFits ? [...values, goal] : values;
    const ticks = niceTicks(goalFits ? Math.min(bottom, goal) : bottom, goalFits ? Math.max(top, goal) : top, height > 180 ? 4 : 3, reached.every(Number.isInteger));
    const low = ticks[0], high = ticks[ticks.length - 1];
    const from = span?.from ?? marks[0].from, to = span?.to ?? marks[marks.length - 1].to;
    const axis = Math.max(...[...ticks, ...(goalFits ? [goal] : [])].map(value => tick(value).length)) * 6.6 + 10;
    const perDay = (width - axis) / (to - from + 1);
    const base = height - LABELS;
    const y = (value: number) => TOP + (high - value) / (high - low) * (base - TOP);
    /** Left edge of a day. */
    const x = (day: number) => (day - from) * perDay;
    const shapes = marks.map(mark => {
      const slot = x(mark.to + 1) - x(mark.from);
      return { ...mark, left: x(mark.from), slot, centre: x(mark.from) + slot / 2, bar: Math.max(1, Math.min(slot - Math.max(1, Math.min(slot * 0.28, 8)), 28)) };
    });
    return { ticks, base, y, x, perDay, shapes, right: width - axis, goal: goalFits ? goal : null, labels: dateLabels(days, { from, to }, perDay) };
  }, [marks, span, dots, width, kind, goal, height, tick, days]);

  const inspect = (event: PointerEvent<HTMLDivElement>) => {
    if (!plot || !box.current) return;
    const at = event.clientX - box.current.getBoundingClientRect().left;
    let nearest = 0;
    plot.shapes.forEach((shape, i) => { if (Math.abs(shape.centre - at) < Math.abs(plot.shapes[nearest].centre - at)) nearest = i; });
    setPicked(nearest);
  };
  const onKeyDown = (event: KeyboardEvent) => {
    const last = marks.length - 1;
    const next = { ArrowLeft: Math.max(0, (active ?? last + 1) - 1), ArrowRight: Math.min(last, (active ?? last) + 1), Home: 0, End: last, Escape: null }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    setPicked(next);
  };

  const mark = active === null ? null : marks[active];
  const shape = plot && active !== null ? plot.shapes[active] : null;
  const hasValues = marks.some(item => item.value !== null) || Boolean(dots?.length);
  const isPartial = marks.some(item => item.note);
  return (
    <div>
      <p id={readout} aria-live="polite" className="type-supporting min-h-5 tabular-nums">
        {mark
          ? <><span className="font-semibold text-foreground">{mark.value !== null ? show(mark.value) : capitalise(mark.note ?? 'nothing logged')}</span>{' | '}{formatSpan(days, mark)}{mark.value !== null && mark.note && <>{' | '}{mark.note}</>}</>
          : summary}
      </p>
      <div
        ref={box}
        role="group"
        tabIndex={hasValues ? 0 : undefined}
        aria-label={`${label}. Chart, use the arrow keys to read each value.`}
        aria-describedby={readout}
        onPointerMove={inspect}
        onPointerDown={inspect}
        onPointerLeave={event => { if (event.pointerType === 'mouse') setPicked(null); }}
        onKeyDown={onKeyDown}
        onBlur={() => setPicked(null)}
        className={cn('relative mt-3 w-full touch-pan-y select-none rounded-lg', className)}
      >
        {!hasValues && <p className="flex h-full items-center justify-center rounded-lg bg-muted/50 px-6 text-center text-sm text-muted-foreground">{isPartial ? 'Too little is logged in this range to show this.' : 'Nothing logged in this range.'}</p>}
        {plot && (
          <svg width={width} height={height} className="block overflow-visible text-foreground" aria-hidden>
            {plot.ticks.map(value => (
              <g key={value}>
                <line x1={0} x2={plot.right} y1={plot.y(value)} y2={plot.y(value)} stroke="hsl(var(--border))" strokeOpacity={value === plot.ticks[0] ? 1 : 0.6} />
                {(plot.goal === null || Math.abs(plot.y(value) - plot.y(plot.goal)) >= LABEL_ROOM) && <text x={width} y={plot.y(value) + 4} textAnchor="end" fontSize={11} className="fill-muted-foreground tabular-nums">{tick(value)}</text>}
              </g>
            ))}
            {plot.labels.map(item => (
              <text key={item.day} x={item.centred ? plot.x(item.day) + plot.perDay / 2 : plot.x(item.day)} y={height - 5} textAnchor={item.centred ? labelAnchor(plot.x(item.day) + plot.perDay / 2, plot.right) : 'start'} fontSize={11} className="fill-muted-foreground">{item.text}</text>
            ))}

            {kind === 'bars' && plot.shapes.map((item, i) => item.value !== null && (
              <path key={item.from} d={barPath(item.centre - item.bar / 2, plot.y(item.value), item.bar, plot.base)} fill="currentColor" opacity={active === null || active === i ? 1 : 0.3} />
            ))}
            {plot.goal !== null && <>
              <line x1={0} x2={plot.right} y1={plot.y(plot.goal)} y2={plot.y(plot.goal)} stroke="hsl(var(--background))" strokeWidth={3} strokeOpacity={0.7} />
              <line x1={0} x2={plot.right} y1={plot.y(plot.goal)} y2={plot.y(plot.goal)} className="stroke-muted-foreground" strokeWidth={1.5} strokeDasharray="4 4" />
              <text x={width} y={plot.y(plot.goal) + 4} textAnchor="end" fontSize={11} fontWeight={700} className="fill-foreground tabular-nums">{tick(plot.goal)}</text>
            </>}

            {kind === 'line' && <>
              {dots?.map(dot => <circle key={dot.day} cx={plot.x(dot.day) + plot.perDay / 2} cy={plot.y(dot.value)} r={2} className="fill-muted-foreground" opacity={0.5} />)}
              {shape && <line x1={shape.centre} x2={shape.centre} y1={TOP} y2={plot.base} stroke="currentColor" strokeOpacity={0.35} />}
              <path d={linePath(plot.shapes, plot.y)} fill="none" stroke="currentColor" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
              {plot.shapes.map((item, i) => item.value !== null && (i === active || (!dots && marks.length <= 40) || i === marks.length - 1) && (
                <circle key={item.from} cx={item.centre} cy={plot.y(item.value)} r={i === active ? 5.5 : 4} fill="currentColor" stroke="hsl(var(--background))" strokeWidth={2} />
              ))}
            </>}
          </svg>
        )}
      </div>
    </div>
  );
}

/** Keeps the outermost date labels inside the plot. */
const labelAnchor = (x: number, right: number) => (x < 18 ? 'start' : x > right - 18 ? 'end' : 'middle');

/** A bar that is square at the baseline and rounded at its value. A logged zero stays visible as a thin line. */
function barPath(x: number, top: number, width: number, base: number): string {
  const y = Math.min(top, base - 1.5);
  const radius = Math.min(4, width / 2, base - y);
  return `M${x} ${base}V${y + radius}Q${x} ${y} ${x + radius} ${y}H${x + width - radius}Q${x + width} ${y} ${x + width} ${y + radius}V${base}Z`;
}

/** Straight lines between values, broken wherever a value is missing. */
function linePath(shapes: { centre: number; value: number | null }[], y: (value: number) => number): string {
  let path = '', joined = false;
  for (const { centre, value } of shapes) {
    if (value !== null) path += `${joined ? 'L' : 'M'}${centre.toFixed(1)} ${y(value).toFixed(1)}`;
    joined = value !== null;
  }
  return path;
}
