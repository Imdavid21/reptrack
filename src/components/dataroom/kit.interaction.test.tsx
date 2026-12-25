import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { BarList } from './Bars';
import { MetricExplorer, type Metric } from './MetricExplorer';
import { Row, RowList } from './Rows';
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

  it('says so when the range is empty', () => {
    chart({ marks: WEEKS.map(week => ({ ...week, value: null })) });
    expect(screen.getByText('Nothing logged in this range.')).toBeInTheDocument();
  });
});

describe('metric explorer', () => {
  const metric = (label: string, value: number | null): Metric => ({ label, value, unit: 'g', marks: WEEKS, chart: `${label} a day`, summary: `about ${label}` });

  it('puts the chosen number in the chart', () => {
    render(<MetricExplorer days={DAYS} span={{ from: 0, to: 20 }} metrics={[metric('Protein', 160), metric('Fibre', null)]} />);
    expect(readout()).toBe('about Protein');
    fireEvent.click(screen.getByRole('button', { name: /Fibre/ }));
    expect(screen.getByRole('button', { name: /Fibre/ })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: /Fibre/ })).toHaveTextContent('No data');
    expect(readout()).toBe('about Fibre');
  });
});

describe('lists', () => {
  it('open in steps and close again', () => {
    render(<MemoryRouter><RowList items={Array.from({ length: 40 }, (_, i) => i)} keyOf={String} initial={5}>{item => <Row title={`Row ${item}`} />}</RowList></MemoryRouter>);
    expect(screen.getAllByRole('listitem')).toHaveLength(5);
    fireEvent.click(screen.getByRole('button', { name: 'Show 20 more' }));
    expect(screen.getAllByRole('listitem')).toHaveLength(25);
    fireEvent.click(screen.getByRole('button', { name: 'Show the last 15' }));
    expect(screen.getAllByRole('listitem')).toHaveLength(40);
    fireEvent.click(screen.getByRole('button', { name: 'Show fewer' }));
    expect(screen.getAllByRole('listitem')).toHaveLength(5);
  });

  it('write out every bar', () => {
    render(<BarList label="Sets" bars={[{ label: 'Lats', value: 4, text: '4 / 11', target: 11 }, { label: 'Calves', value: null, text: 'none' }]} />);
    expect(screen.getByRole('row', { name: /Lats/ })).toHaveTextContent('4 / 11');
    expect(screen.getByRole('row', { name: /Calves/ })).toHaveTextContent('none');
  });
});
