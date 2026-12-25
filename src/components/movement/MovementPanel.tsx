import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react';
import { useReducedMotion } from 'framer-motion';
import { Pause, Play } from 'lucide-react';
import { useBodyTimeline } from '@/hooks/useBodyTimeline';
import { definitionFor, NO_OFFSETS, type BodyModel, type ShapeParams } from '@/lib/avatar/bodyShape';
import { createShapeTrack } from '@/lib/avatar/shapeTrack';
import type { Movement } from '@/lib/movement/families';
import { outlineOf } from '@/lib/movement/framing';
import { isDrawn, muscleFill, workedMuscles, type Muscle } from '@/lib/movement/muscles';
import type { Skeleton } from '@/lib/movement/skeleton';
import { progressAt } from '@/lib/movement/timing';
import { bestView } from '@/lib/movement/viewpoint';
import { sentenceCase } from '@/lib/dataroom/format';
import { MovementScene } from './movementScene';
import { useSkeleton } from './useSkeleton';

const STAGE = 'relative h-[clamp(240px,36svh,340px)] overflow-hidden rounded-2xl bg-muted/50';
const RADIANS = Math.PI / 180;
const TURN_PER_PIXEL = 0.5 * RADIANS;
/** Shown until the body of the person is known, and to people who have logged nothing about it yet. */
const AVERAGE: ShapeParams = { muscle: 0, weight: 0.3, ...NO_OFFSETS, ...definitionFor(18) };

interface MovementPanelProps { exercise: string; movement: Movement }

/** The movement of one exercise on the figure of the person, with what to look out for. */
export function MovementPanel({ exercise, movement }: MovementPanelProps) {
  const { model, skeleton, failed, retry } = useSkeleton();
  const [unsupported, setUnsupported] = useState(false);
  return (
    <div>
      {unsupported ? (
        <p className="type-supporting">This browser cannot draw the 3D figure.</p>
      ) : model && skeleton ? (
        <Stage exercise={exercise} movement={movement} model={model} skeleton={skeleton} onUnsupported={() => setUnsupported(true)} />
      ) : (
        <div className={STAGE}>
          {failed ? (
            <div role="alert" className="absolute inset-0 flex flex-col items-center justify-center gap-3 px-6 text-center">
              <p className="type-supporting">The figure did not load. Check your connection.</p>
              <button type="button" onClick={retry} className="min-h-11 rounded-xl border border-border px-4 text-sm font-semibold hover:bg-muted">Try again</button>
            </div>
          ) : <p role="status" className="type-supporting absolute inset-0 flex items-center justify-center">Loading the figure</p>}
        </div>
      )}
      <ul className="mt-3 list-disc space-y-1 pl-5 text-sm">
        {movement.cues.map(cue => <li key={cue}>{cue}</li>)}
      </ul>
    </div>
  );
}

interface StageProps extends MovementPanelProps { model: BodyModel; skeleton: Skeleton; onUnsupported: () => void }

function Stage({ exercise, movement, model, skeleton, onUnsupported }: StageProps) {
  const { timeline } = useBodyTimeline();
  const host = useRef<HTMLDivElement>(null);
  const [scene, setScene] = useState<MovementScene | null>(null);
  const [playing, setPlaying] = useState(!useReducedMotion());
  const [visible, setVisible] = useState(true);
  const seconds = useRef(0);
  const drag = useRef<{ x: number; yaw: number } | null>(null);
  const giveUp = useRef(onUnsupported);

  const shape = useMemo(() => (timeline ? createShapeTrack(model, timeline).shapeAt(timeline.days.length - 1) : AVERAGE), [model, timeline]);
  const worked = useMemo(() => workedMuscles(exercise), [exercise]);
  const start = useMemo(() => bestView(skeleton, movement, worked), [skeleton, movement, worked]);
  const yaw = useRef(-start.view * RADIANS), above = start.above * RADIANS;

  // The canvas is made here rather than in the markup: a disposed WebGL context cannot be reused, and React may mount twice.
  useEffect(() => {
    const element = host.current;
    if (!element) return;
    const canvas = document.createElement('canvas');
    canvas.className = 'absolute inset-0 h-full w-full';
    let created: MovementScene;
    try {
      created = new MovementScene(canvas, model, skeleton.rig);
    } catch {
      giveUp.current();
      return;
    }
    element.prepend(canvas);
    const resize = () => {
      if (!element.clientWidth || !element.clientHeight) return;
      created.setSize(element.clientWidth, element.clientHeight, Math.min(window.devicePixelRatio || 1, 3));
      created.requestRender();
    };
    const paint = () => {
      created.setTheme({
        paper: getComputedStyle(document.body).backgroundColor, ink: getComputedStyle(element).color,
        muscle: `rgb(${getComputedStyle(element).getPropertyValue('--muscle')})`, dark: document.documentElement.classList.contains('dark'),
      });
      created.requestRender();
    };
    const sizes = new ResizeObserver(resize), themes = new MutationObserver(paint);
    const views = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting));
    sizes.observe(element);
    themes.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    views.observe(element);
    resize();
    paint();
    setScene(created);
    return () => {
      sizes.disconnect();
      themes.disconnect();
      views.disconnect();
      created.dispose();
      canvas.remove();
      setScene(null);
    };
  }, [model, skeleton]);

  useEffect(() => { scene?.setBody(shape, movement.hands); scene?.requestRender(); }, [scene, shape, movement]);
  useEffect(() => { scene?.setInk(muscleFill(worked)); scene?.requestRender(); }, [scene, worked]);

  // It stands still while scrolled out of view, to spare the battery.
  useEffect(() => {
    if (!scene) return;
    scene.setOutline(outlineOf(skeleton, movement));
    scene.setView(yaw.current, above);
    const show = () => {
      const { pose, gear } = movement.at(skeleton, progressAt(movement, seconds.current));
      scene.setPose(skeleton.place(pose), gear);
    };
    show();
    scene.requestRender();
    if (!playing || !visible || movement.hold) return;
    let last = 0, frame = requestAnimationFrame(function next(now) {
      // After a pause of the page it goes on where it was.
      seconds.current += last ? Math.min(0.1, (now - last) / 1000) : 0;
      last = now;
      show();
      scene.render();
      frame = requestAnimationFrame(next);
    });
    return () => cancelAnimationFrame(frame);
  }, [scene, skeleton, movement, playing, visible, above]);

  const startTurn = (event: PointerEvent<HTMLDivElement>) => {
    drag.current = { x: event.clientX, yaw: yaw.current };
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const keepTurning = (event: PointerEvent) => {
    if (!drag.current) return;
    yaw.current = drag.current.yaw + (event.clientX - drag.current.x) * TURN_PER_PIXEL;
    scene?.setView(yaw.current, above);
    scene?.requestRender();
  };
  const endTurn = () => { drag.current = null; };

  return (
    <>
      <div className={STAGE}>
        <div
          ref={host} role="img" aria-label={`3D figure doing ${exercise}`}
          onPointerDown={startTurn} onPointerMove={keepTurning} onPointerUp={endTurn} onPointerCancel={endTurn}
          className="absolute inset-0 cursor-grab touch-pan-y select-none active:cursor-grabbing"
        />
        {!movement.hold && (
          <button type="button" onClick={() => setPlaying(!playing)} aria-label={playing ? 'Pause the movement' : 'Play the movement'} className="absolute bottom-2 right-2 flex h-11 w-11 items-center justify-center rounded-full bg-background/80 text-foreground hover:bg-background">
            {playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
          </button>
        )}
      </div>
      {worked && (
        <dl className="mt-3 space-y-1 text-sm">
          <Muscles label="Main muscles" muscles={worked.main} strength={1} />
          {worked.assisting.length > 0 && <Muscles label="Also working" muscles={worked.assisting} strength={0.4} />}
        </dl>
      )}
      <p className="type-caption mt-1">Drag to turn the figure.</p>
    </>
  );
}

/** The dot repeats the colour on the figure. A muscle the figure has no area for gets an empty one. */
function Muscles({ label, muscles, strength }: { label: string; muscles: Muscle[]; strength: number }) {
  return (
    <div className="flex gap-3">
      <dt className="type-supporting w-28 shrink-0">{label}</dt>
      <dd className="flex flex-wrap gap-x-4 gap-y-1 font-medium">
        {muscles.map(muscle => (
          <span key={muscle} className="flex items-center gap-1.5">
            <span aria-hidden className="h-3 w-3 rounded-full border" style={{ borderColor: 'rgb(var(--muscle))', backgroundColor: isDrawn(muscle) ? `rgb(var(--muscle) / ${strength})` : undefined }} />{sentenceCase(muscle)}
          </span>
        ))}
      </dd>
    </div>
  );
}
