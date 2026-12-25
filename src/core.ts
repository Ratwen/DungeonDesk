import { sheetSchema, actionSummary, mechanics } from "./sheet";
import { worldSchema, tick } from "./world";
import { z } from "zod";
export const id = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(12)), (v) =>
    v.toString(16).padStart(2, "0"),
  ).join("");
const str = z.string().max(500000),
  key = z.string().regex(/^[a-zA-Z0-9_-]{1,64}$/),
  num = z.number().int().min(-999999).max(999999);
const layer = z.object({
  key: z.string().regex(/^(?:@[a-z]+|[a-zA-Z0-9_-]{1,64})$/),
  level: z.number().min(0).max(1),
});
const atmosphere = z.object({
  id: key,
  name: str.min(1),
  layers: z.array(layer).max(4),
});
export type Layer = z.infer<typeof layer>;
export type Atmosphere = z.infer<typeof atmosphere>;
export const phases = [
  "В работе",
  "Отложено",
  "Выполнено",
  "Провалено",
] as const;
const outcome = z.object({
  id: key,
  text: z.string().max(4000),
  target: key.optional(),
  afterSession: key.optional(),
  state: z.enum(["waiting", "played", "cancelled"]),
  event: key.optional(),
});
export type Outcome = z.infer<typeof outcome>;
export const blocks = [
  "Сюжетный",
  "Торговец",
  "Квестодатель",
  "Локация",
  "Фракция",
  "Боевой",
] as const;
const block = z.enum(blocks);
export type Block = z.infer<typeof block>;
const marker = z.object({
  id: key,
  name: str.min(1),
  group: str.min(1),
  color: z.string().regex(/^#[0-9a-f]{6}$/i),
  icon: z.string().max(20),
  blocks: z.array(block),
  legacy: str.optional(),
});
export type Marker = z.infer<typeof marker>;
const entry = z.object({
  script: z
    .array(
      z.object({ kind: z.enum(["say", "note", "check", "choice"]), text: str }),
    )
    .optional(),
  marks: z.array(key).optional(),
  extra: z.record(str).optional(),
  routes: z.array(z.object({ to: key, when: str })).optional(),
  deadline: tick.optional(),
  worldDate: z.string().max(200).optional(),
  outcomes: z.array(outcome).max(40).optional(),
  phase: z.enum(phases).optional(),
  nextStep: str.optional(),
  thread: key.optional(),
  sceneRef: key.optional(),
  lastScene: key.optional(),
  doneAt: z.string().datetime().optional(),
  met: z.array(key).optional(),
  id: key,
  parent: str,
  kind: z.enum(["arc", "chapter", "session", "scene", "card", "note"]),
  name: str,
  text: str,
  read: str,
  secret: str,
  start: str,
  end: str,
  checks: str,
  reward: str,
  branches: str,
  type: str,
  tags: str,
  fields: str,
  sheet: sheetSchema.optional(),
  stats: z
    .object({ max: num.min(1), ac: num.min(0), init: num, actions: str })
    .optional(),
  gallery: z.array(key).optional(),
  links: z.array(key),
  tasks: z.array(z.object({ text: str, done: z.boolean() })),
  atmosphere: str.optional(),
  track: str.optional(),
  cue: str.optional(),
  panels: z
    .array(
      z.object({
        id: key,
        name: z.string().trim().min(1).max(64),
        buttons: z
          .array(
            z.object({
              key: layer.shape.key,
              label: z.string().trim().min(1).max(64),
            }),
          )
          .max(12),
      }),
    )
    .max(16)
    .optional(),
  activePanel: key.optional(),
  preset: str,
  image: str,
  template: str,
  date: str,
});
export type Entry = z.infer<typeof entry>;
export function item(kind: Entry["kind"], name: string, parent = ""): Entry {
  return {
    id: id(),
    kind,
    name,
    parent,
    text: "",
    read: "",
    secret: "",
    start: "",
    end: "",
    checks: "",
    reward: "",
    branches: "",
    type: kind === "card" ? "NPC" : "Заметка",
    tags: "",
    fields: "",
    links: [],
    tasks: [],
    preset: "",
    image: "",
    template: "",
    date: new Date().toISOString(),
  };
}
const actor = z.object({
  id: key,
  name: str,
  hp: num,
  max: num,
  temp: num,
  ac: num,
  init: num,
  status: str,
  duration: num,
  source: z.string().optional(),
  side: z.enum(["party", "enemy"]).optional(),
  level: num.min(1).max(20).optional(),
  xp: z.number().int().min(0).max(999999999).optional(),
  initiativeBonus: num.optional(),
  conSave: num.optional(),
  attacks: sheetSchema.shape.attacks,
  defenses: sheetSchema
    .pick({ resistant: true, immune: true, vulnerable: true })
    .optional(),
  actions: str.optional(),
  effects: z
    .array(z.object({ id: key, name: str, rounds: num.min(0) }))
    .optional(),
  hidden: z.boolean(),
  focus: z.boolean(),
});
export type Actor = z.infer<typeof actor>;
export const fighter = (name: string, init = 10, max = 10, ac = 12): Actor => ({
  id: id(),
  name,
  init,
  max,
  hp: max,
  temp: 0,
  ac,
  status: "",
  duration: 0,
  hidden: false,
  focus: false,
});
export function summon(b: Battle, e: Entry) {
  const s = e.stats;
  const a = fighter(e.name, s?.init, s?.max, s?.ac);
  a.source = e.id;
  const profile = e.sheet;
  if (profile) {
    const m = mechanics(profile, e.type === "Существо");
    a.initiativeBonus = m.init;
    a.conSave = m.saves[2];
    a.attacks = profile.attacks?.map((t) => ({ ...t }));
    const { resistant, immune, vulnerable } = profile;
    a.defenses = { resistant, immune, vulnerable };
    a.level = profile.level;
    a.xp = profile.xp;
  }
  a.hp = Math.min(a.max, profile?.hp ?? a.max);
  a.temp = profile?.temp ?? 0;
  a.status = profile?.conditions ?? "";
  a.actions = [s?.actions, profile && actionSummary(profile)]
    .filter(Boolean)
    .join("\n\n")
    .slice(0, 500000);
  let n = 1;
  while (b.actors.some((x) => x.name === a.name)) a.name = e.name + " " + ++n;
  b.actors.push(a);
  return a;
}
const battle = z.object({ round: num, current: str, actors: z.array(actor) });
export type Battle = z.infer<typeof battle>;
export const blank = (): Battle => ({ round: 1, current: "", actors: [] });
export function turn(b: Battle, dir: number) {
  const n = b.actors.length;
  if (!n) return;
  let i = b.actors.findIndex((a) => a.id === b.current);
  i = i < 0 ? 0 : i + dir;
  if (i < 0 && b.round === 1) return;
  if (i >= n) {
    b.round++;
    for (const a of b.actors) {
      if (a.duration > 0 && !--a.duration) a.status = "";
      if (a.effects)
        a.effects = a.effects.filter((f) => f.rounds === 0 || --f.rounds > 0);
    }
  }
  if (i < 0) b.round--;
  b.current = b.actors[(i + n) % n].id;
}
export function health(a: Actor, delta: number) {
  const shield = Math.min(a.temp, Math.max(0, -delta));
  a.temp -= shield;
  a.hp = Math.max(0, Math.min(a.max, a.hp + delta + shield));
}
export function roll(expr: string, mode = 0) {
  const m = /^(\d{0,3})d(4|6|8|10|12|20|100)([+-]\d{1,5})?$/i.exec(expr.trim());
  if (!m || +(m[1] || 1) < 1 || +m[1] > 100)
    throw Error("Пример броска — 2d6+3 (до 100 костей)");
  const once = () =>
    Array.from(
      { length: +(m[1] || 1) },
      () => 1 + Math.floor(Math.random() * +m[2]),
    );
  const sets = [once()];
  if (mode) sets.push(once());
  const totals = sets.map((s) => s.reduce((a, b) => a + b, Number(m[3] || 0)));
  return (
    expr +
    " " +
    (mode > 0 ? "↑" : mode < 0 ? "↓" : "") +
    sets.map((s) => "[" + s.join(", ") + "]").join(" / ") +
    " = " +
    (mode < 0 ? Math.min : Math.max)(...totals)
  );
}
const file = z.object({
  id: key,
  name: str,
  mime: z.enum([
    "audio/mpeg",
    "audio/wav",
    "audio/ogg",
    "audio/mp4",
    "audio/flac",
    "audio/webm",
    "image/png",
    "image/jpeg",
    "image/webp",
    "application/pdf",
    "text/plain",
    "text/markdown",
  ]),
  size: z.number().int().positive().max(536870912),
  role: z.enum(["music", "bed", "cue"]).optional(),
  group: str,
  tags: str,
  session: str,
  view: z
    .object({
      x: z.number(),
      y: z.number(),
      zoom: z.number().min(0.25).max(8),
      pins: z.array(
        z.object({
          x: z.number(),
          y: z.number(),
          name: str,
          note: str,
          category: str,
          link: str,
          hidden: z.boolean(),
        }),
      ),
    })
    .optional(),
});
export type Asset = z.infer<typeof file>;
const volume = z.array(z.number().min(0).max(1)).length(4);
export const attitudes = [
  "Нейтралитет",
  "Недоверие",
  "Вражда",
  "Доверие",
  "Союз",
  "Членство",
  "Долг",
] as const;
const relation = z.object({
  id: key,
  from: key,
  to: key.optional(),
  attitude: z.enum(attitudes),
  note: z.string().max(500),
});
export type Relation = z.infer<typeof relation>;
export const tableSchema = z.object({
  id: key,
  name: z.string().trim().min(1).max(80),
  rows: z
    .array(
      z.object({
        text: z
          .string()
          .trim()
          .min(1)
          .max(500)
          .regex(/^[^\n\r]+$/),
        weight: z.number().int().min(1).max(999),
      }),
    )
    .min(1)
    .max(500),
});
export type RollTable = z.infer<typeof tableSchema>;
export const schema = z.object({
  markers: z.array(marker).optional(),
  order: z.array(block).optional(),
  relations: z.array(relation).max(5000).optional(),
  sources: z
    .record(
      z
        .string()
        .regex(
          /^(NPC|Таверна|Лавка|Слух|Встреча)\.(name|role|voice|goal|text|secret)$/,
        ),
      key,
    )
    .optional(),
  tables: z.array(tableSchema).max(100).optional(),
  world: worldSchema.optional(),
  id: key,
  name: str.min(1),
  system: str,
  description: str,
  cover: str,
  archived: z.boolean(),
  entries: z.array(entry).max(20000),
  active: str,
  session: str,
  atmospheres: z.array(atmosphere).optional(),
  autoAtmosphere: z.boolean().optional(),
  autoMusic: z.boolean().optional(),
  live: z.boolean(),
  battle,
  templates: z.array(z.object({ id: key, name: str, battle })),
  rolls: z.array(str),
  files: z.array(file).max(5000),
  vol: volume,
  presets: z.array(
    z.object({
      id: key,
      name: str,
      music: str,
      ambient: str,
      layers: z.array(layer).max(4).optional(),
      vol: volume,
      playlist: str.optional(),
      repeat: z.number().int().min(0).max(2).optional(),
      shuffle: z.boolean().optional(),
    }),
  ),
  font: num.min(14).max(28),
});
export type Campaign = z.infer<typeof schema>;
export function create(name: string): Campaign {
  return {
    id: id(),
    name,
    system: "D&D 5e",
    description: "",
    cover: "",
    archived: false,
    entries: [],
    active: "",
    session: "",
    live: false,
    battle: blank(),
    templates: [],
    rolls: [],
    files: [],
    vol: [0.7, 0.5, 0.8, 0.8],
    presets: [],
    font: 17,
  };
}
export function demo() {
  const c = create("Дарук");
  c.description = "Восточное фэнтези. Тестовые материалы, не канон.";
  const arc = item("arc", "Пепел империи"),
    chapter = item("chapter", "Дорога на восток", arc.id),
    session = item("session", "Врата Дарука", chapter.id),
    s = item("scene", "У Нефритовых ворот", session.id),
    n = item("card", "Мэй Лин"),
    l = item("card", "Нефритовые ворота");
  n.text = "Смотрительница ворот. Ищет брата, пропавшего в ночь красной луны.";
  n.stats = {
    max: 24,
    ac: 14,
    init: 16,
    actions: "Зов караула · свистком вызывает смену.",
  };
  n.sheet = {
    species: "Человек",
    size: "Средний",
    kind: "Гуманоид",
    cr: "1",
    role: "Смотрительница ворот",
    faction: "Стража Дарука",
    voice: "Короткие фразы, говорит вполголоса",
    speed: "30 футов",
    languages: "Общий",
    scores: [14, 16, 12, 10, 14, 11],
    skills: Array.from({ length: 18 }, (_, i) => ({
      rank: [0, 10, 12].includes(i) ? 1 : 0,
    })),
    attacks: [
      {
        name: "Копьё",
        bonus: 4,
        damage: "1d6+2",
        type: "колющий",
        range: "5 футов",
        notes: "Двумя руками — 1d8+2.",
      },
    ],
    goal: "Найти брата",
    secret: "Узнаёт печать на свитке.",
  };
  n.tags = "стража, Дарук";
  l.type = "Локация";
  l.text = "Северный вход в столицу, над ущельем Белой реки.";
  n.links = [l.id];
  s.text =
    "Отряд прибывает к северной стене Дарука на закате. Стража перекрыла мост, и караваны ждут разрешения на вход.";
  s.read =
    "В тумане проступают изогнутые крыши сторожевых башен. Ветер приносит запах сандала. За воротами трижды звучит медный колокол.";
  s.secret =
    "Мэй Лин узнает печать на свитке. Если герои покажут её, она откроет боковую калитку.";
  s.tasks = [
    "Описать ворота и очередь караванов",
    "Познакомить отряд с Мэй Лин",
    "Выяснить причину закрытия моста",
  ].map((text, i) => ({ text, done: i === 0 }));
  s.checks = "Проницательность • СЛ 13 — заметить тревогу стражницы.";
  s.links = [n.id, l.id];
  const next = item("scene", "Рынок фонарей", session.id);
  s.atmosphere = "storm";
  s.cue = "@bell";
  next.atmosphere = "camp";
  next.text =
    "В толпе мелькает знакомая красная лента. След ведёт к чайному дому.";
  c.entries = [arc, chapter, session, s, next, n, l];
  c.session = session.id;
  c.active = s.id;
  c.live = true;
  c.battle.actors = [
    fighter("Кай Жэнь", 19, 32, 16),
    fighter("Мэй Лин", 16, 24, 14),
    fighter("Страж моста", 12, 18, 15),
    fighter("Шао", 8, 26, 13),
  ];
  c.battle.current = c.battle.actors[0].id;
  c.battle.actors[1].hp = 17;
  return c;
}
