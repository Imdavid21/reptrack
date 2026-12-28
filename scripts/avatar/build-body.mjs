/**
 * Builds src/assets/avatar/body.bin from the CC0 MakeHuman base mesh.
 *
 *   node scripts/avatar/build-body.mjs <mpfb2 data folder> [output file]
 *
 * The body is symmetric, so only the left half is stored; the app mirrors it. See README.md for the file layout.
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { addScaled, neighbours, openSource, smoothstep, triangulate, vertexNormals } from './source.mjs';
import { bakeOcclusion } from './occlusion.mjs';
import { createPose, HANDS, transformPoint } from './pose.mjs';
import { writeRig } from './rig.mjs';
import { REGIONS, regionFields, shortsField } from './regions.mjs';

const root = process.argv[2];
if (!root) throw new Error('Usage: node scripts/avatar/build-body.mjs <mpfb2 data folder> [output file]');
const output = process.argv[3] ?? path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'src', 'assets', 'avatar', 'body.bin');

const source = openSource(root);
const ANCESTRIES = ['african', 'asian', 'caucasian'];
const target = source.target;

// An equal blend of every ancestry target keeps the figure a neutral mannequin. Eyes are closed.
let positions = source.positions;
for (const ancestry of ANCESTRIES) {
  positions = addScaled(positions, target(`macrodetails/${ancestry}-male-young`), 1 / 3);
  for (const side of ['left', 'right']) positions = addScaled(positions, target(`expression/units/${ancestry}/eye-${side}-closure`), 1 / 3);
}

const mirror = mirrorMap(source.positions, source.bodyVertexCount);
const quads = sealFace(source.bodyQuads);
assertClosed(quads);
const ring = neighbours(quads, source.vertexCount);
positions = relax(positions, i => {
  const [y, z] = [positions[i * 3 + 1], positions[i * 3 + 2]];
  return .55 * smoothstep(6.95, 7.3, y) * (1 - smoothstep(8.5, 8.8, y)) * smoothstep(.75, 1.05, z);
}, 9);
// Fabric spans the hollows between the legs and hips instead of following them.
positions = relax(positions, i => {
  const [x, y, z] = [Math.abs(positions[i * 3]), positions[i * 3 + 1], positions[i * 3 + 2]];
  return .5 * (1 - smoothstep(.32, .62, x)) * smoothstep(-.25, .25, y) * (1 - smoothstep(1.7, 2.0, y)) * (z < .2 ? 1 : .6);
}, 16);

const pose = createPose(source, positions);
const morphs = collectMorphs();

// Muscles are outlined on a slightly muscular build, where their borders are easiest to follow.
const reference = addScaled(addScaled(positions, morphs['muscle+'], .55), morphs['muscle+ weight+'], .3);
const joint = name => pose.joint(name);
let fields = regionFields(reference.slice(0, source.bodyVertexCount * 3), {
  shoulder: joint('upperarm01.L'), elbow: joint('lowerarm01.L'), wrist: joint('wrist.L'),
  hip: joint('upperleg01.L'), knee: joint('lowerleg01.L'), ankle: joint('foot.L'),
}, pose.share);
fields = [...fields, shortsField(reference.slice(0, source.bodyVertexCount * 3), pose.share)].map(field => field.map((value, i) => {
  const around = ring[i];
  return around.length ? .6 * value + .4 * around.reduce((sum, j) => sum + field[j], 0) / around.length : value;
}));

const posed = pose.points(positions);
const triangles = triangulate(quads);
const occlusionPose = addScaled(posed, pose.vectors(morphs['weight+']), .6).slice(0, source.bodyVertexCount * 3);
const occlusion = bakeOcclusion(occlusionPose, triangles, vertexNormals(occlusionPose, triangles));

writeAsset();

/** The app measures volume and lights the surface, so every edge needs exactly one face on each side, facing out. */
function assertClosed(faces) {
  const directed = new Set();
  for (const face of faces) {
    face.forEach((a, k) => {
      const edge = `${a}_${face[(k + 1) % 4]}`;
      if (directed.has(edge)) throw new Error(`Edge ${edge} is used twice in the same direction`);
      directed.add(edge);
    });
  }
  for (const edge of directed) if (!directed.has(edge.split('_').reverse().join('_'))) throw new Error(`Edge ${edge} is open`);
}

/** Vertex index on the other side of the body; midline vertices map to themselves. */
function mirrorMap(raw, count) {
  const grid = 5000;
  const key = (x, y, z) => `${x},${y},${z}`;
  const at = new Map();
  for (let i = 0; i < count; i++) at.set(key(...[0, 1, 2].map(k => Math.round(raw[i * 3 + k] * grid))), i);
  return Int32Array.from({ length: count }, (_, i) => {
    if (Math.abs(raw[i * 3]) < 1e-4) return i;
    for (const dx of [0, -1, 1]) for (const dy of [0, -1, 1]) for (const dz of [0, -1, 1]) {
      const found = at.get(key(Math.round(-raw[i * 3] * grid) + dx, Math.round(raw[i * 3 + 1] * grid) + dy, Math.round(raw[i * 3 + 2] * grid) + dz));
      if (found !== undefined) return found;
    }
    throw new Error(`Vertex ${i} has no mirror image`);
  });
}

/** Removes the hidden mouth and eye cavities and zips the lips and eyelids shut, so the face can be smoothed. */
function sealFace(faces) {
  const count = source.bodyVertexCount;
  const body = positions.slice(0, count * 3);
  const tris = triangulate(faces);
  const open = bakeOcclusion(body, tris, vertexNormals(body, tris), { rays: 48 });
  const around = neighbours(faces, count);
  const hidden = new Set(), seen = new Set();
  const enclosed = i => body[i * 3 + 1] > 7 && Math.min(open[i], open[mirror[i]]) < .18;
  for (let start = 0; start < count; start++) {
    if (seen.has(start) || !enclosed(start)) continue;
    const pocket = [start];
    seen.add(start);
    for (let k = 0; k < pocket.length; k++) for (const next of around[pocket[k]]) if (!seen.has(next) && enclosed(next)) { seen.add(next); pocket.push(next); }
    if (pocket.length > 100) pocket.forEach(i => { hidden.add(i); hidden.add(mirror[i]); });
  }

  const kept = faces.filter(face => !face.some(i => hidden.has(i)));
  const directed = new Set(kept.flatMap(face => face.map((a, k) => `${a}_${face[(k + 1) % 4]}`)));
  const follow = new Map();
  for (const edge of directed) {
    const [a, b] = edge.split('_').map(Number);
    if (!directed.has(`${b}_${a}`)) follow.set(b, a);
  }
  const visited = new Set();
  for (const start of follow.keys()) {
    if (visited.has(start)) continue;
    const loop = [];
    for (let i = start; !visited.has(i); i = follow.get(i)) { visited.add(i); loop.push(i); }
    const isMouth = loop.some(i => mirror[i] === i);
    if (!isMouth && body[loop[0] * 3] < 0) continue; // the right eye copies the left one below
    const strip = zip(loop, body);
    kept.push(...strip);
    if (!isMouth) kept.push(...strip.map(face => face.map(i => mirror[i]).reverse()));
  }
  return kept;
}

/** Closes a slit with a ladder of quads, choosing the pairing with the shortest rungs. */
function zip(loop, body) {
  const size = loop.length, half = size / 2;
  const distance = (a, b) => Math.hypot(...[0, 1, 2].map(k => body[a * 3 + k] - body[b * 3 + k]));
  let best = null;
  for (let offset = 1; offset < size; offset += 2) {
    const pairs = Array.from({ length: half }, (_, i) => {
      const a = ((offset - 1) / 2 - i + size) % size, b = ((offset + 1) / 2 + i) % size;
      return [loop[a], loop[b]];
    });
    const length = pairs.reduce((sum, [a, b]) => sum + distance(a, b), 0);
    if (!best || length < best.length) best = { length, pairs };
  }
  return best.pairs.slice(1).map(([a, b], i) => [best.pairs[i][0], best.pairs[i][1], b, a]);
}

function relax(values, weightOf, iterations) {
  const count = source.bodyVertexCount;
  const weights = Array.from({ length: count }, (_, i) => (ring[i].length ? weightOf(i) : 0));
  let current = values;
  for (let pass = 0; pass < iterations; pass++) {
    const next = Float64Array.from(current);
    for (let i = 0; i < count; i++) {
      if (weights[i] <= 0) continue;
      for (let k = 0; k < 3; k++) {
        const mean = ring[i].reduce((sum, j) => sum + current[j * 3 + k], 0) / ring[i].length;
        next[i * 3 + k] = current[i * 3 + k] * (1 - weights[i]) + mean * weights[i];
      }
    }
    current = next;
  }
  return current;
}

/** Build (muscle × weight) targets plus the tape-measure targets, as deltas from the average young build. */
function collectMorphs() {
  const out = {};
  const label = { min: '-', max: '+' };
  for (const muscle of ['min', 'average', 'max']) {
    for (const weight of ['min', 'average', 'max']) {
      const name = [muscle !== 'average' && `muscle${label[muscle]}`, weight !== 'average' && `weight${label[weight]}`].filter(Boolean).join(' ');
      if (name) out[name] = target(`macrodetails/universal-male-young-${muscle}muscle-${weight}weight`);
    }
  }
  const tapes = {
    waist: 'torso/measure-waist-circ', chest: 'torso/measure-bust-circ', arm: 'arms/measure-upperarm-circ', calf: 'legs/measure-calf-circ',
    thigh: 'legs/measure-thigh-circ', forearm: 'arms/l-lowerarm-muscle', wrist: 'hands/measure-wrist-circ', neck: 'neck/measure-neck-circ',
  };
  for (const [name, file] of Object.entries(tapes)) {
    out[`${name}+`] = target(`${file}-incr`);
    out[`${name}-`] = target(`${file}-decr`);
  }
  out.abs = target('stomach/stomach-tone-incr');
  return out;
}

function writeAsset() {
  // Keep x >= 0 only, midline vertices first.
  const used = new Set(quads.flat());
  const raw = source.positions;
  const midline = [...used].filter(i => mirror[i] === i).sort((a, b) => a - b);
  const left = [...used].filter(i => mirror[i] !== i && raw[i * 3] > 0).sort((a, b) => a - b);
  const kept = [...midline, ...left];
  const slot = new Map(kept.map((vertex, i) => [vertex, i]));
  const halfQuads = quads.filter(face => face.every(i => slot.has(i)));
  if (halfQuads.length * 2 !== quads.length) throw new Error('Faces cross the midline');

  const planes = (values, bytes) => {
    // Low bytes, then high bytes: neighbouring values compress far better this way.
    const buffer = Buffer.alloc(values.length * bytes);
    values.forEach((value, i) => { for (let b = 0; b < bytes; b++) buffer[b * values.length + i] = (value >> (8 * b)) & 255; });
    return buffer;
  };
  const vectors = (values, step) => [0, 1, 2].flatMap(k => kept.map(i => Math.round(values[i * 3 + k] / step)));

  const sections = {};
  const chunks = [];
  let offset = 0;
  const add = (name, buffer) => { sections[name] = [offset, buffer.length]; chunks.push(buffer); offset += buffer.length; };
  const step = .0005;
  add('positions', planes(vectors(posed, step), 2));
  const flat = halfQuads.flat().map(i => slot.get(i));
  add('quads', planes(flat.map((value, i) => (value - (flat[i - 4] ?? 0)) & 0xffff), 2));
  add('fields', Buffer.concat(fields.map(field => Buffer.from(Int8Array.from(kept, i => Math.round(Math.max(-.5, Math.min(.5, field[i])) * 250)).buffer))));
  add('occlusion', Buffer.from(Uint8Array.from(kept, i => Math.round(occlusion[i] * 255))));
  add('part', Buffer.from(Uint8Array.from(kept, i => (pose.share.arm[i] > .5 ? 1 : pose.share.leg[i] > .5 ? 2 : 0))));
  for (const [name, delta] of Object.entries(morphs)) add(`morph:${name}`, planes(vectors(pose.vectors(delta), step), 2));

  const at = (bone, end) => transformPoint(pose.world(bone), pose.joint(bone, end));
  const mix = (a, b, t) => a.map((value, k) => value + (b[k] - value) * t);
  const shoulder = at('upperarm01.L'), elbow = at('lowerarm01.L'), wrist = at('wrist.L');
  const upperArmAxis = elbow.map((value, k) => value - shoulder[k]);
  const forearmAxis = wrist.map((value, k) => value - elbow[k]);
  const neck = at('neck01'), head = at('head');
  const header = {
    version: 1,
    vertices: kept.length,
    midline: midline.length,
    quads: halfQuads.length,
    step,
    fieldStep: 1 / 250,
    fields: [...REGIONS, 'Shorts'],
    morphs: Object.keys(morphs),
    // Planes a tape measure would follow, in posed coordinates.
    tapes: {
      waist: { part: 0, point: [0, 2.42, 0], normal: [0, 1, 0] },
      chest: { part: 0, point: [0, 4.55, 0], normal: [0, 1, 0] },
      arm: { part: 1, point: mix(shoulder, elbow, .62), normal: upperArmAxis },
      calf: { part: 2, point: [0, -4.75, 0], normal: [0, 1, 0] },
      thigh: { part: 2, point: [0, -.75, 0], normal: [0, 1, 0] },
      hips: { part: -1, point: [0, .75, 0], normal: [0, 1, 0] },
      forearm: { part: 1, point: mix(elbow, wrist, .22), normal: forearmAxis },
      wrist: { part: 1, point: mix(elbow, wrist, .93), normal: forearmAxis },
      neck: { part: 0, point: mix(neck, head, .3), normal: head.map((value, k) => value - neck[k]) },
    },
    sections,
  };
  writeRig(path.join(path.dirname(output), 'rig.bin'), {
    source, kept, mirror, at, posed, planes, step,
    grip: createPose(source, positions, HANDS.grip).points(positions), flat: createPose(source, positions, HANDS.flat).points(positions),
  });

  const json = Buffer.from(JSON.stringify(header));
  const lead = Buffer.alloc(4);
  lead.writeUInt32LE(json.length);
  const packed = zlib.gzipSync(Buffer.concat([lead, json, ...chunks]), { level: 9 });
  fs.mkdirSync(path.dirname(output), { recursive: true });
  fs.writeFileSync(output, packed);
  console.log(`${kept.length} vertices, ${halfQuads.length} quads per half, ${header.morphs.length} morphs: ${(offset / 1024).toFixed(0)} KB raw, ${(packed.length / 1024).toFixed(0)} KB packed`);
  console.log(REGIONS.map((region, r) => `${region} ${kept.filter(i => fields[r][i] > 0).length}`).join(' | '));
}
