// All drawing: the dusk circuit, the cars, the particles, the HUD and the screens.
// The playfield is a fixed 1280x720 logical area scaled to the window; the camera
// follows the player's car in a race and pulls back to the whole circuit on the title
// screen, so the track's shape reads in one screenshot either way.

import { CARS, COUNTDOWN_SECONDS, FIELD, FINISH_TITLES, FONT, PALETTE, RACE_LAPS, TRACK_HALF_WIDTH, TRACKS } from './config.js';
import { formatTime, ordinal } from './game.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

/** Track edge polylines, rebuilt when the track changes (kerbs and road reuse them). */
function buildEdges(track) {
  const left = [];
  const right = [];
  for (let i = 0; i < track.count; i += 1) {
    const p = track.samples[i];
    const nx = track.normal[i * 2];
    const ny = track.normal[i * 2 + 1];
    left.push([p[0] + nx * (TRACK_HALF_WIDTH + 3), p[1] + ny * (TRACK_HALF_WIDTH + 3)]);
    right.push([p[0] - nx * (TRACK_HALF_WIDTH + 3), p[1] - ny * (TRACK_HALF_WIDTH + 3)]);
  }
  return { left, right };
}

function tracePath(ctx, points, close) {
  ctx.beginPath();
  ctx.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i += 1) ctx.lineTo(points[i][0], points[i][1]);
  if (close) ctx.closePath();
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  let dpr = 1;
  let scale = 1;
  let offsetX = 0;
  let offsetY = 0;
  let cachedTrack = null;
  let edges = null;
  let grassPattern = null;
  const particles = [];
  let titleRects = { tracks: [], cars: [], start: null };
  let resultsRects = { again: null, change: null };

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = canvas.clientWidth || FIELD.width;
    const h = canvas.clientHeight || FIELD.height;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    scale = Math.min(w / FIELD.width, h / FIELD.height);
    offsetX = (w - FIELD.width * scale) / 2;
    offsetY = (h - FIELD.height * scale) / 2;
  }
  resize();
  window.addEventListener('resize', resize);

  // Speckled grass tile, drawn once and reused as the world's fill.
  function makeGrass() {
    const tile = document.createElement('canvas');
    tile.width = 256; tile.height = 256;
    const t = tile.getContext('2d');
    t.fillStyle = PALETTE.grass;
    t.fillRect(0, 0, 256, 256);
    let seed = 1234567;
    const rnd = () => {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      return seed / 0x7fffffff;
    };
    for (let i = 0; i < 900; i += 1) {
      t.fillStyle = rnd() < 0.5 ? PALETTE.grassDark : PALETTE.grassLight;
      t.globalAlpha = 0.25 + rnd() * 0.4;
      t.fillRect(rnd() * 256, rnd() * 256, 2 + rnd() * 3, 2 + rnd() * 3);
    }
    t.globalAlpha = 1;
    grassPattern = ctx.createPattern(tile, 'repeat');
  }
  makeGrass();

  function toField(clientX, clientY) {
    return { x: (clientX - offsetX) / scale, y: (clientY - offsetY) / scale };
  }

  function trackEdges(track) {
    if (cachedTrack !== track) {
      cachedTrack = track;
      edges = buildEdges(track);
    }
    return edges;
  }

  function cameraFor(state, screen) {
    const track = state.track;
    const b = track.bounds;
    if (screen === SCREEN_TITLE) {
      // Whole circuit, fitted into the title panel area.
      const area = { x: 70, y: 148, w: 1140, h: 330 };
      const s = Math.min(area.w / b.width, area.h / b.height);
      return {
        scale: s,
        cx: b.minX + b.width / 2,
        cy: b.minY + b.height / 2,
        ox: area.x + area.w / 2,
        oy: area.y + area.h / 2,
      };
    }
    const player = state.cars[0];
    const zoom = 0.85;
    return { scale: zoom, cx: player.x, cy: player.y, ox: FIELD.width / 2, oy: FIELD.height / 2 };
  }

  function applyCamera(cam) {
    ctx.setTransform(dpr * scale, 0, 0, dpr * scale, dpr * offsetX, dpr * offsetY);
    ctx.translate(cam.ox, cam.oy);
    ctx.scale(cam.scale, cam.scale);
    ctx.translate(-cam.cx, -cam.cy);
  }

  function resetTransform() {
    ctx.setTransform(dpr * scale, 0, 0, dpr * scale, dpr * offsetX, dpr * offsetY);
  }

  function drawDecorations(track) {
    const d = track.decorations;
    ctx.fillStyle = PALETTE.treeDark;
    for (const tree of d.trees) {
      ctx.beginPath();
      ctx.arc(tree.x + 3, tree.y + 4, tree.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = tree.shade < 0.5 ? PALETTE.tree : PALETTE.treeDark;
      ctx.beginPath();
      ctx.arc(tree.x, tree.y, tree.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = PALETTE.treeDark;
      ctx.beginPath();
      ctx.arc(tree.x - tree.r * 0.25, tree.y - tree.r * 0.25, tree.r * 0.45, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = PALETTE.treeDark;
    }
    for (const tire of d.tires) {
      ctx.fillStyle = PALETTE.tireRing;
      ctx.beginPath();
      ctx.arc(tire.x, tire.y, tire.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = PALETTE.tire;
      ctx.beginPath();
      ctx.arc(tire.x, tire.y, tire.r * 0.62, 0, Math.PI * 2);
      ctx.fill();
    }
    for (const stand of d.stands) {
      ctx.save();
      ctx.translate(stand.x, stand.y);
      ctx.rotate(stand.angle);
      ctx.fillStyle = PALETTE.stand;
      ctx.fillRect(-stand.w / 2, -stand.h / 2, stand.w, stand.h);
      ctx.fillStyle = PALETTE.standRoof;
      ctx.fillRect(-stand.w / 2, -stand.h / 2, stand.w, 10);
      ctx.fillStyle = 'rgba(255, 233, 168, 0.75)';
      for (let i = -2; i <= 2; i += 1) ctx.fillRect(i * (stand.w / 6) - 3, -stand.h / 2 + 16, 6, 6);
      ctx.restore();
    }
  }

  function drawStartLine(track) {
    const p = track.samples[0];
    const tx = track.tangent[0];
    const ty = track.tangent[1];
    const nx = track.normal[0];
    const ny = track.normal[1];
    const cols = 8;
    const rows = 2;
    const cellW = (TRACK_HALF_WIDTH * 2) / cols;
    const cellH = 7;
    ctx.save();
    ctx.translate(p[0], p[1]);
    ctx.rotate(Math.atan2(ty, tx));
    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < cols; c += 1) {
        ctx.fillStyle = (r + c) % 2 === 0 ? PALETTE.startWhite : PALETTE.startBlack;
        ctx.fillRect(-TRACK_HALF_WIDTH + c * cellW, (r - 1) * cellH, cellW, cellH);
      }
    }
    ctx.restore();
  }

  function drawTrack(track) {
    const e = trackEdges(track);
    // Shoulder, then asphalt, then the centre dashes.
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    tracePath(ctx, track.samples, true);
    ctx.strokeStyle = '#20222a';
    ctx.lineWidth = TRACK_HALF_WIDTH * 2 + 18;
    ctx.stroke();
    tracePath(ctx, track.samples, true);
    ctx.strokeStyle = PALETTE.asphalt;
    ctx.lineWidth = TRACK_HALF_WIDTH * 2;
    ctx.stroke();
    tracePath(ctx, track.samples, true);
    ctx.strokeStyle = PALETTE.asphaltDark;
    ctx.lineWidth = TRACK_HALF_WIDTH * 2 - 26;
    ctx.stroke();
    // Kerbs: alternating red/white dashes along both edges.
    for (let side = 0; side < 2; side += 1) {
      const edge = side === 0 ? e.left : e.right;
      for (let i = 0; i < track.count; i += 4) {
        const a = edge[i];
        const b = edge[(i + 4) % track.count];
        ctx.strokeStyle = Math.floor(i / 4) % 2 === 0 ? PALETTE.kerbRed : PALETTE.kerbWhite;
        ctx.lineWidth = 7;
        ctx.beginPath();
        ctx.moveTo(a[0], a[1]);
        ctx.lineTo(b[0], b[1]);
        ctx.stroke();
      }
    }
    tracePath(ctx, track.samples, true);
    ctx.setLineDash([20, 26]);
    ctx.strokeStyle = PALETTE.centreLine;
    ctx.lineWidth = 3;
    ctx.globalAlpha = 0.75;
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;
    drawStartLine(track);
  }

  function drawCar(car, isPlayer, time) {
    const spec = car.spec;
    ctx.save();
    ctx.translate(car.x, car.y);
    ctx.rotate(car.angle);
    const L = spec.length;
    const W = spec.width;
    // Shadow.
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath();
    ctx.ellipse(2, 3, L * 0.62, W * 0.62, 0, 0, Math.PI * 2);
    ctx.fill();
    // Body: nose, cabin, spoiler — the silhouette that tells cars apart.
    ctx.fillStyle = spec.dark;
    roundRect(-L / 2 - 2, -W / 2 - 1, L + 4, W + 2, 7);
    ctx.fill();
    ctx.fillStyle = spec.body;
    roundRect(-L / 2, -W / 2, L, W, 6);
    ctx.fill();
    // Nose stripe.
    ctx.fillStyle = spec.dark;
    ctx.fillRect(L / 2 - 7, -W / 2 + 2, 4, W - 4);
    // Windshield and roof, sized by the car's silhouette.
    ctx.fillStyle = '#10141c';
    roundRect(-L * 0.12, -W * 0.36, L * 0.3, W * 0.72, 3);
    ctx.fill();
    ctx.fillStyle = spec.roof;
    roundRect(-L * 0.28, -W * 0.3, L * 0.2, W * 0.6, 3);
    ctx.fill();
    // Rear spoiler.
    ctx.fillStyle = spec.dark;
    ctx.fillRect(-L / 2 - 3, -W / 2 - 2, 4, W + 4);
    // Headlights.
    ctx.fillStyle = PALETTE.floodlight;
    ctx.fillRect(L / 2 - 1, -W / 2 + 3, 2, 3);
    ctx.fillRect(L / 2 - 1, W / 2 - 6, 2, 3);
    // Number on the roof.
    ctx.fillStyle = '#141414';
    ctx.font = `bold ${Math.round(W * 0.52)}px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(spec.number), -L * 0.18, 0.5);
    // Player marker: a white ring that follows the car.
    if (isPlayer) {
      ctx.strokeStyle = 'rgba(255,255,255,0.9)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, L * 0.72, 0, Math.PI * 2);
      ctx.stroke();
    }
    // Boost flame.
    if (car.boosting) {
      ctx.fillStyle = 'rgba(56,189,248,0.85)';
      ctx.beginPath();
      ctx.moveTo(-L / 2 - 4, -5);
      ctx.lineTo(-L / 2 - 16 - Math.random() * 8, 0);
      ctx.lineTo(-L / 2 - 4, 5);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(255,180,80,0.9)';
      ctx.beginPath();
      ctx.moveTo(-L / 2 - 4, -3);
      ctx.lineTo(-L / 2 - 11 - Math.random() * 5, 0);
      ctx.lineTo(-L / 2 - 4, 3);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function drawSkids(cars) {
    ctx.fillStyle = '#17181c';
    for (const car of cars) {
      for (const mark of car.skid) {
        ctx.globalAlpha = Math.max(0, mark.life) * 0.5;
        ctx.beginPath();
        ctx.arc(mark.x, mark.y, 4, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  }

  function spawnParticles(state) {
    for (const car of state.cars) {
      if (car.drifting || (car.offTrack && car.speed > 80)) {
        for (let i = 0; i < 2; i += 1) {
          particles.push({
            x: car.x - Math.cos(car.angle) * car.spec.length * 0.5 + (Math.random() - 0.5) * 14,
            y: car.y - Math.sin(car.angle) * car.spec.length * 0.5 + (Math.random() - 0.5) * 14,
            vx: (Math.random() - 0.5) * 30,
            vy: (Math.random() - 0.5) * 30,
            life: 0.7 + Math.random() * 0.4,
            size: 5 + Math.random() * 7,
            color: car.drifting ? 'rgba(220,220,225,0.5)' : 'rgba(150,130,105,0.55)',
          });
        }
      }
    }
  }

  function drawParticles(dt) {
    for (let i = particles.length - 1; i >= 0; i -= 1) {
      const p = particles[i];
      p.life -= dt;
      if (p.life <= 0) { particles.splice(i, 1); continue; }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      ctx.globalAlpha = Math.min(0.6, p.life);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * (1.4 - p.life * 0.5), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function panel(x, y, w, h, r = 12) {
    ctx.fillStyle = PALETTE.panel;
    roundRect(x, y, w, h, r);
    ctx.fill();
    ctx.strokeStyle = PALETTE.panelEdge;
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }

  function text(str, x, y, size, color, weight = 600, align = 'left', font = FONT) {
    ctx.fillStyle = color;
    ctx.font = `${weight} ${size}px ${font}`;
    ctx.textAlign = align;
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(str, x, y);
  }

  function shadowText(str, x, y, size, color, weight = 800, align = 'left') {
    ctx.save();
    ctx.shadowColor = PALETTE.hudShadow;
    ctx.shadowBlur = 6;
    ctx.shadowOffsetY = 2;
    text(str, x, y, size, color, weight, align);
    ctx.restore();
  }

  function drawMinimap(state) {
    const track = state.track;
    const b = track.bounds;
    const box = { x: 24, y: 556, w: 232, h: 140 };
    panel(box.x, box.y, box.w, box.h, 10);
    const s = Math.min((box.w - 24) / b.width, (box.h - 24) / b.height);
    const ox = box.x + box.w / 2 - (b.minX + b.width / 2) * s;
    const oy = box.y + box.h / 2 - (b.minY + b.height / 2) * s;
    ctx.save();
    ctx.translate(ox, oy);
    ctx.scale(s, s);
    tracePath(ctx, track.samples, true);
    ctx.strokeStyle = PALETTE.asphalt;
    ctx.lineWidth = 10 / s;
    ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.strokeStyle = PALETTE.kerbRed;
    ctx.lineWidth = 2 / s;
    ctx.beginPath();
    const p0 = track.samples[0];
    ctx.moveTo(p0[0] - track.normal[1] * 6, p0[1] + track.normal[0] * 6);
    ctx.lineTo(p0[0] + track.normal[1] * 6, p0[1] - track.normal[0] * 6);
    ctx.stroke();
    for (const car of state.cars) {
      ctx.fillStyle = car.spec.body;
      ctx.beginPath();
      ctx.arc(car.x, car.y, (car.isPlayer ? 9 : 7) / s, 0, Math.PI * 2);
      ctx.fill();
      if (car.isPlayer) {
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2.5 / s;
        ctx.stroke();
      }
    }
    ctx.restore();
    text(track.def.name.toUpperCase(), box.x + 12, box.y + 18, 12, PALETTE.muted, 700);
  }

  function drawHud(state, hud) {
    // Lap, top left.
    panel(24, 20, 208, 86, 12);
    text(`LAP ${hud.lap}/${hud.laps}`, 40, 56, 28, PALETTE.text, 800);
    const posColor = hud.position === 1 ? PALETTE.gold : PALETTE.text;
    text(`${ordinal(hud.position)} OF ${hud.racers}`, 40, 84, 15, posColor, 800);
    // Race clock, top centre.
    panel(520, 20, 240, 86, 12);
    text(formatTime(hud.time), 640, 58, 30, PALETTE.text, 800, 'center');
    const lapLine = hud.lastLap !== null
      ? `LAST ${formatTime(hud.lastLap)}   BEST ${formatTime(hud.bestLap)}`
      : `BEST ${formatTime(hud.bestLap)}`;
    text(lapLine, 640, 82, 12, PALETTE.muted, 700, 'center');
    // Speed, top right.
    panel(1048, 20, 208, 86, 12);
    text(String(hud.speedKmh), 1150, 66, 44, PALETTE.text, 800, 'center');
    text('KM/H', 1232, 58, 13, PALETTE.muted, 700, 'right');
    if (hud.offTrack) text('OFF TRACK', 1150, 96, 12, PALETTE.bad, 800, 'center');
    // Boost meter, bottom right.
    panel(1000, 620, 256, 76, 12);
    text('BOOST', 1016, 646, 13, PALETTE.muted, 700);
    text(hud.boosting ? 'BOOSTING' : 'SHIFT TO BOOST', 1240, 646, 13, hud.boosting ? PALETTE.boost : PALETTE.muted, 700, 'right');
    ctx.fillStyle = '#20242e';
    roundRect(1016, 656, 224, 16, 8);
    ctx.fill();
    const bw = 224 * Math.max(0, Math.min(1, hud.boost));
    if (bw > 2) {
      ctx.fillStyle = hud.boosting ? '#7dd3fc' : PALETTE.boost;
      roundRect(1016, 656, bw, 16, 8);
      ctx.fill();
    }
    text(hud.drifting ? 'DRIFTING — BOOST CHARGING' : 'HOLD SPACE IN A CORNER TO DRIFT', 1128, 692, 11, hud.drifting ? PALETTE.gold : PALETTE.dim, 700, 'center');
    drawMinimap(state);
    // Centre banners.
    if (state.message && state.messageTime > 0) {
      shadowText(state.message, 640, 330, 54, PALETTE.gold, 800, 'center');
    }
    if (hud.wrongWay) {
      const blink = Math.floor(Date.now() / 300) % 2 === 0;
      if (blink) shadowText('⚠ WRONG WAY', 640, 390, 40, PALETTE.bad, 800, 'center');
    }
  }

  function drawCountdown(state) {
    const t = state.countdown;
    const label = t > 2.2 ? '3' : t > 1.2 ? '2' : t > 0.2 ? '1' : 'GO!';
    const color = label === 'GO!' ? PALETTE.good : PALETTE.text;
    // Lights row.
    for (let i = 0; i < 3; i += 1) {
      const on = t <= COUNTDOWN_SECONDS - i * 1.0 && label !== 'GO!';
      ctx.fillStyle = on ? '#ff3b30' : '#3a2020';
      ctx.beginPath();
      ctx.arc(580 + i * 60, 250, 22, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#1a1a1a';
      ctx.lineWidth = 3;
      ctx.stroke();
    }
    shadowText(label, 640, 400, 110, color, 800, 'center');
    shadowText('W / ↑ accelerate — SPACE drift — SHIFT boost', 640, 452, 18, PALETTE.muted, 600, 'center');
  }

  function drawTitle(state, best) {
    const cam = cameraFor(state, SCREEN_TITLE);
    ctx.fillStyle = '#0d0f16';
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    applyCamera(cam);
    const b = state.track.bounds;
    ctx.fillStyle = grassPattern;
    ctx.fillRect(b.minX - 200, b.minY - 200, b.width + 400, b.height + 400);
    drawDecorations(state.track);
    drawTrack(state.track);
    for (const car of state.cars) drawCar(car, car.isPlayer, 0);
    resetTransform();
    // Dusk veil over the top for the title text.
    const grad = ctx.createLinearGradient(0, 0, 0, 150);
    grad.addColorStop(0, 'rgba(13,15,22,0.92)');
    grad.addColorStop(1, 'rgba(13,15,22,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, FIELD.width, 150);
    shadowText('DUSKLINE DRIFT', 640, 78, 64, PALETTE.text, 800, 'center');
    shadowText('Three laps. Four cars. Drift the corners, spend the boost.', 640, 112, 19, PALETTE.muted, 600, 'center');
    // The player's car, drawn large beside the selectors (drawCar places the car at
    // its own x/y, so hand it a copy standing at the origin).
    ctx.save();
    ctx.translate(150, 96);
    ctx.rotate(-0.12);
    ctx.scale(2.4, 2.4);
    drawCar({ ...state.cars[0], x: 0, y: 0, angle: 0, boosting: false }, true, 0);
    ctx.restore();

    // Track cards.
    titleRects.tracks = [];
    text('PICK A TRACK', 70, 512, 14, PALETTE.muted, 700);
    TRACKS.forEach((trackDef, i) => {
      const x = 70 + i * 260;
      const y = 522;
      const w = 244;
      const h = 62;
      const selected = i === state.trackIndex;
      ctx.fillStyle = selected ? 'rgba(255,122,26,0.22)' : PALETTE.panel;
      roundRect(x, y, w, h, 10);
      ctx.fill();
      ctx.strokeStyle = selected ? PALETTE.accent : PALETTE.panelEdge;
      ctx.lineWidth = selected ? 2.5 : 1.5;
      ctx.stroke();
      text(trackDef.name, x + 14, y + 26, 18, PALETTE.text, 800);
      text(`${trackDef.tag} · ${trackDef.lengthNote}`, x + 14, y + 48, 12, PALETTE.muted, 600);
      titleRects.tracks.push({ x, y, width: w, height: h, index: i });
    });
    // Car cards.
    titleRects.cars = [];
    text('PICK A CAR', 70, 618, 14, PALETTE.muted, 700);
    CARS.forEach((car, i) => {
      const x = 70 + i * 190;
      const y = 628;
      const w = 174;
      const h = 62;
      const selected = i === state.carIndex;
      ctx.fillStyle = selected ? 'rgba(255,122,26,0.22)' : PALETTE.panel;
      roundRect(x, y, w, h, 10);
      ctx.fill();
      ctx.strokeStyle = selected ? PALETTE.accent : PALETTE.panelEdge;
      ctx.lineWidth = selected ? 2.5 : 1.5;
      ctx.stroke();
      ctx.fillStyle = car.body;
      ctx.beginPath();
      ctx.arc(x + 20, y + 24, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#141414';
      ctx.font = `bold 11px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(car.number), x + 20, y + 24.5);
      text(car.name, x + 38, y + 28, 16, PALETTE.text, 800);
      text(car.blurb, x + 14, y + 50, 11, PALETTE.muted, 600);
      titleRects.cars.push({ x, y, width: w, height: h, index: i });
    });
    // Start button + controls.
    const btn = { x: 880, y: 628, width: 330, height: 62 };
    ctx.fillStyle = PALETTE.accent;
    roundRect(btn.x, btn.y, btn.width, btn.height, 12);
    ctx.fill();
    text('START RACE  ▶', btn.x + btn.width / 2, btn.y + 39, 22, '#1a1206', 800, 'center');
    titleRects.start = btn;
    text('W/↑ gas · S/↓ brake · A D steer · SPACE drift · SHIFT boost · P pause · M mute', 640, 712, 13, PALETTE.dim, 600, 'center');
    if (best) {
      text(`BEST FINISH  ${formatTime(best)}`, 1150, 132, 14, PALETTE.gold, 700, 'right');
    }
  }

  function drawResults(state, best) {
    // Keep the circuit behind, dimmed, with the cars where they finished.
    const cam = cameraFor(state, SCREEN_PLAY);
    applyCamera(cam);
    const b = state.track.bounds;
    ctx.fillStyle = grassPattern;
    ctx.fillRect(b.minX - 200, b.minY - 200, b.width + 400, b.height + 400);
    drawDecorations(state.track);
    drawTrack(state.track);
    for (const car of state.cars) drawCar(car, car.isPlayer, 0);
    resetTransform();
    ctx.fillStyle = 'rgba(10, 12, 18, 0.72)';
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    const pos = state.playerPosition ?? 4;
    shadowText(`YOU FINISHED ${ordinal(pos).toUpperCase()}`, 640, 130, 56, pos === 1 ? PALETTE.gold : PALETTE.text, 800, 'center');
    shadowText(FINISH_TITLES[pos] || 'Racer', 640, 172, 22, PALETTE.muted, 600, 'center');
    panel(390, 210, 500, 300, 14);
    text('TOTAL TIME', 430, 252, 14, PALETTE.muted, 700);
    text(formatTime(state.playerFinish), 850, 252, 26, PALETTE.text, 800, 'right');
    text('BEST LAP', 430, 300, 14, PALETTE.muted, 700);
    text(formatTime(state.playerBestLap), 850, 300, 26, PALETTE.text, 800, 'right');
    state.playerLapTimes.forEach((lapTime, i) => {
      text(`LAP ${i + 1}`, 430, 348 + i * 34, 16, PALETTE.muted, 700);
      text(formatTime(lapTime), 850, 348 + i * 34, 16, PALETTE.text, 700, 'right');
    });
    text('BEST FINISH (THIS BROWSER)', 430, 348 + RACE_LAPS * 34 + 8, 13, PALETTE.muted, 700);
    text(best ? formatTime(best) : '—', 850, 348 + RACE_LAPS * 34 + 8, 16, PALETTE.gold, 700, 'right');
    const again = { x: 490, y: 548, width: 300, height: 56 };
    ctx.fillStyle = PALETTE.accent;
    roundRect(again.x, again.y, again.width, again.height, 12);
    ctx.fill();
    text('RACE AGAIN  (R)', again.x + 150, again.y + 37, 20, '#1a1206', 800, 'center');
    resultsRects.again = again;
    const change = { x: 490, y: 616, width: 300, height: 40 };
    ctx.fillStyle = PALETTE.panel;
    roundRect(change.x, change.y, change.width, change.height, 10);
    ctx.fill();
    ctx.strokeStyle = PALETTE.panelEdge;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    text('CHANGE CAR / TRACK  (C)', change.x + 150, change.y + 26, 15, PALETTE.text, 700, 'center');
    resultsRects.change = change;
  }

  function drawPaused() {
    ctx.fillStyle = 'rgba(10, 12, 18, 0.66)';
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    shadowText('PAUSED', 640, 330, 64, PALETTE.text, 800, 'center');
    shadowText('P to resume · R to restart · M to mute', 640, 380, 18, PALETTE.muted, 600, 'center');
  }

  return {
    toField,
    resize,
    hitTitle(x, y) {
      for (const r of titleRects.tracks) {
        if (x >= r.x && x < r.x + r.width && y >= r.y && y < r.y + r.height) return { type: 'track', index: r.index };
      }
      for (const r of titleRects.cars) {
        if (x >= r.x && x < r.x + r.width && y >= r.y && y < r.y + r.height) return { type: 'car', index: r.index };
      }
      const s = titleRects.start;
      if (s && x >= s.x && x < s.x + s.width && y >= s.y && y < s.y + s.height) return { type: 'start' };
      return null;
    },
    hitResults(x, y) {
      for (const [name, r] of [['again', resultsRects.again], ['change', resultsRects.change]]) {
        if (r && x >= r.x && x < r.x + r.width && y >= r.y && y < r.y + r.height) return name;
      }
      return null;
    },
    draw(state, screen, best, hud) {
      const dt = 1 / 60;
      resize();
      ctx.setTransform(dpr * scale, 0, 0, dpr * scale, dpr * offsetX, dpr * offsetY);
      ctx.fillStyle = '#0d0f16';
      ctx.fillRect(0, 0, FIELD.width, FIELD.height);
      if (screen === SCREEN_TITLE) {
        drawTitle(state, best);
        return;
      }
      const cam = cameraFor(state, SCREEN_PLAY);
      applyCamera(cam);
      const b = state.track.bounds;
      ctx.fillStyle = grassPattern;
      ctx.fillRect(b.minX - 400, b.minY - 400, b.width + 800, b.height + 800);
      drawDecorations(state.track);
      drawTrack(state.track);
      drawSkids(state.cars);
      spawnParticles(state);
      // Rivals first, player on top.
      for (const car of state.cars) {
        if (!car.isPlayer) drawCar(car, false, state.raceTime);
      }
      drawCar(state.cars[0], true, state.raceTime);
      drawParticles(dt);
      resetTransform();
      if (hud) drawHud(state, hud);
      if (state.phase === 'countdown') drawCountdown(state);
      if (screen === SCREEN_PAUSED) drawPaused();
      if (screen === SCREEN_OVER) drawResults(state, best);
    },
  };
}
