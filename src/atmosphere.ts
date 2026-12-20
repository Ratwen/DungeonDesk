import { smallMemory, cachePut } from "./memory";
import { beds, cues, rate, renderTone, type Tone } from "./synthesis";
import { blob } from "./db";
import type { Campaign, Layer, Atmosphere } from "./core";
export const limit = 4;
export const factory: Atmosphere[] = [
  {
    id: "camp",
    name: "Ночной лагерь",
    layers: [
      { key: "@night", level: 0.55 },
      { key: "@fire", level: 0.83 },
      { key: "@wind", level: 0.22 },
    ],
  },
  {
    id: "trail",
    name: "Лесная тропа",
    layers: [
      { key: "@forest", level: 0.77 },
      { key: "@steps", level: 0.44 },
      { key: "@river", level: 0.28 },
    ],
  },
  {
    id: "grotto",
    name: "Грот",
    layers: [
      { key: "@cave", level: 0.91 },
      { key: "@river", level: 0.29 },
    ],
  },
  {
    id: "storm",
    name: "Непогода",
    layers: [
      { key: "@rain", level: 0.72 },
      { key: "@wind", level: 0.61 },
    ],
  },
  {
    id: "harbor",
    name: "Причал",
    layers: [
      { key: "@surf", level: 0.84 },
      { key: "@wind", level: 0.41 },
    ],
  },
  {
    id: "bog",
    name: "Топи",
    layers: [
      { key: "@marsh", level: 0.86 },
      { key: "@night", level: 0.44 },
    ],
  },
  {
    id: "abbey",
    name: "Обитель",
    layers: [
      { key: "@shrine", level: 0.79 },
      { key: "@rain", level: 0.28 },
    ],
  },
  {
    id: "village",
    name: "У мельницы",
    layers: [
      { key: "@mill", level: 0.71 },
      { key: "@river", level: 0.35 },
      { key: "@forest", level: 0.43 },
    ],
  },
  {
    id: "workshop",
    name: "Кузнечный двор",
    layers: [
      { key: "@forge", level: 0.7 },
      { key: "@fire", level: 0.59 },
    ],
  },
  {
    id: "voyage",
    name: "В открытом море",
    layers: [
      { key: "@ship", level: 0.8 },
      { key: "@surf", level: 0.54 },
      { key: "@wind", level: 0.3 },
    ],
  },
  {
    id: "shelter",
    name: "У камина",
    layers: [
      { key: "@roof", level: 0.66 },
      { key: "@fire", level: 0.65 },
      { key: "@clock", level: 0.25 },
    ],
  },
  {
    id: "frost",
    name: "Забытая крепость",
    layers: [
      { key: "@ruins", level: 0.7 },
      { key: "@blizzard", level: 0.45 },
    ],
  },
  { id: "quiet", name: "Без фона", layers: [] },
];
export function available(c: Campaign) {
  return [...factory, ...(c.atmospheres || [])];
}
export function layerName(c: Campaign, key: string) {
  return key.startsWith("@")
    ? beds[key.slice(1) as keyof typeof beds]
    : c.files.find((f) => f.id === key)?.name;
}
export function unlinkCue(c: Campaign, key: string) {
  for (const e of c.entries) {
    if (e.cue === key) e.cue = "";
    for (const p of e.panels ?? [])
      p.buttons = p.buttons.filter((b) => b.key !== key);
  }
}
export function withoutFile(c: Campaign, key: string) {
  unlinkCue(c, key);
  for (const a of c.atmospheres || [])
    a.layers = a.layers.filter((l) => l.key !== key);
  for (const p of c.presets) p.layers = p.layers?.filter((l) => l.key !== key);
  for (const e of c.entries) if (e.track === key) e.track = "";
}
type Playing = Layer & {
  src?: AudioBufferSourceNode;
  gain?: GainNode;
  el?: HTMLAudioElement;
  timer?: number;
  ramp?: number;
  factor?: number;
};
let context: AudioContext | undefined;
let worker: Worker | undefined;
let idleTimer: number | undefined;
function releaseWorker() {
  clearTimeout(idleTimer);
  if (loading.size) return;
  worker?.terminate();
  worker = undefined;
}
const cache = new Map<Tone, AudioBuffer>();
const loading = new Map<
  Tone,
  { resolve: (b: AudioBuffer) => void; reject: (e: unknown) => void }
>();
function complete(tone: Tone, audio: Float32Array) {
  const b = context!.createBuffer(1, audio.length, rate);
  b.getChannelData(0).set(audio);
  cachePut(cache, tone, b, smallMemory ? 2 : 6);
  loading.get(tone)?.resolve(b);
  loading.delete(tone);
}
export function clearSamples() {
  cache.clear();
  releaseWorker();
}
const jobs = new Map<Tone, Promise<AudioBuffer>>();
function sound(tone: Tone) {
  if (cache.has(tone)) return Promise.resolve(cache.get(tone)!);
  if (jobs.has(tone)) return jobs.get(tone)!;
  const job = new Promise<AudioBuffer>((resolve, reject) => {
    clearTimeout(idleTimer);
    loading.set(tone, { resolve, reject });
    if (typeof Worker === "undefined") {
      complete(tone, renderTone(tone));
      return;
    }
    if (!worker) {
      worker = new Worker(new URL("./synth.worker.ts", import.meta.url), {
        type: "module",
      });
      worker.onmessage = (e) => {
        try {
          complete(e.data.tone, e.data.audio);
        } catch (error) {
          loading.get(e.data.tone)?.reject(error);
        }
      };
      worker.onerror = () => {
        for (const pending of loading.values())
          pending.reject(Error("Не удалось создать звук"));
        loading.clear();
        worker?.terminate();
        worker = undefined;
      };
    }
    worker.postMessage(tone);
  }).finally(() => {
    jobs.delete(tone);
    loading.delete(tone);
    if (worker && !loading.size)
      idleTimer = window.setTimeout(releaseWorker, smallMemory ? 15000 : 60000);
  });
  jobs.set(tone, job);
  return job;
}
export class Environment {
  voices = new Map<string, Playing>();
  fades = new Map<string, Playing>();
  cue?: Playing;
  constructor(
    private c: Campaign,
    private draw: () => void,
    private error: (e: unknown) => void,
  ) {}
  snapshot() {
    return Array.from(this.voices.values(), ({ key, level }) => ({
      key,
      level,
    }));
  }
  private volume(v: Playing) {
    return this.c.vol[3] * this.c.vol[v === this.cue ? 2 : 1] * v.level;
  }
  private adjust(v: Playing, fade = 0.045) {
    const value = this.volume(v);
    if (v.el) v.el.volume = value * (v.factor ?? 1);
    if (v.gain && context) {
      const t = context.currentTime;
      v.gain.gain.cancelScheduledValues(t);
      v.gain.gain.setTargetAtTime(value, t, fade);
    }
  }
  refresh() {
    for (const v of this.voices.values()) this.adjust(v);
    if (this.cue) this.adjust(this.cue);
  }
  set(key: string, value: number) {
    const v = this.voices.get(key);
    if (v) {
      v.level = value;
      this.adjust(v);
      this.draw();
    }
  }
  private ramp(v: Playing, down = false) {
    clearInterval(v.ramp);
    const start = v.factor ?? 0;
    let n = 0;
    v.ramp = window.setInterval(() => {
      v.factor = start + (((down ? 0 : 1) - start) * ++n) / 12;
      this.adjust(v);
      if (n === 12) clearInterval(v.ramp);
    }, 40);
  }
  private dispose(v: Playing) {
    clearInterval(v.ramp);
    clearTimeout(v.timer);
    if (v.src) {
      v.src.onended = null;
      v.src.stop();
      v.src.disconnect();
      v.gain?.disconnect();
    }
    if (v.el) {
      v.el.pause();
      URL.revokeObjectURL(v.el.src);
      v.el.removeAttribute("src");
      v.el.load();
    }
  }
  private async start(v: Playing, once = false) {
    const current = () =>
      once ? this.cue === v : this.voices.get(v.key) === v;
    try {
      if (v.key.startsWith("@")) {
        const tone = v.key.slice(1) as Tone;
        if (!Object.prototype.hasOwnProperty.call(once ? cues : beds, tone))
          throw Error("Неизвестный звук");
        if (typeof AudioContext === "undefined")
          throw Error("Браузер не поддерживает Web Audio");
        context ??= new AudioContext();
        const ctx = context;
        if (ctx.state !== "running") await ctx.resume();
        if (!current()) return;
        const b = await sound(tone);
        if (!current()) return;
        const source = (v.src = ctx.createBufferSource()),
          gain = (v.gain = ctx.createGain());
        source.buffer = b;
        source.loop = !once;
        source.connect(gain);
        gain.connect(ctx.destination);
        gain.gain.value = once ? this.volume(v) : 0;
        if (!once) this.adjust(v, 0.18);
        source.onended = () => {
          if (current() && once) this.stopCue();
        };
        source.start();
      } else {
        const data = await blob(this.c, v.key);
        if (!current()) return;
        const el = (v.el = new Audio(URL.createObjectURL(data)));
        el.loop = true;
        v.factor = 0;
        this.adjust(v);
        await el.play();
        if (current()) this.ramp(v);
      }
      this.draw();
    } catch (e) {
      if (current()) {
        if (once) this.stopCue();
        else this.remove(v.key, true);
        this.error(e);
      }
    }
  }
  effect(t: keyof typeof cues) {
    this.stopCue();
    const v = (this.cue = { key: "@" + t, level: 0.9 });
    void this.start(v, true);
    this.draw();
  }
  stopCue() {
    if (this.cue) {
      this.dispose(this.cue);
      this.cue = undefined;
      this.draw();
    }
  }
  remove(key: string, now = false) {
    const v = this.voices.get(key);
    if (!v) return;
    this.voices.delete(key);
    if (!now && (v.el || v.gain)) {
      if (v.el) this.ramp(v, true);
      if (v.gain && context) {
        const t = context.currentTime;
        v.gain.gain.cancelScheduledValues(t);
        v.gain.gain.setTargetAtTime(0, t, 0.09);
      }
      if (this.fades.size >= limit) {
        const oldest = this.fades.values().next().value!;
        this.dispose(oldest);
        this.fades.delete(oldest.key);
      }
      this.fades.set(key, v);
      v.timer = window.setTimeout(() => {
        this.dispose(v);
        this.fades.delete(key);
      }, 520);
    } else this.dispose(v);
    this.draw();
  }
  toggle(key: string, level = 0.65) {
    if (this.voices.has(key)) return this.remove(key);
    if (this.voices.size >= limit)
      return this.error("Уже звучат четыре слоя. Отключите один из них.");
    const old = this.fades.get(key);
    if (old) {
      this.dispose(old);
      this.fades.delete(key);
    }
    const v = { key, level };
    this.voices.set(key, v);
    void this.start(v);
    this.draw();
  }
  apply(layers: Layer[]) {
    for (const key of this.voices.keys())
      if (!layers.some((l) => l.key === key)) this.remove(key);
    for (const l of layers) {
      if (this.voices.has(l.key)) this.set(l.key, l.level);
      else this.toggle(l.key, l.level);
    }
    // Preserve shared sources while matching the order in the destination mix.
    this.voices = new Map(
      layers.flatMap((l) => {
        const voice = this.voices.get(l.key);
        return voice ? [[l.key, voice] as const] : [];
      }),
    );
    this.draw();
  }
  rest() {
    this.clear();
    if (context?.state === "running") void context.suspend().catch(this.error);
  }
  clear() {
    this.stopCue();
    for (const voice of [...this.fades.values(), ...this.voices.values()])
      this.dispose(voice);
    this.fades.clear();
    this.voices.clear();
    this.draw();
  }
}
