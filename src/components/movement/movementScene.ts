/** Draws the avatar doing an exercise, with its equipment. The body is bent on the graphics chip, so a phone keeps up. */
import { BODY_FRAGMENT, buildRelief, createProgram, FIELD_SLOTS, packFields, parseColor, SLICE_CM, type Program, type SceneTheme } from '@/components/avatar/bodyScene';
import { writeNormals } from '@/lib/avatar/bodyMesh';
import { morphCage, type BodyModel, type ShapeParams } from '@/lib/avatar/bodyShape';
import type { Part, Tone } from '@/lib/movement/equipment';
import { aim, multiply, rotate, scale, sub, add, length, NO_TURN, type Quat, type Vec } from '@/lib/movement/math';
import type { HandShape, Rig } from '@/lib/movement/rig';
import type { Placement } from '@/lib/movement/skeleton';

const FIELD_OF_VIEW = 18 * Math.PI / 180;
const slots = Array.from({ length: FIELD_SLOTS }, (_, i) => i);
/** Light falls from the upper front left; shadows run the other way across the floor. */
const SHADOW = 'vec2(0.22, -0.16)';

const FLATTEN = `if (uShadow > 0.5) { world.xz += world.y * ${SHADOW}; world.y = 0.0; }`;

const body = (bones: number) => `#version 300 es
precision highp float;
layout(location = 0) in vec3 position;
layout(location = 1) in vec3 normal;
layout(location = 2) in float occlusion;
${slots.map(i => `layout(location = ${3 + i}) in vec4 field${i};`).join('\n')}
layout(location = 8) in vec4 bones;
layout(location = 9) in vec4 shares;
uniform vec4 uTurn[${bones}];
uniform vec4 uShift[${bones}];
uniform mat4 uView;
uniform mat4 uProjection;
uniform float uShadow;
${slots.map(i => `out vec4 vField${i};`).join('\n')}
out vec3 vNormal;
out vec3 vToEye;
out float vHeight;
out float vOpen;
vec3 turned(vec4 q, vec3 v) { return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
void main() {
  ${slots.map(i => `vField${i} = field${i};`).join(' ')}
  vOpen = occlusion;
  vHeight = position.y;
  // Dual quaternions keep a bent joint round, where a plain average would let it collapse.
  vec4 first = uTurn[int(bones.x)], turn = vec4(0.0), shift = vec4(0.0);
  for (int k = 0; k < 4; k++) {
    vec4 q = uTurn[int(bones[k])];
    float share = shares[k] * (dot(q, first) < 0.0 ? -1.0 : 1.0);
    turn += share * q;
    shift += share * uShift[int(bones[k])];
  }
  float size = length(turn);
  turn /= size; shift /= size;
  vec3 world = turned(turn, position) + 2.0 * (turn.w * shift.xyz - shift.w * turn.xyz + cross(turn.xyz, shift.xyz));
  ${FLATTEN}
  vNormal = mat3(uView) * turned(turn, normal);
  vec4 view = uView * vec4(world, 1.0);
  vToEye = -view.xyz;
  gl_Position = uProjection * view;
}`;

const GEAR_VERTEX = `#version 300 es
precision highp float;
layout(location = 0) in vec3 position;
layout(location = 1) in vec3 normal;
uniform vec4 uSpin;
uniform vec3 uAt;
uniform vec3 uSize;
uniform mat4 uView;
uniform mat4 uProjection;
uniform float uShadow;
out vec3 vNormal;
out vec3 vToEye;
vec3 turned(vec4 q, vec3 v) { return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
void main() {
  vec3 world = turned(uSpin, position * uSize) + uAt;
  ${FLATTEN}
  vNormal = mat3(uView) * turned(uSpin, normalize(normal / uSize));
  vec4 view = uView * vec4(world, 1.0);
  vToEye = -view.xyz;
  gl_Position = uProjection * view;
}`;

const GEAR_FRAGMENT = `#version 300 es
precision highp float;
uniform float uTone;
uniform float uGloss;
in vec3 vNormal;
in vec3 vToEye;
out vec4 color;
void main() {
  vec3 n = normalize(vNormal), v = normalize(vToEye), toKey = normalize(vec3(-0.55, 0.75, 0.60));
  float key = max(0.0, dot(n, toKey)), fill = max(0.0, dot(n, normalize(vec3(0.85, 0.10, 0.40))));
  float light = 0.42 + 0.20 * n.y + 0.46 * key + 0.14 * fill;
  float shine = pow(max(0.0, dot(n, normalize(toKey + v))), 26.0) * uGloss;
  color = vec4(vec3(clamp(uTone * light + shine, 0.0, 1.0)), 1.0);
}`;

const SHADOW_FRAGMENT = `#version 300 es
precision highp float;
uniform float uDepth;
out vec4 color;
void main() { color = vec4(0.0, 0.0, 0.0, uDepth); }`;

const TONES: Record<'light' | 'dark', Record<Tone, [number, number]>> = {
  light: { steel: [0.70, 0.22], dark: [0.20, 0.10], pad: [0.33, 0.05], cord: [0.30, 0] },
  dark: { steel: [0.50, 0.20], dark: [0.36, 0.14], pad: [0.32, 0.05], cord: [0.62, 0] },
};

interface Shape { array: WebGLVertexArrayObject; count: number }

export class MovementScene {
  private readonly gl: WebGL2RenderingContext;
  private readonly fields: Float32Array[];
  private readonly relief: Float32Array;
  private readonly bones: Uint8Array;
  private readonly shares: Uint8Array;
  private programs!: { body: Program; bodyShadow: Program; gear: Program; gearShadow: Program };
  private bodyArray!: WebGLVertexArrayObject;
  private positionBuffer!: WebGLBuffer;
  private normalBuffer!: WebGLBuffer;
  private shapes = new Map<string, Shape>();

  private shape: ShapeParams | null = null;
  private hand: HandShape = 'relaxed';
  private readonly turns: Float32Array;
  private readonly shifts: Float32Array;
  private gear: Part[] = [];
  private outline: Vec[] = [];
  private ink = new Float32Array(17);
  private theme = { paper: [1, 1, 1] as number[], ink: [0, 0, 0] as number[], muscle: [1, 0, 0] as number[], dark: false };
  private yaw = 0;
  private elevation = 0.2;
  private width = 1;
  private height = 1;
  private pixelRatio = 1;
  private slices = 1;
  private frame = 0;
  private lost = false;

  constructor(private readonly canvas: HTMLCanvasElement, private readonly model: BodyModel, private readonly rig: Rig) {
    const gl = canvas.getContext('webgl2', { alpha: true, antialias: true, stencil: true, powerPreference: 'low-power' });
    if (!gl) throw new Error('WebGL2 is not available');
    this.gl = gl;
    this.fields = model.cage.fields.map(field => model.surface.apply(field, 1));
    this.relief = buildRelief(model, this.fields);
    [this.bones, this.shares] = smoothBones(model, rig);
    this.turns = new Float32Array(rig.names.length * 4);
    this.shifts = new Float32Array(rig.names.length * 4);
    for (let i = 3; i < this.turns.length; i += 4) this.turns[i] = 1;
    this.createResources();
    canvas.addEventListener('webglcontextlost', this.handleLost);
    canvas.addEventListener('webglcontextrestored', this.handleRestored);
  }

  private readonly handleLost = (event: Event) => { event.preventDefault(); this.lost = true; };
  private readonly handleRestored = () => {
    this.lost = false;
    this.shapes = new Map();
    this.createResources();
    if (this.shape) this.setBody(this.shape, this.hand);
    this.requestRender();
  };

  private createResources() {
    const { gl } = this, { cage, surface } = this.model, vertex = body(this.rig.names.length);
    this.programs = {
      body: createProgram(gl, vertex, BODY_FRAGMENT), bodyShadow: createProgram(gl, vertex, SHADOW_FRAGMENT),
      gear: createProgram(gl, GEAR_VERTEX, GEAR_FRAGMENT), gearShadow: createProgram(gl, GEAR_VERTEX, SHADOW_FRAGMENT),
    };
    this.bodyArray = gl.createVertexArray() as WebGLVertexArrayObject;
    gl.bindVertexArray(this.bodyArray);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, surface.triangles, gl.STATIC_DRAW);
    const attribute = (location: number, data: ArrayBufferView | number, size: number, type: number, normalized: boolean) => {
      const buffer = gl.createBuffer() as WebGLBuffer;
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      if (typeof data === 'number') gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW); else gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(location);
      gl.vertexAttribPointer(location, size, type, normalized, 0, 0);
      return buffer;
    };
    this.positionBuffer = attribute(0, surface.count * 12, 3, gl.FLOAT, false);
    this.normalBuffer = attribute(1, surface.count * 12, 3, gl.FLOAT, false);
    attribute(2, Uint8Array.from(surface.apply(cage.occlusion, 1), x => Math.max(0, Math.min(255, Math.round(x * 255)))), 1, gl.UNSIGNED_BYTE, true);
    packFields(this.fields, surface.count).forEach((packed, slot) => attribute(3 + slot, packed, 4, gl.BYTE, true));
    attribute(8, this.bones, 4, gl.UNSIGNED_BYTE, false);
    attribute(9, this.shares, 4, gl.UNSIGNED_BYTE, true);
    gl.bindVertexArray(null);
    gl.enable(gl.DEPTH_TEST);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }

  /** The build of the figure, and whether its hands are closed around something or flat. */
  setBody(shape: ShapeParams, hand: HandShape) {
    this.shape = shape;
    this.hand = hand;
    const { gl, relief } = this, { cage, surface, floor } = this.model;
    const points = morphCage(cage, shape);
    if (hand !== 'relaxed') {
      const { vertices, delta } = this.rig.hands[hand];
      vertices.forEach((vertex, i) => { for (let k = 0; k < 3; k++) points[vertex * 3 + k] += delta[i * 3 + k]; });
    }
    const positions = surface.apply(points, 3);
    for (let i = 0; i < positions.length; i++) positions[i] += relief[i] * shape.definition - (i % 3 === 1 ? floor : 0);
    const normals = writeNormals(positions, surface.triangles, new Float32Array(positions.length));
    if (this.lost) return;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.positionBuffer);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, positions);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.normalBuffer);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, normals);
  }

  setPose(placed: Placement, gear: Part[]) {
    this.gear = gear;
    this.rig.names.forEach((name, i) => {
      const { turn, at } = placed[name], shift = sub(at, rotate(turn, this.rig.joints[name]));
      const dual = multiply([shift[0] / 2, shift[1] / 2, shift[2] / 2, 0], turn);
      this.turns.set(turn, i * 4);
      this.shifts.set(dual, i * 4);
    });
  }

  /** Points that have to stay in view, from the whole movement. */
  setOutline(points: Vec[]) { this.outline = points; }
  setInk(ink: ArrayLike<number>) { this.ink.set(ink); }
  setTheme({ paper, ink, muscle, dark }: SceneTheme) { this.theme = { paper: parseColor(paper), ink: parseColor(ink), muscle: parseColor(muscle), dark }; }
  setView(yaw: number, elevation: number) { this.yaw = yaw; this.elevation = elevation; }

  setSize(width: number, height: number, pixelRatio: number) {
    this.width = width;
    this.height = height;
    this.pixelRatio = pixelRatio;
    const [w, h] = [Math.round(width * pixelRatio), Math.round(height * pixelRatio)];
    if (this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h; }
    this.slices = 173 / this.model.height / SLICE_CM;
  }

  /** Steps back until every point of the outline fits, and centres it. */
  private camera(): { view: Float32Array; projection: Float32Array } {
    const [s, c, sy, cy] = [Math.sin(this.elevation), Math.cos(this.elevation), Math.sin(this.yaw), Math.cos(this.yaw)];
    const half = Math.tan(FIELD_OF_VIEW / 2), aspect = this.width / this.height;
    const seen = this.outline.map(([x, y, z]) => { const side = cy * x + sy * z, ahead = cy * z - sy * x; return [side, c * y - s * ahead, s * y + c * ahead]; });
    let distance = 60, right = 0, up = 0;
    for (let round = 0; round < 12 && seen.length; round++) {
      let [l, r, b, t] = [Infinity, -Infinity, Infinity, -Infinity];
      for (const [x, y, z] of seen) {
        const depth = (distance - z) * half, u = (x - right) / depth / aspect, v = (y - up) / depth;
        l = Math.min(l, u); r = Math.max(r, u); b = Math.min(b, v); t = Math.max(t, v);
      }
      right += (l + r) / 2 * distance * half * aspect;
      up += (b + t) / 2 * distance * half;
      distance *= Math.max((r - l) / 2, (t - b) / 2) / 0.93;
    }
    const view = new Float32Array([cy, s * sy, -c * sy, 0, 0, c, s, 0, sy, -s * cy, c * cy, 0, -right, -up, -distance, 1]);
    const focal = 1 / half, near = Math.max(1, distance - 40), far = distance + 40;
    const projection = new Float32Array([focal / aspect, 0, 0, 0, 0, focal, 0, 0, 0, 0, (far + near) / (near - far), -1, 0, 0, 2 * far * near / (near - far), 0]);
    return { view, projection };
  }

  private shapeOf(part: Part): Shape {
    const key = part.kind === 'rod' ? 'rod' : `${part.size.map(x => x.toFixed(2)).join()},${part.round}`;
    const known = this.shapes.get(key);
    if (known) return known;
    const { gl } = this, [vertices, indices] = part.kind === 'rod' ? cylinder() : roundedBox(part.size, part.round);
    const array = gl.createVertexArray() as WebGLVertexArrayObject;
    gl.bindVertexArray(array);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(vertices), gl.STATIC_DRAW);
    for (const k of [0, 1]) { gl.enableVertexAttribArray(k); gl.vertexAttribPointer(k, 3, gl.FLOAT, false, 24, k * 12); }
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(indices), gl.STATIC_DRAW);
    const made = { array, count: indices.length };
    this.shapes.set(key, made);
    return made;
  }

  requestRender() {
    if (this.frame) return;
    this.frame = requestAnimationFrame(() => { this.frame = 0; this.render(); });
  }

  render() {
    if (this.lost) return;
    const { gl, programs, theme } = this, { view, projection } = this.camera();
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);

    const activate = ({ program, uniforms }: Program, shadow: boolean) => {
      gl.useProgram(program);
      gl.uniformMatrix4fv(uniforms.uView, false, view);
      gl.uniformMatrix4fv(uniforms.uProjection, false, projection);
      gl.uniform1f(uniforms.uShadow, shadow ? 1 : 0);
      if (shadow) gl.uniform1f(uniforms.uDepth, theme.dark ? 0.34 : 0.10);
      return uniforms;
    };
    const drawBody = (program: Program, shadow: boolean) => {
      const uniforms = activate(program, shadow);
      gl.uniform4fv(uniforms['uTurn[0]'], this.turns);
      gl.uniform4fv(uniforms['uShift[0]'], this.shifts);
      if (!shadow) {
        gl.uniform1fv(uniforms['uInk[0]'], this.ink);
        gl.uniform1i(uniforms.uSelected, -1);
        gl.uniform1f(uniforms.uFill, 1);
        gl.uniform3fv(uniforms.uFillColor, theme.muscle);
        gl.uniform1f(uniforms.uDark, theme.dark ? 1 : 0);
        gl.uniform1f(uniforms.uSlices, this.slices);
        gl.uniform1f(uniforms.uHair, Math.max(0.62, this.pixelRatio * 0.36));
        // Next to equipment a figure tinted by a black page would be lost.
        gl.uniform3fv(uniforms.uPaper, theme.dark ? [0.9, 0.9, 0.9] : theme.paper);
        gl.uniform3fv(uniforms.uInkColor, theme.ink);
      }
      gl.bindVertexArray(this.bodyArray);
      gl.drawElements(gl.TRIANGLES, this.model.surface.triangles.length, gl.UNSIGNED_INT, 0);
    };
    const drawGear = (program: Program, shadow: boolean) => {
      const uniforms = activate(program, shadow);
      for (const part of this.gear) {
        const { array, count } = this.shapeOf(part);
        const [tone, gloss] = TONES[theme.dark ? 'dark' : 'light'][part.tone];
        let at: Vec, spin: Quat = NO_TURN, size: Vec = [1, 1, 1];
        if (part.kind === 'rod') {
          const way = sub(part.b, part.a), reach = length(way);
          if (reach < 1e-4) continue;
          at = scale(add(part.a, part.b), 0.5);
          spin = aim([0, 1, 0], way);
          size = [part.radius, reach, part.radius];
        } else { at = part.at; spin = part.turn; }
        gl.uniform4fv(uniforms.uSpin, spin);
        gl.uniform3fv(uniforms.uAt, at);
        gl.uniform3fv(uniforms.uSize, size);
        if (!shadow) { gl.uniform1f(uniforms.uTone, tone); gl.uniform1f(uniforms.uGloss, gloss); }
        gl.bindVertexArray(array);
        gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_SHORT, 0);
      }
    };

    // The shadow covers every pixel once, however many parts fall on it.
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.enable(gl.STENCIL_TEST);
    gl.stencilFunc(gl.EQUAL, 0, 0xff);
    gl.stencilOp(gl.KEEP, gl.KEEP, gl.INCR);
    drawGear(programs.gearShadow, true);
    drawBody(programs.bodyShadow, true);
    gl.disable(gl.STENCIL_TEST);
    gl.disable(gl.BLEND);
    gl.enable(gl.DEPTH_TEST);
    drawGear(programs.gear, false);
    gl.enable(gl.CULL_FACE);
    drawBody(programs.body, false);
    gl.bindVertexArray(null);
  }

  dispose() {
    cancelAnimationFrame(this.frame);
    this.canvas.removeEventListener('webglcontextlost', this.handleLost);
    this.canvas.removeEventListener('webglcontextrestored', this.handleRestored);
    this.gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
}

/** Carries the bones of the coarse cage over to the smooth surface, four per vertex. */
function smoothBones({ cage, surface }: BodyModel, rig: Rig): [Uint8Array, Uint8Array] {
  const total = rig.names.length, spread = new Float32Array(cage.count * total);
  for (let i = 0; i < cage.count; i++) for (let k = 0; k < rig.influences; k++) spread[i * total + rig.bones[i * rig.influences + k]] += rig.weights[i * rig.influences + k];
  const smooth = surface.apply(spread, total), bones = new Uint8Array(surface.count * 4), shares = new Uint8Array(surface.count * 4);
  for (let i = 0; i < surface.count; i++) {
    const best = [0, 0, 0, 0], value = [0, 0, 0, 0];
    for (let b = 0; b < total; b++) {
      const weight = smooth[i * total + b];
      if (weight <= value[3]) continue;
      let k = 3;
      for (; k > 0 && weight > value[k - 1]; k--) { value[k] = value[k - 1]; best[k] = best[k - 1]; }
      value[k] = weight;
      best[k] = b;
    }
    const sum = value[0] + value[1] + value[2] + value[3] || 1;
    for (let k = 0; k < 4; k++) { bones[i * 4 + k] = best[k]; shares[i * 4 + k] = Math.round(value[k] / sum * 255); }
  }
  return [bones, shares];
}

function cylinder(): [number[], number[]] {
  const vertices: number[] = [], indices: number[] = [], N = 28;
  // Radius, height and normal of each ring: a small bevel catches the light at both ends.
  const rings: [number, number, number, number][] = [[0, -0.5, 0, -1], [0.93, -0.5, 0, -1], [1, -0.485, 1, 0], [1, 0.485, 1, 0], [0.93, 0.5, 0, 1], [0, 0.5, 0, 1]];
  for (const [r, y, nr, ny] of rings) for (let i = 0; i <= N; i++) { const a = i / N * Math.PI * 2; vertices.push(Math.cos(a) * r, y, Math.sin(a) * r, Math.cos(a) * nr, ny, Math.sin(a) * nr); }
  for (let j = 0; j < rings.length - 1; j++) for (let i = 0; i < N; i++) { const a = j * (N + 1) + i, b = a + N + 1; indices.push(a, b, a + 1, a + 1, b, b + 1); }
  return [vertices, indices];
}

function roundedBox(size: Vec, round: number): [number[], number[]] {
  const half = scale(size, 0.5), r = Math.min(round, ...half.map(x => x * 0.98));
  const steps = (h: number) => [-h, -h + r * 0.12, -h + r * 0.45, -h + r, h - r, h - r * 0.45, h - r * 0.12, h];
  const vertices: number[] = [], indices: number[] = [];
  for (let axis = 0; axis < 3; axis++) for (const s of [1, -1]) {
    const [u, v] = [(axis + 1) % 3, (axis + 2) % 3], start = vertices.length / 6, us = steps(half[u]), vs = steps(half[v]);
    for (const a of us) for (const b of vs) {
      const p: Vec = [0, 0, 0];
      p[axis] = half[axis] * s; p[u] = a; p[v] = b;
      const inner = p.map((x, k) => Math.max(-half[k] + r, Math.min(half[k] - r, x))) as Vec, out = sub(p, inner), n = scale(out, 1 / (length(out) || 1));
      vertices.push(...add(inner, scale(n, r)), ...n);
    }
    for (let i = 0; i < us.length - 1; i++) for (let j = 0; j < vs.length - 1; j++) { const a = start + i * vs.length + j, b = a + vs.length; indices.push(a, b, a + 1, a + 1, b, b + 1); }
  }
  return [vertices, indices];
}
