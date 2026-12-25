import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { BODY_REGIONS } from '@/lib/avatar/bodyMesh';
import { BarList } from './Bars';
import { MetricExplorer, type Metric } from './MetricExplorer';
import { MuscleDetail, MuscleGrid } from './MuscleGrid';
import { OpenRow, Row, RowList } from './Rows';
import { TimeChart, type ChartMark } from './TimeChart';

const DAYS = Array.from({ length: 21 }, (_, i) => new Date(Date.UTC(2030, 0, 1 + i)).toISOString().slice(0, 10));
const WEEKS: ChartMark[] = [
  { from: 0, to: 6, value: 1800, note: '5 of 7 days logged' },
  { from: 7, to: 13, value: null },
  { from: 14, to: 20, value: 2200 },
];

beforeAll(() => {
  // jsdom has no PointerEvent, and without one a fired event loses its coordinates.
  vi.stubGlobal('PointerEvent', class extends MouseEvent {
    readonly pointerType: string;
    constructor(type: string, init: PointerEventInit = {}) { super(type, init); this.pointerType = init.pointerType ?? 'touch'; }
  });
  vi.stubGlobal('ResizeObserver', class {
    constructor(private readonly callback: ResizeObserverCallback) {}
    observe(target: Element) { this.callback([{ target, contentRect: { width: 350, height: 200 } } as unknown as ResizeObserverEntry], this as unknown as ResizeObserver); }
    unobserve() {}
    disconnect() {}
  });
});

const chart = (props: Partial<Parameters<typeof TimeChart>[0]> = {}) => render(<TimeChart label="Calories a day, by week" days={DAYS} marks={WEEKS} show={value => `${value} kcal`} summary="2,000 kcal a day" {...props} />);
const readout = () => document.querySelector('[aria-live="polite"]')?.textContent;

describe('time chart', () => {
  it('reads out each value, and says when a week has none', () => {
    chart();
    const plot = screen.getByRole('group', { name: /Calories a day, by week/ });
    expect(readout()).toBe('2,000 kcal a day');
    fireEvent.keyDown(plot, { key: 'ArrowLeft' });
    expect(readout()).toBe('2200 kcal | Jan 15 – 21');
    fireEvent.keyDown(plot, { key: 'ArrowLeft' });
    expect(readout()).toBe('Nothing logged | Jan 8 – 14');
    fireEvent.keyDown(plot, { key: 'Home' });
    expect(readout()).toBe('1800 kcal | Jan 1 – 7 | 5 of 7 days logged');
    fireEvent.keyDown(plot, { key: 'Escape' });
    expect(readout()).toBe('2,000 kcal a day');
  });

  it('follows a finger and lets go when another part of the page is touched', () => {
    chart();
    const plot = screen.getByRole('group', { name: /Calories/ });
    fireEvent.pointerDown(plot, { clientX: 10 });
    expect(readout()).toContain('1800 kcal');
    fireEvent.pointerMove(plot, { clientX: 300 });
    expect(readout()).toContain('2200 kcal');
    fireEvent.pointerDown(document.body);
    expect(readout()).toBe('2,000 kcal a day');
  });

  it('keeps a reading when a finger lifts, and drops it when a mouse leaves', () => {
    chart();
    const plot = screen.getByRole('group', { name: /Calories/ });
    fireEvent.pointerDown(plot, { clientX: 300 });
    fireEvent.pointerOut(plot, { pointerType: 'touch', relatedTarget: document.body });
    expect(readout()).toContain('2200 kcal');
    fireEvent.pointerOut(plot, { pointerType: 'mouse', relatedTarget: document.body });
    expect(readout()).toBe('2,000 kcal a day');
  });

  it('draws no bar for a missing week and breaks a line there', () => {
    const { container, unmount } = chart();
    expect(container.querySelectorAll('path')).toHaveLength(2);
    unmount();
    const line = chart({ kind: 'line' }).container.querySelector('path');
    expect(line?.getAttribute('d')?.match(/M/g)).toHaveLength(2);
  });

  it('leaves out a goal that would flatten the values', () => {
    expect(chart({ goal: 2500 }).container.querySelector('[stroke-dasharray]')).not.toBeNull();
    expect(chart({ goal: 20000 }).container.querySelector('[stroke-dasharray]')).toBeNull();
  });

  const scale = (container: HTMLElement) => [...container.querySelectorAll('text[text-anchor="end"]')].map(text => text.textContent);

  it('counts in whole numbers, and hides a number that would run into the goal', () => {
    const daily = (values: number[]) => values.map((value, day) => ({ from: day, to: day, value }));
    expect(scale(chart({ marks: daily([1, 0, 1, 1]) }).container).slice(0, 2)).toEqual(['0', '1']);
    expect(scale(chart({ marks: daily([6.5, 7.2, 9.1]), goal: 8 }).container)).not.toContain('7.5');
  });

  it('keeps bars that are all zero on the ground', () => {
    const { container } = chart({ marks: [{ from: 0, to: 0, value: 0 }, { from: 1, to: 1, value: 0 }] });
    expect(scale(container).slice(0, 2)).toEqual(['0', '1']);
    expect(container.querySelector('path')?.getAttribute('d')).toMatch(/^M\S+ 178V178/);
  });

  it('says so when the range is empty', () => {
    chart({ marks: WEEKS.map(({ from, to }) => ({ from, to, value: null })) });
    expect(screen.getByText('Nothing logged in this range.')).toBeInTheDocument();
  });

  it('gives the reason when something was logged and still has no value', () => {
    const partial = WEEKS.map(week => ({ ...week, value: null, note: '4 of 9 foods have a value' }));
    chart({ marks: partial });
    expect(screen.getByText('Too little is logged in this range to show this.')).toBeInTheDocument();
    fireEvent.keyDown(screen.getByRole('group'), { key: 'End' });
    expect(readout()).toBe('4 of 9 foods have a value | Jan 15 – 21');
  });
});

describe('metric explorer', () => {
  const metric = (label: string, value: number | null): Metric => ({ label, value, unit: 'g', marks: WEEKS, chart: `${label} a day`, summary: `about ${label}` });

  it('puts the chosen number in the chart', () => {
    render(<MemoryRouter><MetricExplorer days={DAYS} span={{ from: 0, to: 20 }} metrics={[metric('Protein', 160), metric('Fibre', null)]} /></MemoryRouter>);
    expect(readout()).toBe('about Protein');
    fireEvent.click(screen.getByRole('button', { name: /Fibre/ }));
    expect(screen.getByRole('button', { name: /Fibre/ })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: /Fibre/ })).toHaveTextContent('No data');
    expect(readout()).toBe('about Fibre');
  });
});

describe('lists', () => {
  it('open in steps and close again', () => {
    render(<MemoryRouter><RowList name="rows" items={Array.from({ length: 40 }, (_, i) => i)} keyOf={String} initial={5}>{item => <Row title={`Row ${item}`} />}</RowList></MemoryRouter>);
    expect(screen.getAllByRole('listitem')).toHaveLength(5);
    fireEvent.click(screen.getByRole('button', { name: 'Show 20 more' }));
    expect(screen.getAllByRole('listitem')).toHaveLength(25);
    fireEvent.click(screen.getByRole('button', { name: 'Show the last 15' }));
    expect(screen.getAllByRole('listitem')).toHaveLength(40);
    fireEvent.click(screen.getByRole('button', { name: 'Show fewer' }));
    expect(screen.getAllByRole('listitem')).toHaveLength(5);
  });

  it('open a row in place', () => {
    const onToggle = vi.fn();
    const row = (open: boolean) => <OpenRow title="Dec 24" value="2,150 kcal" open={open} onToggle={onToggle}>Lunch</OpenRow>;
    const { rerender } = render(row(false));
    expect(screen.queryByText('Lunch')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Dec 24/, expanded: false }));
    expect(onToggle).toHaveBeenCalledOnce();
    rerender(row(true));
    expect(document.getElementById(screen.getByRole('button', { expanded: true }).getAttribute('aria-controls') as string)).toHaveTextContent('Lunch');
  });

  it('write out every bar', () => {
    render(<BarList label="Sets" bars={[{ label: 'Lats', value: 4, text: '4 / 11', target: 11 }, { label: 'Calves', value: null, text: 'none' }]} />);
    expect(screen.getByRole('row', { name: /Lats/ })).toHaveTextContent('4 / 11');
    expect(screen.getByRole('row', { name: /Calves/ })).toHaveTextContent('none');
  });
});

describe('muscle grid', () => {
  const readings = new Map(BODY_REGIONS.map(region => [region, { value: '4 / 11', share: 4 / 11 }]));

  it('lists every muscle and opens one in place, with links to its lifts', () => {
    const onSelect = vi.fn();
    const { rerender } = render(<MuscleGrid readings={readings} selected={null} onSelect={onSelect} />);
    expect(screen.getAllByRole('button')).toHaveLength(BODY_REGIONS.length);
    fireEvent.click(screen.getByRole('button', { name: /^Lats/ }));
    expect(onSelect).toHaveBeenLastCalledWith('Lats');
    rerender(
      <MemoryRouter>
        <MuscleGrid readings={readings} selected="Lats" onSelect={onSelect}>
          <MuscleDetail region="Lats" figures={[]} lifts={[{ exercise: 'Lat Pulldown', sets: 3, change: 0.12 }]} onClose={() => onSelect(null)} />
        </MuscleGrid>
      </MemoryRouter>,
    );
    const detail = within(screen.getByRole('region', { name: 'Lats details' }));
    expect(detail.getByRole('link', { name: /Lat Pulldown.*3 sets.*\+12%/ })).toHaveAttribute('href', '/app/dataroom/exercise/Lat%20Pulldown');
    fireEvent.click(detail.getByRole('button', { name: 'Close' }));
    expect(onSelect).toHaveBeenLastCalledWith(null);
  });
});
