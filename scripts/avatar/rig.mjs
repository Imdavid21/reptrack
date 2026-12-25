/**
 * Writes src/assets/avatar/rig.bin: the joints of the finished figure, which bones move each vertex, and two hands.
 * The source skeleton has 163 bones. Fingers, toes, face and twist bones are folded into the ones the app moves.
 */
import fs from 'node:fs';
import zlib from 'node:zlib';

const CENTRE = ['pelvis', 'lumbar', 'thorax', 'chest', 'neck', 'head'];
const SIDE = ['clavicle', 'shoulder', 'upperArm', 'forearm', 'forearmEnd', 'hand', 'hip', 'thigh', 'shin', 'foot', 'toes'];
export const BONES = [...CENTRE, ...SIDE.map(name => `${name}.L`), ...SIDE.map(name => `${name}.R`)];
const LIMB = [
  [/^clavicle/, 'clavicle'], [/^shoulder/, 'shoulder'], [/^upperarm/, 'upperArm'], [/^lowerarm01/, 'forearm'], [/^lowerarm02/, 'forearmEnd'],
  [/^(wrist|finger|metacarpal)/, 'hand'], [/^pelvis/, 'hip'], [/^upperleg/, 'thigh'], [/^lowerleg/, 'shin'], [/^foot/, 'foot'], [/^toe/, 'toes'],
];
const TRUNK = [[/^root/, 'pelvis'], [/^spine0[45]/, 'lumbar'], [/^spine03/, 'thorax'], [/^(spine0[12]|breast)/, 'chest'], [/^neck/, 'neck']];

function folded(bone) {
  const side = bone.slice(-2);
  const limb = LIMB.find(([pattern]) => pattern.test(bone));
  return limb ? limb[1] + side : TRUNK.find(([pattern]) => pattern.test(bone))?.[1] ?? 'head';
}

export function writeRig(output, { source, kept, at, posed, planes, step, grip, flat }) {
  const slot = new Map(kept.map((vertex, i) => [vertex, i]));
  const shares = Array.from(kept, () => new Map());
  for (const [bone, weights] of Object.entries(source.skinWeights)) {
    const index = BONES.indexOf(folded(bone));
    for (const [vertex, weight] of weights) {
      const row = shares[slot.get(vertex)];
      row?.set(index, (row.get(index) ?? 0) + weight);
    }
  }
  const INFLUENCES = 4;
  const bones = new Uint8Array(kept.length * INFLUENCES), weights = new Uint8Array(kept.length * INFLUENCES);
  shares.forEach((row, i) => {
    const top = [...row].sort((a, b) => b[1] - a[1]).slice(0, INFLUENCES), total = top.reduce((sum, [, weight]) => sum + weight, 0) || 1;
    if (!top.length) top.push([0, 1]);
    top.forEach(([bone, weight], k) => { bones[k * kept.length + i] = bone; weights[k * kept.length + i] = Math.round(weight / total * 255); });
  });

  const HEADS = {
    pelvis: 'spine05', lumbar: 'spine05', thorax: 'spine03', chest: 'spine02', neck: 'neck01', head: 'head', clavicle: 'clavicle.L', shoulder: 'shoulder01.L',
    upperArm: 'upperarm01.L', forearm: 'lowerarm01.L', forearmEnd: 'lowerarm02.L', hand: 'wrist.L', hip: 'upperleg01.L', thigh: 'upperleg01.L', shin: 'lowerleg01.L', foot: 'foot.L', toes: 'toe1-1.L',
  };
  const round = point => point.map(x => Math.round(x * 1e4) / 1e4);
  const joints = Object.fromEntries(Object.entries(HEADS).map(([name, bone]) => [name, round(at(bone))]));
  const knuckles = [2, 3, 4, 5].map(finger => round(at(`finger${finger}-1.L`)));

  // The hands differ from the resting one only below the wrist, so few vertices are stored.
  const hand = kept.map((vertex, i) => [vertex, i]).filter(([vertex]) => [0, 1, 2].some(k => Math.abs(grip[vertex * 3 + k] - posed[vertex * 3 + k]) > step || Math.abs(flat[vertex * 3 + k] - posed[vertex * 3 + k]) > step));
  const delta = target => planes([0, 1, 2].flatMap(k => hand.map(([vertex]) => Math.round((target[vertex * 3 + k] - posed[vertex * 3 + k]) / step))), 2);

  const sections = {}, chunks = [];
  let offset = 0;
  const add = (name, buffer) => { sections[name] = [offset, buffer.length]; chunks.push(buffer); offset += buffer.length; };
  add('bones', Buffer.from(bones));
  add('weights', Buffer.from(weights));
  add('hand', planes(hand.map(([, i]) => i), 2));
  add('grip', delta(grip));
  add('flat', delta(flat));
  const json = Buffer.from(JSON.stringify({ version: 1, vertices: kept.length, influences: INFLUENCES, step, hand: hand.length, names: BONES, joints, knuckles, sections }));
  const lead = Buffer.alloc(4);
  lead.writeUInt32LE(json.length);
  const packed = zlib.gzipSync(Buffer.concat([lead, json, ...chunks]), { level: 9 });
  fs.writeFileSync(output, packed);
  console.log(`rig: ${BONES.length} bones, ${hand.length} hand vertices, ${(packed.length / 1024).toFixed(0)} KB`);
  console.log(JSON.stringify({ joints, knuckles }));
}
