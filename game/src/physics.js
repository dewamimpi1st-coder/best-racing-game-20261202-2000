// One car and how it moves: arcade handling with a velocity that can slide away from
// the heading, so a drift is a real slide, not a button label. Off the road the car
// drags and throws dust; a boost burns the meter for extra speed.

import { BOOST_CHARGE_RATE, BOOST_SECONDS, STEP, TRACK_HALF_WIDTH } from './config.js';
import { headingAt, nearestOnTrack, pointAt, wrappedDelta } from './track.js';

const TAU = Math.PI * 2;

/** Wrap an angle to [-PI, PI]. */
function wrapAngle(a) {
  while (a > Math.PI) a -= TAU;
  while (a < -Math.PI) a += TAU;
  return a;
}

/** A car on the grid: `spec` is a CARS entry (player) or a RIVAL_LIVERIES entry. */
export function createCar(spec, track, gridSlot, isPlayer) {
  // Grid slots sit just behind the start line, two abreast, player at the back.
  const row = Math.floor(gridSlot / 2);
  const side = gridSlot % 2 === 0 ? -1 : 1;
  const behind = 26 + row * 44;
  const lateral = side * 22;
  const idx = Math.floor(((-behind / (track.length / track.count)) % track.count + track.count) % track.count);
  const pos = pointAt(track, idx, lateral);
  const heading = headingAt(track, idx);
  return {
    spec, isPlayer,
    x: pos[0], y: pos[1], angle: heading,
    vx: 0, vy: 0, speed: 0,
    steer: 0, throttle: 0, brake: false, drifting: false, boosting: false,
    boost: 0.5, offTrack: false, wrongWay: false,
    progress: -behind / (track.length / track.count), // unwrapped samples behind the line
    lap: 0, lapStartTime: 0, lastLapTime: null, bestLapTime: null,
    finished: false, finishTime: null,
    nearest: idx, lateral,
    skid: [], // recent slide positions, drawn as tyre marks
    dust: 0, // dust timer for the particle spawn in render
  };
}

/**
 * Step one car for `dt` seconds. `input` is {steer (-1..1), throttle (0..1), brake,
 * drift, boost}. Returns an event mask for sounds: EVENT_DRIFT, EVENT_BOOST, EVENT_OFFTRACK.
 */
export const EVENT_DRIFT = 1;
export const EVENT_BOOST = 2;
export const EVENT_OFFTRACK = 4;

export function stepCar(car, track, input, dt) {
  let events = 0;
  const spec = car.spec;
  const near = nearestOnTrack(track, car.x, car.y);
  car.nearest = near.index;
  car.lateral = near.lateral;
  car.offTrack = near.distance > TRACK_HALF_WIDTH + 4;

  // Unwrapped progress along the line: the lap counter's only input.
  const delta = wrappedDelta(track, car.nearestPrev ?? near.index, near.index);
  if (Math.abs(delta) < track.count / 4) car.progress += delta;
  car.nearestPrev = near.index;
  // Wrong way: progress is falling while the car is moving.
  car.wrongWay = car.progress < (car.progressPeak ?? car.progress) - track.count * 0.02 && car.speed > 40;
  car.progressPeak = Math.max(car.progressPeak ?? car.progress, car.progress);

  // Steering: less bite at very low speed, less at very high speed. A drift lets the
  // car rotate faster through a hairpin, at the price of scrubbed speed.
  const forward = [Math.cos(car.angle), Math.sin(car.angle)];
  const speedAlong = car.vx * forward[0] + car.vy * forward[1];
  const speedAbs = Math.hypot(car.vx, car.vy);
  const wantDriftEarly = input.drift && speedAbs > 120 && Math.abs(input.steer) > 0.15;
  const steerAuthority = Math.min(1, speedAbs / 90) * (1 - Math.min(0.45, speedAbs / 1400));
  const turnRate = 2.7 * steerAuthority * input.steer * (wantDriftEarly ? 1.35 : 1);
  car.angle = wrapAngle(car.angle + turnRate * dt * (speedAlong >= 0 ? 1 : -1));

  // Longitudinal: throttle, brake, reverse, drag.
  let accel = 0;
  if (input.throttle > 0) accel += spec.accel * input.throttle;
  if (input.brake) {
    accel += speedAlong > 10 ? -460 : -170; // brake, then reverse
  }
  // Drag grows with speed; grass drags much harder and caps speed. A drift scrubs
  // speed as it rotates the car.
  const drag = (car.offTrack ? 1.15 : 0.16) + (wantDriftEarly ? 0.3 : 0);
  let topSpeed = spec.topSpeed;
  if (car.offTrack) topSpeed = Math.min(topSpeed, 150);
  car.boosting = input.boost && car.boost > 0.02 && speedAlong > 60;
  if (car.boosting) {
    topSpeed += 120;
    accel += 260;
    car.boost = Math.max(0, car.boost - dt / BOOST_SECONDS);
    events |= EVENT_BOOST;
  }
  const newAlong = speedAlong + accel * dt;
  const capped = Math.max(-130, Math.min(topSpeed, newAlong));
  const alongAfterDrag = capped * Math.max(0, 1 - drag * dt);

  // Lateral: the velocity keeps a slide component that grip bleeds away. Drifting
  // cuts the grip, so the slide survives — and charges the boost meter.
  const lateralVec = [car.vx - forward[0] * speedAlong, car.vy - forward[1] * speedAlong];
  const wantDrift = wantDriftEarly;
  const grip = wantDrift ? spec.grip * 0.3 : spec.grip;
  const gripRate = grip * 7;
  const latDecay = Math.max(0, 1 - gripRate * dt);
  const newLateral = [lateralVec[0] * latDecay, lateralVec[1] * latDecay];
  car.drifting = wantDrift && Math.hypot(newLateral[0], newLateral[1]) > 25;
  if (car.drifting) {
    car.boost = Math.min(1, car.boost + BOOST_CHARGE_RATE * spec.driftGain * dt);
    events |= EVENT_DRIFT;
    car.skid.push({ x: car.x, y: car.y, life: 1 });
    if (car.skid.length > 90) car.skid.shift();
  }
  for (const mark of car.skid) mark.life -= dt * 0.25;
  while (car.skid.length > 0 && car.skid[0].life <= 0) car.skid.shift();
  if (car.offTrack && speedAbs > 60) {
    events |= EVENT_OFFTRACK;
    car.dust = 0.05;
  } else {
    car.dust = Math.max(0, car.dust - dt);
  }

  car.vx = forward[0] * alongAfterDrag + newLateral[0];
  car.vy = forward[1] * alongAfterDrag + newLateral[1];
  car.x += car.vx * dt;
  car.y += car.vy * dt;
  car.speed = Math.hypot(car.vx, car.vy);
  car.steer = input.steer;
  car.throttle = input.throttle;
  car.brake = input.brake;
  return events;
}

/** Push two overlapping cars apart, trading a little speed along the contact normal. */
export function collideCars(a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dist = Math.hypot(dx, dy);
  const min = (a.spec.width + b.spec.width) / 2 + 4;
  if (dist >= min || dist === 0) return;
  const nx = dx / dist;
  const ny = dy / dist;
  const overlap = (min - dist) / 2;
  a.x -= nx * overlap; a.y -= ny * overlap;
  b.x += nx * overlap; b.y += ny * overlap;
  const rel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
  if (rel < 0) {
    const push = -rel * 0.4;
    a.vx -= nx * push; a.vy -= ny * push;
    b.vx += nx * push; b.vy += ny * push;
  }
}

export { STEP };
