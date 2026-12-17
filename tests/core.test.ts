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
        (await pack([demo()], []).text()).replace('"version":4', '"version":9'),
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
    '"version":4',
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
