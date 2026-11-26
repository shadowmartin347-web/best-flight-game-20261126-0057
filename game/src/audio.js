// Procedural audio: engine hum + wind, synthesized with WebAudio.
// No audio files, no network. Silent until the player interacts.
export function createAudio() {
  const audio = { ctx: null, engine: null, wind: null, started: false };
  audio.start = () => {
    if (audio.started) return;
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      const ctx = new Ctx();
      audio.ctx = ctx;
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.value = 55;
      const osc2 = ctx.createOscillator();
      osc2.type = 'square';
      osc2.frequency.value = 110;
      const gain = ctx.createGain();
      gain.gain.value = 0.0;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 420;
      osc.connect(filter); osc2.connect(filter);
      filter.connect(gain); gain.connect(ctx.destination);
      osc.start(); osc2.start();
      // Wind: looped noise buffer through a bandpass.
      const len = ctx.sampleRate * 2;
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      const noise = ctx.createBufferSource();
      noise.buffer = buf; noise.loop = true;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass'; bp.frequency.value = 600; bp.Q.value = 0.6;
      const windGain = ctx.createGain();
      windGain.gain.value = 0.0;
      noise.connect(bp); bp.connect(windGain); windGain.connect(ctx.destination);
      noise.start();
      audio.engine = { osc, osc2, gain, filter };
      audio.wind = { gain: windGain, filter: bp };
      audio.started = true;
    } catch (e) {
      audio.started = false;
    }
  };
  audio.update = (throttle, speedKts, airborne) => {
    if (!audio.started || !audio.engine) return;
    const t = audio.ctx.currentTime;
    const base = 42 + throttle * 58 + speedKts * 0.12;
    audio.engine.osc.frequency.setTargetAtTime(base, t, 0.08);
    audio.engine.osc2.frequency.setTargetAtTime(base * 2, t, 0.08);
    audio.engine.gain.gain.setTargetAtTime(airborne ? 0.02 + throttle * 0.05 : 0.015 + throttle * 0.02, t, 0.1);
    audio.engine.filter.frequency.setTargetAtTime(300 + throttle * 700, t, 0.1);
    audio.wind.gain.gain.setTargetAtTime(Math.min(0.06, speedKts * 0.0004), t, 0.2);
    audio.wind.filter.frequency.setTargetAtTime(400 + speedKts * 4, t, 0.2);
  };
  audio.stop = () => {
    if (audio.ctx) audio.ctx.close().catch(() => {});
    audio.started = false;
  };
  return audio;
}
