/** Loads the skeleton of the avatar. The file is built together with the body by scripts/avatar/build-body.mjs. */
import type { BodyCage } from '@/lib/avatar/bodyMesh';
import type { Vec } from './math';

export type Side = 'L' | 'R';
type Centre = 'pelvis' | 'lumbar' | 'thorax' | 'chest' | 'neck' | 'head';
export type Limb = 'clavicle' | 'shoulder' | 'upperArm' | 'forearm' | 'forearmEnd' | 'hand' | 'hip' | 'thigh' | 'shin' | 'foot' | 'toes';
export type Bone = Centre | `${Limb}.${Side}`;
export type HandShape = 'relaxed' | 'grip' | 'flat';

export interface Rig {
  names: Bone[];
  /** Where every bone turns while the figure stands at rest. The floor is at 0. */
  joints: Record<Bone, Vec>;
  /** First joint of the four fingers of the left hand, index finger first. */
  knuckles: Vec[];
  influences: number;
  /** Per cage vertex: `influences` bones and their shares. */
  bones: Uint8Array;
  weights: Float32Array;
  hands: Record<Exclude<HandShape, 'relaxed'>, { vertices: Uint16Array; delta: Float32Array }>;
}

interface RigHeader {
  version: number; vertices: number; influences: number; step: number; hand: number;
  names: Bone[]; joints: Record<string, Vec>; knuckles: Vec[]; sections: Record<string, [number, number]>;
}

/** `floor` is the level of the soles in the body's own coordinates. */
export function decodeRig(buffer: ArrayBuffer, cage: Pick<BodyCage, 'count' | 'half' | 'midline'>, floor: number): Rig {
  const headerLength = new DataView(buffer).getUint32(0, true);
  const header = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, headerLength))) as RigHeader;
  if (header.version !== 1 || header.vertices !== cage.half) throw new Error('The skeleton does not belong to this body');
  const section = (name: string) => new Uint8Array(buffer, 4 + headerLength + header.sections[name][0], header.sections[name][1]);
  const words = (name: string, count: number) => { const raw = section(name); return Uint16Array.from({ length: count }, (_, i) => raw[i] | (raw[count + i] << 8)); };

  const { names, influences, vertices: half, hand: handCount } = header;
  const other = names.map(name => names.indexOf(name.replace(/\.[LR]$/, side => (side === '.L' ? '.R' : '.L')) as Bone));
  const mirrored = (i: number) => (i < cage.midline ? i : half + i - cage.midline);

  const rawBones = section('bones'), rawWeights = section('weights');
  const bones = new Uint8Array(cage.count * influences), weights = new Float32Array(cage.count * influences);
  for (let i = 0; i < half; i++) {
    for (let k = 0; k < influences; k++) {
      const bone = rawBones[k * half + i], weight = rawWeights[k * half + i] / 255, m = mirrored(i) * influences + k;
      bones[m] = other[bone];
      weights[m] = weight;
      bones[i * influences + k] = bone;
      weights[i * influences + k] = weight;
    }
  }

  const ids = words('hand', handCount);
  const readHand = (name: string) => {
    const raw = Int16Array.from(words(name, handCount * 3)), vertices = new Uint16Array(handCount * 2), delta = new Float32Array(handCount * 6);
    ids.forEach((id, i) => {
      const at = [0, 1, 2].map(k => raw[k * handCount + i] * header.step);
      vertices[i] = id;
      vertices[handCount + i] = mirrored(id);
      delta.set(at, i * 3);
      delta.set([-at[0], at[1], at[2]], (handCount + i) * 3);
    });
    return { vertices, delta };
  };

  const lifted = ([x, y, z]: Vec): Vec => [x, y - floor, z];
  const joints = Object.fromEntries(names.map(name => {
    const at = lifted(header.joints[name.replace(/\.[LR]$/, '')]);
    return [name, name.endsWith('.R') ? [-at[0], at[1], at[2]] : at];
  })) as Record<Bone, Vec>;
  return { names, joints, knuckles: header.knuckles.map(lifted), influences, bones, weights, hands: { grip: readHand('grip'), flat: readHand('flat') } };
}
