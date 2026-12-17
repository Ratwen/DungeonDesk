import {
  blank,
  summon,
  health,
  type Actor,
  type Battle,
  type Entry,
} from "./core";
// Per-character XP limits, 2024 DM's Toolbox. No group multiplier.
const limits = [
  [50, 75, 100],
  [100, 150, 200],
  [150, 225, 400],
  [250, 375, 500],
  [500, 750, 1100],
  [600, 1000, 1400],
  [750, 1300, 1700],
  [1000, 1700, 2100],
  [1300, 2000, 2600],
  [1600, 2300, 3100],
  [1900, 2900, 4100],
  [2200, 3700, 4700],
  [2600, 4200, 5400],
  [2900, 4900, 6200],
  [3300, 5400, 7800],
  [3800, 6100, 9800],
  [4500, 7200, 11700],
  [5000, 8700, 14200],
  [5500, 10700, 17200],
  [6400, 13200, 22000],
];
const xpByCR: Record<string, number> = {
  "1/8": 25,
  "1/4": 50,
  "1/2": 100,
  ...Object.fromEntries(
    [
      10, 200, 450, 700, 1100, 1800, 2300, 2900, 3900, 5000, 5900, 7200, 8400,
      10000, 11500, 13000, 15000, 18000, 20000, 22000, 25000, 33000, 41000,
      50000, 62000, 75000, 90000, 105000, 120000, 135000, 155000,
    ].map((xp, i) => [i, xp]),
  ),
};
export function reward(e: Entry): number | undefined {
  const cr = e.sheet?.cr?.trim() ?? "";
  return (
    e.sheet?.xp ??
    (Object.prototype.hasOwnProperty.call(xpByCR, cr) ? xpByCR[cr] : undefined)
  );
}
export type Group = { entry: Entry; count: number; party: boolean };
export function budget(groups: Group[], extra: number, level: number) {
  const totals = [0, 0, 0],
    missing: string[] = [];
  let heroes = extra,
    foes = 0,
    xp = 0;
  function include(n: number, l: number) {
    limits[l - 1].forEach((value, i) => (totals[i] += n * value));
  }
  if (extra) include(extra, level);
  for (const { entry, count, party } of groups) {
    if (party) {
      heroes += count;
      if (entry.sheet?.level) include(count, entry.sheet.level);
      else missing.push(entry.name + " · уровень");
    } else {
      foes += count;
      const cost = reward(entry);
      if (cost === undefined) missing.push(entry.name + " · XP или CR");
      else xp += cost * count;
    }
  }
  return {
    heroes,
    foes,
    xp,
    totals,
    missing,
    tier: totals.findIndex((n) => xp <= n),
  };
}
const die = (sides: number) => 1 + Math.floor(Math.random() * sides);
export function initiative(b: Battle, random = die) {
  for (const a of b.actors)
    if (a.initiativeBonus !== undefined)
      a.init = random(20) + a.initiativeBonus;
  b.actors.sort((a, b) => b.init - a.init);
  b.current = b.actors[0]?.id ?? "";
}
export function assemble(groups: Group[], randomize: boolean) {
  const b = blank();
  for (const g of groups)
    for (let i = 0; i < g.count; i++) {
      const a = summon(b, g.entry);
      a.side = g.party ? "party" : "enemy";
      if (!g.party) a.xp = reward(g.entry);
    }
  if (randomize) initiative(b);
  else {
    b.actors.sort((a, b) => b.init - a.init);
    b.current = b.actors[0]?.id ?? "";
  }
  return b;
}
export type Attack = NonNullable<Actor["attacks"]>[number];
export function adjustedDamage(target: Actor, type: string, damage: number) {
  const match = (s?: string) =>
    !!type.trim() &&
    s
      ?.toLowerCase()
      .split(/[,;\n]/)
      .some((v) => v.trim() === type.trim().toLowerCase());
  const d = target.defenses;
  if (match(d?.immune)) return 0;
  const afterResistance = match(d?.resistant) ? Math.floor(damage / 2) : damage;
  return match(d?.vulnerable) ? afterResistance * 2 : afterResistance;
}
export function strike(
  attack: Attack,
  target: Actor,
  mode: number,
  random = die,
) {
  const m = /^(\d{0,3})d(4|6|8|10|12|20|100)([+-]\d{1,5})?$/i.exec(
    attack.damage.trim(),
  );
  const count = Number(m?.[1] || 1);
  if (
    attack.bonus === undefined ||
    (!m && !/^\d{1,5}$/.test(attack.damage.trim())) ||
    count < 1 ||
    count > 100
  )
    throw Error(
      "Нужны бонус атаки и урон числом или формулой от 1 до 100 костей, например 2d6+3.",
    );
  const rolls = [random(20)];
  if (mode) rolls.push(random(20));
  const natural = mode < 0 ? Math.min(...rolls) : Math.max(...rolls);
  const total = natural + attack.bonus,
    critical = natural === 20,
    hit = critical || (natural !== 1 && total >= target.ac);
  const dice =
    hit && m
      ? Array.from({ length: count * (critical ? 2 : 1) }, () => random(+m[2]))
      : [];
  const damage = hit
    ? Math.max(
        0,
        dice.reduce(
          (a, b) => a + b,
          m ? Number(m[3] || 0) : Number(attack.damage),
        ),
      )
    : 0;
  return { rolls, natural, total, hit, critical, dice, damage };
}
export const focusDC = (damage: number) =>
  Math.min(30, Math.max(10, Math.floor(damage / 2)));
export function injure(a: Actor, damage: number, random = die) {
  health(a, -damage);
  if (!a.focus || damage <= 0) return "";
  if (!a.hp) {
    a.focus = false;
    return "Концентрация снята · 0 HP";
  }
  const dc = focusDC(damage),
    d = random(20),
    bonus = a.conSave ?? 0;
  a.focus = d + bonus >= dc;
  return (
    "Концентрация " +
    (a.focus ? "сохранена" : "потеряна") +
    " · d20 [" +
    d +
    "] · итог " +
    (d + bonus) +
    " против СЛ " +
    dc
  );
}
