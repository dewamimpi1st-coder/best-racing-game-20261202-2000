// Browser verification for Duskline Drift (Node 22+, standard library only): drives
// headless Chromium over CDP, takes the four screenshots from the game's own ?shot=
// scenes, and play-tests the real game with real key events.
//
//   node verify.mjs shots   — serve + take screenshots/1-start.jpg … 4-finish.jpg
//   node verify.mjs play    — serve + drive the player with keys, check laps/speed
//   node verify.mjs check   — serve + load the page, report console/network errors
import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';

const CHROME = `${process.env.HOME}/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome`;
const PORT = 8902;
const DEBUG_PORT = 9333;
const SHOTS = [
  { name: '1-start.jpg', query: '?shot=start&seed=7' },
  { name: '2-race.jpg', query: '?shot=race&seed=7' },
  { name: '3-drift.jpg', query: '?shot=drift&seed=7' },
  { name: '4-finish.jpg', query: '?shot=finish&seed=7' },
];

let ws = null;
let msgId = 0;
const pending = new Map();
const events = [];

function send(method, params = {}) {
  return new Promise((resolve, reject) => {
    const id = ++msgId;
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });
}

async function evaluate(expression) {
  const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error(`page eval failed: ${JSON.stringify(r.exceptionDetails)}`);
  return r.result.value;
}

async function waitFor(expression, timeoutMs = 30000, label = 'condition') {
  const start = Date.now();
  for (;;) {
    try {
      if (await evaluate(expression)) return true;
    } catch { /* page still loading */ }
    if (Date.now() - start > timeoutMs) throw new Error(`timeout waiting for ${label}`);
    await sleep(150);
  }
}

async function key(type, code, key) {
  await send('Input.dispatchKeyEvent', { type, code, key, windowsVirtualKeyCode: key.length === 1 ? key.toUpperCase().charCodeAt(0) : 0 });
}

async function navigate(url) {
  await send('Page.navigate', { url });
}

async function startServer() {
  const server = spawn('node', ['serve.ts', '--port', String(PORT)], { cwd: process.cwd(), stdio: 'pipe' });
  for (let i = 0; i < 50; i += 1) {
    try {
      const res = await fetch(`http://localhost:${PORT}/`);
      if (res.ok) return server;
    } catch { /* not up yet */ }
    await sleep(100);
  }
  throw new Error('serve.ts did not come up');
}

async function startChrome() {
  const chrome = spawn(CHROME, [
    '--headless=new', '--no-sandbox', '--disable-gpu',
    `--remote-debugging-port=${DEBUG_PORT}`,
    '--window-size=1280,720', '--hide-scrollbars', 'about:blank',
  ], { stdio: 'pipe' });
  for (let i = 0; i < 100; i += 1) {
    try {
      const res = await fetch(`http://localhost:${DEBUG_PORT}/json/version`);
      if (res.ok) {
        const version = await res.json();
        return { chrome, wsUrl: version.webSocketDebuggerUrl };
      }
    } catch { /* not up yet */ }
    await sleep(100);
  }
  throw new Error('chrome did not come up');
}

async function connect(wsUrl) {
  ws = new WebSocket(wsUrl);
  await new Promise((resolve, reject) => {
    ws.onopen = resolve;
    ws.onerror = reject;
  });
  ws.onmessage = (event) => {
    const msg = JSON.parse(event.data);
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) reject(new Error(JSON.stringify(msg.error)));
      else resolve(msg.result);
    } else if (msg.method) {
      events.push(msg);
    }
  };
  const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
  // Rebind send() to the flattened session.
  const rawSend = send;
  ws._sessionId = sessionId;
  send = function sendSession(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = ++msgId;
      pending.set(id, { resolve, reject });
      ws.send(JSON.stringify({ sessionId, id, method, params }));
    });
  };
  await send('Page.enable');
  await send('Runtime.enable');
  await send('Network.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
  return { rawSend };
}

function pageErrors() {
  const errs = [];
  for (const e of events) {
    if (e.method === 'Runtime.exceptionThrown') {
      errs.push(`exception: ${e.params.exceptionDetails.text} ${e.params.exceptionDetails.exception?.description ?? ''}`);
    } else if (e.method === 'Runtime.consoleAPICalled' && e.params.type === 'error') {
      errs.push(`console.error: ${e.params.args.map((a) => a.value ?? a.description ?? '').join(' ')}`);
    } else if (e.method === 'Network.loadingFailed') {
      errs.push(`network failed: ${e.params.errorText}`);
    } else if (e.method === 'Network.responseReceived' && e.params.response.status >= 400) {
      errs.push(`http ${e.params.response.status}: ${e.params.response.url}`);
    }
  }
  return errs;
}

async function takeShot(query, name) {
  await navigate(`http://localhost:${PORT}/${query}`);
  await waitFor('window.__shotReady === true', 60000, `__shotReady for ${name}`);
  const shot = await send('Page.captureScreenshot', { format: 'jpeg', quality: 82 });
  const buf = Buffer.from(shot.data, 'base64');
  writeFileSync(`screenshots/${name}`, buf);
  return buf.length;
}

async function playTest() {
  await navigate(`http://localhost:${PORT}/?seed=7`);
  await waitFor('window.__duskline !== undefined', 30000, '__duskline');
  await sleep(500);
  // Title screen: press Enter to start the race.
  await key('rawKeyDown', 'Enter', 'Enter');
  await key('keyUp', 'Enter', 'Enter');
  await waitFor(`window.__duskline.game.phase === 'race'`, 15000, 'race start');
  // Drive with a simple feedback controller in the page: steer toward a point ahead
  // on the centreline, hold W, drift on sharp bends, boost on straights.
  const drive = `
    (() => {
      const d = window.__duskline;
      const car = d.game.cars[0];
      const track = d.game.track;
      const look = Math.max(6, Math.round((50 + Math.hypot(car.vx, car.vy) * 0.25) / (track.length / track.count)));
      const idx = car.nearest + look;
      const p = track.samples[((idx % track.count) + track.count) % track.count];
      const want = Math.atan2(p[1] - car.y, p[0] - car.x);
      let a = want - car.angle;
      while (a > Math.PI) a -= 2 * Math.PI;
      while (a < -Math.PI) a += 2 * Math.PI;
      return { steer: a, speed: Math.hypot(car.vx, car.vy), lap: d.game.playerLap, phase: d.game.phase, pos: d.hud().position, time: d.game.raceTime, boost: car.boost, drifting: car.drifting };
    })()
  `;
  let held = new Set();
  async function setKeys(want) {
    const map = { up: ['KeyW', 'w'], left: ['ArrowLeft', 'ArrowLeft'], right: ['ArrowRight', 'ArrowRight'], drift: ['Space', ' '] };
    for (const [name, [code, k]] of Object.entries(map)) {
      const should = want.has(name);
      if (should && !held.has(name)) { await key('rawKeyDown', code, k); held.add(name); }
      if (!should && held.has(name)) { await key('keyUp', code, k); held.delete(name); }
    }
  }
  let maxSpeed = 0;
  let maxLap = 1;
  let sawDrift = false;
  let sawBoost = false;
  const start = Date.now();
  while (Date.now() - start < 90000) {
    const s = await evaluate(drive);
    if (s.phase === 'finished') break;
    maxSpeed = Math.max(maxSpeed, s.speed);
    maxLap = Math.max(maxLap, s.lap);
    if (s.drifting) sawDrift = true;
    if (s.boost > 0.9) sawBoost = true;
    const want = new Set(['up']);
    if (s.steer > 0.12) want.add('right');
    else if (s.steer < -0.12) want.add('left');
    if (Math.abs(s.steer) > 0.5 && s.speed > 140) want.add('drift');
    await setKeys(want);
    await sleep(120);
  }
  await setKeys(new Set());
  const final = await evaluate(`(() => { const d = window.__duskline; return { phase: d.game.phase, lap: d.game.playerLap, time: d.game.raceTime, pos: d.hud().position, finish: d.game.playerFinish, best: d.game.playerBestLap }; })()`);
  return { maxSpeedKmh: Math.round(maxSpeed * 0.55), maxLap, sawDrift, sawBoost, final };
}

async function keysTest() {
  await navigate(`http://localhost:${PORT}/?seed=7`);
  await waitFor('window.__duskline !== undefined', 30000, '__duskline');
  await sleep(400);
  const screen = () => evaluate(`window.__duskline.screen()`);
  const results = {};
  // Click START RACE (field 1045,659 = client coords at 1280x720).
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: 1045, y: 659, button: 'left', clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 1045, y: 659, button: 'left', clickCount: 1 });
  await sleep(300);
  results.afterClickStart = await screen();
  await waitFor(`window.__duskline.game.phase === 'race'`, 15000, 'race start');
  await sleep(1000);
  // Pause with P, resume with P.
  await key('rawKeyDown', 'KeyP', 'p');
  await key('keyUp', 'KeyP', 'p');
  await sleep(200);
  results.afterPause = await screen();
  await key('rawKeyDown', 'KeyP', 'p');
  await key('keyUp', 'KeyP', 'p');
  await sleep(200);
  results.afterResume = await screen();
  // Mute with M.
  const mutedBefore = await evaluate(`window.__duskline.game.phase`);
  await key('rawKeyDown', 'KeyM', 'm');
  await key('keyUp', 'KeyM', 'm');
  await sleep(100);
  results.mutePressedDuring = mutedBefore;
  // Restart with R: back to countdown.
  await key('rawKeyDown', 'KeyR', 'r');
  await key('keyUp', 'KeyR', 'r');
  await sleep(300);
  results.afterRestartPhase = await evaluate(`window.__duskline.game.phase`);
  results.afterRestartScreen = await screen();
  console.log(JSON.stringify(results, null, 2));
  return results;
}

const mode = process.argv[2] ?? 'check';
let server;
let chrome;
try {
  server = await startServer();
  const { chrome: c, wsUrl } = await startChrome();
  chrome = c;
  await connect(wsUrl);
  if (mode === 'shots') {
    for (const s of SHOTS) {
      const bytes = await takeShot(s.query, s.name);
      console.log(`${s.name}: ${bytes} bytes`);
    }
  } else if (mode === 'play') {
    const result = await playTest();
    console.log(JSON.stringify(result, null, 2));
  } else if (mode === 'keys') {
    await keysTest();
  } else {
    await navigate(`http://localhost:${PORT}/?seed=7`);
    await waitFor('window.__duskline !== undefined', 30000, '__duskline');
    await sleep(2000);
    console.log('page loaded, __duskline present');
  }
  const errs = pageErrors();
  if (errs.length > 0) {
    console.log(`PAGE ERRORS (${errs.length}):`);
    for (const e of errs.slice(0, 10)) console.log('  ' + e);
    process.exitCode = 1;
  } else {
    console.log('no page errors');
  }
} finally {
  if (ws) ws.close();
  if (chrome) chrome.kill();
  if (server) server.kill();
}
