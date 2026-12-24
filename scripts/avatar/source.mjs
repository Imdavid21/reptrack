/**
 * Readers for the CC0 MakeHuman base mesh, its morph targets, rig and skin weights.
 * Geometry only: the source files are not part of this repository (see README.md).
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

export function openSource(root) {
  const file = (...parts) => path.join(root, ...parts);

  const positions = [];
  const groups = {};
  let group = '';
  for (const line of fs.readFileSync(file('3dobjs', 'base.obj'), 'utf8').split('\n')) {
    if (line.startsWith('v ')) {
      const [, x, y, z] = line.trim().split(/\s+/);
      positions.push(Number(x), Number(y), Number(z));
    } else if (line.startsWith('g ')) {
      group = line.slice(2).trim();
    } else if (line.startsWith('f ')) {
      (groups[group] ||= []).push(line.trim().split(/\s+/).slice(1).map(token => Number(token.split('/')[0]) - 1));
    }
  }

  const vertexCount = positions.length / 3;
  const readJson = (...parts) => JSON.parse(fs.readFileSync(file(...parts), 'utf8'));
  const rig = readJson('rigs', 'standard', 'rig.default.json');
  const vertexGroups = readJson('mesh_metadata', 'basemesh_vertex_groups.json');

  return {
    vertexCount,
    bodyVertexCount: 13380,
    positions: Float64Array.from(positions),
    bodyQuads: groups.body,
    bones: rig.bones ?? rig,
    skinWeights: readJson('rigs', 'standard', 'weights.default.json').weights,
    groupVertices: name => (vertexGroups[name] ?? []).flatMap(([from, to]) => Array.from({ length: to - from + 1 }, (_, i) => from + i)),
    target(name) {
      const delta = new Float64Array(vertexCount * 3);
      const text = zlib.gunzipSync(fs.readFileSync(file('targets', `${name}.target.gz`))).toString();
      for (const line of text.split('\n')) {
        if (!line || line[0] === '#') continue;
        const [index, x, y, z] = line.trim().split(/\s+/).map(Number);
        delta.set([x, y, z], index * 3);
      }
      return delta;
    },
  };
}

export const addScaled = (base, delta, weight = 1) => base.map((value, i) => value + delta[i] * weight);

export function triangulate(quads) {
  const out = new Uint32Array(quads.length * 6);
  quads.forEach(([a, b, c, d], i) => out.set([a, b, c, a, c, d], i * 6));
  return out;
}

export function vertexNormals(positions, triangles, count = positions.length / 3) {
  const normals = new Float64Array(count * 3);
  for (let t = 0; t < triangles.length; t += 3) {
    const [a, b, c] = [triangles[t] * 3, triangles[t + 1] * 3, triangles[t + 2] * 3];
    const ux = positions[b] - positions[a], uy = positions[b + 1] - positions[a + 1], uz = positions[b + 2] - positions[a + 2];
    const vx = positions[c] - positions[a], vy = positions[c + 1] - positions[a + 1], vz = positions[c + 2] - positions[a + 2];
    const n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    for (const v of [a, b, c]) for (let k = 0; k < 3; k++) normals[v + k] += n[k];
  }
  for (let i = 0; i < normals.length; i += 3) {
    const length = Math.hypot(normals[i], normals[i + 1], normals[i + 2]) || 1;
    for (let k = 0; k < 3; k++) normals[i + k] /= length;
  }
  return normals;
}

export function neighbours(quads, count) {
  const sets = Array.from({ length: count }, () => new Set());
  for (const quad of quads) {
    for (let k = 0; k < 4; k++) {
      const a = quad[k], b = quad[(k + 1) % 4];
      sets[a].add(b);
      sets[b].add(a);
    }
  }
  return sets.map(set => [...set]);
}

export const smoothstep = (from, to, x) => {
  const t = Math.max(0, Math.min(1, (x - from) / (to - from)));
  return t * t * (3 - 2 * t);
};
