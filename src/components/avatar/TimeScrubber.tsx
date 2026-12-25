import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { format } from 'date-fns';
import { parseDateKey } from '@/lib/dateKey';
import { formatFixed, formatFullDay, formatNumber } from '@/lib/dataroom/format';
import type { BodyTimeline } from '@/lib/avatar/timeline';

const PLOT_TOP = 14, PLOT_HEIGHT = 46, HEIGHT = 84;
const EDGE = 8, GOAL_WIDTH = 46;

interface TimeScrubberProps {
  timeline: BodyTimeline;
  /** Day index. Past the last day it is the way to the goal, which sits at `last + 1`. */
  position: number;
  /** Follows a finger. */
  onScrub: (position: number) => void;
  /** Goes there with a transition. */
  onJump: (position: number) => void;
}

/** The weight curve doubles as the control: every point on it is a day the body can stand at. */
export function TimeScrubber({ timeline, position, onScrub, onJump }: TimeScrubberProps) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const clip = useId();
  const drag = useRef<{ x: number; moved: boolean } | null>(null);
  const { days, weight, weighIns, checkins, goal } = timeline;
  const last = days.length - 1;

  useEffect(() => {
    if (!box.current) return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(box.current);
    return () => observer.disconnect();
  }, []);

  const plot = useMemo(() => {
    const span = Math.max(1, width - EDGE * 2 - (goal ? GOAL_WIDTH : 0));
    const all = [...weight, ...weighIns.map(entry => entry.kg), ...(goal ? [goal.weightKg] : [])];
    const low = Math.min(...all), high = Math.max(...all);
    const x = (day: number) => EDGE + day / Math.max(1, last) * span;
    const y = (kg: number) => PLOT_TOP + (high - kg) / Math.max(1, high - low) * PLOT_HEIGHT;
    /** Names an end of the curve on whichever side of it is empty. */
    const beside = (kg: number) => y(kg) + (y(kg) > PLOT_TOP + PLOT_HEIGHT / 2 ? -9 : 17);
    return { span, x, y, beside, path: Array.from(weight, (kg, day) => `${day ? 'L' : 'M'}${x(day).toFixed(1)} ${y(kg).toFixed(1)}`).join('') };
  }, [width, weight, weighIns, goal, last]);

  const months = useMemo(() => monthLabels(days, plot.span), [days, plot.span]);

  const towardGoal = Math.max(0, position - last);
  const day = Math.min(last, position);
  const goalX = width - 14;
  const kgAt = (at: number) => weight[Math.floor(at)] + (weight[Math.ceil(at)] - weight[Math.floor(at)]) * (at % 1);
  const markerX = plot.x(day) + (goal ? (goalX - plot.x(last)) * towardGoal : 0);
  const markerY = plot.y(kgAt(day)) + (goal ? (plot.y(goal.weightKg) - plot.y(weight[last])) * towardGoal : 0);
  const today = Math.round(day);

  const positionAt = (clientX: number) => {
    const at = clientX - (box.current?.getBoundingClientRect().left ?? 0);
    if (goal && at > plot.x(last) + GOAL_WIDTH * 0.4) return last + 1;
    return Math.max(0, Math.min(last, Math.round((at - EDGE) / plot.span * last)));
  };

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (!event.isPrimary || event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { x: event.clientX, moved: false };
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const state = drag.current;
    if (!state || !event.isPrimary) return;
    // Waiting for sideways movement keeps a page scroll that starts here from changing the date.
    if (!state.moved && Math.abs(event.clientX - state.x) < 5) return;
    state.moved = true;
    onScrub(positionAt(event.clientX));
  };
  const onPointerUp = (event: PointerEvent<HTMLDivElement>) => {
    if (drag.current && !drag.current.moved) onJump(positionAt(event.clientX));
    drag.current = null;
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const end = goal ? last + 1 : last;
    const at = towardGoal ? last + 1 : today;
    const next = {
      ArrowLeft: at - 1, ArrowDown: at - 1, ArrowRight: at + 1, ArrowUp: at + 1,
      PageDown: Math.min(at, last) - 30, PageUp: Math.min(last, at + 30), Home: 0, End: last,
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    onScrub(Math.max(0, Math.min(end, next)));
  };

  return (
    <div
      ref={box}
      role="slider"
      tabIndex={0}
      aria-label="Date"
      aria-valuemin={0}
      aria-valuemax={goal ? last + 1 : last}
      aria-valuenow={towardGoal ? last + 1 : today}
      aria-valuetext={towardGoal && goal ? `Goal, ${formatFixed(goal.weightKg, 1)} kg` : `${formatFullDay(days[today])}, ${formatFixed(weight[today], 1)} kg`}
      className="relative min-w-0 flex-1 cursor-pointer touch-pan-y select-none rounded-lg"
      style={{ height: HEIGHT }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={() => { drag.current = null; }}
      onKeyDown={onKeyDown}
    >
      {width > 0 && (
        <svg width={width} height={HEIGHT} className="block text-foreground" aria-hidden>
          <clipPath id={clip}><rect x={0} y={0} width={plot.x(day)} height={HEIGHT} /></clipPath>
          {weighIns.map((entry, i) => <circle key={i} cx={plot.x(entry.day)} cy={plot.y(entry.kg)} r={1.1} className="fill-muted-foreground" opacity={0.45} />)}
          <path d={plot.path} fill="none" stroke="hsl(var(--border))" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
          <path d={plot.path} fill="none" stroke="currentColor" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" clipPath={`url(#${clip})`} />
          {goal && <>
            <line x1={plot.x(last)} y1={plot.y(weight[last])} x2={goalX} y2={plot.y(goal.weightKg)} className="stroke-muted-foreground" strokeWidth={1.5} strokeDasharray="2 4" strokeLinecap="round" />
            <circle cx={goalX} cy={plot.y(goal.weightKg)} r={4} fill="hsl(var(--background))" className="stroke-muted-foreground" strokeWidth={1.5} />
          </>}
          {checkins.map(checkin => <circle key={checkin.day} cx={plot.x(checkin.day)} cy={plot.y(weight[checkin.day])} r={3.5} fill="hsl(var(--background))" stroke="currentColor" strokeWidth={1.5} />)}
          <line x1={markerX} y1={PLOT_TOP - 8} x2={markerX} y2={PLOT_TOP + PLOT_HEIGHT + 6} stroke="currentColor" strokeWidth={1} opacity={0.35} />
          <circle cx={markerX} cy={markerY} r={6} fill="currentColor" stroke="hsl(var(--background))" strokeWidth={2} />
          <text x={EDGE - 2} y={plot.beside(weight[0])} fontSize={11} fontWeight={500} className="fill-muted-foreground">{Math.round(weight[0])}</text>
          {goal && !towardGoal && <text x={width - 1} y={plot.beside(goal.weightKg)} textAnchor="end" fontSize={11} fontWeight={500} className="fill-muted-foreground">{formatNumber(goal.weightKg, 1)}</text>}
          {months.map(month => (
            <text key={month.start} x={plot.x(month.middle)} y={HEIGHT - 4} textAnchor="middle" fontSize={11} fontWeight={!towardGoal && days[today].startsWith(month.start.slice(0, 7)) ? 700 : 500} className={!towardGoal && days[today].startsWith(month.start.slice(0, 7)) ? 'fill-foreground' : 'fill-muted-foreground'}>{month.label}</text>
          ))}
          {goal && <text x={width - 1} y={HEIGHT - 4} textAnchor="end" fontSize={11} fontWeight={towardGoal ? 700 : 500} className={towardGoal ? 'fill-foreground' : 'fill-muted-foreground'}>Goal</text>}
        </svg>
      )}
    </div>
  );
}

/** One label per month, thinned out when months get too narrow. A January names its year once there is more than one. */
function monthLabels(days: string[], span: number) {
  const months: { start: string; from: number; to: number }[] = [];
  days.forEach((key, day) => {
    if (months.at(-1)?.start.slice(0, 7) !== key.slice(0, 7)) months.push({ start: key, from: day, to: day });
    months[months.length - 1].to = day;
  });
  const monthWidth = span / Math.max(1, days.length / 30.4);
  const every = [1, 2, 3, 6, 12].find(step => monthWidth * step >= 16) ?? 12;
  const severalYears = days[0].slice(0, 4) !== days[days.length - 1].slice(0, 4);
  return months
    .filter(month => (Number(month.start.slice(5, 7)) - 1) % every === 0 && (month.to - month.from + 1) / 30.4 * monthWidth > 7)
    .map(month => {
      const date = parseDateKey(month.start);
      const label = severalYears && date.getMonth() === 0 ? format(date, "''yy") : format(date, monthWidth * every > 34 ? 'MMM' : 'MMMMM');
      return { start: month.start, middle: (month.from + month.to) / 2, label };
    });
}
