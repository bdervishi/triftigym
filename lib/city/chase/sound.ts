import { LEGS } from "./balance";
import type { Happening, Round } from "./round";
/** All sounds are calculated on the device, there is not a single sound file. */
const SCALE = [0, 2, 4, 7, 9], ROOT = 392, BEAT = 60 / 118, LOUD = 1.05;
const note = (step: number, root = ROOT) => root * 2 ** ((SCALE[((step % 5) + 5) % 5] + 12 * Math.floor(step / 5)) / 12);
const CHORDS = [[0, 4, 7], [-3, 0, 4], [-7, -3, 0], [-5, -1, 2]], BASS = [0, -3, -7, -5];
const half = (n: number, root: number) => root * 2 ** (n / 12);
export class Sound {
  private readonly out: GainNode; private readonly music: GainNode; private readonly wind: GainNode; private readonly air: BiquadFilterNode; private readonly hiss: AudioBuffer; private beat = 0; private due = 0; private tick = 0; private low = 0;
  constructor(readonly ctx: BaseAudioContext) {
    const press = ctx.createDynamicsCompressor(); press.threshold.value = -16; press.ratio.value = 5; press.connect(ctx.destination); this.out = ctx.createGain(); this.out.gain.value = LOUD; this.out.connect(press); this.music = ctx.createGain(); this.music.gain.value = .5; this.music.connect(this.out);
    this.hiss = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate); const d = this.hiss.getChannelData(0); let seed = 7; for (let i = 0; i < d.length; i++) { seed = seed * 16807 % 2147483647; d[i] = seed / 1073741824 - 1; }
    const blow = ctx.createBufferSource(); blow.buffer = this.hiss; blow.loop = true; this.air = ctx.createBiquadFilter(); this.air.type = "bandpass"; this.air.frequency.value = 400; this.air.Q.value = .6; this.wind = ctx.createGain(); this.wind.gain.value = 0; blow.connect(this.air).connect(this.wind).connect(this.out); blow.start();
  }
  quiet(on: boolean) { this.out.gain.setTargetAtTime(on ? 0 : LOUD, this.ctx.currentTime, .03); }
  private tone(freq: number, { at = 0, long = .2, type = "sine" as OscillatorType, loud = .2, to = freq, rise = .004, into = this.out as AudioNode } = {}) {
    const t = this.ctx.currentTime + at, o = this.ctx.createOscillator(), g = this.ctx.createGain(); o.type = type; o.frequency.setValueAtTime(freq, t); if (to !== freq) o.frequency.exponentialRampToValueAtTime(to, t + long); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(loud, t + rise); g.gain.exponentialRampToValueAtTime(.0008, t + Math.max(long, rise + .01)); o.connect(g).connect(into); o.start(t); o.stop(t + long + .05);
  }
  private noise(freq: number, { at = 0, long = .2, type = "bandpass" as BiquadFilterType, loud = .2, to = freq, q = .9, into = this.out as AudioNode } = {}) {
    const t = this.ctx.currentTime + at, s = this.ctx.createBufferSource(), f = this.ctx.createBiquadFilter(), g = this.ctx.createGain(); s.buffer = this.hiss; f.type = type; f.Q.value = q; f.frequency.setValueAtTime(freq, t); if (to !== freq) f.frequency.exponentialRampToValueAtTime(to, t + long); g.gain.setValueAtTime(loud, t); g.gain.exponentialRampToValueAtTime(.0008, t + long); s.connect(f).connect(g).connect(into); s.start(t, (freq * 7919 % 900) / 1000); s.stop(t + long + .02);
  }
  private boing(loud: number, at = 0) { this.tone(210, { at, long: .09, loud, to: 320 }); this.tone(300, { at: at + .07, long: .2, loud: loud * .8, to: 130 }); }
  private bell(at = 0) { for (const k of [0, .09]) for (const f of [2093, 2637, 4186]) this.tone(f, { at: at + k, long: .28, loud: .05 }); }

  play(e: Happening) {
    switch (e.type) {
      case "light": { const f = note(Math.min(14, (e.chain - 1) % 15)); this.tone(f, { long: .22, loud: .15, type: "triangle" }); this.tone(f * 2, { long: .34, loud: .06 }); if (e.chain % 12 === 0) [0, 2, 4].forEach((n, i) => this.tone(note(n + 5), { at: .05 + i * .05, long: .3, loud: .1, type: "triangle" })); break; }
      case "hop": this.tone(240, { long: .15, loud: .2, to: 560 }); this.noise(900, { long: .1, loud: .06, to: 2400 }); break;
      case "land": this.tone(110, { long: .12, loud: Math.min(.4, e.hard * .09), to: 55 }); this.noise(420, { long: .08, loud: .16, type: "lowpass" }); break;
      case "jump": [5, 7, 9].forEach((n, i) => this.tone(note(n), { at: i * .055, long: .24, loud: .13, type: "triangle" })); break;
      case "near": this.noise(700, { long: .28, loud: .5, to: 3200, q: 1.6 }); this.tone(note(7), { at: .08, long: .2, loud: .1, type: "triangle" }); break;
      case "carton": for (let i = 0; i < 5; i++) this.noise(500 + i * 260, { at: i * .035, long: .11, loud: .3 - i * .04, q: .7 }); this.tone(130, { long: .1, loud: .3, to: 70 }); break;
      case "hit":
        this.tone(150, { long: .26, loud: .5, to: 42 }); this.noise(e.by === "gate" || e.by === "door" || e.by === "car" ? 1900 : 600, { long: .2, loud: .42, to: 300 }); if (e.by === "ball") this.boing(.35); if (e.by === "door" || e.by === "car") for (const f of [523, 811, 1289]) this.tone(f, { long: .32, loud: .07, type: "square" });
        if (e.saved) for (const f of [1175, 1760]) this.tone(f, { at: .05, long: .5, loud: .12 }); break;
      case "warn": if (e.hazard.kind === "walker") this.bell(); else if (e.hazard.kind === "ball") { this.boing(.22); this.boing(.16, .3); } else for (const k of [0, .16]) this.tone(880, { at: k, long: .09, loud: .13, type: "square" }); break;
      case "act": if (e.hazard.kind === "door") { this.noise(340, { long: .12, loud: .4, type: "lowpass" }); this.tone(190, { long: .08, loud: .2, to: 120 }); } break;
      case "chain": this.tone(note(3), { long: .16, loud: .1, type: "triangle" }); this.tone(note(0), { at: .1, long: .26, loud: .1, type: "triangle" }); break;
      case "goal": [0, 2, 4, 5].forEach((n, i) => this.tone(note(n + 2), { at: i * .08, long: .4, loud: .15, type: "triangle" })); break;
      case "choose": for (const n of [0, 2, 4]) this.tone(note(n), { long: .9, loud: .08, rise: .05 }); break;
      case "leg": this.tone(note(5), { long: .25, loud: .15, type: "triangle" }); this.tone(note(7), { at: .1, long: .4, loud: .15, type: "triangle" }); break;
      case "won": [0, 2, 4, 5, 7, 9, 10].forEach((n, i) => { this.tone(note(n), { at: .25 + i * .09, long: .7, loud: .15, type: "triangle" }); this.tone(note(n) / 2, { at: .25 + i * .09, long: .7, loud: .08 }); }); break;
      case "lost": this.tone(900, { long: .1, loud: .2, to: 1500, type: "triangle" }); this.noise(3000, { at: .08, long: .07, loud: .25 }); [4, 2, 0, -3].forEach((n, i) => this.tone(note(n) / 2, { at: .25 + i * .17, long: .4, loud: .15, type: "triangle" })); break;
    }
  }
  /** Horn of a car that comes towards you in your lane. */
  horn() { for (const f of [349, 440]) this.tone(f, { long: .32, loud: .09, type: "sawtooth", rise: .02 }); }
  /** Called for every picture: wind and freewheel follow the speed, the music gains a layer on every leg. */
  update(dt: number, round: Round) {
    const now = this.ctx.currentTime, rides = round.phase === "ride", v = round.speed; this.wind.gain.setTargetAtTime(Math.min(.16, v * v * .0021), now, .12); this.air.frequency.setTargetAtTime(260 + v * 75, now, .12);
    this.tick += v * dt; if (this.tick > .62) { this.tick = 0; if (v > 1 && round.y <= 0) this.noise(3600, { long: .018, loud: .035, q: 3 }); }
    this.low = rides && round.thread < 25 ? this.low + dt : 0; if (this.low > .46) { this.low = .001; this.tone(74, { long: .16, loud: .42, to: 52 }); }
    if (this.due < now) this.due = now + .05; while (this.due < now + .14) { this.bar(this.due - now, round.phase === "choose" || round.phase === "turn" ? 0 : rides ? round.leg + 1 : -1); this.due += BEAT / 2; this.beat = (this.beat + 1) % 64; }
  }
  private bar(at: number, layers: number) {
    if (layers < 0) return; const into = this.music, k = this.beat % 8, chord = Math.floor(this.beat / 16); if (this.beat % 16 === 0) for (const n of CHORDS[chord]) this.tone(half(n, 196), { at, long: BEAT * 7.6, loud: .075, rise: .3, type: "triangle", into });
    if (!layers) return; const last = layers >= LEGS.length; if (k % 4 === 0 || last && k === 6) this.tone(130, { at, long: .16, loud: .5, to: 44, into });
    if (k % 2 === 0 || layers > 2) this.tone(half(BASS[chord] + (k === 6 ? 7 : k === 3 ? 12 : 0), 98), { at, long: .2, loud: .2, type: "triangle", into });
    if (layers > 1 && k % 2) this.noise(8200, { at, long: .04, loud: .09, into, q: .5 }); if (layers > 2 && k % 4 === 2) this.noise(1700, { at, long: .11, loud: .2, into, q: .6 });
    if (layers > 3 && (this.beat * 5) % 8 < 3) this.tone(half(CHORDS[chord][this.beat % 3] + 12, 196), { at, long: .16, loud: .07, type: "square", into });
  }
}
