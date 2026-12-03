// Keyboard and pointer input. Driving keys are held state, read every frame;
// one-shot presses (confirm, pause, restart, mute, change) are queued as bit flags
// and taken once by the loop, so a press between two frames is never lost or counted
// twice. Pointer taps are queued the same way, with field coordinates attached.

export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_RESTART = 4;
export const ACTION_MUTE = 8;
export const ACTION_CHANGE = 16;
export const ACTION_LEFT = 32;
export const ACTION_RIGHT = 64;

const CONFIRM = new Set(['Space', 'Enter']);
const PAUSE = new Set(['KeyP']);
const RESTART = new Set(['KeyR']);
const MUTE = new Set(['KeyM']);
const CHANGE = new Set(['KeyC']);

export function createInput(canvas, toField) {
  let actions = 0;
  const taps = [];
  const keys = {
    up: false, down: false, left: false, right: false, drift: false, boost: false,
  };

  window.addEventListener('keydown', (event) => {
    switch (event.code) {
      case 'ArrowUp': case 'KeyW': keys.up = true; break;
      case 'ArrowDown': case 'KeyS': keys.down = true; break;
      case 'ArrowLeft': case 'KeyA': keys.left = true; break;
      case 'ArrowRight': case 'KeyD': keys.right = true; break;
      case 'ShiftLeft': case 'ShiftRight': keys.boost = true; break;
      default: break;
    }
    if (CONFIRM.has(event.code)) {
      if (event.code === 'Space') keys.drift = true;
      if (!event.repeat) actions |= ACTION_CONFIRM;
    } else if (PAUSE.has(event.code)) {
      if (!event.repeat) actions |= ACTION_PAUSE;
    } else if (RESTART.has(event.code)) {
      if (!event.repeat) actions |= ACTION_RESTART;
    } else if (MUTE.has(event.code)) {
      if (!event.repeat) actions |= ACTION_MUTE;
    } else if (CHANGE.has(event.code)) {
      if (!event.repeat) actions |= ACTION_CHANGE;
    } else if (event.code === 'ArrowLeft' || event.code === 'KeyA') {
      if (!event.repeat) actions |= ACTION_LEFT;
    } else if (event.code === 'ArrowRight' || event.code === 'KeyD') {
      if (!event.repeat) actions |= ACTION_RIGHT;
    } else {
      return;
    }
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(event.code)) {
      event.preventDefault();
    }
  });

  window.addEventListener('keyup', (event) => {
    switch (event.code) {
      case 'ArrowUp': case 'KeyW': keys.up = false; break;
      case 'ArrowDown': case 'KeyS': keys.down = false; break;
      case 'ArrowLeft': case 'KeyA': keys.left = false; break;
      case 'ArrowRight': case 'KeyD': keys.right = false; break;
      case 'ShiftLeft': case 'ShiftRight': keys.boost = false; break;
      case 'Space': keys.drift = false; break;
      default: break;
    }
  });

  // The browser can lose keyup when the window blurs: release everything.
  window.addEventListener('blur', () => {
    keys.up = false; keys.down = false; keys.left = false;
    keys.right = false; keys.drift = false; keys.boost = false;
  });

  canvas.addEventListener('pointerdown', (event) => {
    const rect = canvas.getBoundingClientRect();
    const point = toField(event.clientX - rect.left, event.clientY - rect.top);
    taps.push(point);
  });

  function buttonAt(x, y) {
    // Buttons live in config; main.js resolves taps against them.
    return null;
  }

  return {
    keys,
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
    takeTaps() {
      return taps.splice(0, taps.length);
    },
    buttonAt,
  };
}
