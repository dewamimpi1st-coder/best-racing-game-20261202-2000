// Track geometry check (Node, no DOM): length, self-intersection, bounds, curvature.
import { TRACKS } from './game/src/config.js';
import { buildTrack } from './game/src/track.js';
import { createRandom } from './game/src/random.js';

let fail = 0;
for (const def of TRACKS) {
  const track = buildTrack(def, createRandom(7));
  // Self-intersection: closest approach between samples far apart along the line.
  let minGap = Infinity;
  let minPair = null;
  const n = track.count;
  for (let i = 0; i < n; i += 6) {
    for (let j = i + 60; j < i + n - 60; j += 6) {
      const a = track.samples[i];
      const b = track.samples[j % n];
      const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
      if (d < minGap) { minGap = d; minPair = [i, j % n]; }
    }
  }
  const maxCurve = Math.max(...track.curvature.map(Math.abs));
  console.log(`${def.name}: samples=${n} length=${Math.round(track.length)} bounds=${Math.round(track.bounds.width)}x${Math.round(track.bounds.height)} minNonAdjacentGap=${Math.round(minGap)} (samples ${minPair}) maxCurvature=${maxCurve.toFixed(5)}`);
  if (minGap < 130) { console.log('  FAIL: track nearly touches itself (road is 96 wide + kerbs)'); fail += 1; }
  if (track.length < 4000 || track.length > 12000) { console.log('  FAIL: suspicious length'); fail += 1; }
}
console.log(fail === 0 ? 'TRACKS OK' : `TRACKS FAIL (${fail})`);
process.exit(fail === 0 ? 0 : 1);
