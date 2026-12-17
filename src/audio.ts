import { Environment, available } from "./atmosphere";
import type { Campaign, Entry, Layer } from "./core";
import { blob } from "./db";
type Voice = {
  el: HTMLAudioElement;
  key: string;
  gain: number;
  timer?: number;
};
export class Mixer {
  slots: (Voice | undefined)[] = [];
  old: (Voice | undefined)[] = [];
  seq = [0, 0, 0];
  repeat = 1;
  shuffle = false;
  playlist = "";
  env: Environment;
  constructor(
    public c: Campaign,
    public redraw: () => void,
    public error: (e: unknown) => void,
  ) {
    this.env = new Environment(c, redraw, error);
  }
  applyAtmosphere(id: string) {
    const a = available(this.c).find((x) => x.id === id);
    if (!a) return;
    this.stop(1);
    this.env.apply(a.layers);
  }
  scene(e: Entry, manual = false) {
    if (manual || this.c.autoMusic) {
      if (e.preset) this.preset(e.preset);
      if (e.track && this.slots[0]?.key !== e.track) this.play(0, e.track);
    }
    if (e.atmosphere && (manual || this.c.autoAtmosphere))
      this.applyAtmosphere(e.atmosphere);
  }
  list() {
    return this.c.files.filter(
      (f) =>
        f.mime.startsWith("audio") &&
        (!f.role || f.role === "music") &&
        (!this.playlist || this.playlist === f.group),
    );
  }
  volume() {
    this.env.refresh();
    this.slots.forEach((v, i) => {
      if (v) v.el.volume = this.c.vol[3] * this.c.vol[i] * v.gain;
    });
  }
  dispose(v?: Voice) {
    if (!v) return;
    clearInterval(v.timer);
    v.el.onended = null;
    v.el.onerror = null;
    v.el.pause();
    URL.revokeObjectURL(v.el.src);
    v.el.removeAttribute("src");
    v.el.load();
  }
  fade(v: Voice, i: number, target: number) {
    clearInterval(v.timer);
    const start = v.gain;
    let t = 0;
    v.timer = window.setInterval(() => {
      v.gain = Math.max(0, Math.min(1, start + ((target - start) * ++t) / 18));
      v.el.volume = v.gain * this.c.vol[i] * this.c.vol[3];
      if (t >= 18) {
        clearInterval(v.timer);
        if (!target) {
          this.dispose(v);
          if (this.old[i] === v) this.old[i] = undefined;
        }
      }
    }, 40);
  }
  stop(i: number, soft = false) {
    this.seq[i]++;
    this.dispose(this.old[i]);
    this.old[i] = undefined;
    const v = this.slots[i];
    if (v && soft) {
      this.old[i] = v;
      v.el.onended = null;
      this.fade(v, i, 0);
    } else this.dispose(v);
    this.slots[i] = undefined;
    this.redraw();
  }
  parked?: {
    layers: Layer[];
    channels: number[];
    cold?: { channel: number; key: string; time: number }[];
  };
  park() {
    if (this.parked) return;
    const layers = this.env.snapshot();
    this.env.rest();
    this.stop(2);
    const channels: number[] = [];
    for (const i of [0, 1]) {
      // Invalidate outstanding database reads and release outgoing crossfades.
      this.seq[i]++;
      this.dispose(this.old[i]);
      this.old[i] = undefined;
      const voice = this.slots[i];
      if (!voice || voice.el.paused) continue;
      clearInterval(voice.timer);
      voice.el.pause();
      channels.push(i);
    }
    if (layers.length || channels.length) this.parked = { layers, channels };
    this.redraw();
  }
  wake() {
    const paused = this.parked;
    if (!paused) return;
    this.parked = undefined;
    if (paused.cold) {
      this.env.apply(paused.layers);
      for (const f of paused.cold) void this.play(f.channel, f.key, f.time);
      this.redraw();
      return;
    }
    for (const i of paused.channels) {
      const v = this.slots[i];
      if (!v) continue;
      const seq = this.seq[i];
      v.gain = 0;
      v.el.volume = 0;
      v.el
        .play()
        .then(() => {
          if (seq === this.seq[i]) this.fade(v, i, 1);
        })
        .catch((e) => {
          if (seq === this.seq[i]) this.error(e);
        });
    }
    this.env.apply(paused.layers);
    this.redraw();
  }
  silence() {
    this.parked = undefined;
    this.env.clear();
    for (let i = 0; i < 3; i++) this.stop(i);
  }
  async play(i: number, key: string, offset = 0) {
    if (i === 2) this.env.stopCue();
    if (i === 1 && key) this.env.apply([]);
    if (!key) return this.stop(i, true);
    let seq = ++this.seq[i];
    try {
      const data = await blob(this.c, key);
      if (seq !== this.seq[i]) return;
      this.stop(i, i !== 2);
      seq = this.seq[i];
      const el = new Audio(URL.createObjectURL(data)),
        v = { el, key, gain: i === 2 ? 1 : 0 };
      this.slots[i] = v;
      if (offset > 0) el.currentTime = offset;
      el.loop = i === 1 || (!i && this.repeat === 2);
      el.onended = () => {
        if (!i) this.next(1, true);
        else this.stop(i);
      };
      this.volume();
      this.redraw();
      await el.play();
      if (seq === this.seq[i] && this.slots[i] === v && i !== 2)
        this.fade(v, i, 1);
    } catch (e) {
      if (seq === this.seq[i]) {
        this.stop(i);
        this.error(e);
      }
    }
  }
  next(dir = 1, ended = false) {
    const list = this.list();
    if (!list.length) return this.stop(0);
    let n = list.findIndex((f) => f.id === this.slots[0]?.key) + dir;
    if (ended && !this.repeat && n >= list.length) return this.stop(0);
    if (this.shuffle) n = Math.floor(Math.random() * list.length);
    void this.play(0, list[(n + list.length) % list.length].id);
  }
  toggle() {
    const el = this.slots[0]?.el;
    if (!el) return this.next();
    if (el.paused) el.play().then(this.redraw).catch(this.error);
    else {
      el.pause();
      this.redraw();
    }
  }
  preset(k: string) {
    const p = this.c.presets.find((x) => x.id === k);
    if (p) {
      this.c.vol = [...p.vol];
      this.playlist = p.playlist || "";
      this.shuffle = p.shuffle ?? false;
      this.repeat = p.repeat ?? 1;
      this.volume();
      this.play(0, p.music);
      if (p.layers) this.env.apply(p.layers);
      this.play(1, p.ambient);
    }
  }
}
