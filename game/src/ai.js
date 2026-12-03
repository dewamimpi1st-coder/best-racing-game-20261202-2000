// The autopilot: one driver brain for the three rivals and for the screenshot scenes.
// It looks ahead along the centreline, aims at a point on it, brakes for corners it
// cannot take at speed, drifts the sharp ones, and spends a full boost on straights.
// Each driver gets a skill (how far it looks, how fast it dares) and a racing line
// offset, so the field spreads out instead of queueing.

import { headingAt, pointAt } from './track.js';

const TAU = Math.PI * 2;

function wrapAngle(a) {
  while (a > Math.PI) a -= TAU;
  while (a < -Math.PI) a += TAU;
  return a;
}

/** A driver profile: look-ahead, pace, line offset and how much it dares to drift. */
export function createDriver(skill, lineOffset, driftHappy) {
  return {
    skill, // 0.85..1.0: fraction of the car's top speed it targets
    lineOffset, // lateral offset from the centreline, in world units
    driftHappy, // 0..1: how readily it drifts a sharp corner
    // per-driver wobble, seeded at creation so rivals do not drive identically
    wobble: (Math.sin(skill * 91.7 + lineOffset * 3.1) + 1) / 2,
  };
}

/**
 * Drive `car` on `track`. Returns {steer, throttle, brake, drift, boost}. `now` is the
 * race clock in seconds; the wobble term keeps a driver's line from being robotic.
 */
export function autopilot(car, track, driver, now) {
  const spec = car.spec;
  const count = track.count;
  const speed = Math.hypot(car.vx, car.vy);
  const speedAlong = car.vx * Math.cos(car.angle) + car.vy * Math.sin(car.angle);

  // Look ahead by distance, not by samples: far enough to plan a corner, close
  // enough that the chord to the target stays over the road instead of cutting the
  // infield. Off the road, aim at the centreline just ahead to recover.
  const spacing = track.length / track.count;
  const lookDist = car.offTrack ? 70 : 50 + speed * 0.25;
  const lookSamples = Math.max(6, Math.round(lookDist / spacing));

  // How sharp is the road ahead? The worst bend in the look-ahead window sets the
  // corner speed (a bend's safe speed is sqrt(lateral grip / curvature)); an average
  // would let a hairpin hide behind a straight.
  let maxCurve = 0.0002;
  let maxCurveAt = lookSamples;
  let signedCurve = 0;
  let signedWeight = 0;
  for (let k = 4; k <= lookSamples; k += 2) {
    const idx = ((car.nearest + k) % count + count) % count;
    const c = track.curvature[idx];
    const ac = Math.abs(c);
    if (ac > maxCurve) { maxCurve = ac; maxCurveAt = k; }
    const w = 1 / (1 + k * 0.05);
    signedCurve += c * w;
    signedWeight += w;
  }
  signedCurve /= Math.max(signedWeight, 0.001);
  const cornerSpeed = Math.sqrt(380 / maxCurve);
  const targetSpeed = Math.min(spec.topSpeed, cornerSpeed) * driver.skill;
  const straightAhead = maxCurve < 0.0012;

  // Racing line: the car slides outward through a bend (its velocity lags its
  // heading), so aim inside the corner by the slide it will have covered by the
  // time it gets to the target — otherwise every sweeper runs wide.
  const inside = Math.max(-34, Math.min(34, speed * signedCurve * lookDist / 6));
  const targetIdx = car.nearest + lookSamples;
  const wobble = Math.sin(now * 0.7 + driver.wobble * 9) * 6;
  const target = pointAt(track, targetIdx, driver.lineOffset + inside + wobble);
  const dx = target[0] - car.x;
  const dy = target[1] - car.y;
  const wantAngle = Math.atan2(dy, dx);
  let steer = wrapAngle(wantAngle - car.angle) / 0.6;
  steer = Math.max(-1, Math.min(1, steer));

  let throttle = 1;
  let brake = false;
  if (speedAlong > targetSpeed + 12) {
    throttle = 0;
    // Brake hard when the bend is close, ease off when it is far.
    brake = speedAlong > targetSpeed + 40 || maxCurveAt < lookSamples * 0.6;
  }
  // Wrong way or spun out: brake to a stop, then the steering sorts it out.
  if (car.wrongWay && speedAlong < 30) {
    throttle = 0;
    brake = true;
  }

  // Drift the sharp corners when the driver likes it, to rotate faster and charge boost.
  const drift = driver.driftHappy > 0.3 && maxCurve > 0.006 && speed > 140 && Math.abs(steer) > 0.4;
  // Spend a nearly-full boost on a straight, or out of a slow corner.
  const boost = car.boost > 0.85 && (straightAhead || (maxCurve < 0.003 && speed > 100));

  return { steer, throttle, brake, drift, boost };
}

/** Player input mapped to the same shape the autopilot returns, from held keys. */
export function playerInput(keys) {
  const steer = (keys.left ? -1 : 0) + (keys.right ? 1 : 0);
  return {
    steer,
    throttle: keys.up ? 1 : 0,
    brake: keys.down,
    drift: keys.drift,
    boost: keys.boost,
  };
}

/** Heading of the centreline some samples ahead of the car (for the speed trap). */
export function roadAheadAngle(car, track, samples) {
  return headingAt(track, car.nearest + samples);
}
