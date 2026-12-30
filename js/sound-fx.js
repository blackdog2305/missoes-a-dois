// Sons curtos sintetizados localmente via Web Audio API (sem arquivos MP3 extras).
class SoundFx {
  constructor() {
    this.ctx = null;
    this.enabled = true;
  }

  _ensure() {
    if (!this.enabled) return null;
    try {
      this.ctx = this.ctx || new (window.AudioContext || window.webkitAudioContext)();
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return this.ctx;
    } catch {
      return null;
    }
  }

  playClick() {
    const ctx = this._ensure();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(220, now + 0.04);
    gain.gain.setValueAtTime(0.06, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.05);
  }

  // Impacto grave + acorde quente ao chegar missão nova
  playNewMissionImpact() {
    const ctx = this._ensure();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Sub impact
    const sub = ctx.createOscillator();
    const subG = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(140, now);
    sub.frequency.exponentialRampToValueAtTime(42, now + 0.38);
    subG.gain.setValueAtTime(0.28, now);
    subG.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
    sub.connect(subG);
    subG.connect(ctx.destination);
    sub.start(now);
    sub.stop(now + 0.48);

    // Rising brass/chime interval
    [293.66, 369.99, 440.0].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sawtooth';
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(1200, now + i * 0.06);
      osc.frequency.setValueAtTime(freq, now + i * 0.06);
      g.gain.setValueAtTime(0.001, now + i * 0.06);
      g.gain.linearRampToValueAtTime(0.055, now + i * 0.06 + 0.04);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.72);
      osc.connect(filter);
      filter.connect(g);
      g.connect(ctx.destination);
      osc.start(now + i * 0.06);
      osc.stop(now + 0.76);
    });
  }

  // Fanfarra quente e curta ao confirmar "MISSÃO CUMPRIDA"
  playMissionComplete() {
    const ctx = this._ensure();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = [261.63, 329.63, 392.0, 523.25];
    notes.forEach((freq, i) => {
      const t = now + i * 0.09;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.14, t + 0.03);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.85);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.9);
    });
  }
}

export const soundFx = new SoundFx();
