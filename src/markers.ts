import {
  blocks,
  type Block,
  type Campaign,
  type Entry,
  type Marker,
} from "./core";
import { ru } from "./labels";
export const groups = [
  "Тип",
  "География",
  "Принадлежность",
  "Роль",
  "Статус",
  "Теги",
];
const palette = [
  "#b99ce4",
  "#7acfc2",
  "#e4af76",
  "#ec9695",
  "#b4d485",
  "#a4c6ec",
];
export function initMarkers(c: Campaign) {
  const catalog = (c.markers ??= []);
  const used = new Set(catalog.map((m) => m.id));
  const names = new Map(
    catalog.map((m) => [m.group + "\n" + (m.legacy ?? m.name), m]),
  );
  function ensure(group: string, name: string, mods: Block[] = []) {
    const k = group + "\n" + name;
    let m = names.get(k);
    if (!m) {
      const i = groups.indexOf(group);
      let n = catalog.length;
      while (used.has("m" + n)) n++;
      used.add("m" + n);
      m = {
        id: "m" + n,
        name,
        group,
        blocks: mods,
        color: palette[i],
        icon: ["◆", "⌖", "⚑", "✦", "●", "#"][i],
        legacy: name,
      };
      catalog.push(m);
      names.set(k, m);
    }
    return m.id;
  }
  if (!catalog.length) {
    for (const t of [...ru.card, "Регион", "Организация"])
      ensure(
        "Тип",
        t,
        ["Локация", "Город", "Государство", "Регион"].includes(t)
          ? ["Локация"]
          : ["Клан", "Фракция", "Организация"].includes(t)
            ? ["Фракция"]
            : [],
      );
    for (const t of [
      "Боевой",
      "Торговец",
      "Квестодатель",
      "Сюжетный",
      "Союзник",
      "Противник",
    ])
      ensure(
        "Роль",
        t,
        blocks.filter((b) => b === t),
      );
    for (const t of ["Жив", "Погиб", "Пропал", "Неизвестен"])
      ensure("Статус", t);
  }
  const sites = new Map<string, Entry | null>();
  for (const x of c.entries)
    if (
      x.kind === "card" &&
      [
        "Фракция",
        "Клан",
        "Организация",
        "Локация",
        "Регион",
        "Город",
        "Государство",
      ].includes(x.type)
    )
      sites.set(x.name, sites.has(x.name) ? null : x);
  const factions = c.entries.filter(
    (e) =>
      e.kind === "card" && ["Фракция", "Клан", "Организация"].includes(e.type),
  );
  for (const e of c.entries) {
    if (e.kind !== "card" || e.marks) continue;
    const ids = e.type ? [ensure("Тип", e.type)] : [];
    if (
      e.stats ||
      ["Существо", "Персонаж"].includes(e.type) ||
      e.sheet?.attacks?.length ||
      e.sheet?.hp != null
    )
      ids.push(ensure("Роль", "Боевой", ["Боевой"]));
    if (
      e.sheet?.voice ||
      e.sheet?.appearance ||
      e.sheet?.goal ||
      e.sheet?.secret
    )
      ids.push(ensure("Роль", "Сюжетный", ["Сюжетный"]));
    if (e.sheet?.faction) {
      const f = factions.filter((x) => x.name === e.sheet?.faction && x !== e);
      if (f.length === 1 && !e.links.includes(f[0].id)) e.links.push(f[0].id);
    }
    for (const t of e.tags
      .split(/[,;\n]/)
      .map((s) => s.trim())
      .filter(Boolean)) {
      const site = sites.get(t);
      if (site && site !== e) {
        if (!e.links.includes(site.id)) e.links.push(site.id);
        continue;
      }
      const role = names.get("Роль\n" + t) ?? names.get("Статус\n" + t);
      ids.push(role?.id ?? ensure("Теги", t));
    }
    e.marks = Array.from(new Set(ids));
  }
}
export function modules(c: Campaign, e: Entry) {
  const set = new Set(
    c.markers?.filter((m) => e.marks?.includes(m.id)).flatMap((m) => m.blocks),
  );
  return Array.from(new Set([...(c.order ?? []), ...blocks])).filter((b) =>
    set.has(b),
  );
}
export function catalog(c: Campaign): Marker[] {
  const rows = [...(c.markers ?? [])];
  const index = new Map(rows.map((m) => [m.id, m.blocks]));
  for (const e of c.entries) {
    if (e.kind !== "card") continue;
    const b = e.marks?.flatMap((k) => index.get(k) ?? []) ?? [];
    const faction = b.includes("Фракция");
    if (faction || b.includes("Локация"))
      rows.push({
        id: "@" + e.id,
        group: faction ? "Принадлежность" : "География",
        name: e.name,
        icon: faction ? "⚑" : "⌖",
        color: palette[faction ? 2 : 1],
        blocks: [],
      });
  }
  return rows;
}
export function assigned(e: Entry, m: Marker) {
  return m.id.startsWith("@")
    ? e.links.includes(m.id.slice(1))
    : !!e.marks?.includes(m.id);
}
export function toggle(c: Campaign, e: Entry, m: Marker) {
  const ref = m.id.startsWith("@"),
    k = ref ? m.id.slice(1) : m.id;
  const a = ref ? e.links : (e.marks ??= []);
  if (a.includes(k)) a.splice(a.indexOf(k), 1);
  else a.push(k);
  if (m.group === "Тип")
    e.type =
      c.markers?.find((x) => x.group === "Тип" && e.marks?.includes(x.id))
        ?.legacy ??
      c.markers?.find((x) => x.group === "Тип" && e.marks?.includes(x.id))
        ?.name ??
      "";
}
export function drop(c: Campaign, m: Marker) {
  for (const e of c.entries) if (e.marks?.includes(m.id)) toggle(c, e, m);
  c.markers = c.markers?.filter((x) => x.id !== m.id);
}
