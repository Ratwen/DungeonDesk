import { z } from "zod";
export const abilities = [
  "Сила",
  "Ловкость",
  "Телосложение",
  "Интеллект",
  "Мудрость",
  "Харизма",
];
export const skills: [string, number][] = [
  ["Атлетика", 0],
  ["Акробатика", 1],
  ["Ловкость рук", 1],
  ["Скрытность", 1],
  ["Магия", 3],
  ["История", 3],
  ["Расследование", 3],
  ["Природа", 3],
  ["Религия", 3],
  ["Уход за животными", 4],
  ["Проницательность", 4],
  ["Медицина", 4],
  ["Восприятие", 4],
  ["Выживание", 4],
  ["Обман", 5],
  ["Запугивание", 5],
  ["Выступление", 5],
  ["Убеждение", 5],
];
const text = z.string().max(20000),
  number = z.number().int().min(0).max(99999),
  bonus = z.number().int().min(-999).max(999);
const training = z.object({
  rank: z.number().int().min(0).max(2),
  override: bonus.optional(),
});
const pool = z
  .object({ max: number, used: number })
  .refine((v) => v.used <= v.max);
export const sheetSchema = z
  .object({
    player: text,
    species: text,
    background: text,
    profession: text,
    subclass: text,
    level: number.min(1).max(20),
    xp: number.max(999999999),
    size: text,
    kind: text,
    alignment: text,
    cr: text,
    habitat: text,
    treasure: text,
    gender: text,
    role: text,
    faction: text,
    attitude: text,
    goal: text,
    secret: text,
    voice: text,
    appearance: text,
    story: text,
    ideals: text,
    bonds: text,
    flaws: text,
    hp: number,
    temp: number,
    shield: z.boolean(),
    inspiration: z.boolean(),
    deathGood: number.max(3),
    deathBad: number.max(3),
    hitDice: text,
    spent: number,
    conditions: text,
    acNote: text,
    speed: text,
    initBonus: bonus,
    proficiency: bonus,
    passive: number,
    scores: z.array(number.min(1).max(30)).length(6),
    saves: z.array(training).length(6),
    skills: z.array(training).length(18),
    senses: text,
    languages: text,
    vulnerable: text,
    resistant: text,
    immune: text,
    conditionImmune: text,
    armor: text,
    weapons: text,
    tools: text,
    gear: text,
    attunement: text,
    coins: z.array(number.max(999999999)).length(5),
    traits: text,
    classFeatures: text,
    speciesTraits: text,
    feats: text,
    multiattack: text,
    bonusActions: text,
    reactions: text,
    legendary: text,
    legendaryResistance: text,
    lair: text,
    regional: text,
    tactics: text,
    attacks: z
      .array(
        z.object({
          name: text,
          bonus: bonus.optional(),
          dc: number.optional(),
          damage: text,
          type: text,
          range: text,
          notes: text,
        }),
      )
      .max(50),
    casting: number.max(5),
    spellDC: number,
    spellAttack: bonus,
    magic: text,
    slots: z.array(pool).length(9),
    spells: z
      .array(
        z.object({
          name: text,
          level: number.max(9),
          time: text,
          range: text,
          duration: text,
          components: text,
          concentration: z.boolean(),
          ritual: z.boolean(),
          notes: text,
        }),
      )
      .max(200),
    resources: z
      .array(
        z
          .object({ name: text, max: number, used: number, recharge: text })
          .refine((v) => v.used <= v.max),
      )
      .max(40),
  })
  .partial();
export type Sheet = z.infer<typeof sheetSchema>;
export function signed(n: number) {
  return (n >= 0 ? "+" : "") + n;
}
export const d20 = (n: number) => "1d20" + (n ? signed(n) : "");
export function mechanics(s: Sheet, monster: boolean) {
  const scores = s.scores ?? [10, 10, 10, 10, 10, 10];
  const modifiers = scores.map((n) => Math.floor((n - 10) / 2));
  const cr = s.cr?.trim();
  const rating =
    cr && /^(?:[0-9]+|1\/[248])$/.test(cr)
      ? cr.includes("/")
        ? 0
        : Number(cr)
      : undefined;
  const rank = monster ? rating : (s.level ?? rating);
  const pb =
    s.proficiency ??
    2 + Math.floor((Math.min(30, Math.max(1, rank ?? 1)) - 1) / 4);
  const total = (base: number, t?: z.infer<typeof training>) =>
    t?.override ?? base + pb * (t?.rank ?? 0);
  const checks = skills.map(([, a], i) => total(modifiers[a], s.skills?.[i]));
  const casting = s.casting === undefined ? undefined : modifiers[s.casting];
  return {
    scores,
    modifiers,
    pb,
    checks,
    saves: modifiers.map((m, i) => total(m, s.saves?.[i])),
    passive: s.passive ?? 10 + checks[12],
    init: s.initBonus ?? modifiers[1],
    casting,
    dc: s.spellDC ?? (casting === undefined ? undefined : 8 + pb + casting),
    spellAttack:
      s.spellAttack ?? (casting === undefined ? undefined : pb + casting),
  };
}
export function attackLine(a: NonNullable<Sheet["attacks"]>[number]) {
  return [
    a.name,
    a.bonus !== undefined ? signed(a.bonus) : "",
    a.dc !== undefined ? "СЛ " + a.dc : "",
    a.range,
    a.damage,
    a.type,
    a.notes,
  ]
    .filter(Boolean)
    .join(" · ");
}
export function actionSummary(s: Sheet) {
  return [
    ...(s.attacks ?? []).map(attackLine),
    ...[
      ["Скорость", s.speed],
      ["Особенности", s.traits],
      ["Иммунитеты к состояниям", s.conditionImmune],
      ["Чувства", s.senses],
      ["Мультиатака", s.multiattack],
      ["Бонусные действия", s.bonusActions],
      ["Реакции", s.reactions],
      ["Легендарные действия", s.legendary],
      ["Сопротивления", s.resistant],
      ["Иммунитеты", s.immune],
      ["Уязвимости", s.vulnerable],
    ]
      .filter((r) => r[1])
      .map((r) => r.join(" · ")),
  ].join("\n\n");
}
