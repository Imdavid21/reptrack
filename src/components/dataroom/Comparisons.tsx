import { formatChange, formatMinutes, formatNumber, formatSigned } from '@/lib/dataroom/format';
import { ENOUGH, type Outcome, type Pattern } from '@/lib/dataroom/patterns';

const SAID: Record<Outcome, { what: string; unit: string; value: (mean: number) => string }> = {
  lifts: { what: 'Strength against your usual for the same lift at the time', unit: 'day', value: formatChange },
  weight: { what: 'Change on the scale over a week', unit: 'week', value: kg => `${formatSigned(kg, 1)} kg` },
  food: { what: 'Calories a day', unit: 'day', value: kcal => `${formatNumber(kcal)} kcal` },
  sleep: { what: 'Sleep a night', unit: 'night', value: hours => formatMinutes(hours * 60) },
};

const howMany = (count: number, outcome: Outcome) => `${count < ENOUGH ? `${count} of ${ENOUGH}` : formatNumber(count)} ${SAID[outcome].unit}s`;

/** The links that were found, with both averages drawn from the same zero. */
export function Links({ patterns }: { patterns: Pattern[] }) {
  return (
    <ul className="divide-y divide-border">
      {patterns.map(({ title, outcome, sides }) => {
        const means = sides.map(side => side.mean ?? 0), top = Math.max(...means.map(Math.abs)) || 1;
        // Zero is in the middle only when the averages lie on different sides of it.
        const room = means[0] * means[1] < 0 ? 50 : 100;
        return (
          <li key={title} className="p-4">
            <h3 className="text-base font-semibold">{title}</h3>
            <p className="type-supporting mt-0.5">{SAID[outcome].what}</p>
            <dl className="mt-3 space-y-3 text-sm tabular-nums">
              {sides.map(({ label, count }, i) => (
                <div key={label}>
                  <div className="flex items-baseline justify-between gap-3">
                    <dt>{label} <span className="text-muted-foreground">| {howMany(count, outcome)}</span></dt>
                    <dd className="text-base font-bold">{SAID[outcome].value(means[i])}</dd>
                  </div>
                  <div aria-hidden className="relative mt-1.5 h-2 rounded-full bg-foreground/10">
                    <div className="absolute h-full rounded-full bg-foreground" style={{ width: `${Math.abs(means[i]) / top * room}%`, [room === 50 && means[i] < 0 ? 'right' : 'left']: `${100 - room}%` }} />
                    {room === 50 && <div className="absolute -bottom-[3px] -top-[3px] left-1/2 w-0.5 -translate-x-1/2 rounded-full bg-foreground outline outline-2 outline-background" />}
                  </div>
                </div>
              ))}
            </dl>
          </li>
        );
      })}
    </ul>
  );
}

/** Two kinds of days or weeks against each other: how many there were of each, and their average. */
export function Comparisons({ patterns }: { patterns: Pattern[] }) {
  return (
    <ul className="divide-y divide-border">
      {patterns.map(({ title, outcome, verdict, sides }) => (
        <li key={title} className="px-4 py-3">
          <table className="w-full table-fixed text-sm tabular-nums">
            <caption className="pb-1 text-left font-semibold">{title}</caption>
            <tbody>
              {sides.map(({ label, count, mean }) => (
                <tr key={label}>
                  <th scope="row" className="w-1/2 px-0 py-0.5 text-left font-normal">{label}</th>
                  <td className="px-0 py-0.5 text-muted-foreground">{howMany(count, outcome)}</td>
                  {verdict !== 'thin' && mean !== null && <td className="px-0 py-0.5 text-right font-semibold">{SAID[outcome].value(mean)}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </li>
      ))}
    </ul>
  );
}
