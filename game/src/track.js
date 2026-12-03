// The circuit: control points become a closed Catmull-Rom spline sampled into a
// centreline, with a tangent, a normal and a curvature at every sample. Cars find
// their place on the track by the nearest sample; laps are unwrapped progress along
// that line, so going backwards un-counts a lap instead of breaking the counter.

import { TRACK_HALF_WIDTH } from './config.js';

/** Samples per spline segment: 20 control points give 400 samples, enough for smooth kerbs. */
const SAMPLES_PER_SEGMENT = 20;

/** Catmull-Rom point on the segment p1..p2, with neighbours p0 and p3. */
function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return [
    0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

/**
 * Build a track from a TRACKS entry. Returns the sampled centreline, its total length,
 * its bounding box, and the seeded trackside decorations (trees, tyre stacks, stands).
 */
export function buildTrack(def, random) {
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
  // Ten passes of a [1/4, 1/2, 1/4] smooth over the closed loop: it rounds the
  // kinks a control polygon can leave (a hairpin tighter than the road is wide is
  // undriveable) without moving the track's shape.
  for (let pass = 0; pass < 10; pass += 1) {
    const smoothed = [];
    for (let i = 0; i < count; i += 1) {
      const prev = samples[(i - 1 + count) % count];
      const cur = samples[i];
      const next = samples[(i + 1) % count];
      smoothed.push([
        0.25 * prev[0] + 0.5 * cur[0] + 0.25 * next[0],
        0.25 * prev[1] + 0.5 * cur[1] + 0.25 * next[1],
      ]);
    }
    for (let i = 0; i < count; i += 1) samples[i] = smoothed[i];
  }
  // Tangents from neighbours, normals, cumulative length and curvature.
  let length = 0;
  let minX = Infinity; let minY = Infinity; let maxX = -Infinity; let maxY = -Infinity;
  for (let i = 0; i < count; i += 1) {
    const p = samples[i];
    const q = samples[(i + 1) % count];
    const dx = q[0] - p[0];
    const dy = q[1] - p[1];
    const seg = Math.hypot(dx, dy);
    length += seg;
    minX = Math.min(minX, p[0]); maxX = Math.max(maxX, p[0]);
    minY = Math.min(minY, p[1]); maxY = Math.max(maxY, p[1]);
  }
  const track = {
    def, samples, count, length,
    bounds: { minX, minY, maxX, maxY, width: maxX - minX, height: maxY - minY },
    cum: new Float64Array(count + 1),
    tangent: new Float64Array(count * 2),
    normal: new Float64Array(count * 2),
    curvature: new Float64Array(count),
  };
  let acc = 0;
  for (let i = 0; i < count; i += 1) {
    const p = samples[i];
    const prev = samples[(i - 1 + count) % count];
    const next = samples[(i + 1) % count];
    let tx = next[0] - prev[0];
    let ty = next[1] - prev[1];
    const tl = Math.hypot(tx, ty) || 1;
    tx /= tl; ty /= tl;
    track.tangent[i * 2] = tx;
    track.tangent[i * 2 + 1] = ty;
    track.normal[i * 2] = -ty;
    track.normal[i * 2 + 1] = tx;
    // Curvature from the turn between the incoming and outgoing tangents.
    const ptx = p[0] - prev[0];
    const pty = p[1] - prev[1];
    const pl = Math.hypot(ptx, pty) || 1;
    const ntx = next[0] - p[0];
    const nty = next[1] - p[1];
    const nl = Math.hypot(ntx, nty) || 1;
    const cross = (ptx / pl) * (nty / nl) - (pty / pl) * (ntx / nl);
    track.curvature[i] = cross / ((pl + nl) / 2);
    track.cum[i] = acc;
    acc += Math.hypot(next[0] - p[0], next[1] - p[1]);
  }
  track.cum[count] = acc;
  track.decorations = scatterDecorations(track, random);
  return track;
}

/** Trees, tyre stacks and grandstands, kept clear of the road. */
function scatterDecorations(track, random) {
  const decorations = { trees: [], tires: [], stands: [] };
  const { minX, minY, maxX, maxY } = track.bounds;
  const pad = 120;
  for (let i = 0; i < 260; i += 1) {
    const x = minX - pad + random() * (maxX - minX + pad * 2);
    const y = minY - pad + random() * (maxY - minY + pad * 2);
    const near = nearestOnTrack(track, x, y);
    if (near.distance < TRACK_HALF_WIDTH + 55) continue;
    if (random() < 0.82) {
      decorations.trees.push({ x, y, r: 13 + random() * 12, shade: random() });
    } else {
      decorations.tires.push({ x, y, r: 8 + random() * 5 });
    }
  }
  // Two grandstands near the start straight, on the outside of the line.
  const start = track.samples[0];
  const nx = track.normal[0];
  const ny = track.normal[1];
  decorations.stands.push({
    x: start[0] + nx * (TRACK_HALF_WIDTH + 95), y: start[1] + ny * (TRACK_HALF_WIDTH + 95),
    angle: Math.atan2(ny, nx), w: 190, h: 52,
  });
  decorations.stands.push({
    x: start[0] - nx * (TRACK_HALF_WIDTH + 105), y: start[1] - ny * (TRACK_HALF_WIDTH + 105),
    angle: Math.atan2(ny, nx), w: 150, h: 44,
  });
  return decorations;
}

/**
 * Nearest centreline sample to (x, y). Returns the sample index, the distance to the
 * line, and the signed lateral offset (positive is the normal's side).
 */
export function nearestOnTrack(track, x, y) {
  let best = 0;
  let bestD2 = Infinity;
  for (let i = 0; i < track.count; i += 1) {
    const p = track.samples[i];
    const dx = p[0] - x;
    const dy = p[1] - y;
    const d2 = dx * dx + dy * dy;
    if (d2 < bestD2) { bestD2 = d2; best = i; }
  }
  const p = track.samples[best];
  const nx = track.normal[best * 2];
  const ny = track.normal[best * 2 + 1];
  const lateral = (x - p[0]) * nx + (y - p[1]) * ny;
  return { index: best, distance: Math.sqrt(bestD2), lateral };
}

/** Signed index delta from `from` to `to` on the closed line, wrapped to [-count/2, count/2]. */
export function wrappedDelta(track, from, to) {
  let d = to - from;
  const half = track.count / 2;
  if (d > half) d -= track.count;
  else if (d < -half) d += track.count;
  return d;
}

/** World point at sample `index` pushed `lateral` units along the normal. */
export function pointAt(track, index, lateral) {
  const i = Math.floor(((index % track.count) + track.count) % track.count);
  const p = track.samples[i];
  return [p[0] + track.normal[i * 2] * lateral, p[1] + track.normal[i * 2 + 1] * lateral];
}

/** Heading (radians) of the centreline at sample `index`. */
export function headingAt(track, index) {
  const i = Math.floor(((index % track.count) + track.count) % track.count);
  return Math.atan2(track.tangent[i * 2 + 1], track.tangent[i * 2]);
}
