// Track geometry: a closed Catmull-Rom loop sampled into a dense polyline.
// Cars measure progress as distance along the loop; the loop also draws itself,
// places the kerbs on its sharp corners, and seeds its decorations.

import { makeRng, rngInt, clamp } from './rng.js';

/** Samples per spline segment; 12 segments x 60 = 720 samples a loop. */
const SAMPLES_PER_SEGMENT = 60;
/** How far ahead the racing line looks when it plans a corner. */
const LOOKAHEAD_SAMPLES = 26;

/** One Catmull-Rom point on a closed loop. p1..p2 is the segment, p0/p3 its neighbours. */
function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return [
    0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

/** Build the sampled loop for a track definition. */
export function buildTrack(def) {
  const pts = def.points;
  const n = pts.length;
  const samples = [];
  for (let i = 0; i < n; i += 1) {
    const p0 = pts[(i - 1 + n) % n];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % n];
    const p3 = pts[(i + 2) % n];
    for (let k = 0; k < SAMPLES_PER_SEGMENT; k += 1) {
      samples.push(catmullRom(p0, p1, p2, p3, k / SAMPLES_PER_SEGMENT));
    }
  }
  const count = samples.length;
  const dist = new Float64Array(count + 1);
  for (let i = 0; i < count; i += 1) {
    const a = samples[i];
    const b = samples[(i + 1) % count];
    dist[i + 1] = dist[i] + Math.hypot(b[0] - a[0], b[1] - a[1]);
  }
  const length = dist[count];
  // Tangent, normal and curvature at every sample. Curvature is the turn of
  // the road over four samples, in radians per unit of road.
  const tx = new Float64Array(count);
  const ty = new Float64Array(count);
  const nx = new Float64Array(count);
  const ny = new Float64Array(count);
  const curve = new Float64Array(count);
  for (let i = 0; i < count; i += 1) {
    const a = samples[(i - 1 + count) % count];
    const b = samples[(i + 1) % count];
    let dx = b[0] - a[0];
    let dy = b[1] - a[1];
    const len = Math.hypot(dx, dy) || 1;
    dx /= len;
    dy /= len;
    tx[i] = dx;
    ty[i] = dy;
    nx[i] = -dy;
    ny[i] = dx;
    const ax = samples[i][0] - samples[(i - 2 + count) % count][0];
    const ay = samples[i][1] - samples[(i - 2 + count) % count][1];
    const bx = samples[(i + 2) % count][0] - samples[i][0];
    const by = samples[(i + 2) % count][1] - samples[i][1];
    const turn = Math.atan2(ax * by - ay * bx, ax * bx + ay * by);
    const arc = dist[Math.min(i + 2, count)] - dist[Math.max(i - 2, 0)] || 1;
    curve[i] = Math.abs(turn) / arc;
  }
  // Racing line: the centreline pulled toward the inside of each corner, so the
  // AI brakes late, cuts in, and unwinds to the outside on exit like a driver.
  const raceLine = new Float64Array(count);
  for (let i = 0; i < count; i += 1) {
    let offset = 0;
    let weight = 0;
    for (let k = 0; k < LOOKAHEAD_SAMPLES; k += 1) {
      const j = (i + k) % count;
      const turn = curve[j];
      const ahead = samples[(j + 2) % count];
      const behind = samples[(j - 2 + count) % count];
      const heading = Math.atan2(ahead[1] - behind[1], ahead[0] - behind[0]);
      const next = Math.atan2(samples[(j + 4) % count][1] - samples[j][1], samples[(j + 4) % count][0] - samples[j][0]);
      let bend = next - heading;
      while (bend > Math.PI) bend -= Math.PI * 2;
      while (bend < -Math.PI) bend += Math.PI * 2;
      const w = 1 - k / LOOKAHEAD_SAMPLES;
      offset += bend * turn * 9000 * w;
      weight += w;
    }
    raceLine[i] = clamp(offset / Math.max(weight, 1), -14, 14);
  }
  const bounds = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  for (const [x, y] of samples) {
    bounds.minX = Math.min(bounds.minX, x);
    bounds.minY = Math.min(bounds.minY, y);
    bounds.maxX = Math.max(bounds.maxX, x);
    bounds.maxY = Math.max(bounds.maxY, y);
  }
  return {
    def, samples, count, dist, length, tx, ty, nx, ny, curve, raceLine, bounds,
    decorations: placeDecorations(def, samples, dist, length),
  };
}

/** Scatter trees, tyre stacks and stands around the loop, never on the road. */
function placeDecorations(def, samples, dist, length) {
  const rng = makeRng(def.seed);
  const items = [];
  const kinds = def.decor === 'canyon' ? ['rock', 'cactus'] : def.decor === 'salt' ? ['pole', 'rock'] : ['tree', 'tree', 'tyres'];
  for (let i = 0; i < 90; i += 1) {
    const s = rng() * length;
    const index = sampleIndexAt(dist, s);
    const side = rng() < 0.5 ? -1 : 1;
    const off = 95 + rng() * 260;
    const dx = samples[(index + 1) % samples.length][0] - samples[index][0];
    const dy = samples[(index + 1) % samples.length][1] - samples[index][1];
    const len = Math.hypot(dx, dy) || 1;
    const px = samples[index][0] + (-dy / len) * side * off;
    const py = samples[index][1] + (dx / len) * side * off;
    items.push({ kind: kinds[rngInt(rng, 0, kinds.length - 1)], x: px, y: py, size: 10 + rng() * 16, rot: rng() * Math.PI * 2 });
  }
  // Grandstands and tyre walls hug the start straight.
  items.push({ kind: 'stand', x: samples[0][0] - 130, y: samples[0][1] - 150, size: 120, rot: 0.4 });
  items.push({ kind: 'stand', x: samples[0][0] + 140, y: samples[0][1] + 150, size: 100, rot: 0.4 });
  for (let k = 0; k < 6; k += 1) {
    const s = 60 + k * 26;
    const index = sampleIndexAt(dist, s);
    items.push({ kind: 'tyres', x: samples[index][0] - 78, y: samples[index][1] - 40, size: 14, rot: 0 });
    items.push({ kind: 'tyres', x: samples[index][0] + 78, y: samples[index][1] + 40, size: 14, rot: 0 });
  }
  return items;
}

/** Sample index for a distance along the loop (binary search, then wrap). */
export function sampleIndexAt(dist, s) {
  const count = dist.length - 1;
  let lo = 0;
  let hi = count;
  let target = ((s % dist[count]) + dist[count]) % dist[count];
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (dist[mid] <= target) lo = mid + 1;
    else hi = mid;
  }
  return Math.max(0, lo - 1) % count;
}

/** Point on the loop at distance s, with tangent and normal. */
export function sampleAt(track, s) {
  const index = sampleIndexAt(track.dist, s);
  const p = track.samples[index];
  return { x: p[0], y: p[1], tx: track.tx[index], ty: track.ty[index], nx: track.nx[index], ny: track.ny[index], index, curve: track.curve[index], raceOffset: track.raceLine[index] };
}

/** Sharpest curvature ahead of distance s, over the next `ahead` units. */
export function maxCurveAhead(track, s, ahead) {
  const step = track.length / track.count;
  let max = 0;
  const steps = Math.ceil(ahead / step);
  let index = sampleIndexAt(track.dist, s);
  for (let k = 0; k < steps; k += 1) {
    index = (index + 1) % track.count;
    if (track.curve[index] > max) max = track.curve[index];
  }
  return max;
}
