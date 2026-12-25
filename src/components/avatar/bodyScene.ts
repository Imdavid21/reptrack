/**
 * The avatar's 3D stage: an engraved figure standing inside a ring of logged days.
 *
 * Every line on the body is a horizontal slice through it. Lines thicken over a muscle by the amount given in
 * `setInk`, so the drawing stays black and white and the light on the body never gets mistaken for data.
 * Where the question is which muscles worked, `setFilled` colours them as well.
 *
 * Plain WebGL2: the stage is three meshes with their own shaders, which does not justify a 3D library in the download.
 */
import { BODY_REGIONS, writeNormals, type BodyRegion } from '@/lib/avatar/bodyMesh';
import { morphCage, type BodyModel, type ShapeParams } from '@/lib/avatar/bodyShape';

const REGION_COUNT = BODY_REGIONS.length;
const SHORTS = REGION_COUNT; // field index after the muscles
export const FIELD_SLOTS = 5; // vec4 attributes: 17 muscles, the shorts, two spare
export const SLICE_CM = 1.5;
const OUTLINE_PX = 1.1;
const COVERED = 4; // stencil value of the body; the comparison counts up from there
const TAP_REACH = 0.4; // about 4 cm: a tap this close to a muscle selects it

/** Days around the ring. */
export const RING_DAYS = 365;
const RING_INNER = 3.75;
const RING_REACH = 1.6;
const RING_OUTER = RING_INNER + RING_REACH + 0.55;

const FIELD_OF_VIEW = 20 * Math.PI / 180;
const ELEVATION = 10 * Math.PI / 180;

/** `muscle` is the colour of worked muscles, where a scene fills them. */
export interface SceneTheme { paper: string; ink: string; muscle: string; dark: boolean }
export interface RingDays {
  /** One value per day of the timeline, 0 (nothing logged) to 255. */
  values: Uint8Array;
  /** 1 on the first day of a month. */
  monthStarts: Uint8Array;
}

const slots = Array.from({ length: FIELD_SLOTS }, (_, i) => i);

const BODY_VERTEX = `#version 300 es
precision highp float;
layout(location = 0) in vec3 position;
layout(location = 1) in vec3 normal;
layout(location = 2) in float occlusion;
${slots.map(i => `layout(location = ${3 + i}) in vec4 field${i};`).join('\n')}
uniform mat4 uView;
uniform mat4 uProjection;
${slots.map(i => `out vec4 vField${i};`).join('\n')}
out vec3 vNormal;
out vec3 vToEye;
out float vHeight;
out float vOpen;
void main() {
  ${slots.map(i => `vField${i} = field${i};`).join(' ')}
  vOpen = occlusion;
  vHeight = position.y;
  vNormal = mat3(uView) * normal;
  vec4 view = uView * vec4(position, 1.0);
  vToEye = -view.xyz;
  gl_Position = uProjection * view;
}`;

/** Needs vField0 to vField4, vNormal, vToEye, vHeight (which carries the skin lines) and vOpen from the vertex shader. */
export const BODY_FRAGMENT = `#version 300 es
precision highp float;
#define REGIONS ${REGION_COUNT}
uniform float uInk[REGIONS];
uniform int uSelected;
uniform float uDark;
uniform float uSlices;
uniform float uHair;
/** Above zero, muscles with ink are filled as well as engraved. */
uniform float uFill;
uniform vec3 uFillColor;
uniform vec3 uPaper;
uniform vec3 uInkColor;
${slots.map(i => `in vec4 vField${i};`).join('\n')}
in vec3 vNormal;
in vec3 vToEye;
in float vHeight;
in float vOpen;
out vec4 color;

void main() {
  float field[${FIELD_SLOTS * 4}];
  ${slots.map(i => ['x', 'y', 'z', 'w'].map((c, k) => `field[${i * 4 + k}] = vField${i}.${c};`).join(' ')).join('\n  ')}

  // The muscle this point belongs to, how deep inside it we are, and how much ink it carries.
  float best = 0.0, second = 0.0, ink = 0.0;
  int region = -1;
  for (int i = 0; i < REGIONS; i++) {
    if (field[i] > best) { second = best; best = field[i]; ink = uInk[i]; region = i; }
    else if (field[i] > second) second = field[i];
  }
  if (uSelected >= 0 && region != uSelected) ink *= 0.22;
  ink = clamp(ink, 0.0, 1.0);

  // Sculpture lighting, fixed to the camera so the form reads the same from every side.
  vec3 n = normalize(vNormal), v = normalize(vToEye);
  vec3 toKey = normalize(vec3(-0.55, 0.75, 0.60));
  float key = max(0.0, dot(n, toKey));
  float fill = max(0.0, dot(n, normalize(vec3(0.85, 0.10, 0.40))));
  float open = mix(0.22, 1.0, smoothstep(0.12, 0.92, vOpen));
  float shine = pow(max(0.0, dot(n, normalize(toKey + v))), 30.0);
  float edge = pow(1.0 - max(0.0, dot(n, v)), 3.0);
  float light = (0.30 * (n.y * 0.5 + 0.5) + 0.12) * open + 0.62 * key * mix(0.55, 1.0, open) + 0.13 * fill * open;
  float skin = uDark > 0.5
    ? mix(0.045, 0.36, clamp(light, 0.0, 1.0)) + edge * 0.20 * open + shine * 0.08
    : mix(0.30, 0.985, clamp(light * 1.05, 0.0, 1.0)) + shine * 0.05 - edge * 0.22;

  // Fitted shorts: a smooth, darker cloth without skin lines, edged at the waistband and hems.
  float cloth = field[${SHORTS}], clothPixel = max(1e-4, fwidth(cloth));
  float shorts = smoothstep(-clothPixel, clothPixel, cloth);
  skin *= mix(1.0, uDark > 0.5 ? 0.58 : 0.74, shorts);
  float hem = (1.0 - smoothstep(uHair * 0.6, uHair * 0.6 + 1.0, abs(cloth) / clothPixel)) * step(-0.45, cloth);

  // Engraving: one line per slice, swelling with ink towards the middle of the muscle.
  float slice = vHeight * uSlices, slicePixel = max(1e-5, fwidth(slice));
  float swell = ink * smoothstep(0.0, 0.26, best - second);
  float weight = max(0.64 * swell, slicePixel * uHair);
  float line = 1.0 - smoothstep(weight - slicePixel, weight + slicePixel, abs(fract(slice) - 0.5) * 2.0);
  line = mix(weight, line, clamp(2.0 - slicePixel * 1.4, 0.0, 1.0));
  line *= mix(0.26 * (1.0 - shorts), 1.0, smoothstep(0.0, 0.10, swell));
  line = max(line, hem * 0.55);

  // A picked muscle is traced, so it can be found even when it carries no ink.
  if (uSelected >= 0) {
    float around = field[uSelected], pixel = max(1e-4, fwidth(around));
    line = max(line, 1.0 - smoothstep(uHair * 1.6, uHair * 1.6 + 1.0, abs(around) / pixel));
  }

  vec3 body = mix(vec3(skin), skin * uPaper * 1.02, 0.5);
  vec3 drawn = uDark > 0.5 ? uInkColor * (0.72 + 0.28 * light) : uInkColor + 0.10 * light;
  vec3 engraved = mix(body, drawn, clamp(line, 0.0, 1.0));
  float inside = best - second, insidePixel = max(1e-4, fwidth(inside));
  float filled = uFill * step(0.01, ink) * smoothstep(0.0, insidePixel * 1.5, inside) * mix(0.1, 1.0, ink);
  // The fill keeps the light and faint skin lines, so the muscle still has its form.
  vec3 fillColor = uFillColor * (0.42 + 0.72 * light) + 0.10 * shine;
  fillColor = mix(fillColor, fillColor * 0.72,  (1.0 - smoothstep(slicePixel * uHair - slicePixel, slicePixel * uHair + slicePixel, abs(fract(slice) - 0.5) * 2.0)));
  color = vec4(mix(engraved, fillColor, filled), 1.0);
}`;

/**
 * The comparison body. It knows where the drawn body's surface is, so it only shows where the two really differ:
 * otherwise head, hands and feet would get an outline as well.
 */
const GHOST_VERTEX = `#version 300 es
precision highp float;
layout(location = 0) in vec3 position;
layout(location = 1) in vec3 normal;
layout(location = 2) in vec3 other;
uniform mat4 uView;
uniform mat4 uProjection;
uniform float uRise;
uniform vec2 uGrow;
out float vGap;
void main() {
  vGap = abs(dot(position + vec3(0.0, uRise, 0.0) - other, normal));
  vec2 outward = (mat3(uView) * normal).xy;
  gl_Position = uProjection * uView * vec4(position, 1.0);
  gl_Position.xy += outward / max(0.2, length(outward)) * uGrow * gl_Position.w;
}`;

const GHOST_FRAGMENT = `#version 300 es
precision highp float;
uniform vec3 uInkColor;
uniform float uOpacity;
in float vGap;
out vec4 color;
void main() {
  float alpha = uOpacity * smoothstep(0.02, 0.05, vGap);
  color = vec4(uInkColor * alpha, alpha);
}`;

const RING_VERTEX = `#version 300 es
precision highp float;
layout(location = 0) in vec2 corner;
uniform mat4 uView;
uniform mat4 uProjection;
uniform float uFloor;
out vec2 vFloor;
void main() {
  vFloor = corner * ${(RING_OUTER + 0.1).toFixed(2)};
  gl_Position = uProjection * uView * vec4(vFloor.x, uFloor, vFloor.y, 1.0);
}`;

const RING_FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D uDays;
uniform float uAhead;
uniform float uDated;
uniform float uDark;
uniform float uHair;
uniform vec3 uInkColor;
uniform vec2 uFeet;
uniform vec2 uTurn;
in vec2 vFloor;
out vec4 color;
const float TAU = 6.28318531;
const float DAYS = ${RING_DAYS.toFixed(1)};
const float INNER = ${RING_INNER.toFixed(2)};
const float REACH = ${RING_REACH.toFixed(2)};

float circle(float radius, float at, float pixel) { return 1.0 - smoothstep(uHair * 0.5, uHair * 0.5 + 1.0, abs(radius - at) / pixel); }

void main() {
  float radius = length(vFloor), pixel = max(1e-4, fwidth(radius));

  // The current day faces the viewer; earlier days run away to the left and all the way round.
  float age = fract(1.0 - atan(vFloor.x, vFloor.y) / TAU) * DAYS;
  float at = age + uAhead;
  if (at > DAYS - 0.5) at -= DAYS;
  float day = floor(at + 0.5);
  vec2 logged = texelFetch(uDays, ivec2(int(clamp(day, 0.0, DAYS - 1.0)), 0), 0).rg;

  // Days per screen pixel, from the turn alone, so ticks fade to an even grey where the floor is seen edge-on.
  vec2 dx = dFdx(vFloor), dy = dFdy(vFloor);
  float grain = DAYS / TAU / max(0.01, radius * radius)
    * length(vec2(vFloor.y * dx.x - vFloor.x * dx.y, vFloor.y * dy.x - vFloor.x * dy.y));
  float across = abs(at - day) * 2.0, duty = 0.46;
  float tick = mix(1.0 - smoothstep(duty - grain, duty + grain, across), duty, smoothstep(0.45, 1.0, grain));

  float reach = INNER + 0.14 + (REACH - 0.14) * logged.r;
  float inBand = smoothstep(-0.5, 0.5, (radius - INNER - 0.14) / pixel) * smoothstep(-0.5, 0.5, (reach - radius) / pixel);
  float alpha = logged.r > 0.0 ? tick * inBand * 0.86 : 0.0;
  float month = logged.g > 0.5 ? smoothstep(-0.5, 0.5, (radius - INNER + 0.34) / pixel) * step(radius, INNER) * tick : 0.0;
  alpha = max(alpha, max(month * 0.8, circle(radius, INNER, pixel) * 0.42));

  // Pointer to the current day, unless the ring stands for no days.
  vec2 tip = vec2(abs(vFloor.x), vFloor.y - INNER - REACH - 0.10);
  if (uDated > 0.5 && tip.y > 0.0 && tip.y < 0.34) alpha = max(alpha, 1.0 - smoothstep(-pixel, pixel, tip.x - tip.y * 0.52));

  vec2 under = vec2(vFloor.x * uTurn.x - vFloor.y * uTurn.y, vFloor.x * uTurn.y + vFloor.y * uTurn.x);
  vec2 foot = vec2(abs(under.x) - uFeet.x, under.y - uFeet.y) * vec2(1.5, 0.85);
  float shadow = exp(-dot(foot, foot)) * 0.50 + exp(-dot(vFloor, vFloor) * 0.16) * 0.14;
  alpha = max(alpha, shadow * (1.0 - uDark) * smoothstep(INNER, INNER - 1.2, radius));
  if (alpha < 0.004) discard;
  color = vec4(uInkColor * alpha, alpha);
}`;

type Uniforms = Record<string, WebGLUniformLocation | null>;
export interface Program { program: WebGLProgram; uniforms: Uniforms }
interface Skin { vertexArray: WebGLVertexArrayObject; position: WebGLBuffer; normal: WebGLBuffer; positions: Float32Array; normals: Float32Array; lift: number }

const smooth = (from: number, to: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

export function parseColor(css: string): [number, number, number] {
  const channels = css.match(/[\d.]+/g)?.map(Number) ?? [];
  if (css.startsWith('#')) {
    const hex = css.length === 4 ? css.slice(1).replace(/./g, '$&$&') : css.slice(1);
    return [0, 2, 4].map(i => parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number];
  }
  return [channels[0] / 255, channels[1] / 255, channels[2] / 255];
}

/** How far each vertex rises between muscles and sinks in the grooves, per unit of definition. */
export function buildRelief({ cage, surface }: BodyModel, fields: Float32Array[]): Float32Array {
  const normals = writeNormals(surface.apply(cage.positions, 3), surface.triangles, new Float32Array(surface.count * 3));
  for (let i = 0; i < surface.count; i++) {
    let best = -1, second = 0;
    for (let r = 0; r < REGION_COUNT; r++) {
      const value = fields[r][i];
      if (value > best) { second = Math.max(second, best); best = value; } else if (value > second) second = value;
    }
    const lift = smooth(-0.03, 0.30, best - second) - 0.55;
    for (let k = 0; k < 3; k++) normals[i * 3 + k] *= lift;
  }
  return normals;
}

/** Muscle distances as the vec4 attributes the shader reads. */
export function packFields(fields: Float32Array[], count: number): Int8Array[] {
  return slots.map(slot => {
    const packed = new Int8Array(count * 4).fill(-127);
    for (let c = 0; c < 4; c++) {
      const field = fields[slot * 4 + c];
      if (field) for (let i = 0; i < count; i++) packed[i * 4 + c] = Math.round(Math.max(-1, Math.min(1, field[i] * 2)) * 127);
    }
    return packed;
  });
}

export class BodyScene {
  private readonly gl: WebGL2RenderingContext;
  private readonly model: BodyModel;
  private readonly cageScratch: Float32Array;
  /** Muscle distances on the smooth surface, for drawing and for picking. */
  private readonly fields: Float32Array[];
  /** How far each vertex rises between muscles and sinks in the grooves, per unit of definition. */
  private readonly relief: Float32Array;

  /** Centre of the left sole, as (x, z). The right one mirrors it. */
  private readonly feet: [number, number];

  private programs!: { body: Program; ghost: Program; ring: Program };
  private body!: Skin;
  private ghost!: Skin;
  private ringQuad!: WebGLVertexArrayObject;
  private ringTexture!: WebGLTexture;

  private shape: ShapeParams | null = null;
  private ghostShape: ShapeParams | null = null;
  private ghostOpacity = 0;
  private ink = new Float32Array(REGION_COUNT);
  private selected = -1;
  private filled = false;
  private theme = { paper: [1, 1, 1] as number[], ink: [0, 0, 0] as number[], muscle: [1, 0, 0] as number[], dark: false };
  private ring: RingDays = { values: new Uint8Array(0), monthStarts: new Uint8Array(0) };
  private day = 0;
  private yaw = 0;
  private slices = 1;
  private hair = 1;
  private width = 1;
  private height = 1;
  private distance = 60;
  private centre = 0;
  private frame = 0;
  private lost = false;

  constructor(private readonly canvas: HTMLCanvasElement, model: BodyModel) {
    const gl = canvas.getContext('webgl2', { alpha: true, antialias: true, stencil: true, powerPreference: 'low-power' });
    if (!gl) throw new Error('WebGL2 is not available');
    this.gl = gl;
    this.model = model;
    this.cageScratch = new Float32Array(model.cage.positions.length);
    this.fields = model.cage.fields.map(field => model.surface.apply(field, 1));
    this.relief = buildRelief(model, this.fields);
    this.feet = this.findSole();
    this.createResources();
    canvas.addEventListener('webglcontextlost', this.handleLost);
    canvas.addEventListener('webglcontextrestored', this.handleRestored);
  }

  private readonly handleLost = (event: Event) => { event.preventDefault(); this.lost = true; };

  private readonly handleRestored = () => {
    this.lost = false;
    this.createResources();
    if (this.shape) this.setShape(this.shape);
    // Not setGhost, which skips a shape it has drawn before.
    if (this.ghostShape) this.writeSkin(this.ghost, this.ghostShape);
    this.requestRender();
  };

  private findSole(): [number, number] {
    const { cage: { positions, half }, floor } = this.model;
    let x = 0, z = 0, count = 0;
    for (let i = 0; i < half * 3; i += 3) {
      if (positions[i + 1] > floor + 0.35) continue;
      x += positions[i];
      z += positions[i + 2];
      count++;
    }
    return [x / count, z / count];
  }

  private createResources() {
    const { gl } = this;
    const { cage, surface } = this.model;
    this.programs = {
      body: createProgram(gl, BODY_VERTEX, BODY_FRAGMENT),
      ghost: createProgram(gl, GHOST_VERTEX, GHOST_FRAGMENT),
      ring: createProgram(gl, RING_VERTEX, RING_FRAGMENT),
    };

    const indices = gl.createBuffer() as WebGLBuffer;
    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indices);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, surface.triangles, gl.STATIC_DRAW);

    const createSkin = (): Skin => {
      const vertexArray = gl.createVertexArray() as WebGLVertexArrayObject;
      gl.bindVertexArray(vertexArray);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indices);
      const [position, normal] = [0, 1].map(location => {
        const buffer = gl.createBuffer() as WebGLBuffer;
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
        gl.bufferData(gl.ARRAY_BUFFER, surface.count * 12, gl.DYNAMIC_DRAW);
        gl.enableVertexAttribArray(location);
        gl.vertexAttribPointer(location, 3, gl.FLOAT, false, 0, 0);
        return buffer;
      });
      return { vertexArray, position, normal, positions: new Float32Array(surface.count * 3), normals: new Float32Array(surface.count * 3), lift: 0 };
    };

    this.body = createSkin();
    this.ghost = createSkin();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.body.position);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 3, gl.FLOAT, false, 0, 0);

    gl.bindVertexArray(this.body.vertexArray);
    const attribute = (location: number, data: ArrayBufferView, size: number, type: number) => {
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(location);
      gl.vertexAttribPointer(location, size, type, true, 0, 0);
    };
    attribute(2, Uint8Array.from(surface.apply(cage.occlusion, 1), x => Math.max(0, Math.min(255, Math.round(x * 255)))), 1, gl.UNSIGNED_BYTE);
    packFields(this.fields, surface.count).forEach((packed, slot) => attribute(3 + slot, packed, 4, gl.BYTE));

    this.ringQuad = gl.createVertexArray() as WebGLVertexArrayObject;
    gl.bindVertexArray(this.ringQuad);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);

    this.ringTexture = gl.createTexture() as WebGLTexture;
    gl.bindTexture(gl.TEXTURE_2D, this.ringTexture);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    for (const name of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, name, gl.NEAREST);
    gl.enable(gl.CULL_FACE);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    this.uploadRing();
  }

  private writeSkin(skin: Skin, shape: ShapeParams) {
    const { gl, relief } = this;
    const { cage, surface, floor } = this.model;
    const { positions, normals } = skin;
    surface.apply(morphCage(cage, shape, this.cageScratch), 3, positions);
    let lowest = Infinity;
    for (let i = 0; i < positions.length; i += 3) {
      positions[i] += relief[i] * shape.definition;
      positions[i + 1] += relief[i + 1] * shape.definition;
      positions[i + 2] += relief[i + 2] * shape.definition;
      if (positions[i + 1] < lowest) lowest = positions[i + 1];
    }
    skin.lift = floor - lowest;
    writeNormals(positions, surface.triangles, normals);
    if (this.lost) return;
    gl.bindBuffer(gl.ARRAY_BUFFER, skin.position);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, positions);
    gl.bindBuffer(gl.ARRAY_BUFFER, skin.normal);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, normals);
  }

  setShape(shape: ShapeParams) {
    this.shape = shape;
    this.writeSkin(this.body, shape);
  }

  /** A second body, outlined around the first wherever the two differ. */
  setGhost(shape: ShapeParams | null, opacity = 1) {
    if (shape && shape !== this.ghostShape) this.writeSkin(this.ghost, shape);
    this.ghostShape = shape;
    this.ghostOpacity = opacity;
  }

  /** Ink per region, 0 (hairline) to 1 (nearly solid). */
  setInk(ink: ArrayLike<number>) { this.ink.set(ink); }

  setSelected(region: BodyRegion | null) { this.selected = region ? BODY_REGIONS.indexOf(region) : -1; }

  /** Fills muscles with colour. Without it they are engraved in black and white, as on the overview. */
  setFilled(filled: boolean) { this.filled = filled; }
  setTheme({ paper, ink, muscle, dark }: SceneTheme) { this.theme = { paper: parseColor(paper), ink: parseColor(ink), muscle: parseColor(muscle), dark }; }

  setRing(ring: RingDays) {
    this.ring = ring;
    this.uploadRing();
  }

  /** Day of the timeline facing the viewer. Fractions turn the ring smoothly. */
  setDay(day: number) {
    const turned = Math.ceil(day) !== Math.ceil(this.day);
    this.day = day;
    if (turned) this.uploadRing();
  }

  private uploadRing() {
    if (this.lost) return;
    const { gl } = this;
    const newest = Math.ceil(this.day);
    const texels = new Uint8Array(RING_DAYS * 2);
    for (let i = 0; i < RING_DAYS; i++) {
      texels[i * 2] = this.ring.values[newest - i] ?? 0;
      texels[i * 2 + 1] = this.ring.monthStarts[newest - i] ? 255 : 0;
    }
    gl.bindTexture(gl.TEXTURE_2D, this.ringTexture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG8, RING_DAYS, 1, 0, gl.RG, gl.UNSIGNED_BYTE, texels);
  }

  setYaw(radians: number) { this.yaw = radians; }

  setSize(width: number, height: number, pixelRatio: number, heightCm: number) {
    this.width = width;
    this.height = height;
    const [w, h] = [Math.round(width * pixelRatio), Math.round(height * pixelRatio)];
    if (this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h; }
    this.slices = heightCm / this.model.height / SLICE_CM;
    this.hair = Math.max(0.62, pixelRatio * 0.36);
    this.frameStage();
  }

  /** Moves the camera so the figure and the ring just fit, centred, whatever the canvas proportions. */
  private frameStage() {
    const { floor, height } = this.model;
    const half = Math.tan(FIELD_OF_VIEW / 2), aspect = this.width / this.height;
    const [sin, cos] = [Math.sin(ELEVATION), Math.cos(ELEVATION)];
    const rim = RING_OUTER;
    const reach = [[0, floor + height, 0], [0, floor, rim], [rim, floor, 0], [5.2, floor + height * 0.45, 0]];
    this.centre = floor + height / 2;
    this.distance = 55;
    for (let i = 0; i < 24; i++) {
      let top = -Infinity, bottom = Infinity, side = 0;
      for (const [x, y, z] of reach) {
        const depth = this.distance - ((y - this.centre) * sin + z * cos);
        const up = ((y - this.centre) * cos - z * sin) / depth / half;
        top = Math.max(top, up);
        bottom = Math.min(bottom, up);
        side = Math.max(side, x / depth / half / aspect);
      }
      this.centre += (top + bottom) / 2 * this.distance * half / cos;
      this.distance *= Math.max((top - bottom) / 2 / 0.965, side / 0.985);
    }
  }

  private viewMatrix(yaw: number, lift: number): Float32Array {
    const [s, c] = [Math.sin(ELEVATION), Math.cos(ELEVATION)];
    const [sy, cy] = [Math.sin(yaw), Math.cos(yaw)];
    const y = lift - this.centre;
    // Turn about the vertical axis, then tip the camera, then step back. Column-major.
    return new Float32Array([cy, s * sy, -c * sy, 0, 0, c, s, 0, sy, -s * cy, c * cy, 0, 0, c * y, s * y - this.distance, 1]);
  }

  private projectionMatrix(): Float32Array {
    const focal = 1 / Math.tan(FIELD_OF_VIEW / 2), near = this.distance - 14, far = this.distance + 14;
    return new Float32Array([focal * this.height / this.width, 0, 0, 0, 0, focal, 0, 0, 0, 0, (far + near) / (near - far), -1, 0, 0, 2 * far * near / (near - far), 0]);
  }

  /** Region under a point given in CSS pixels from the canvas corner, or null for bare skin and background. */
  pick(x: number, y: number): BodyRegion | null {
    const half = Math.tan(FIELD_OF_VIEW / 2);
    const view = this.viewMatrix(this.yaw, this.body.lift);
    const ray = [(x / this.width * 2 - 1) * half * this.width / this.height, (1 - y / this.height * 2) * half, -1];
    // The view matrix is a rotation and a shift, so its transpose takes the ray back to the figure.
    const back = (v: number[]) => [0, 1, 2].map(k => view[k * 4] * v[0] + view[k * 4 + 1] * v[1] + view[k * 4 + 2] * v[2]);
    const hit = castRay(back([-view[12], -view[13], -view[14]]), back(ray), this.body.positions, this.model.surface.triangles);
    if (!hit) return null;
    let best = -TAP_REACH, found: BodyRegion | null = null;
    BODY_REGIONS.forEach((region, r) => {
      const value = hit.reduce((sum, [vertex, share]) => sum + this.fields[r][vertex] * share, 0);
      if (value > best) { best = value; found = region; }
    });
    return found;
  }

  /** Draws on the next frame; calls in between are folded into one. */
  requestRender() {
    if (this.frame) return;
    this.frame = requestAnimationFrame(() => { this.frame = 0; this.render(); });
  }

  render() {
    if (this.lost) return;
    const { gl, programs, theme } = this;
    const projection = this.projectionMatrix();
    const count = this.model.surface.triangles.length;
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);

    const activate = ({ program, uniforms }: Program, view: Float32Array) => {
      gl.useProgram(program);
      gl.uniformMatrix4fv(uniforms.uView, false, view);
      gl.uniformMatrix4fv(uniforms.uProjection, false, projection);
      gl.uniform3fv(uniforms.uInkColor, theme.ink);
      gl.uniform1f(uniforms.uHair, this.hair);
      return uniforms;
    };

    gl.enable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    const ring = activate(programs.ring, this.viewMatrix(0, 0));
    gl.uniform1f(ring.uFloor, this.model.floor);
    gl.uniform1f(ring.uDated, this.ring.values.length ? 1 : 0);
    gl.uniform1f(ring.uAhead, Math.ceil(this.day) - this.day);
    gl.uniform1f(ring.uDark, theme.dark ? 1 : 0);
    gl.uniform2fv(ring.uFeet, this.feet);
    gl.uniform2f(ring.uTurn, Math.cos(this.yaw), Math.sin(this.yaw));
    gl.bindTexture(gl.TEXTURE_2D, this.ringTexture);
    gl.bindVertexArray(this.ringQuad);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    gl.disable(gl.BLEND);
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
    gl.depthMask(true);
    const body = activate(programs.body, this.viewMatrix(this.yaw, this.body.lift));
    gl.uniform1fv(body['uInk[0]'], this.ink);
    gl.uniform1i(body.uSelected, this.selected);
    gl.uniform1f(body.uDark, theme.dark ? 1 : 0);
    gl.uniform1f(body.uFill, this.filled ? 1 : 0);
    gl.uniform3fv(body.uFillColor, theme.muscle);
    gl.uniform1f(body.uSlices, this.slices);
    gl.uniform3fv(body.uPaper, theme.paper);
    gl.enable(gl.STENCIL_TEST);
    gl.stencilFunc(gl.ALWAYS, COVERED, 0xff);
    gl.stencilOp(gl.KEEP, gl.KEEP, gl.REPLACE);
    gl.bindVertexArray(this.body.vertexArray);
    gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_INT, 0);

    if (this.ghostShape && this.ghostOpacity > 0) {
      const ghost = activate(programs.ghost, this.viewMatrix(this.yaw, this.ghost.lift));
      gl.uniform1f(ghost.uRise, this.ghost.lift - this.body.lift);
      gl.bindVertexArray(this.ghost.vertexArray);
      gl.enable(gl.BLEND);
      gl.disable(gl.DEPTH_TEST);
      // Every pass counts up where it draws, so limbs in front of each other are only tinted once.
      gl.stencilOp(gl.KEEP, gl.KEEP, gl.INCR);
      const pass = (opacity: number, grow: number, value: number, mask: number) => {
        gl.stencilFunc(gl.EQUAL, value, mask);
        gl.uniform1f(ghost.uOpacity, opacity * this.ghostOpacity);
        gl.uniform2f(ghost.uGrow, grow * 2 / this.width, grow * 2 / this.height);
        gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_INT, 0);
      };
      pass(0.13, 0, 0, 0xff); // the space between the two bodies
      pass(0, 0, COVERED, 0xff); // where the comparison lies behind the body: only counted
      pass(0.85, OUTLINE_PX, 0, 1); // its silhouette, over the body too where that has grown
    }
    gl.disable(gl.STENCIL_TEST);
    gl.bindVertexArray(null);
  }

  dispose() {
    cancelAnimationFrame(this.frame);
    this.canvas.removeEventListener('webglcontextlost', this.handleLost);
    this.canvas.removeEventListener('webglcontextrestored', this.handleRestored);
    this.gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
}

export function createProgram(gl: WebGL2RenderingContext, vertex: string, fragment: string): Program {
  const program = gl.createProgram() as WebGLProgram;
  for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
    const shader = gl.createShader(type) as WebGLShader;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost()) {
    const logs = (gl.getAttachedShaders(program) ?? []).map(shader => gl.getShaderInfoLog(shader)).filter(Boolean);
    throw new Error(`Avatar shader failed: ${logs.join(' ') || gl.getProgramInfoLog(program)}`);
  }
  const uniforms: Uniforms = {};
  const total = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS) ?? 0;
  for (let i = 0; i < total; i++) {
    const name = gl.getActiveUniform(program, i)?.name;
    if (name) uniforms[name] = gl.getUniformLocation(program, name);
  }
  return { program, uniforms };
}

/** Nearest front-facing hit, as vertex indices with their share of the point. */
function castRay(origin: number[], ray: number[], positions: Float32Array, triangles: Uint32Array): [number, number][] | null {
  const [ox, oy, oz] = origin, [dx, dy, dz] = ray;
  let nearest = Infinity;
  let hit: [number, number][] | null = null;
  for (let t = 0; t < triangles.length; t += 3) {
    const a = triangles[t] * 3, b = triangles[t + 1] * 3, c = triangles[t + 2] * 3;
    const e1x = positions[b] - positions[a], e1y = positions[b + 1] - positions[a + 1], e1z = positions[b + 2] - positions[a + 2];
    const e2x = positions[c] - positions[a], e2y = positions[c + 1] - positions[a + 1], e2z = positions[c + 2] - positions[a + 2];
    const px = dy * e2z - dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y - dy * e2x;
    const determinant = e1x * px + e1y * py + e1z * pz;
    if (determinant < 1e-9) continue; // facing away
    const sx = ox - positions[a], sy = oy - positions[a + 1], sz = oz - positions[a + 2];
    const u = (sx * px + sy * py + sz * pz) / determinant;
    if (u < 0 || u > 1) continue;
    const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x;
    const v = (dx * qx + dy * qy + dz * qz) / determinant;
    if (v < 0 || u + v > 1) continue;
    const distance = (e2x * qx + e2y * qy + e2z * qz) / determinant;
    if (distance <= 0 || distance >= nearest) continue;
    nearest = distance;
    hit = [[triangles[t], 1 - u - v], [triangles[t + 1], u], [triangles[t + 2], v]];
  }
  return hit;
}
