// Sound, all synthesised with WebAudio: no audio files ship with the game.
// The engine is a low sawtooth whose pitch follows the throttle, the wind
// is looped noise through a bandpass, and the events are short blips. The
// context is created on the first user gesture; everything is a no-op until
// then, and M silences it all.
export function createAudio() {
  let ctx = null;
  let engineOsc = null;
  let engineGain = null;
  let engineFilter = null;
  let windSource = null;
  let windGain = null;
  let muted = false;

  function ensure() {
    if (ctx) return ctx;
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioContext) return null;
    ctx = new AudioContext();
    engineOsc = ctx.createOscillator();
    engineOsc.type = 'sawtooth';
    engineOsc.frequency.value = 55;
    engineFilter = ctx.createBiquadFilter();
    engineFilter.type = 'lowpass';
    engineFilter.frequency.value = 320;
    engineGain = ctx.createGain();
    engineGain.gain.value = 0;
    engineOsc.connect(engineFilter);
    engineFilter.connect(engineGain);
    engineGain.connect(ctx.destination);
    engineOsc.start();
    // Two seconds of white noise, looped, for the wind.
    const len = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i += 1) data[i] = Math.random() * 2 - 1;
    windSource = ctx.createBufferSource();
    windSource.buffer = buffer;
    windSource.loop = true;
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 500;
    windGain = ctx.createGain();
    windGain.gain.value = 0;
    windSource.connect(windFilter);
    windFilter.connect(windGain);
    windGain.connect(ctx.destination);
    windSource.start();
    return ctx;
  }

  function blip(freq, dur, type, vol, when) {
    if (!ctx || muted) return;
    const t0 = ctx.currentTime + (when || 0);
    const osc = ctx.createOscillator();
    osc.type = type || 'sine';
    osc.frequency.value = freq;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, t0);
    gain.gain.linearRampToValueAtTime(vol, t0 + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }

  return {
    // Call from a click or key press: browsers only let audio start then.
    unlock() {
      const c = ensure();
      if (c && c.state === 'suspended') c.resume();
    },
    setMuted(value) {
      muted = value;
      if (engineGain) engineGain.gain.value = 0;
      if (windGain) windGain.gain.value = 0;
    },
    isMuted() {
      return muted;
    },
    // Called every frame while flying: throttle 0..1, speed m/s.
    update(throttle, speed, airborne) {
      if (!ctx || muted) return;
      const t = ctx.currentTime;
      const target = airborne ? 0.05 + throttle * 0.075 : throttle * 0.05;
      engineGain.gain.setTargetAtTime(target, t, 0.1);
      engineOsc.frequency.setTargetAtTime(48 + throttle * 55 + speed * 0.35, t, 0.1);
      engineFilter.frequency.setTargetAtTime(240 + throttle * 700, t, 0.1);
      windGain.gain.setTargetAtTime(airborne ? Math.min(0.06, speed * 0.0006) : 0, t, 0.2);
    },
    ring() {
      blip(880, 0.18, 'sine', 0.22);
      blip(1318, 0.28, 'sine', 0.18, 0.07);
    },
    miss() {
      blip(220, 0.22, 'triangle', 0.14);
    },
    takeoff() {
      blip(392, 0.15, 'sine', 0.16);
      blip(523, 0.2, 'sine', 0.16, 0.09);
    },
    crash() {
      if (!ctx || muted) return;
      const t0 = ctx.currentTime;
      const len = ctx.sampleRate * 0.4;
      const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < len; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      const gain = ctx.createGain();
      gain.gain.value = 0.5;
      src.connect(gain);
      gain.connect(ctx.destination);
      src.start(t0);
      blip(70, 0.5, 'sine', 0.4);
    },
    land() {
      blip(523, 0.16, 'sine', 0.2);
      blip(659, 0.16, 'sine', 0.2, 0.1);
      blip(784, 0.3, 'sine', 0.22, 0.2);
    },
    fuelEmpty() {
      blip(330, 0.15, 'square', 0.1);
      blip(330, 0.15, 'square', 0.1, 0.18);
    },
  };
}
