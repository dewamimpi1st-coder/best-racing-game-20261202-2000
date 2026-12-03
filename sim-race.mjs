// Headless race simulation (Node, no DOM): the player is driven by the autopilot,
// so this checks physics, lap counting, AI and finishing end to end.
import { STEP } from './game/src/config.js';
import { createRandom } from './game/src/random.js';
import { createGame, formatTime, hudState, loadTrack, startCountdown, stepRace } from './game/src/game.js';
import { autopilot, createDriver } from './game/src/ai.js';

const trackArg = Number(process.argv[2] ?? 0);
const carArg = Number(process.argv[3] ?? 0);
const game = createGame(createRandom(7));
loadTrack(game, trackArg, carArg, 7);
startCountdown(game);
const driver = createDriver(0.99, -10, 0.9);
let steps = 0;
let offTrackSteps = 0;
let maxSpeed = 0;
let driftSteps = 0;
let boostSteps = 0;
const maxSteps = 60 * 240; // 4 minutes of race time
while (game.phase !== 'finished' && steps < maxSteps) {
  if (game.phase === 'countdown') {
    stepRace(game, null);
  } else {
    const input = autopilot(game.cars[0], game.track, driver, game.raceTime);
    stepRace(game, input);
  }
  steps += 1;
  const p = game.cars[0];
  if (p.offTrack) offTrackSteps += 1;
  if (p.drifting) driftSteps += 1;
  if (p.boosting) boostSteps += 1;
  maxSpeed = Math.max(maxSpeed, p.speed);
}
const hud = hudState(game);
console.log(`track=${game.track.def.name} car=${game.cars[0].spec.name}`);
console.log(`phase=${game.phase} steps=${steps} raceTime=${formatTime(game.raceTime)}`);
console.log(`laps=${game.playerLapTimes.map(formatTime).join(', ')} best=${formatTime(game.playerBestLap)}`);
console.log(`position=${hud.position}/${hud.racers} maxSpeed=${Math.round(maxSpeed * 0.55)}km/h offTrack=${(100 * offTrackSteps / steps).toFixed(1)}% drift=${(100 * driftSteps / steps).toFixed(1)}% boost=${(100 * boostSteps / steps).toFixed(1)}%`);
console.log(`rivals: ${game.cars.slice(1).map((c) => `${c.spec.number}:${c.finished ? formatTime(c.finishTime) : `lap ${Math.floor(c.progress / game.track.count) + 1} prog ${Math.round(c.progress)}`}`).join(' | ')}`);
const ok = game.phase === 'finished' && game.playerLapTimes.length === 3;
console.log(ok ? 'RACE SIM OK' : 'RACE SIM FAIL');
process.exit(ok ? 0 : 1);
