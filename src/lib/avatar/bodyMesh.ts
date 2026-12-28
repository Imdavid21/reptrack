/**
 * Loads the avatar's body and rebuilds the full figure from the stored half.
 *
 * The file holds one side of a symmetric body as a coarse quad cage plus morph targets. `decodeBody` mirrors it and
 * `subdivide` prepares a Catmull-Clark step, stored as a sparse matrix so a morphed cage becomes a smooth skin in a
 * couple of milliseconds. The file is built by scripts/avatar/build-body.mjs.
 */

/** Regions in the order the renderer packs them; same names as LANDMARKS in muscleInsights.ts. */
export const BODY_REGIONS = [
  'Upper Chest', 'Mid Chest', 'Lower Chest', 'Lats', 'Traps', 'Lower Back', 'Front Delts', 'Side Delts', 'Rear Delts',
  'Biceps', 'Triceps', 'Forearms', 'Quads', 'Hamstrings', 'Glutes', 'Calves', 'Core',
] as const;
export type BodyRegion = (typeof BODY_REGIONS)[number];

export type TapeName = 'waist' | 'chest' | 'arm' | 'calf' | 'thigh' | 'hips' | 'forearm' | 'wrist' | 'neck';
export interface TapePlane { part: number; point: [number, number, number]; normal: [number, number, number] }

export interface BodyCage {
  /** Vertices of the full figure; the first `half` are the figure's left side (x >= 0). */
  count: number;
  half: number;
  midline: number;
  positions: Float32Array;
  quads: Uint32Array;
  /** Signed distance to each muscle outline (and the shorts, last), positive inside, in mesh units. */
  fields: Float32Array[];
  occlusion: Float32Array;
  /** 0 torso and head, 1 arm, 2 leg. */
  part: Uint8Array;
  morphs: Record<string, Float32Array>;
  tapes: Record<TapeName, TapePlane>;
}

interface BodyHeader {
  version: number;
  vertices: number;
  midline: number;
  quads: number;
  step: number;
  fieldStep: number;
  fields: string[];
  morphs: string[];
  tapes: Record<TapeName, TapePlane>;
  sections: Record<string, [number, number]>;
}

const isGzip = (bytes: Uint8Array) => bytes[0] === 0x1f && bytes[1] === 0x8b;

/** The asset is stored gzipped. Some hosts unpack it on the way, so both forms are accepted. */
export async function unpackBody(buffer: ArrayBuffer): Promise<ArrayBuffer> {
  if (!isGzip(new Uint8Array(buffer, 0, 2))) return buffer;
  const stream = new Blob([buffer]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Response(stream).arrayBuffer();
}

/** Undo the low-bytes-then-high-bytes layout the build script uses. */
function readPlanes(bytes: Uint8Array, count: number): Int16Array {
  const out = new Int16Array(count);
  for (let i = 0; i < count; i++) out[i] = bytes[i] | (bytes[count + i] << 8);
  return out;
}

export function decodeBody(buffer: ArrayBuffer): BodyCage {
  const headerLength = new DataView(buffer).getUint32(0, true);
  const header = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, headerLength))) as BodyHeader;
  if (header.version !== 1) throw new Error(`Unsupported body file version ${header.version}`);
  const section = (name: string) => {
    const range = header.sections[name];
    if (!range) throw new Error(`Body file has no "${name}" section`);
    return new Uint8Array(buffer, 4 + headerLength + range[0], range[1]);
  };

  const { vertices: half, midline } = header;
  const count = half * 2 - midline;
  const mirrored = (i: number) => (i < midline ? i : half + i - midline);

  const readVectors = (name: string) => {
    const raw = readPlanes(section(name), half * 3);
    const out = new Float32Array(count * 3);
    for (let i = 0; i < half; i++) {
      const x = raw[i] * header.step, y = raw[half + i] * header.step, z = raw[half * 2 + i] * header.step;
      out[i * 3] = i < midline ? 0 : x;
      out[i * 3 + 1] = y;
      out[i * 3 + 2] = z;
      if (i < midline) continue;
      const m = mirrored(i) * 3;
      out[m] = -x;
      out[m + 1] = y;
      out[m + 2] = z;
    }
    return out;
  };
  const readScalars = (raw: Int8Array | Uint8Array, scale: number) => {
    const out = new Float32Array(count);
    for (let i = 0; i < half; i++) out[i] = out[mirrored(i)] = raw[i] * scale;
    return out;
  };

  const steps = readPlanes(section('quads'), header.quads * 4);
  const quads = new Uint32Array(header.quads * 8);
  for (let i = 0; i < steps.length; i++) quads[i] = ((steps[i] & 0xffff) + (i >= 4 ? quads[i - 4] : 0)) & 0xffff;
  for (let q = 0; q < header.quads; q++) {
    for (let k = 0; k < 4; k++) quads[(header.quads + q) * 4 + k] = mirrored(quads[q * 4 + 3 - k]);
  }

  const rawFields = section('fields');
  const part = new Uint8Array(count);
  section('part').forEach((value, i) => { part[i] = part[mirrored(i)] = value; });

  return {
    count,
    half,
    midline,
    positions: readVectors('positions'),
    quads,
    fields: header.fields.map((_, f) => readScalars(new Int8Array(rawFields.buffer, rawFields.byteOffset + f * half, half), header.fieldStep)),
    occlusion: readScalars(section('occlusion'), 1 / 255),
    part,
    morphs: Object.fromEntries(header.morphs.map(name => [name, readVectors(`morph:${name}`)])),
    tapes: header.tapes,
  };
}

export interface Subdivision {
  /** Vertices of the smooth surface. The first `cage.count` correspond to cage vertices. */
  count: number;
  triangles: Uint32Array;
  /** Smooths per-vertex values with `size` components each. Linear, so it works for positions, morphs and fields alike. */
  apply(values: Float32Array, size: number, out?: Float32Array): Float32Array;
  /** The same, for a single smooth vertex. */
  at(vertex: number, values: Float32Array, size: number): number[];
}

/** One Catmull-Clark step over a closed quad mesh, precomputed as a sparse matrix. */
export function subdivide(vertexCount: number, quads: Uint32Array): Subdivision {
  const faceCount = quads.length / 4;
  const edgeIds = new Map<number, number>();
  const edgeStart: number[] = [], edgeEnd: number[] = [], edgeLeft: number[] = [], edgeRight: number[] = [];
  const faceEdges = new Uint32Array(faceCount * 4);
  for (let f = 0; f < faceCount; f++) {
    for (let k = 0; k < 4; k++) {
      const a = quads[f * 4 + k], b = quads[f * 4 + ((k + 1) & 3)];
      const key = a < b ? a * vertexCount + b : b * vertexCount + a;
      let edge = edgeIds.get(key);
      if (edge === undefined) {
        edge = edgeStart.length;
        edgeIds.set(key, edge);
        edgeStart.push(a);
        edgeEnd.push(b);
        edgeLeft.push(f);
        edgeRight.push(-1);
      } else {
        edgeRight[edge] = f;
      }
      faceEdges[f * 4 + k] = edge;
    }
  }
  const edgeCount = edgeStart.length;
  const count = vertexCount + edgeCount + faceCount;

  const valence = new Uint32Array(vertexCount);
  for (const v of quads) valence[v]++;
  const rows: Map<number, number>[] = Array.from({ length: vertexCount }, () => new Map());
  const add = (row: Map<number, number>, column: number, weight: number) => row.set(column, (row.get(column) ?? 0) + weight);
  for (let v = 0; v < vertexCount; v++) add(rows[v], v, valence[v] ? (valence[v] - 3) / valence[v] : 1);
  for (let f = 0; f < faceCount; f++) {
    for (let k = 0; k < 4; k++) {
      const v = quads[f * 4 + k], weight = 1 / (4 * valence[v] * valence[v]);
      for (let c = 0; c < 4; c++) add(rows[v], quads[f * 4 + c], weight);
    }
  }
  for (let e = 0; e < edgeCount; e++) {
    for (const v of [edgeStart[e], edgeEnd[e]]) {
      const weight = 1 / (valence[v] * valence[v]);
      add(rows[v], edgeStart[e], weight);
      add(rows[v], edgeEnd[e], weight);
    }
  }

  let entries = faceCount * 4 + edgeCount * 8;
  for (const row of rows) entries += row.size;
  const start = new Uint32Array(count + 1), columns = new Uint32Array(entries), weights = new Float32Array(entries);
  let cursor = 0;
  const push = (column: number, weight: number) => { columns[cursor] = column; weights[cursor++] = weight; };
  rows.forEach((row, v) => {
    start[v] = cursor;
    row.forEach((weight, column) => push(column, weight));
  });
  for (let e = 0; e < edgeCount; e++) {
    start[vertexCount + e] = cursor;
    for (const f of [edgeLeft[e], edgeRight[e] < 0 ? edgeLeft[e] : edgeRight[e]]) {
      for (let c = 0; c < 4; c++) {
        const v = quads[f * 4 + c];
        push(v, v === edgeStart[e] || v === edgeEnd[e] ? 3 / 16 : 1 / 16);
      }
    }
  }
  for (let f = 0; f < faceCount; f++) {
    start[vertexCount + edgeCount + f] = cursor;
    for (let c = 0; c < 4; c++) push(quads[f * 4 + c], 0.25);
  }
  start[count] = cursor;

  const triangles = new Uint32Array(faceCount * 24);
  let t = 0;
  for (let f = 0; f < faceCount; f++) {
    const centre = vertexCount + edgeCount + f;
    for (let k = 0; k < 4; k++) {
      const corner = quads[f * 4 + k];
      const next = vertexCount + faceEdges[f * 4 + k], previous = vertexCount + faceEdges[f * 4 + ((k + 3) & 3)];
      triangles.set([corner, next, centre, corner, centre, previous], t);
      t += 6;
    }
  }

  return {
    count,
    triangles,
    apply(values, size, out = new Float32Array(count * size)) {
      if (size === 3) {
        // Positions are smoothed on every animation frame, so this case is unrolled.
        for (let i = 0, j = 0, o = 0; i < count; i++, o += 3) {
          let x = 0, y = 0, z = 0;
          for (const to = start[i + 1]; j < to; j++) {
            const c = columns[j] * 3, weight = weights[j];
            x += weight * values[c];
            y += weight * values[c + 1];
            z += weight * values[c + 2];
          }
          out[o] = x;
          out[o + 1] = y;
          out[o + 2] = z;
        }
        return out;
      }
      for (let i = 0, o = 0; i < count; i++) {
        for (let c = 0; c < size; c++, o++) {
          let sum = 0;
          for (let j = start[i]; j < start[i + 1]; j++) sum += weights[j] * values[columns[j] * size + c];
          out[o] = sum;
        }
      }
      return out;
    },
    at(vertex, values, size) {
      const out = new Array<number>(size).fill(0);
      for (let j = start[vertex]; j < start[vertex + 1]; j++) {
        for (let c = 0; c < size; c++) out[c] += weights[j] * values[columns[j] * size + c];
      }
      return out;
    },
  };
}

/** Unit normals for a triangle mesh, weighted by triangle area. */
export function writeNormals(positions: Float32Array, triangles: Uint32Array, out: Float32Array): Float32Array {
  out.fill(0);
  for (let t = 0; t < triangles.length; t += 3) {
    const a = triangles[t] * 3, b = triangles[t + 1] * 3, c = triangles[t + 2] * 3;
    const ax = positions[a], ay = positions[a + 1], az = positions[a + 2];
    const ux = positions[b] - ax, uy = positions[b + 1] - ay, uz = positions[b + 2] - az;
    const vx = positions[c] - ax, vy = positions[c + 1] - ay, vz = positions[c + 2] - az;
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
    out[a] += x; out[a + 1] += y; out[a + 2] += z;
    out[b] += x; out[b + 1] += y; out[b + 2] += z;
    out[c] += x; out[c + 1] += y; out[c + 2] += z;
  }
  for (let i = 0; i < out.length; i += 3) {
    const length = Math.sqrt(out[i] * out[i] + out[i + 1] * out[i + 1] + out[i + 2] * out[i + 2]) || 1;
    out[i] /= length;
    out[i + 1] /= length;
    out[i + 2] /= length;
  }
  return out;
}

/** Volume enclosed by a closed quad mesh, in cubic mesh units. */
export function enclosedVolume(positions: Float32Array, quads: Uint32Array): number {
  let volume = 0;
  const signed = (a: number, b: number, c: number) =>
    positions[a] * (positions[b + 1] * positions[c + 2] - positions[b + 2] * positions[c + 1])
    - positions[a + 1] * (positions[b] * positions[c + 2] - positions[b + 2] * positions[c])
    + positions[a + 2] * (positions[b] * positions[c + 1] - positions[b + 1] * positions[c]);
  for (let q = 0; q < quads.length; q += 4) {
    const a = quads[q] * 3, b = quads[q + 1] * 3, c = quads[q + 2] * 3, d = quads[q + 3] * 3;
    volume += signed(a, b, c) + signed(a, c, d);
  }
  return volume / 6;
}
