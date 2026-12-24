import { expect, test } from "vitest";
import { demo, roll, turn, health, schema } from "../src/core";
import {
  archive,
  seal,
  split,
  join,
  validateFile,
  pack,
  inspect,
  failure,
} from "../src/db";
test("shield and healing cap", () => {
  const a = demo().battle.actors[0];
  a.temp = 4;
  health(a, -7);
  expect(a.hp).toBe(29);
  health(a, 99);
  expect(a.hp).toBe(32);
});
test("round effects", () => {
  const b = demo().battle,
    a = b.actors[0];
  a.duration = 1;
  a.status = "slow";
  for (let i = 0; i < 4; i++) turn(b, 1);
  expect(b.round).toBe(2);
  expect(a.status).toBe("");
  turn(b, -1);
  expect(b.round).toBe(1);
});
test("dice", () => {
  for (const n of [4, 6, 8, 10, 12, 20, 100])
    expect(roll("d" + n)).toContain(" = ");
  expect(roll("2d6+3", 1)).toContain("↑");
  expect(() => roll("999d6")).toThrow();
});
test("untrusted archive", async () => {
  const c = demo();
  const data = pack([c], []);
  expect((await inspect(data))[0].c.id).not.toBe(c.id);
  await expect(inspect(data.slice(0, -1))).rejects.toThrow();
  await expect(inspect(new Blob([data, "x"]))).rejects.toThrow();
  c.entries[3].parent = "bad";
  await expect(inspect(pack([c], []))).rejects.toThrow();
});
test("version and quota errors", async () => {
  await expect(
    inspect(
      new Blob([
        (await pack([demo()], []).text()).replace(
          '"version":9',
          '"version":99',
        ),
      ]),
    ),
  ).rejects.toThrow();
  expect(failure("QuotaExceededError")).toContain("места");
  expect(() => schema.parse({})).toThrow();
});
test("ordered multipart transfer and invalid file headers", async () => {
  const parts = split(pack([demo()], []), 512);
  expect((await inspect(await join([...parts].reverse())))[0].c.name).toBe(
    "Дарук",
  );
  await expect(join(parts.slice(1))).rejects.toThrow();
  await expect(
    validateFile(new Blob(["<html>"]), "image/png"),
  ).rejects.toThrow();
});
test("independent effects and legacy archives", async () => {
  const c = demo(),
    a = c.battle.actors[0];
  a.effects = [
    { name: "Сон", rounds: 1, id: "sleep" },
    { name: "Свет", rounds: 3, id: "light" },
    { name: "Аура", rounds: 0, id: "aura" },
  ];
  for (let n = 0; n < 4; n++) turn(c.battle, 1);
  expect(a.effects.map((e) => e.rounds)).toEqual([2, 0]);
  const legacy = (await pack([demo()], []).text()).replace(
    '"version":9',
    '"version":1',
  );
  expect((await inspect(new Blob([legacy])))[0].c.name).toBe("Дарук");
});
test("equal-length corruption is rejected before restoring", async () => {
  const c = demo();
  c.files.push({
    id: "doc",
    name: "file.txt",
    size: 4,
    mime: "text/plain",
    group: "",
    session: "",
    tags: "",
  });
  const data = await seal([c], [new Blob(["ABCD"])]);
  expect((await inspect(data))[0].files[0].data.size).toBe(4);
  await expect(inspect(new Blob([data.slice(0, -1), "E"]))).rejects.toThrow(
    "Контрольная сумма",
  );
});
import { beds, cues, renderTone, rate, type Tone } from "../src/synthesis";
import { factory, withoutFile } from "../src/atmosphere";
test("all built-in pads generate finite non-silent PCM without clipping", () => {
  for (const t of Object.keys({ ...beds, ...cues }) as Tone[]) {
    const samples = renderTone(t);
    let peak = 0,
      sum = 0;
    for (const x of samples) {
      peak = Math.max(peak, Math.abs(x));
      sum += x * x;
    }
    expect(peak).toBeLessThan(0.86);
    if (t in beds)
      expect(
        Math.abs(samples[0] - samples[samples.length - 1]),
        t,
      ).toBeLessThan(0.045);
    else expect(Math.abs(samples[samples.length - 1])).toBe(0);
    expect(Math.sqrt(sum / samples.length)).toBeGreaterThan(0.005);
    if (t in beds) {
      expect(samples.length).toBe(rate * 16);
      expect(Math.sqrt(sum / samples.length)).toBeLessThan(0.071);
    }
  }
});
test("atmosphere snapshots, file removal and archive round trip", async () => {
  const c = demo();
  c.atmospheres = [
    {
      id: "one",
      name: "Test",
      layers: [{ key: "file", level: 0.5 }, ...factory[0].layers],
    },
  ];
  c.entries[3].track = "file";
  c.entries[3].atmosphere = "one";
  withoutFile(c, "file");
  expect(c.atmospheres[0].layers).toEqual(factory[0].layers);
  const result = (await inspect(pack([c], [])))[0].c;
  expect(result.atmospheres).toEqual(c.atmospheres);
  expect(result.entries[3].track).toBe("");
});

test("session panels survive backups and reject missing cues", async () => {
  const c = demo(),
    e = c.entries.find((e) => e.kind === "session")!;
  e.panels = [
    {
      id: "gate",
      name: "Вход",
      buttons: [
        { key: "@bell", label: "Тревога" },
        { key: "file", label: "Шум" },
      ],
    },
  ];
  e.activePanel = "gate";
  await expect(inspect(pack([c], []))).rejects.toThrow("эффект панели");
  const compact = (await inspect(await archive([c], true)))[0].c;
  withoutFile(c, "file");
  expect(e.panels[0].buttons).toHaveLength(1);
  expect(compact.entries.find((x) => x.id === e.id)?.panels).toEqual(e.panels);
  expect((await inspect(pack([c], [])))[0].c.entries).toEqual(c.entries);
  e.activePanel = "lost";
  await expect(inspect(pack([c], []))).rejects.toThrow("панели");
});

import { BattleHistory } from "../src/memory";
test("battle history bounds serialized snapshots and preserves the latest undo", () => {
  const log = new BattleHistory(),
    battle = demo().battle;
  for (let i = 1; i <= 2000; i++) {
    battle.round = i;
    log.push(battle);
  }
  expect(log.length).toBe(30);
  battle.round = 0;
  expect(log.pop()?.round).toBe(2000);
  log.trim(1);
  expect(log.length).toBe(1);
  expect(log.pop()?.round).toBe(1999);
  expect(log.pop()).toBeUndefined();
});

import { mechanics, sheetSchema } from "../src/sheet";
import { summon, item, blank } from "../src/core";
test("ability modifiers, expertise, manual bonuses, CR and spells", () => {
  const sheet = {
    level: 5,
    scores: [9, 17, 14, 12, 16, 10],
    skills: Array.from({ length: 18 }, (_, i) => ({ rank: i === 12 ? 2 : 0 })),
    casting: 4,
  };
  expect(mechanics(sheet, false)).toMatchObject({
    pb: 3,
    passive: 19,
    init: 3,
    dc: 14,
    spellAttack: 6,
    modifiers: [-1, 3, 2, 1, 3, 0],
  });
  expect(mechanics({ ...sheet, cr: "1/4" }, true).pb).toBe(2);
  expect(mechanics({ ...sheet, cr: "30" }, true).pb).toBe(9);
  expect(
    mechanics({ ...sheet, proficiency: 4, spellDC: 18, passive: 13 }, false),
  ).toMatchObject({ passive: 13, dc: 18, spellAttack: 7 });
  expect(sheetSchema.safeParse({ scores: [31] }).success).toBe(false);
  expect(
    sheetSchema.safeParse({
      resources: [{ name: "Гнев", used: 4, max: 3, recharge: "" }],
    }).success,
  ).toBe(false);
});
test("sheet backups retain stats and summon independent actors, version 4 still imports", async () => {
  const c = demo(),
    e = item("card", "Ночной зверь");
  e.sheet = {
    hp: 4,
    temp: 2,
    conditions: "Яд",
    reactions: "Рывок",
    scores: [18, 15, 12, 6, 8, 7],
  };
  c.entries.push(e);
  const copy = (await inspect(await seal([c], [])))[0].c.entries.find(
    (x) => x.id === e.id,
  )!;
  expect(copy.sheet).toEqual(e.sheet);
  const actor = summon(blank(), copy);
  expect(actor).toMatchObject({ hp: 4, temp: 2, status: "Яд" });
  expect(actor.actions).toContain("Рывок");
  actor.hp = 0;
  expect(copy.sheet?.hp).toBe(4);
  const legacy = demo();
  for (const record of legacy.entries) delete record.sheet;
  const old = (await pack([legacy], []).text()).replace(
    '"version":9',
    '"version":4',
  );
  expect((await inspect(new Blob([old])))[0].c.name).toBe("Дарук");
});

import { bestiary, copyMonster } from "../src/bestiary";
import {
  assemble,
  budget,
  adjustedDamage,
  initiative,
  injure,
  reward,
  strike,
} from "../src/tactics";
test("SRD entries, attacks and detached copies", () => {
  expect(bestiary.length).toBe(18);
  for (const e of bestiary) {
    const copy = copyMonster(e);
    expect(copy.id).not.toBe(e.id);
    expect(copy.sheet).not.toBe(e.sheet);
    expect(sheetSchema.parse(copy.sheet).xp).toBeGreaterThan(0);
    const target = summon(blank(), copy);
    for (const a of copy.sheet!.attacks!)
      expect(strike(a, target, 0, () => 20).critical).toBe(true);
  }
});
test("mixed party budgets and missing costs", () => {
  const hero = item("card", "Бард");
  hero.sheet = { level: 5 };
  const wolf = bestiary.find((x) => x.name === "Волк")!;
  const groups = [
    { entry: hero, count: 1, party: true },
    { entry: wolf, count: 4, party: false },
  ];
  expect(budget(groups, 3, 1)).toMatchObject({
    heroes: 4,
    xp: 200,
    foes: 4,
    totals: [650, 975, 1400],
    tier: 0,
  });
  expect(budget(groups.slice(1), 4, 1).tier).toBe(0);
  expect(
    budget([{ entry: item("card", "X"), count: 1, party: false }], 1, 1)
      .missing,
  ).toHaveLength(1);
  hero.sheet.cr = "toString";
  expect(reward(hero)).toBeUndefined();
});
test("critical dice, automatic miss, exact damage types and focus", () => {
  const t = summon(blank(), bestiary.find((x) => x.name === "Скелет")!);
  const a = t.attacks![0];
  expect(adjustedDamage(t, "Дробящий", 1)).toBe(2);
  expect(adjustedDamage(t, "яд", 1)).toBe(0);
  expect(adjustedDamage(t, "ядовитый", 1)).toBe(1);
  expect(strike({ ...a, bonus: 100 }, t, 0, () => 1).hit).toBe(false);
  expect(
    strike({ ...a, bonus: -100 }, t, 0, (s) => (s === 20 ? 20 : 4)),
  ).toMatchObject({ damage: 11, critical: true });
  expect(() => strike({ ...a, damage: "bad" }, t, 0)).toThrow();
  t.focus = true;
  t.temp = 8;
  injure(t, 9, () => 7);
  expect(t.focus).toBe(false);
  expect(t.hp).toBe(12);
});
test("independent encounter snapshots, archive v6 and v5 import", async () => {
  const c = demo();
  c.battle = assemble([{ entry: bestiary[0], count: 2, party: false }], false);
  const [a, b] = c.battle.actors;
  a.attacks![0].name = "X";
  expect(b.attacks![0].name).not.toBe("X");
  initiative(c.battle, () => 10);
  expect(a.init).toBe(13);
  expect(c.battle.current).toBe(a.id);
  const copy = (await inspect(await seal([c], [])))[0].c;
  expect(copy.battle.actors[0].attacks![0].name).toBe("X");
  const old = (await pack([demo()], []).text()).replace(
    '"version":9',
    '"version":5',
  );
  expect((await inspect(new Blob([old])))[0].c.name).toBe("Дарук");
});

test("damage resistance rounds down before vulnerability and concentration caps at DC 30", () => {
  const target = summon(blank(), bestiary[1]);
  target.defenses = { resistant: "огонь; лёд", vulnerable: "лёд" };
  expect(adjustedDamage(target, "лёд", 5)).toBe(4);
  expect(adjustedDamage(target, "Огонь", 5)).toBe(2);
  target.focus = true;
  target.hp = target.max = 100;
  target.conSave = 10;
  expect(injure(target, 70, () => 20)).toContain("СЛ 30");
  expect(target.focus).toBe(true);
  injure(target, 30, () => 20);
  expect(target.focus).toBe(false);
});

import {
  logNote,
  progress,
  timeline,
  resumeScene,
  rememberScene,
  summary,
  saveRecap,
  detach,
  activeTrack,
} from "../src/chronicle";
test("recap reflects actual play, keeps secrets out and survives v7 backup", async () => {
  const c = demo(),
    scene = c.entries.find((e) => e.id === c.active)!,
    s = c.entries.find((e) => e.id === c.session)!;
  const n = logNote(c, "Решение", "Пойти на рынок");
  expect(n.sceneRef).toBe(scene.id);
  expect(summary(c, s.id)).not.toContain("Встречи");
  scene.met = [scene.links[0]];
  scene.doneAt = new Date().toISOString();
  c.active = c.entries.filter((e) => e.kind === "scene")[1].id;
  rememberScene(c);
  expect(resumeScene(c, s.id)?.id).toBe(c.active);
  const text = summary(c, s.id);
  expect(text).toContain("Пойти на рынок");
  expect(text).toContain("Встречи");
  expect(text).toContain("Остановились** · Рынок фонарей");
  expect(text).not.toContain(scene.secret);
  expect(text).not.toContain("Узнаёт печать");
  const r = saveRecap(c, s, text, "К чайному дому");
  saveRecap(c, s, text, "Обойти стражу", r);
  expect(c.entries.filter((e) => e.type === "Итоги сессии")).toHaveLength(1);
  expect(timeline(c, s.id)).toEqual([n]);
  const copy = (await inspect(await seal([c], [])))[0].c;
  expect(copy.entries.find((x) => x.id === r.id)?.nextStep).toBe(
    "Обойти стражу",
  );
  expect(resumeScene(copy, s.id)?.id).toBe(c.active);
});
test("quest status changes follow the playing session and deleted links detach", async () => {
  const c = demo(),
    line = logNote(c, "Сюжетная линия", "Пропажа"),
    q = logNote(c, "Задача", "Опросить стражу");
  q.thread = line.id;
  q.nextStep = "Найти офицера";
  const s = item("session", "День второй", c.entries[1].id);
  c.entries.push(s);
  c.session = s.id;
  expect(summary(c, s.id)).toContain("Найти офицера");
  progress(c, q, "Выполнено");
  progress(c, q, "Выполнено");
  expect(activeTrack(q)).toBe(false);
  expect(timeline(c, s.id)).toHaveLength(1);
  expect(timeline(c, s.id)[0].sceneRef).toBeUndefined();
  detach(c.entries, new Set([line.id]));
  expect(q.thread).toBeUndefined();
  const legacy = (await pack([demo()], []).text()).replace(
    '"version":9',
    '"version":6',
  );
  expect((await inspect(new Blob([legacy])))[0].c.name).toBe("Дарук");
});

import { addOutcome, due, resolveOutcome } from "../src/outcomes";
test("consequences trigger by linked card, session or scene and only played events enter recaps", async () => {
  const c = demo(),
    s = c.entries.find((e) => e.id === c.active)!,
    note = logNote(c, "Решение", "Взяли печать");
  const a = addOutcome(note),
    b = addOutcome(note),
    d = addOutcome(note);
  a.text = "Начнётся обыск";
  a.target = s.links[0];
  b.text = "Закрыты ворота";
  b.target = c.session;
  d.text = "Засада на рынке";
  d.target = c.entries.find((e) => e.name === "Рынок фонарей")!.id;
  expect(due(c).map((x) => x.o)).toEqual([a, b]);
  expect(summary(c, c.session)).not.toContain(a.text);
  c.active = d.target;
  expect(due(c).map((x) => x.o)).toEqual([b, d]);
  resolveOutcome(c, note, d);
  resolveOutcome(c, note, d);
  expect(timeline(c, c.session).filter((x) => x.text === d.text)).toHaveLength(
    1,
  );
  expect(summary(c, c.session)).toContain(d.text);
  const restored = (await inspect(await seal([c], [])))[0].c;
  expect(due(restored).map((x) => x.o.text)).toEqual([b.text]);
  detach(c.entries, new Set([a.target!, d.event!]));
  expect(d.event).toBeUndefined();
  expect(a.target).toBeUndefined();
  a.target = "invalid";
  await expect(inspect(pack([c], []))).rejects.toThrow("ссылка последствия");
  const old = (await pack([demo()], []).text()).replace(
    '"version":9',
    '"version":7',
  );
  expect((await inspect(new Blob([old])))[0].c.name).toBe("Дарук");
});

import {
  generate,
  keepIdea,
  kinds,
  settings,
  destinations,
  styles,
} from "../src/improv";
test("improv combinations archive cleanly and private hooks stay out of recaps", async () => {
  const c = demo(),
    scene = c.entries.find((e) => e.id === c.active)!;
  for (const place of settings)
    for (const kind of kinds)
      for (const i of styles.keys()) {
        const a = generate(kind, place, i, () => 0.999);
        expect(a.name.length).toBeGreaterThan(1);
        for (const as of destinations(kind)) {
          const e = keepIdea(c, a, as, true);
          if (e.kind === "card") expect(scene.links).toContain(e.id);
          else expect(e.parent).toBe(c.session);
          if (a.secret) expect(summary(c, c.session)).not.toContain(a.secret);
        }
      }
  expect((await inspect(await seal([c], [])))[0].c.entries.length).toBe(
    c.entries.length,
  );
  expect(c.active).toBe(scene.id);
  const loose = keepIdea(c, generate("NPC", "Город", 0), "NPC", false);
  expect(scene.links).not.toContain(loose.id);
  expect(() =>
    keepIdea(c, generate("Слух", "Город", 0), "NPC", true),
  ).toThrow();
});

import {
  newWorld,
  DAY,
  agenda,
  dismiss,
  moment,
  parts,
  parseMonths,
} from "../src/world";
test("world dates and deadlines survive archives and skip elapsed years", async () => {
  const c = demo(),
    w = (c.world = newWorld());
  const months = parseMonths("Туман 2\nДолгая ночь 3");
  if (!months.success) throw Error();
  w.months = months.data;
  expect(moment(w, 1, 0, 3, "00:00")).toBeUndefined();
  expect(moment(w, 1, 0, 1, "24:00")).toBeUndefined();
  expect(moment(w, 2, 1, 1, "12:00")).toBe(7.5 * DAY);
  expect(parts(w, 5 * DAY)).toEqual({
    year: 2,
    month: 0,
    day: 1,
    time: "00:00",
  });
  const task = logNote(c, "Задача", "Вернуться");
  task.deadline = DAY;
  w.events.push({ title: "Ярмарка", at: 0, yearly: true, id: "fair" });
  w.now = 12 * DAY;
  dismiss(w, w.events[0]);
  expect(agenda(c).map((x) => x.at)).toEqual([DAY, 15 * DAY]);
  expect((await inspect(pack([c], [])))[0].c.world).toEqual(w);
  const old = (await pack([demo()], []).text()).replace(
    '"version":9',
    '"version":8',
  );
  expect((await inspect(new Blob([old])))[0].c.world).toBeUndefined();
});

import { setRelation } from "../src/chronicle";
test("directional relationships, change history and archive validation", async () => {
  const c = demo(),
    [a, b] = c.entries.filter((e) => e.kind === "card");
  b.type = "Фракция";
  setRelation(c, { from: a.id, to: b.id, attitude: "Членство", note: "" });
  setRelation(c, { from: b.id, to: a.id, attitude: "Доверие", note: "" });
  setRelation(c, {
    from: b.id,
    to: a.id,
    attitude: "Недоверие",
    note: "Подозрение",
  });
  expect(c.relations).toHaveLength(2);
  expect(c.entries[c.entries.length - 1].text).toContain("Доверие → Недоверие");
  expect((await inspect(pack([c], [])))[0].c.relations).toEqual(c.relations);
  c.relations![0].to = a.id;
  await expect(inspect(pack([c], []))).rejects.toThrow("связь");
});

import { parseTable, drawRow } from "../src/tables";
test("weighted tables cover each interval and round-trip", async () => {
  const parsed = parseTable("road", "Дорога", "3 | Пыль\r\n\nТуман");
  if (!parsed.success) throw Error();
  const t = parsed.data;
  expect(drawRow(t, () => 0.749).text).toBe("Пыль");
  expect(drawRow(t, () => 0.75)).toEqual({ text: "Туман", total: 4, roll: 4 });
  for (const line of ["0 | a", "1.5 | b", "9999 | c", "3 | "])
    expect(parseTable("road", "Дорога", line).success).toBe(false);
  const c = demo();
  c.tables = [t];
  expect((await inspect(pack([c], [])))[0].c.tables).toEqual([t]);
});

import { generateFor } from "../src/improv";
test("gender, weighted field sources and sheet data survive backup", async () => {
  const c = demo();
  c.tables = [
    {
      id: "job",
      name: "Занятия",
      rows: [
        { text: "Проводник", weight: 3 },
        { text: "Капитан", weight: 1 },
      ],
    },
  ];
  c.sources = { "NPC.role": "job" };
  for (const i of styles.keys()) {
    const m = generateFor(c, "Имя", "Город", i, "Мужской", () => 0);
    const f = generateFor(c, "Имя", "Город", i, "Женский", () => 0);
    expect(m.name).not.toBe(f.name);
    expect(keepIdea(c, f, "NPC", false).sheet?.gender).toBe("Женский");
  }
  const a = generateFor(c, "NPC", "Город", 1, "Женский", () => 0.75);
  expect(a.role).toBe("Капитан");
  const e = keepIdea(c, a, "NPC", false);
  const copy = (await inspect(pack([c], [])))[0].c;
  expect(copy.sources).toEqual(c.sources);
  expect(copy.entries.find((x) => x.id === e.id)?.sheet?.gender).toBe(
    "Женский",
  );
  c.tables = [];
  await expect(inspect(pack([c], []))).rejects.toThrow("таблицы генератора");
});

test("soundscape presets use available layers and unique ids", () => {
  expect(new Set(factory.map((x) => x.id)).size).toBe(factory.length);
  for (const preset of factory) {
    expect(preset.layers.length).toBeLessThanOrEqual(4);
    for (const layer of preset.layers)
      expect(Object.hasOwnProperty.call(beds, layer.key.slice(1))).toBe(true);
  }
});

import {
  createPlan,
  nextSession,
  openThreads,
  prepReminders,
  previousRecap,
} from "../src/prep";
test("prep groups open work, preserves isolated tasks and previews without starting a session", async () => {
  const c = demo(),
    s = c.entries.find((e) => e.id === c.session)!,
    before = c.active;
  const line = logNote(c, "Сюжетная линия", "Река");
  const t = logNote(c, "Задача", "Мост");
  t.thread = line.id;
  t.phase = "Отложено";
  const done = logNote(c, "Задача", "Готово");
  done.phase = "Выполнено";
  const decision = logNote(c, "Решение", "В пути");
  const o = addOutcome(decision);
  o.text = "Вода поднимается";
  o.afterSession = s.id;
  const recap = saveRecap(c, s, "Итог", "Начало");
  expect(openThreads(c).groups[0].tasks).toEqual([t]);
  line.phase = "Провалено";
  expect(openThreads(c).loose).toEqual([t]);
  const next = createPlan(c, s.parent, "Переправа")!;
  expect(nextSession(c)).toBe(next.id);
  expect(previousRecap(c, next.id)).toBe(recap);
  expect(prepReminders(c, next.id).map((r) => r.o)).toEqual([o]);
  expect(prepReminders(c, s.id)).toHaveLength(0);
  expect([c.session, c.active, o.state]).toEqual([s.id, before, "waiting"]);
  next.links = [t.id];
  next.nextStep = "Встреча";
  next.tasks = [{ text: "Карта", done: false }];
  expect(
    (await inspect(pack([c], [])))[0].c.entries.find((e) => e.id === next.id),
  ).toEqual(next);
});

import { network, branches } from "../src/network";
test("graph groups reciprocal links, includes the party and filters each direction", () => {
  const c = demo();
  const npc = c.entries.find((e) => e.type === "NPC")!;
  const faction = item("card", "Стража");
  faction.type = "Фракция";
  c.entries.push(faction);
  setRelation(c, {
    from: npc.id,
    to: faction.id,
    attitude: "Членство",
    note: "",
  });
  setRelation(c, {
    from: faction.id,
    to: npc.id,
    attitude: "Недоверие",
    note: "",
  });
  setRelation(c, { from: npc.id, attitude: "Доверие", note: "" });
  const g = network(c);
  expect(branches(g, npc.id, "").map((b) => b.edges.length)).toEqual([2, 1]);
  expect(branches(g, npc.id, "Недоверие")[0].edges[0].from).toBe(faction.id);
  expect(branches(g, "", "")[0].id).toBe(npc.id);
  expect(branches(g, faction.id, "Союз")).toEqual([]);
  c.entries = c.entries.filter((e) => e !== faction);
  expect(branches(network(c), npc.id, "")).toHaveLength(1);
});

test("thread overview includes the latest change and completed count only for that thread", () => {
  const c = demo();
  const line = logNote(c, "Сюжетная линия", "Пропажа"),
    task = logNote(c, "Задача", "Осмотр");
  task.thread = line.id;
  progress(c, task, "Выполнено");
  logNote(c, "Событие", "Постороннее");
  const [g] = openThreads(c).groups;
  expect(g.tasks).toHaveLength(0);
  expect(g.completed).toBe(1);
  expect(g.recent?.text).toBe("Осмотр · Выполнено");
});

import { participants } from "../src/prep";
test("scene cast is unique and brings in pending consequences only for planned appearances", () => {
  const c = demo();
  const npc = c.entries.find((e) => e.type === "NPC")!;
  const next = createPlan(
    c,
    c.entries.find((e) => e.id === c.session)!.parent,
    "Новая",
  )!;
  const a = item("scene", "Берег", next.id),
    b = item("scene", "Мост", next.id);
  c.entries.push(a, b);
  const o = addOutcome(logNote(c, "Решение", "Нашли письмо"));
  o.target = npc.id;
  o.text = "Спросить о письме";
  expect(prepReminders(c, next.id)).toHaveLength(0);
  a.links = [npc.id, npc.id, "missing"];
  b.links = [npc.id];
  expect(
    participants([a, b], new Map(c.entries.map((e) => [e.id, e]))),
  ).toEqual([{ card: npc, appearances: [a, b] }]);
  expect(prepReminders(c, next.id)).toHaveLength(1);
  o.state = "cancelled";
  expect(prepReminders(c, next.id)).toHaveLength(0);
});

import {
  publish,
  readDisk,
  mediaFile,
  stamp,
  type Folder,
} from "../src/portable";
function usbMock() {
  const files = new Map<string, Blob>();
  const dir = {
    async getFileHandle(name: string, options?: { create: boolean }) {
      if (!files.has(name) && !options?.create)
        throw new DOMException("missing", "NotFoundError");
      return {
        getFile: async () => files.get(name),
        createWritable: async () => ({
          write: async (b: Blob) => files.set(name, b),
          close: async () => {},
        }),
      };
    },
  } as unknown as Folder;
  return { files, dir };
}
test("USB revisions reject stale writers, reuse media and recover the other slot after a torn write", async () => {
  const { files, dir } = usbMock(),
    c = demo(),
    asset = {
      id: "asset",
      name: "Карта.txt",
      mime: "text/plain" as const,
      size: 4,
      session: "",
      tags: "",
      group: "",
    };
  c.files.push(asset);
  let reads = 0;
  const load = async () => {
    reads++;
    return new Blob(["abcd"]);
  };
  const first = await publish(dir, c, undefined, load);
  expect(await stamp(c)).toBe(await stamp(first.campaign));
  c.name = "Другая глава";
  const second = await publish(dir, c, first, load);
  expect(reads).toBe(1);
  expect((await readDisk(dir)).current?.campaign.name).toBe(c.name);
  await expect(publish(dir, c, first, load)).rejects.toThrow("изменилась");
  files.set("desk-a.json", new Blob(["{"]));
  expect((await readDisk(dir)).current?.digest).toBe(first.digest);
  files.set("dd-" + second.media[0] + ".bin", new Blob(["abce"]));
  await expect(mediaFile(dir, asset, second.media[0])).rejects.toThrow(
    "Повреждён",
  );
  files.set("desk-b.json", new Blob(["bad"]));
  await expect(readDisk(dir)).rejects.toThrow("недоступны");
});
test("USB write failure cannot advance the previous checkpoint", async () => {
  const { dir } = usbMock(),
    c = demo();
  const fail = async () => {
    throw Error("removed");
  };
  const first = await publish(dir, c, undefined, fail);
  c.files.push({
    id: "a",
    name: "Фото",
    mime: "image/jpeg",
    size: 5,
    session: "",
    tags: "",
    group: "",
  });
  await expect(publish(dir, c, first, fail)).rejects.toThrow("removed");
  expect((await readDisk(dir)).current?.digest).toBe(first.digest);
});

import {
  initMarkers,
  modules,
  catalog,
  assigned,
  toggle,
  drop,
} from "../src/markers";
test("migration keeps legacy tags, IDs and linked media references across marker edits", async () => {
  const c = demo(),
    npc = c.entries.find((e) => e.type === "NPC")!,
    place = c.entries.find((e) => e.type === "Локация")!;
  const tags = npc.tags,
    links = npc.links.slice(),
    stats = npc.stats;
  initMarkers(c);
  const once = JSON.stringify(c);
  initMarkers(c);
  expect(JSON.stringify(c)).toBe(once);
  expect(npc.tags).toBe(tags);
  expect(npc.links).toEqual(links);
  place.name = "Новый город";
  expect(
    catalog(c).some((m) => assigned(npc, m) && m.name === place.name),
  ).toBe(true);
  const combat = c.markers!.find((m) => m.name === "Боевой")!;
  toggle(c, npc, combat);
  expect(modules(c, npc)).not.toContain("Боевой");
  toggle(c, npc, combat);
  expect(npc.stats).toEqual(stats);
  const another = { ...combat, id: "second", group: "Автор", name: "Гвардеец" };
  c.markers!.push(another);
  toggle(c, npc, another);
  expect(modules(c, npc).filter((b) => b === "Боевой")).toHaveLength(1);
  drop(c, combat);
  expect(modules(c, npc)).toContain("Боевой");
  const copy = (await inspect(await seal([c], [])))[0].c;
  expect(copy.markers).toEqual(c.markers);
  expect(copy.entries.find((x) => x.id === npc.id)?.marks).toEqual(npc.marks);
});

test("geography and memberships follow IDs across renames and reimport", async () => {
  const c = demo(),
    npc = c.entries.find((e) => e.type === "NPC")!;
  const factions = ["Охрана", "Маги"].map((name) => ({
    ...npc,
    sheet: undefined,
    stats: undefined,
    name,
    id: name === "Маги" ? "mages" : "guards",
    type: "Фракция",
    links: [],
    tags: "",
  }));
  c.entries.push(...factions);
  npc.tags = "Охрана, Нефритовые ворота, Торговец";
  initMarkers(c);
  toggle(c, npc, catalog(c).find((m) => m.id === "@mages")!);
  factions[0].name = "Караул";
  expect(npc.links.filter((k) => k === factions[0].id)).toHaveLength(1);
  const copy = (await inspect(await seal([c], [])))[0].c;
  expect(
    catalog(copy)
      .filter((m) => assigned(npc, m))
      .map((m) => m.name),
  ).toEqual(
    expect.arrayContaining(["Караул", "Маги", "Нефритовые ворота", "Торговец"]),
  );
  expect(npc.tags).toContain("Охрана");
});
