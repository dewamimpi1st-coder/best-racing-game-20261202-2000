// All sound is synthesised with WebAudio — engine hum, drift screech, boost rush,
// lap chime and the finish fanfare — so the game loads no audio files at all.
// Created lazily on the first user gesture (browsers block audio before one).

export function createAudio() {
  let ctx = null;
  let engineOsc = null;
  let engineOsc2 = null;
  let engineGain = null;
  let driftSrc = null;
  let driftGain = null;
  let driftFilter = null;
  let muted = false;
  let started = false;

  function ensure() {
    if (ctx) return true;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      ctx = new AC();
      // Engine: a sawtooth plus a sub-octave square, through a low-pass.
      engineOsc = ctx.createOscillator();
      engineOsc.type = 'sawtooth';
      engineOsc2 = ctx.createOscillator();
      engineOsc2.type = 'square';
      engineGain = ctx.createGain();
      engineGain.gain.value = 0;
      const engineFilter = ctx.createBiquadFilter();
      engineFilter.type = 'lowpass';
      engineFilter.frequency.value = 900;
      engineOsc.connect(engineFilter);
      engineOsc2.connect(engineFilter);
      engineFilter.connect(engineGain);
      engineGain.connect(ctx.destination);
      engineOsc.start();
      engineOsc2.start();
      // Drift: looped noise through a band-pass, gain driven by the slide.
      const buffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
      driftSrc = ctx.createBufferSource();
      driftSrc.buffer = buffer;
      driftSrc.loop = true;
      driftFilter = ctx.createBiquadFilter();
      driftFilter.type = 'bandpass';
      driftFilter.frequency.value = 1100;
      driftFilter.Q.value = 1.2;
      driftGain = ctx.createGain();
      driftGain.gain.value = 0;
      driftSrc.connect(driftFilter);
      driftFilter.connect(driftGain);
      driftGain.connect(ctx.destination);
      driftSrc.start();
      started = true;
      return true;
    } catch {
      return false;
    }
  }

  function tone(freq, dur, type, vol, when = 0, slideTo = null) {
    if (!ctx || muted) return;
    const t0 = ctx.currentTime + when;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo !== null) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, t0);
    gain.gain.linearRampToValueAtTime(vol, t0 + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }

  function noiseBurst(dur, vol, freq, when = 0) {
    if (!ctx || muted) return;
    const t0 = ctx.currentTime + when;
    const buffer = ctx.createBuffer(1, ctx.sampleRate * dur, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = freq;
    const gain = ctx.createGain();
    gain.gain.value = vol;
    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start(t0);
  }

  return {
    get muted() { return muted; },
    /** Call from a user gesture; unlocks audio and starts the engine loop. */
    unlock() {
      if (!ensure()) return;
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    },
    toggleMute() {
      muted = !muted;
      if (engineGain) engineGain.gain.value = 0;
      if (driftGain) driftGain.gain.value = 0;
      return muted;
    },
    /** Continuous engine + drift mix, called every frame with the player's state. */
    updateEngine(speedNorm, drifting, boosting, racing) {
      if (!ctx || muted || !started) return;
      const t = ctx.currentTime;
      const target = racing ? 0.045 + speedNorm * 0.05 + (boosting ? 0.03 : 0) : 0;
      engineGain.gain.setTargetAtTime(target, t, 0.08);
      const base = 55 + speedNorm * 165 + (boosting ? 60 : 0);
      engineOsc.frequency.setTargetAtTime(base, t, 0.06);
      engineOsc2.frequency.setTargetAtTime(base / 2, t, 0.06);
      driftGain.gain.setTargetAtTime(drifting && racing ? 0.05 : 0, t, 0.05);
    },
    countBeep(final) {
      if (!ensure() || muted) return;
      tone(final ? 880 : 440, final ? 0.5 : 0.16, 'sine', 0.22);
    },
    lapChime() {
      if (!ensure() || muted) return;
      tone(660, 0.18, 'sine', 0.2);
      tone(990, 0.3, 'sine', 0.2, 0.12);
    },
    boostWhoosh() {
      if (!ensure() || muted) return;
      noiseBurst(0.5, 0.16, 900);
      tone(180, 0.45, 'sawtooth', 0.05, 0, 520);
    },
    bump() {
      if (!ensure() || muted) return;
      tone(90, 0.12, 'square', 0.12);
      noiseBurst(0.08, 0.08, 400);
    },
    finishFanfare() {
      if (!ensure() || muted) return;
      const notes = [523, 659, 784, 1047];
      notes.forEach((f, i) => tone(f, 0.34, 'triangle', 0.22, i * 0.13));
      tone(1319, 0.6, 'triangle', 0.2, 0.55);
    },
  };
}
