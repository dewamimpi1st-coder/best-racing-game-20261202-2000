// The race itself: title, countdown, racing, finished. It owns the cars, the clock,
// the lap counter and the positions, and steps the physics in fixed 1/60 s slices.
// The renderer only reads this state; it never changes it.

import { CARS, COUNTDOWN_SECONDS, RACE_LAPS, RIVAL_COUNT, RIVAL_LIVERIES, STEP, TRACKS } from './config.js';
import { createRandom } from './random.js';
import { buildTrack } from './track.js';
import { collideCars, createCar, EVENT_BOOST, EVENT_DRIFT, EVENT_OFFTRACK, stepCar } from './physics.js';
import { autopilot, createDriver } from './ai.js';

export const EVENT_LAP = 1;
export const EVENT_FINISH = 2;
export const EVENT_COUNT = 4;
export const EVENT_BUMP = 8;
export const EVENT_BOOST_START = 16;

/** A fresh race state: the title screen's defaults (first track, first car). */
export function createGame(random) {
  const state = {
    random,
    trackIndex: 0,
    carIndex: 0,
    track: null,
    cars: [],
    drivers: [],
    phase: 'title', // title | countdown | race | finished
    countdown: 0,
    countTick: 4,
    raceTime: 0,
    message: '',
    messageTime: 0,
    positions: [],
    playerLap: 1,
    playerLapStart: 0,
    playerLapTimes: [],
    playerBestLap: null,
    playerFinish: null,
    playerPosition: null,
    wrongWayShown: false,
    seed: 0,
  };
  loadTrack(state, 0, 0);
  return state;
}

/** (Re)build the track and put the cars on the grid. `seed` fixes the decorations. */
export function loadTrack(state, trackIndex, carIndex, seed = 7) {
  state.trackIndex = trackIndex;
  state.carIndex = carIndex;
  state.seed = seed;
  const def = TRACKS[trackIndex];
  const random = createRandom(seed * 1000 + trackIndex * 77 + 13);
  state.track = buildTrack(def, random);
  state.cars = [];
  state.drivers = [];
  const playerSpec = CARS[carIndex];
  state.cars.push(createCar(playerSpec, state.track, 3, true));
  for (let i = 0; i < RIVAL_COUNT; i += 1) {
    const livery = RIVAL_LIVERIES[i];
    // Rivals drive real cars (handling from the roster) in their own liveries.
    const base = CARS[(i + 1) % CARS.length];
    const rivalSpec = {
      ...base,
      body: livery.body, dark: livery.dark, roof: livery.roof,
      number: livery.number, length: livery.length, width: livery.width,
    };
    const rival = createCar(rivalSpec, state.track, i, false);
    state.cars.push(rival);
    // Rivals range from keen to cautious; the backmarker drifts the most.
    state.drivers.push(createDriver(
      [0.97, 0.93, 0.89][i],
      [-24, 0, 24][i],
      [0.55, 0.4, 0.75][i],
    ));
  }
  state.phase = 'title';
  state.countdown = 0;
  state.countTick = 4;
  state.raceTime = 0;
  state.positions = state.cars.map((c, i) => ({ car: c, rank: i + 1 }));
  state.playerLap = 1;
  state.playerLapStart = 0;
  state.playerLapTimes = [];
  state.playerBestLap = null;
  state.playerFinish = null;
  state.playerPosition = null;
  state.message = '';
  state.messageTime = 0;
  state.wrongWayShown = false;
}

export function startCountdown(state) {
  // Fresh grid: the cars go back to their start slots, whatever the last race did.
  const playerSpec = CARS[state.carIndex];
  state.cars = [createCar(playerSpec, state.track, 3, true)];
  for (let i = 0; i < RIVAL_COUNT; i += 1) {
    const livery = RIVAL_LIVERIES[i];
    const base = CARS[(i + 1) % CARS.length];
    const rivalSpec = {
      ...base,
      body: livery.body, dark: livery.dark, roof: livery.roof,
      number: livery.number, length: livery.length, width: livery.width,
    };
    state.cars.push(createCar(rivalSpec, state.track, i, false));
  }
  state.phase = 'countdown';
  state.countdown = COUNTDOWN_SECONDS;
  state.countTick = 4;
  state.raceTime = 0;
  state.playerLap = 1;
  state.playerLapStart = 0;
  state.playerLapTimes = [];
  state.playerBestLap = null;
  state.playerFinish = null;
  state.playerPosition = null;
  state.message = '';
  state.messageTime = 0;
  state.wrongWayShown = false;
  state.positions = state.cars.map((c, i) => ({ car: c, rank: i + 1 }));
}

/** Rank every car by unwrapped progress; finished cars keep their finish order. */
function rankCars(state) {
  const sorted = [...state.cars].sort((a, b) => {
    if (a.finished && b.finished) return (a.finishTime ?? 0) - (b.finishTime ?? 0);
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.progress - a.progress;
  });
  state.positions = sorted.map((car, i) => ({ car, rank: i + 1 }));
  return sorted;
}

function playerRank(state) {
  const sorted = rankCars(state);
  return sorted.indexOf(state.cars[0]) + 1;
}

/**
 * Step the race `STEP` seconds. `player` is the player's input shape (or null while
 * the countdown holds the cars). Returns an event mask for sounds and banners.
 */
export function stepRace(state, player) {
  let events = 0;
  if (state.phase === 'countdown') {
    state.countdown -= STEP;
    const tick = Math.ceil(state.countdown);
    if (tick < state.countTick) {
      state.countTick = tick;
      events |= EVENT_COUNT;
    }
    if (state.countdown <= 0) {
      state.phase = 'race';
      state.raceTime = 0;
      for (const car of state.cars) car.lapStartTime = 0;
      events |= EVENT_COUNT;
    }
    return events;
  }
  if (state.phase !== 'race') return events;

  state.raceTime += STEP;
  const now = state.raceTime;
  const cars = state.cars;

  // Rivals drive themselves; the player drives with their input.
  for (let i = 1; i < cars.length; i += 1) {
    const car = cars[i];
    if (car.finished) continue;
    const input = autopilot(car, state.track, state.drivers[i - 1], now);
    stepCar(car, state.track, input, STEP);
  }
  const playerCar = cars[0];
  if (!playerCar.finished && player) {
    const beforeBoost = playerCar.boosting;
    const ev = stepCar(playerCar, state.track, player, STEP);
    if ((ev & EVENT_DRIFT) !== 0) events |= EVENT_DRIFT;
    if ((ev & EVENT_BOOST) !== 0) events |= EVENT_BOOST;
    if ((ev & EVENT_OFFTRACK) !== 0) events |= EVENT_OFFTRACK;
    if (playerCar.boosting && !beforeBoost) events |= EVENT_BOOST_START;
  }

  // Car-to-car contact.
  for (let i = 0; i < cars.length; i += 1) {
    for (let j = i + 1; j < cars.length; j += 1) {
      const a = cars[i];
      const b = cars[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      if (dx * dx + dy * dy < 1300) {
        collideCars(a, b);
        if (a.isPlayer || b.isPlayer) events |= EVENT_BUMP;
      }
    }
  }

  // Laps: unwrapped progress past each full loop of the centreline.
  const lapLen = state.track.count;
  for (const car of cars) {
    if (car.finished) continue;
    const lapsDone = Math.floor(car.progress / lapLen);
    if (lapsDone >= RACE_LAPS) {
      car.finished = true;
      car.finishTime = now;
      if (car.isPlayer) {
        const lapTime = now - car.lapStartTime;
        state.playerLapTimes.push(lapTime);
        if (state.playerBestLap === null || lapTime < state.playerBestLap) state.playerBestLap = lapTime;
        state.playerFinish = now;
        state.playerPosition = playerRank(state);
        state.phase = 'finished';
        events |= EVENT_FINISH;
      }
      continue;
    }
    if (car.isPlayer) {
      const lap = Math.min(RACE_LAPS, lapsDone + 1);
      if (lap > state.playerLap) {
        const lapTime = now - car.lapStartTime;
        state.playerLapTimes.push(lapTime);
        if (state.playerBestLap === null || lapTime < state.playerBestLap) state.playerBestLap = lapTime;
        car.lastLapTime = lapTime;
        car.bestLapTime = state.playerBestLap;
        car.lapStartTime = now;
        state.playerLap = lap;
        state.playerLapStart = now;
        state.message = lap === RACE_LAPS ? 'FINAL LAP' : `LAP ${lap}`;
        state.messageTime = 2.2;
        events |= EVENT_LAP;
      }
    }
  }

  if (state.messageTime > 0) state.messageTime -= STEP;
  if (playerCar.wrongWay && !state.wrongWayShown) state.wrongWayShown = true;
  return events;
}

/** One-liner for the HUD: the player's current lap, position and times. */
export function hudState(state) {
  const player = state.cars[0];
  return {
    lap: state.playerLap,
    laps: RACE_LAPS,
    position: playerRank(state),
    racers: state.cars.length,
    time: state.raceTime,
    speedKmh: Math.round(Math.abs(player.speed) * 0.55),
    boost: player.boost,
    drifting: player.drifting,
    boosting: player.boosting,
    offTrack: player.offTrack,
    wrongWay: player.wrongWay,
    lastLap: player.lastLapTime,
    bestLap: state.playerBestLap,
  };
}

/** Format seconds as M:SS.mmm. */
export function formatTime(seconds) {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds)) return '--:--.---';
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return `${m}:${s.toFixed(3).padStart(6, '0')}`;
}

/** Ordinal: 1 -> 1st, 2 -> 2nd, 3 -> 3rd, 4 -> 4th. */
export function ordinal(n) {
  if (n === 1) return '1st';
  if (n === 2) return '2nd';
  if (n === 3) return '3rd';
  return `${n}th`;
}
