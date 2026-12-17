import { tableSchema, type RollTable, type Campaign, item } from "./core";
import { logNote, currentScene } from "./chronicle";
export function parseTable(id: string, name: string, raw: string) {
  const rows = raw
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) => {
      const i = s.indexOf("|");
      return i < 0
        ? { text: s, weight: 1 }
        : { text: s.slice(i + 1).trim(), weight: Number(s.slice(0, i)) };
    });
  return tableSchema.safeParse({ name, id, rows });
}
export function drawRow(t: RollTable, rng = Math.random) {
  const total = t.rows.reduce((s, r) => s + r.weight, 0);
  const roll = 1 + Math.floor(rng() * total);
  let end = 0;
  for (const row of t.rows) {
    end += row.weight;
    if (roll <= end) return { total, roll, text: row.text };
  }
  throw Error("Пустая таблица");
}
export function keepRow(c: Campaign, t: RollTable, text: string, type: string) {
  if (!text.trim() || c.entries.length >= 20000)
    throw Error("Проверьте текст и лимит записей");
  if (type === "NPC" || type === "Локация") {
    const e = item("card", text.trim().split("\n")[0].slice(0, 100));
    e.type = type;
    e.text = text;
    e.tags = t.name;
    c.entries.push(e);
    currentScene(c)?.links.push(e.id);
    return e;
  }
  const e = logNote(c, type, text);
  e.tags = t.name;
  return e;
}
