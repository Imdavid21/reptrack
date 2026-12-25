import { liftsAt, middleGain, setsInWindow, type BodyTimeline, type InkLayer } from '@/lib/avatar/timeline';
import type { BodyRegion } from '@/lib/avatar/bodyMesh';
import { LANDMARKS } from '@/lib/muscleInsights';
import { formatChange, formatNumber } from '@/lib/dataroom/format';
import { dayLabel } from '@/lib/dataroom/records';

/** What the lines on the body can stand for. The first sentence explains the numbers, the second the lines. */
export const LAYERS: { key: InkLayer; label: string; legend: (timeline: BodyTimeline) => string }[] = [
  { key: 'week', label: '7 days', legend: () => 'Sets in 7 days against the weekly target. Thicker lines are closer to it.' },
  { key: 'strength', label: 'Strength', legend: () => "Strength against each lift's first 4 weeks. Lines are thickest at +100%." },
  { key: 'total', label: 'All time', legend: timeline => `Sets since ${dayLabel(timeline.days, 0)}. Lines are thickest when every week hit its target.` },
];

export interface LayerReading { value: string; context: string }

/** The figure behind a muscle's lines, in words. */
export function readLayer(timeline: BodyTimeline, layer: InkLayer, region: BodyRegion, day: number): LayerReading {
  if (layer === 'strength') {
    const gain = middleGain(liftsAt(timeline, day, region));
    return gain === null ? { value: 'Not yet', context: 'strength' } : { value: formatChange(gain), context: 'strength' };
  }
  if (layer === 'total') return { value: formatNumber(setsInWindow(timeline, region, day, timeline.days.length)), context: 'sets in all' };
  return { value: `${formatNumber(setsInWindow(timeline, region, day), 1)} / ${LANDMARKS[region].mav}`, context: 'sets in 7 days' };
}
