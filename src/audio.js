export function createAudio() {
  let ctx = null;
  let master = null;
  let engineGain = null;
  let low = null;
  let mid = null;
  let filter = null;
  let roadGain = null;
  let roadFilter = null;
  let noiseBuffer = null;
  let muted = false;
  let stepClock = 0;

  function noise(duration = 1.2) {
    const length = Math.floor(ctx.sampleRate * duration);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < length; i += 1) {
      const white = Math.random() * 2 - 1;
      last = last * 0.96 + white * 0.04;
      data[i] = last * 3.2;
    }
    return buffer;
  }

  function ensure() {
    if (ctx) return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    ctx = new AudioCtx();
    master = ctx.createGain();
    master.gain.value = 0.28;
    master.connect(ctx.destination);

    noiseBuffer = noise(2);

    low = ctx.createOscillator();
    low.type = 'sine';
    low.frequency.value = 42;
    mid = ctx.createOscillator();
    mid.type = 'triangle';
    mid.frequency.value = 84;
    filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 220;
    filter.Q.value = 0.6;
    engineGain = ctx.createGain();
    engineGain.gain.value = 0;
    const midGain = ctx.createGain();
    midGain.gain.value = 0.35;
    low.connect(filter);
    mid.connect(midGain);
    midGain.connect(filter);
    filter.connect(engineGain);
    engineGain.connect(master);
    low.start();
    mid.start();

    const road = ctx.createBufferSource();
    road.buffer = noiseBuffer;
    road.loop = true;
    roadFilter = ctx.createBiquadFilter();
    roadFilter.type = 'bandpass';
    roadFilter.frequency.value = 800;
    roadFilter.Q.value = 0.4;
    roadGain = ctx.createGain();
    roadGain.gain.value = 0;
    road.connect(roadFilter);
    roadFilter.connect(roadGain);
    roadGain.connect(master);
    road.start();

    const bed = ctx.createBufferSource();
    bed.buffer = noiseBuffer;
    bed.loop = true;
    const bedFilter = ctx.createBiquadFilter();
    bedFilter.type = 'lowpass';
    bedFilter.frequency.value = 180;
    const bedGain = ctx.createGain();
    bedGain.gain.value = 0.015;
    bed.connect(bedFilter);
    bedFilter.connect(bedGain);
    bedGain.connect(master);
    bed.start();
  }

  function burst(freq, duration, volume, type = 'sine') {
    if (!ctx || muted) return;
    const tone = ctx.createOscillator();
    const amp = ctx.createGain();
    tone.type = type;
    tone.frequency.setValueAtTime(freq, ctx.currentTime);
    tone.frequency.exponentialRampToValueAtTime(Math.max(40, freq * 0.5), ctx.currentTime + duration);
    amp.gain.setValueAtTime(volume, ctx.currentTime);
    amp.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);
    tone.connect(amp);
    amp.connect(master);
    tone.start();
    tone.stop(ctx.currentTime + duration + 0.02);
  }

  function thud() {
    if (!ctx || muted) return;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer;
    const amp = ctx.createGain();
    const filt = ctx.createBiquadFilter();
    filt.type = 'lowpass';
    filt.frequency.value = 420;
    amp.gain.setValueAtTime(0.08, ctx.currentTime);
    amp.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.09);
    src.connect(filt);
    filt.connect(amp);
    amp.connect(master);
    src.start();
    src.stop(ctx.currentTime + 0.1);
  }

  return {
    resume() {
      ensure();
      return ctx.resume();
    },
    toggle() {
      muted = !muted;
      if (master) master.gain.value = muted ? 0 : 0.28;
      return muted;
    },
    get muted() {
      return muted;
    },
    door() {
      burst(120, 0.09, 0.05, 'triangle');
      thud();
    },
    setDriving(on, speed, throttle) {
      if (!engineGain || muted) return;
      const rate = Math.abs(speed);
      const rpm = 38 + rate * 3.1 + (throttle ? 16 : 0);
      engineGain.gain.value = on ? 0.045 + rate / 140 + (throttle ? 0.03 : 0) : 0;
      low.frequency.value = rpm;
      mid.frequency.value = rpm * 2.02;
      filter.frequency.value = 180 + rate * 22 + (throttle ? 90 : 0);
      roadGain.gain.value = on ? Math.min(0.05, rate / 400) : 0;
      roadFilter.frequency.value = 500 + rate * 30;
    },
    setPace(speed, dt) {
      if (!ctx || muted) return;
      if (speed < 0.45) {
        stepClock = 0;
        return;
      }
      stepClock += dt;
      const interval = Math.max(0.28, 0.62 - speed * 0.05);
      if (stepClock >= interval) {
        stepClock = 0;
        thud();
      }
    },
  };
}
