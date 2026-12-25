import { useCallback, useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { useReducedMotion } from 'framer-motion';
import { RotateCw } from 'lucide-react';
import type { BodyRegion } from '@/lib/avatar/bodyMesh';
import type { BodyModel, ShapeParams } from '@/lib/avatar/bodyShape';
import { cn } from '@/lib/utils';
import { BodyScene, type RingDays } from './bodyScene';
import { BACK, FACING, FRONT } from './facing';
import { easeInOut, easeOut, useAnimation } from './useAnimation';

const TAP_SLOP = 6; // px
const GLIDE = 180; // ms

interface BodyStageProps {
  model: BodyModel;
  heightCm: number;
  shape: ShapeParams;
  /** A second body in faint outline, for comparison. */
  ghost: ShapeParams | null;
  ghostOpacity: number;
  ink: number[];
  /** Colours the muscles that carry ink instead of only engraving them. */
  filled?: boolean;
  ring: RingDays;
  day: number;
  /** Which way the figure stands while no muscle is selected. */
  facing?: number;
  selected: BodyRegion | null;
  onSelect: (region: BodyRegion | null) => void;
  /** Describes the picture for people who cannot see it. */
  label: string;
  /** Figures laid over the stage. */
  children?: ReactNode;
  /** What the outline stands for. Left out when there is no figure to outline. */
  legend?: ReactNode;
  /** Another height than on the overview. */
  className?: string;
}

export function BodyStage({ model, heightCm, shape, ghost, ghostOpacity, ink, filled = false, ring, day, facing = FRONT, selected, onSelect, label, legend, className, children }: BodyStageProps) {
  const host = useRef<HTMLDivElement>(null);
  const [scene, setScene] = useState<BodyScene | null>(null);
  const [failed, setFailed] = useState(false);
  const [showsBack, setShowsBack] = useState(Math.cos(facing) < 0);
  const reduceMotion = useReducedMotion();
  const { run, stop } = useAnimation();
  const yaw = useRef(facing);
  const drag = useRef<{ x: number; y: number; yaw: number; moved: boolean; trail: { x: number; time: number }[] } | null>(null);

  const setYaw = useCallback((radians: number) => {
    yaw.current = radians;
    setShowsBack(Math.cos(radians) < 0);
    scene?.setYaw(radians);
    scene?.requestRender();
  }, [scene]);

  const turnTo = useCallback((target: number, duration = 620) => {
    const from = yaw.current;
    const to = target + Math.round((from - target) / (2 * Math.PI)) * 2 * Math.PI;
    run(reduceMotion ? 0 : duration, progress => setYaw(from + (to - from) * easeInOut(progress)));
  }, [reduceMotion, run, setYaw]);

  // The canvas is made here rather than in the markup: a disposed WebGL context cannot be reused, and React may mount twice.
  useEffect(() => {
    const element = host.current;
    if (!element) return;
    const canvas = document.createElement('canvas');
    canvas.className = 'absolute inset-0 h-full w-full';
    let created: BodyScene;
    try {
      created = new BodyScene(canvas, model);
    } catch {
      setFailed(true);
      return;
    }
    element.prepend(canvas);
    const resize = () => {
      if (!element.clientWidth || !element.clientHeight) return;
      created.setSize(element.clientWidth, element.clientHeight, Math.min(window.devicePixelRatio || 1, 4), heightCm);
      created.requestRender();
    };
    const paint = () => {
      created.setTheme({
        paper: getComputedStyle(document.body).backgroundColor,
        ink: getComputedStyle(element).color,
        muscle: `rgb(${getComputedStyle(element).getPropertyValue('--muscle')})`,
        dark: document.documentElement.classList.contains('dark'),
      });
      created.requestRender();
    };
    const sizes = new ResizeObserver(resize), themes = new MutationObserver(paint);
    sizes.observe(element);
    themes.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    created.setYaw(yaw.current);
    resize();
    paint();
    setScene(created);
    return () => {
      sizes.disconnect();
      themes.disconnect();
      created.dispose();
      canvas.remove();
      setScene(null);
    };
  }, [model, heightCm]);

  useEffect(() => { scene?.setShape(shape); scene?.requestRender(); }, [scene, shape]);
  useEffect(() => { scene?.setGhost(ghost, ghostOpacity); scene?.requestRender(); }, [scene, ghost, ghostOpacity]);
  useEffect(() => { scene?.setInk(ink); scene?.requestRender(); }, [scene, ink]);
  useEffect(() => { scene?.setFilled(filled); scene?.requestRender(); }, [scene, filled]);
  useEffect(() => { scene?.setRing(ring); scene?.requestRender(); }, [scene, ring]);
  useEffect(() => { scene?.setDay(day); scene?.requestRender(); }, [scene, day]);

  useEffect(() => {
    scene?.setSelected(selected);
    scene?.requestRender();
    if (scene && selected && Math.cos(yaw.current - FACING[selected]) < 0.25) turnTo(FACING[selected]);
  }, [scene, selected, turnTo]);

  // A short turn on arrival, so it is clear at a glance that the figure can be turned. It ends at the selected muscle.
  const arriveAt = useRef(facing);
  arriveAt.current = selected ? FACING[selected] : facing;
  useEffect(() => {
    if (!scene || reduceMotion) return;
    const end = arriveAt.current;
    run(1100, progress => setYaw(end - 0.85 * (1 - easeOut(progress))));
  }, [scene, reduceMotion, run, setYaw]);

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (!event.isPrimary || event.button !== 0) return;
    stop();
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { x: event.clientX, y: event.clientY, yaw: yaw.current, moved: false, trail: [] };
  };

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const state = drag.current;
    if (!state || !event.isPrimary) return;
    const across = event.clientX - state.x;
    if (!state.moved && Math.hypot(across, event.clientY - state.y) < TAP_SLOP) return;
    state.moved = true;
    state.trail = [...state.trail.filter(point => event.timeStamp - point.time < 90), { x: event.clientX, time: event.timeStamp }];
    setYaw(state.yaw + across * radiansPerPixel(event.currentTarget));
  };

  const onPointerUp = (event: PointerEvent<HTMLDivElement>) => {
    const state = drag.current;
    drag.current = null;
    if (!state || !scene) return;
    if (!state.moved) {
      const box = event.currentTarget.getBoundingClientRect();
      const region = scene.pick(event.clientX - box.left, event.clientY - box.top);
      onSelect(region === selected ? null : region);
      return;
    }
    const first = state.trail[0], elapsed = event.timeStamp - (first?.time ?? 0);
    if (!first || elapsed <= 0 || reduceMotion) return;
    const from = yaw.current, speed = (event.clientX - first.x) / elapsed * radiansPerPixel(event.currentTarget);
    if (Math.abs(speed) > 0.0004) run(GLIDE * 5, progress => setYaw(from + speed * GLIDE * (1 - Math.exp(-5 * progress))));
  };

  return (
    <div
      ref={host}
      className={cn('relative w-full touch-pan-y select-none text-foreground', failed ? 'h-48' : 'h-[clamp(360px,54svh,560px)] cursor-grab active:cursor-grabbing lg:h-[clamp(480px,66svh,680px)]', !failed && className)}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={() => { drag.current = null; }}
    >
      <span role="img" aria-label={label} className="sr-only" />
      {failed && <p className="absolute inset-x-0 bottom-2 text-sm text-muted-foreground">This browser can't draw the 3D figure. The numbers are complete.</p>}
      <div className="pointer-events-none absolute inset-0">{children}</div>
      {!failed && legend}
      {!failed && (
        <button
          type="button"
          onPointerDown={event => event.stopPropagation()}
          onClick={() => turnTo(showsBack ? FRONT : BACK)}
          aria-label={showsBack ? 'Show front' : 'Show back'}
          className="absolute -right-2 bottom-0 inline-flex h-11 min-w-11 items-center justify-center gap-2 rounded-full text-xs font-semibold text-muted-foreground transition-colors hover:bg-muted hover:text-foreground sm:right-0 sm:px-3"
        >
          <RotateCw className="h-5 w-5 sm:h-4 sm:w-4" aria-hidden /><span className="hidden sm:inline">{showsBack ? 'Show front' : 'Show back'}</span>
        </button>
      )}
    </div>
  );
}

/** Dragging across the whole stage turns the figure a little more than half way round. */
const radiansPerPixel = (element: HTMLElement) => 3.8 / Math.max(280, Math.min(620, element.clientWidth));
