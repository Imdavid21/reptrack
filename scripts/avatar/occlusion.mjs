/** Per-vertex ambient occlusion, traced against the mesh itself through a small BVH. 1 = fully open, 0 = enclosed. */
export function bakeOcclusion(positions, triangles, normals, { rays = 96, reach = 4 } = {}) {
  const count = triangles.length / 3;
  const centre = new Float32Array(count * 3), low = new Float32Array(count * 3), high = new Float32Array(count * 3);
  for (let t = 0; t < count; t++) {
    for (let k = 0; k < 3; k++) {
      const a = positions[triangles[t * 3] * 3 + k], b = positions[triangles[t * 3 + 1] * 3 + k], c = positions[triangles[t * 3 + 2] * 3 + k];
      low[t * 3 + k] = Math.min(a, b, c);
      high[t * 3 + k] = Math.max(a, b, c);
      centre[t * 3 + k] = (a + b + c) / 3;
    }
  }

  const order = Uint32Array.from({ length: count }, (_, i) => i);
  const nodes = [];
  const build = (start, end) => {
    const node = { low: [Infinity, Infinity, Infinity], high: [-Infinity, -Infinity, -Infinity], start, end, left: -1, right: -1 };
    for (let i = start; i < end; i++) {
      for (let k = 0; k < 3; k++) {
        node.low[k] = Math.min(node.low[k], low[order[i] * 3 + k]);
        node.high[k] = Math.max(node.high[k], high[order[i] * 3 + k]);
      }
    }
    const id = nodes.push(node) - 1;
    if (end - start > 6) {
      const axis = [0, 1, 2].sort((a, b) => (node.high[b] - node.low[b]) - (node.high[a] - node.low[a]))[0];
      order.set(order.slice(start, end).sort((a, b) => centre[a * 3 + axis] - centre[b * 3 + axis]), start);
      const middle = (start + end) >> 1;
      node.left = build(start, middle);
      node.right = build(middle, end);
    }
    return id;
  };
  build(0, count);

  const stack = new Int32Array(64);
  const nearestHit = (ox, oy, oz, dx, dy, dz) => {
    const ix = 1 / (dx || 1e-9), iy = 1 / (dy || 1e-9), iz = 1 / (dz || 1e-9);
    let nearest = reach, depth = 0, hit = false;
    stack[depth++] = 0;
    while (depth) {
      const node = nodes[stack[--depth]];
      const x0 = (node.low[0] - ox) * ix, x1 = (node.high[0] - ox) * ix;
      const y0 = (node.low[1] - oy) * iy, y1 = (node.high[1] - oy) * iy;
      const z0 = (node.low[2] - oz) * iz, z1 = (node.high[2] - oz) * iz;
      const enter = Math.max(0, Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1));
      if (enter > Math.min(nearest, Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1))) continue;
      if (node.left >= 0) { stack[depth++] = node.left; stack[depth++] = node.right; continue; }
      for (let i = node.start; i < node.end; i++) {
        const t = order[i] * 3, A = triangles[t] * 3, B = triangles[t + 1] * 3, C = triangles[t + 2] * 3;
        const ax = positions[A], ay = positions[A + 1], az = positions[A + 2];
        const e1x = positions[B] - ax, e1y = positions[B + 1] - ay, e1z = positions[B + 2] - az;
        const e2x = positions[C] - ax, e2y = positions[C + 1] - ay, e2z = positions[C + 2] - az;
        const px = dy * e2z - dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y - dy * e2x;
        const determinant = e1x * px + e1y * py + e1z * pz;
        if (Math.abs(determinant) < 1e-9) continue;
        const sx = ox - ax, sy = oy - ay, sz = oz - az;
        const u = (sx * px + sy * py + sz * pz) / determinant;
        if (u < 0 || u > 1) continue;
        const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x;
        const v = (dx * qx + dy * qy + dz * qz) / determinant;
        if (v < 0 || u + v > 1) continue;
        const distance = (e2x * qx + e2y * qy + e2z * qz) / determinant;
        if (distance > 0.02 && distance < nearest) { nearest = distance; hit = true; }
      }
    }
    return hit ? nearest : Infinity;
  };

  // Cosine-weighted spiral over the hemisphere, so the average needs no extra weighting.
  const directions = Array.from({ length: rays }, (_, i) => {
    const r = Math.sqrt((i + 0.5) / rays), theta = i * 2.399963;
    return [r * Math.cos(theta), r * Math.sin(theta), Math.sqrt(Math.max(0, 1 - r * r))];
  });
  const out = new Float32Array(positions.length / 3);
  for (let i = 0; i < out.length; i++) {
    const n = [normals[i * 3], normals[i * 3 + 1], normals[i * 3 + 2]];
    const helper = Math.abs(n[0]) > 0.9 ? [0, 1, 0] : [1, 0, 0];
    let x = [n[1] * helper[2] - n[2] * helper[1], n[2] * helper[0] - n[0] * helper[2], n[0] * helper[1] - n[1] * helper[0]];
    const length = Math.hypot(...x) || 1;
    x = x.map(value => value / length);
    const y = [n[1] * x[2] - n[2] * x[1], n[2] * x[0] - n[0] * x[2], n[0] * x[1] - n[1] * x[0]];
    const origin = [0, 1, 2].map(k => positions[i * 3 + k] + n[k] * 0.015);
    let open = 0;
    for (const d of directions) {
      const distance = nearestHit(
        origin[0], origin[1], origin[2],
        x[0] * d[0] + y[0] * d[1] + n[0] * d[2], x[1] * d[0] + y[1] * d[1] + n[1] * d[2], x[2] * d[0] + y[2] * d[1] + n[2] * d[2],
      );
      open += distance === Infinity ? 1 : 0.5 * distance / reach;
    }
    out[i] = open / rays;
  }
  return out;
}
