// Boot and the one loop: input is read every frame, the race advances in fixed
// 1/60 s steps, and the renderer paints what is there. The game moves between four
// screens: title, play, paused and race over. The countdown holds the cars on the
// grid until GO.
//
// ?seed=N fixes the decorations. ?shot=start|race|drift|finish (with &seed=N) stages
// that scene instead of running the loop, paints it twice and sets
// window.__shotReady for a screenshot.
import { BEST_KEY, CARS, COUNTDOWN_SECONDS, STEP, TRACKS } from './config.js';
import { createRandom } from './random.js';
import { createAudio } from './audio.js';
import { createGame, EVENT_BOOST_START, EVENT_BUMP, EVENT_COUNT, EVENT_FINISH, EVENT_LAP, formatTime, hudState, loadTrack, startCountdown, stepRace } from './game.js';
import {
  ACTION_CHANGE, ACTION_CONFIRM, ACTION_LEFT, ACTION_MUTE, ACTION_PAUSE, ACTION_RESTART, ACTION_RIGHT,
  createInput,
} from './input.js';
import { playerInput } from './ai.js';
import { createRenderer, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const game = createGame(createRandom(seed));
const renderer = createRenderer(canvas);
const audio = createAudio();

function readBest() {
  try {
    return Number.parseFloat(window.localStorage.getItem(BEST_KEY) ?? '0') || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best finish then lasts this visit only.
  }
}

function runShot(name) {
  const scene = stageShot(name, game);
  let painted = 0;
  function paint() {
    renderer.draw(game, scene.screen, scene.best || 0, scene.hud || null);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas, renderer.toField);
  let screen = SCREEN_TITLE;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();

  // Screen readers (and anyone watching the page's text) hear the screen changes.
  function announce(message) {
    status.textContent = message;
  }

  function startRace() {
    audio.unlock();
    startCountdown(game);
    screen = SCREEN_PLAY;
    announce('Race starting. Three laps of Ember Ridge.');
  }

  function backToTitle() {
    loadTrack(game, game.trackIndex, game.carIndex, seed);
    screen = SCREEN_TITLE;
    announce('Duskline Drift. Pick a track and a car, then start the race.');
  }

  function endRace() {
    screen = SCREEN_OVER;
    if (game.playerFinish && (best === 0 || game.playerFinish < best)) {
      best = game.playerFinish;
      saveBest(best);
    }
    announce(`Finished ${game.playerPosition} in ${formatTime(game.playerFinish)}.`);
  }

  function handleEvents(events) {
    if (events & EVENT_COUNT) audio.countBeep(game.phase === 'race');
    if (events & EVENT_LAP) {
      audio.lapChime();
      announce(`Lap ${game.playerLap} of 3.`);
    }
    if (events & EVENT_BOOST_START) audio.boostWhoosh();
    if (events & EVENT_BUMP) audio.bump();
    if (events & EVENT_FINISH) {
      audio.finishFanfare();
      endRace();
    }
  }

  function handleActions() {
    const actions = input.takeActions();
    if (actions & ACTION_MUTE) {
      const muted = audio.toggleMute();
      announce(muted ? 'Muted.' : 'Sound on.');
    }
    if (actions & ACTION_PAUSE) {
      if (screen === SCREEN_PLAY && game.phase === 'race') {
        screen = SCREEN_PAUSED;
        announce('Paused.');
      } else if (screen === SCREEN_PAUSED) {
        screen = SCREEN_PLAY;
        announce('Racing.');
      }
      return;
    }
    if (actions & ACTION_RESTART) {
      if (screen === SCREEN_PLAY || screen === SCREEN_PAUSED || screen === SCREEN_OVER) {
        startRace();
        return;
      }
    }
    if (actions & ACTION_CHANGE) {
      if (screen === SCREEN_OVER) backToTitle();
      return;
    }
    if (actions & ACTION_CONFIRM) {
      audio.unlock();
      if (screen === SCREEN_TITLE) startRace();
      else if (screen === SCREEN_OVER) startRace();
      return;
    }
    if (screen === SCREEN_TITLE) {
      if (actions & ACTION_LEFT) {
        game.carIndex = (game.carIndex + CARS.length - 1) % CARS.length;
        loadTrack(game, game.trackIndex, game.carIndex, seed);
      } else if (actions & ACTION_RIGHT) {
        game.carIndex = (game.carIndex + 1) % CARS.length;
        loadTrack(game, game.trackIndex, game.carIndex, seed);
      }
    }
    for (const tap of input.takeTaps()) {
      audio.unlock();
      if (screen === SCREEN_TITLE) {
        const hit = renderer.hitTitle(tap.x, tap.y);
        if (!hit) continue;
        if (hit.type === 'start') startRace();
        else if (hit.type === 'track' && hit.index !== game.trackIndex) {
          loadTrack(game, hit.index, game.carIndex, seed);
        } else if (hit.type === 'car' && hit.index !== game.carIndex) {
          loadTrack(game, game.trackIndex, hit.index, seed);
        }
      } else if (screen === SCREEN_OVER) {
        const hit = renderer.hitResults(tap.x, tap.y);
        if (hit === 'again') startRace();
        else if (hit === 'change') backToTitle();
      }
    }
  }

  function step() {
    const events = stepRace(game, playerInput(input.keys));
    handleEvents(events);
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();
    if (screen === SCREEN_PLAY) {
      while (accumulator >= STEP && screen === SCREEN_PLAY) {
        step();
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    const hud = screen === SCREEN_PLAY || screen === SCREEN_PAUSED ? hudState(game) : null;
    renderer.draw(game, screen, best, hud);
    const player = game.cars[0];
    audio.updateEngine(
      Math.min(1, player.speed / 440),
      player.drifting,
      player.boosting,
      game.phase === 'race' && screen === SCREEN_PLAY,
    );
  }

  // Leaving the tab pauses a running race rather than letting the timer run unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY && game.phase === 'race') {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  // A read-only handle for local testing (race state, screen, best finish).
  window.__duskline = {
    game,
    screen: () => screen,
    best: () => best,
    hud: () => hudState(game),
  };

  announce('Duskline Drift. Pick a track and a car, then start the race.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
