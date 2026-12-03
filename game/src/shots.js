// The screenshot scenes behind ?shot=start|race|drift|finish. Each one plays the real
// race forward from a fresh grid, steered by the same autopilot the rivals use, so the
// frame is what a real race looks like and the same seed always gives the same frame.

import { STEP } from './config.js';
import { autopilot, createDriver } from './ai.js';
import { hudState, loadTrack, startCountdown, stepRace } from './game.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

/** Drive the player with the autopilot for `seconds` of race time (plus countdown). */
function autoplay(state, seconds, driftHunter) {
  const player = state.cars[0];
  const driver = createDriver(0.99, -10, 0.9);
  let elapsed = 0;
  let guard = 0;
  let driftStreak = 0;
  const maxSteps = Math.ceil((seconds + 5) / STEP) + 600;
  while (guard < maxSteps) {
    guard += 1;
    if (state.phase === 'countdown') {
      stepRace(state, null);
      continue;
    }
    if (state.phase !== 'race') break;
    const input = autopilot(player, state.track, driver, state.raceTime);
    stepRace(state, input);
    elapsed += STEP;
    if (driftHunter) {
      // A drift only reads on camera once the slide has lasted: tyre marks, smoke
      // and a charged boost meter need about a second of sliding. The slide flag
      // can flicker as grip bites, so the streak decays instead of resetting.
      if (player.drifting) driftStreak += 1;
      else driftStreak = Math.max(0, driftStreak - 2);
      if (driftStreak > 40 && player.boost > 0.55) return true;
    } else if (elapsed >= seconds) {
      return true;
    }
    if (state.phase === 'finished') return true;
  }
  return false;
}

/**
 * Set `state` to the named scene and return the screen to draw and the best finish
 * to show. Any other name is the title screen.
 */
export function stageShot(name, state) {
  if (name === 'start') {
    loadTrack(state, 0, 0, 7);
    return { screen: SCREEN_TITLE, best: 0 };
  }
  if (name === 'race') {
    loadTrack(state, 0, 0, 7);
    startCountdown(state);
    autoplay(state, 26);
    return { screen: SCREEN_PLAY, best: 0, hud: hudState(state) };
  }
  if (name === 'drift') {
    loadTrack(state, 0, 2, 7); // Vandal, the drift car
    startCountdown(state);
    // Hunt a sustained drift: keep playing until the car has slid for a while with
    // boost charged, so tyre marks and smoke are in the frame. If the race ends
    // first, start over and take the first good slide instead of the finish line.
    if (!autoplay(state, 60, true)) {
      loadTrack(state, 0, 2, 7);
      startCountdown(state);
      autoplay(state, 60, true);
    }
    return { screen: SCREEN_PLAY, best: 0, hud: hudState(state) };
  }
  if (name === 'finish') {
    loadTrack(state, 0, 0, 7);
    startCountdown(state);
    autoplay(state, 600); // whole race, to the chequered flag
    // No HUD: the results screen draws its own panel over the circuit.
    return { screen: SCREEN_OVER, best: state.playerFinish ?? 0, hud: null };
  }
  loadTrack(state, 0, 0, 7);
  return { screen: SCREEN_TITLE, best: 0 };
}
