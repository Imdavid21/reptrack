/**
 * Stands the A-pose mesh in a relaxed stance: arms down, fingers softly closed, feet under the hips.
 * Joints stay fixed while morphs change, so posing is linear and morph deltas can be posed once, here.
 */
const IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];
const X = [1, 0, 0], Y = [0, 1, 0], Z = [0, 0, 1];
const subtract = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const normalise = a => { const length = Math.hypot(...a) || 1; return a.map(x => x / length); };

function multiply(a, b) {
  const out = new Array(12);
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 4; c++) out[r * 4 + c] = a[r * 4] * b[c] + a[r * 4 + 1] * b[4 + c] + a[r * 4 + 2] * b[8 + c] + (c === 3 ? a[r * 4 + 3] : 0);
  }
  return out;
}

function rotationAt(axis, degrees, pivot) {
  const [x, y, z] = normalise(axis), angle = degrees * Math.PI / 180, c = Math.cos(angle), s = Math.sin(angle), t = 1 - c;
  const m = [t * x * x + c, t * x * y - s * z, t * x * z + s * y, 0, t * x * y + s * z, t * y * y + c, t * y * z - s * x, 0, t * x * z - s * y, t * y * z + s * x, t * z * z + c, 0];
  for (let r = 0; r < 3; r++) m[r * 4 + 3] = pivot[r] - m[r * 4] * pivot[0] - m[r * 4 + 1] * pivot[1] - m[r * 4 + 2] * pivot[2];
  return m;
}

export const transformPoint = (m, p) => [0, 1, 2].map(r => m[r * 4] * p[0] + m[r * 4 + 1] * p[1] + m[r * 4 + 2] * p[2] + m[r * 4 + 3]);

/** Degrees each finger segment closes, and how far the thumb folds: resting, around a bar, and flat on the floor. */
export const HANDS = {
  relaxed: { curl: [0, 12, 20, 12], step: 2, thumb: 8, together: 0.65 },
  grip: { curl: [0, 72, 88, 48], step: 1, thumb: 34, together: 0.65 },
  flat: { curl: [0, -14, 2, 2], step: 0, thumb: -4, together: 0.2 },
};

export function createPose(source, positions, hand = HANDS.relaxed) {
  const { bones, skinWeights, groupVertices, vertexCount } = source;
  const average = ids => [0, 1, 2].map(k => ids.reduce((sum, i) => sum + positions[i * 3 + k], 0) / ids.length);
  const joint = (bone, end = 'head') => {
    const spec = bones[bone][end];
    if (spec.strategy === 'CUBE') return average(groupVertices(spec.cube_name));
    if (spec.strategy === 'VERTEX') return average([spec.vertex_index]);
    return average(spec.vertex_indices);
  };

  const rotations = {};
  for (const [side, k] of [['L', 1], ['R', -1]]) {
    const turn = (bone, ...steps) => { rotations[`${bone}.${side}`] = steps; };
    const forearm = normalise(subtract(joint(`wrist.${side}`), joint(`lowerarm01.${side}`)));
    turn('clavicle', [Z, -3 * k]);
    turn('upperarm01', [Z, -26 * k], [X, 3], [Y, 12 * k]);
    turn('lowerarm01', [X, 26]);
    turn('lowerarm02', [forearm, 16 * k]);
    turn('wrist', [forearm, 12 * k]);
    turn('upperleg01', [Z, -3.6 * k]);
    turn('foot', [Z, 3.6 * k]);

    const wrist = joint(`wrist.${side}`);
    const palm = normalise(cross(subtract(joint(`finger2-1.${side}`), wrist), subtract(joint(`finger5-1.${side}`), wrist)));
    const middle = normalise(subtract(joint(`finger3-1.${side}`, 'tail'), joint(`finger3-1.${side}`)));
    // The thumb rests along the hand instead of standing away from it.
    const thumb = normalise(subtract(joint(`finger1-2.${side}`), joint(`finger1-1.${side}`)));
    const index = normalise(subtract(joint(`finger2-1.${side}`, 'tail'), joint(`finger2-1.${side}`)));
    const gap = Math.acos(thumb[0] * index[0] + thumb[1] * index[1] + thumb[2] * index[2]) * 180 / Math.PI;
    turn('finger1-1', [cross(thumb, index), gap * 0.34]);
    turn('finger1-2', [cross(thumb, index), 8], ...(hand === HANDS.grip ? [[palm.map(x => x * k), -22], [cross(palm, thumb).map(x => x * k), hand.thumb]] : []));
    for (let finger = 2; finger <= 5; finger++) {
      for (let segment = 1; segment <= 3; segment++) {
        const bone = `finger${finger}-${segment}.${side}`;
        const along = normalise(subtract(joint(bone, 'tail'), joint(bone)));
        const curl = [cross(palm, along).map(x => x * k), hand.curl[segment] + (finger - 2) * hand.step];
        if (segment > 1) { turn(`finger${finger}-${segment}`, curl); continue; }
        // Close the gaps between fingers by turning each towards the middle one.
        const spread = Math.acos(Math.min(1, along[0] * middle[0] + along[1] * middle[1] + along[2] * middle[2])) * 180 / Math.PI;
        turn(`finger${finger}-1`, curl, [cross(along, middle), spread * hand.together]);
      }
    }
  }

  const cache = {};
  const world = bone => {
    if (!bone) return IDENTITY;
    if (cache[bone]) return cache[bone];
    let matrix = world(bones[bone].parent);
    const pivot = joint(bone);
    for (const [axis, degrees] of rotations[bone] ?? []) matrix = multiply(matrix, rotationAt(axis, degrees, pivot));
    return (cache[bone] = matrix);
  };

  const skin = new Float64Array(vertexCount * 12), total = new Float64Array(vertexCount);
  const share = { arm: new Float32Array(vertexCount), leg: new Float32Array(vertexCount), head: new Float32Array(vertexCount) };
  for (const [bone, weights] of Object.entries(skinWeights)) {
    const matrix = world(bone);
    const part = /upperarm|lowerarm|wrist|finger|metacarpal/.test(bone) ? 'arm'
      : /upperleg|lowerleg|foot|toe/.test(bone) ? 'leg'
        : /^head|jaw|eye|oculi|oris|levator|tongue|special|temporalis|risorius|orbicularis/.test(bone) ? 'head' : null;
    for (const [i, weight] of weights) {
      total[i] += weight;
      if (part) share[part][i] += weight;
      for (let k = 0; k < 12; k++) skin[i * 12 + k] += weight * matrix[k];
    }
  }
  for (let i = 0; i < vertexCount; i++) {
    if (!total[i]) { skin.set(IDENTITY, i * 12); continue; }
    for (let k = 0; k < 12; k++) skin[i * 12 + k] /= total[i];
    for (const part of Object.values(share)) part[i] /= total[i];
  }

  const apply = (values, translate) => {
    const out = new Float64Array(values.length);
    for (let i = 0; i * 3 < values.length; i++) {
      for (let r = 0; r < 3; r++) {
        const m = i * 12 + r * 4;
        out[i * 3 + r] = skin[m] * values[i * 3] + skin[m + 1] * values[i * 3 + 1] + skin[m + 2] * values[i * 3 + 2] + translate * skin[m + 3];
      }
    }
    return out;
  };
  return { joint, world, share, points: values => apply(values, 1), vectors: values => apply(values, 0) };
}
