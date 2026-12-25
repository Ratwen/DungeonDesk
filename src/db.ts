import { external, type Link } from "./drive";
import { android, exportAndroid } from "./android";
import { beds, cues } from "./synthesis";
import { initMarkers } from "./markers";
import Dexie, { type Table } from "dexie";
import { schema, id, type Campaign, type Asset } from "./core";
export type Snapshot = {
  id: string;
  campaign: string;
  name: string;
  created: number;
  data: Blob;
};
export type Staged = {
  slot: string;
  token: string;
  name: string;
  data: Blob;
  group?: string;
  count?: number;
  parts?: { index: number; data: Blob }[];
};
export const db = new Dexie("DungeonDesk") as Dexie & {
  portable: Table<Link, string>;
  snapshots: Table<Snapshot, string>;
  staged: Table<Staged, string>;
  previews: Table<
    {
      campaign: string;
      id: string;
      limit: number;
      created: number;
      data: Blob;
    },
    [string, string, number]
  >;
  campaigns: Table<Campaign, string>;
  files: Table<{ campaign: string; id: string; data: Blob }, [string, string]>;
};
db.version(1).stores({ campaigns: "id", files: "[campaign+id],campaign" });
db.version(2)
  .stores({ campaigns: "id", files: "[campaign+id],campaign" })
  .upgrade((tx) =>
    tx
      .table("campaigns")
      .toCollection()
      .modify((c: Campaign) => {
        c.autoMusic = false;
        for (const a of c.battle.actors) a.effects ??= [];
        for (const r of c.entries) r.gallery ??= [];
      }),
  );
db.version(3).stores({
  previews: "[campaign+id+limit],campaign,[campaign+id],created",
});
db.version(4).stores({ snapshots: "id,campaign,created", staged: "slot" });
db.version(5).stores({ portable: "id" });
// Derived images are disposable. A failed cache write must never block the map.
export async function cachePreview(
  campaign: string,
  id: string,
  limit: number,
  data: Blob,
) {
  if (data.size > 2 * 1024 * 1024) return;
  await db.transaction("rw", db.files, db.previews, db.portable, async () => {
    if (
      !(await db.portable.get(campaign)) &&
      !(await db.files.where("[campaign+id]").equals([campaign, id]).count())
    )
      return;
    await db.previews.put({ campaign, id, limit, data, created: Date.now() });
    const excess = (await db.previews.count()) - 16;
    if (excess > 0) await db.previews.orderBy("created").limit(excess).delete();
  });
}
export async function blob(c: Campaign, k: string) {
  const row = await db.files.get([c.id, k]);
  if (!row) return external(c, k);
  return row.data;
}
export function saveFile(data: Blob, name: string) {
  if (android) return exportAndroid(data, name);
  const a = document.createElement("a");
  a.href = URL.createObjectURL(data);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
// SHA-256 over an ordered sequence of 2 MiB block digests. File data stays in Blob storage.
export async function checksum(list: unknown, media: Blob) {
  if (!globalThis.crypto?.subtle)
    throw Error("Для проверки копии требуется HTTPS или localhost.");
  const step = 2 * 1024 * 1024,
    chunks: ArrayBuffer[] = [];
  const body = new Blob([JSON.stringify(list), media]);
  for (let start = 0; start < body.size; start += step) {
    const part = await body.slice(start, start + step).arrayBuffer();
    chunks.push(await crypto.subtle.digest("SHA-256", part));
  }
  const root = await crypto.subtle.digest(
    "SHA-256",
    await new Blob(chunks).arrayBuffer(),
  );
  return Array.from(new Uint8Array(root), (n) =>
    n.toString(16).padStart(2, "0"),
  ).join("");
}
export async function seal(list: Campaign[], parts: Blob[]) {
  const digest = await checksum(list, new Blob(parts));
  return pack(list, parts, digest);
}
export function pack(list: Campaign[], parts: Blob[], digest?: string) {
  const manifest = new Blob([
    JSON.stringify({
      format: "DungeonDesk",
      version: list.some(
        (c) => c.markers || c.entries.some((e) => e.routes || e.script),
      )
        ? 10
        : 9,
      list,
      digest,
    }),
  ]);
  if (manifest.size > 16777216)
    throw Error(
      "Метаданные превышают 16 МиБ. Экспортируйте кампании отдельно.",
    );
  return new Blob(
    [String(manifest.size).padStart(8, "0"), manifest, ...parts],
    { type: "application/octet-stream" },
  );
}
export function split(data: Blob, limit = 64 * 1024 * 1024) {
  const token = id(),
    count = Math.ceil(data.size / limit);
  if (count > 9999) throw Error("Слишком много частей");
  return Array.from(
    { length: count },
    (_, i) =>
      new Blob([
        "DDP1",
        token,
        String(i + 1).padStart(4, "0"),
        String(count).padStart(4, "0"),
        data.slice(i * limit, (i + 1) * limit),
      ]),
  );
}
export async function join(parts: Blob[]) {
  const rows = await Promise.all(
    parts.map(async (data) => ({ data, head: await data.slice(0, 36).text() })),
  );
  rows.sort((a, b) => a.head.localeCompare(b.head));
  if (
    !rows.length ||
    rows.some(
      ({ head }, i) =>
        !/^DDP1[a-f0-9]{24}\d{8}$/.test(head) ||
        head.slice(4, 28) !== rows[0].head.slice(4, 28) ||
        +head.slice(28, 32) !== i + 1 ||
        +head.slice(32) !== rows.length,
    )
  )
    throw Error("Выберите все части одной копии без повторов");
  return new Blob(rows.map((r) => r.data.slice(36)));
}
export async function archive(list: Campaign[], compact = false) {
  list = list.map((c) => schema.parse(c));
  const parts: Blob[] = [];
  if (compact)
    list = list.map((c) => ({
      ...c,
      files: [],
      cover: "",
      presets: [],
      atmospheres: c.atmospheres?.map((a) => ({
        ...a,
        layers: a.layers.filter((l) => l.key.startsWith("@")),
      })),
      entries: c.entries.map((e) => ({
        ...e,
        image: "",
        track: "",
        panels: e.panels?.map((p) => ({
          ...p,
          buttons: p.buttons.filter((b) => b.key.startsWith("@")),
        })),
        cue: e.cue?.startsWith("@") ? e.cue : "",
        gallery: [],
        preset: "",
      })),
    }));
  else
    for (const c of list)
      for (const f of c.files) parts.push(await blob(c, f.id));
  return seal(list, parts);
}
export async function backup(list: Campaign[], compact = false) {
  await saveFile(
    await archive(list, compact),
    (list.length === 1 ? list[0].name : "DungeonDesk") +
      (compact ? "-compact" : "") +
      ".ddesk",
  );
}
export function validateCampaign(raw: unknown) {
  const c = schema.parse(raw);

  for (const rows of [
    c.files,
    c.entries,
    c.battle.actors,
    c.presets,
    c.atmospheres || [],
    c.templates,
    c.world?.events ?? [],
    c.relations ?? [],
    c.tables ?? [],
  ])
    if (new Set(rows.map((r) => r.id)).size !== rows.length)
      throw Error("Повтор идентификатора");
  const tableIds = new Set(c.tables?.map((t) => t.id));
  if (Object.values(c.sources ?? {}).some((k) => !tableIds.has(k)))
    throw Error("Нет таблицы генератора");
  const cards = new Set(
    c.entries.filter((e) => e.kind === "card").map((e) => e.id),
  );
  const pairs = new Set<string>();
  for (const r of c.relations ?? []) {
    const pair = r.from + ":" + (r.to ?? "");
    if (
      !cards.has(r.from) ||
      (r.to && !cards.has(r.to)) ||
      r.from === r.to ||
      pairs.has(pair)
    )
      throw Error("Некорректная связь");
    pairs.add(pair);
  }
  const filesById = new Map(c.files.map((f) => [f.id, f]));
  for (const a of [...(c.atmospheres || []), ...c.presets]) {
    const layers = a.layers || [];
    if (new Set(layers.map((l) => l.key)).size !== layers.length)
      throw Error("Повтор слоя атмосферы");
    for (const l of layers) {
      if (
        l.key.startsWith("@")
          ? !Object.prototype.hasOwnProperty.call(beds, l.key.slice(1))
          : filesById.get(l.key)?.role !== "bed"
      )
        throw Error("Неизвестный слой атмосферы");
    }
  }
  for (const entry of c.entries) {
    const ids = new Set(entry.panels?.map((p) => p.id));
    if (
      (entry.panels && entry.kind !== "session") ||
      ids.size !== (entry.panels?.length ?? 0) ||
      (entry.activePanel && !ids.has(entry.activePanel))
    )
      throw Error("Повреждены панели сессии");
    for (const panel of entry.panels ?? [])
      for (const b of panel.buttons) {
        if (
          b.key.startsWith("@")
            ? !Object.prototype.hasOwnProperty.call(cues, b.key.slice(1))
            : filesById.get(b.key)?.role !== "cue"
        )
          throw Error("Неизвестный эффект панели");
      }
    if (
      entry.cue &&
      (entry.cue.startsWith("@")
        ? !Object.prototype.hasOwnProperty.call(cues, entry.cue.slice(1))
        : filesById.get(entry.cue)?.role !== "cue")
    )
      throw Error("Неизвестный эффект сцены");
    if (entry.track && !filesById.get(entry.track)?.mime.startsWith("audio"))
      throw Error("Отсутствует трек сцены");
  }
  const byId = new Map(c.entries.map((e) => [e.id, e.kind]));
  for (const e of c.entries) {
    if (e.outcomes) {
      if (
        e.kind !== "note" ||
        new Set(e.outcomes.map((o) => o.id)).size !== e.outcomes.length
      )
        throw Error("Повреждены последствия решения");
      for (const o of e.outcomes)
        if (
          (o.target &&
            !["scene", "session", "card"].includes(byId.get(o.target) ?? "")) ||
          (o.afterSession &&
            (o.target || byId.get(o.afterSession) !== "session")) ||
          (o.event && byId.get(o.event) !== "note")
        )
          throw Error("Повреждена ссылка последствия");
    }
    const parent = (
      { scene: "session", session: "chapter", chapter: "arc" } as Record<
        string,
        string
      >
    )[e.kind];
    if (parent && byId.get(e.parent) !== parent)
      throw Error("Повреждена иерархия");
  }
  return c;
}
export async function inspect(data: Blob) {
  const head = await data.slice(0, 8).text(),
    len = +head;
  if (!/^\d{8}$/.test(head) || len > 16777216 || len + 8 > data.size)
    throw Error("Неверный заголовок");
  const m = JSON.parse(await data.slice(8, len + 8).text());
  if (
    m.format !== "DungeonDesk" ||
    ![1, 2, 3, 4, 5, 6, 7, 8, 9, 10].includes(m.version) ||
    !Array.isArray(m.list) ||
    !m.list.length ||
    m.list.length > 500
  )
    throw Error("Неизвестный формат или версия");
  let pos = len + 8;
  const result = m.list.map((raw: unknown) => {
    const c = validateCampaign(raw);
    c.id = id();
    const files = c.files.map((f) => {
      const start = pos;
      pos += f.size;
      return { campaign: c.id, id: f.id, data: data.slice(start, pos, f.mime) };
    });
    return { c, files };
  }) as {
    c: Campaign;
    files: { campaign: string; id: string; data: Blob }[];
  }[];
  if (pos !== data.size) throw Error("Неверный размер архива");
  if (
    m.digest !== undefined &&
    (!/^[a-f0-9]{64}$/.test(m.digest) ||
      (await checksum(m.list, data.slice(len + 8))) !== m.digest)
  )
    throw Error("Контрольная сумма не совпадает. Восстановление отменено.");
  for (const r of result)
    for (const f of r.files) await validateFile(f.data, f.data.type);
  return result;
}
export async function stage(files: File[]): Promise<Staged> {
  const slot = "backup",
    token = id();
  if (files.length === 1 && !files[0].name.toLowerCase().endsWith(".ddpart")) {
    const entry = { slot, token, name: files[0].name, data: files[0].slice() };
    try {
      await db.staged.add(entry);
    } catch (e) {
      if (await db.staged.get(slot))
        throw Error("Сначала завершите предыдущий импорт в разделе «Кампании»");
      throw e;
    }
    return entry;
  }
  const chunks = await Promise.all(
    files.map(async (file) => {
      const h = await file.slice(0, 36).text();
      if (!/^DDP1[a-f0-9]{24}\d{8}$/.test(h))
        throw Error("Выберите части одной копии");
      const index = +h.slice(28, 32),
        count = +h.slice(32);
      if (index < 1 || index > count) throw Error("Неверный номер части");
      return { index, count, group: h.slice(4, 28), data: file.slice() };
    }),
  );
  return db.transaction("rw", db.staged, async () => {
    const entry: Staged = (await db.staged.get(slot)) ?? {
      slot,
      token,
      name: files[0].name,
      data: new Blob(),
      group: chunks[0].group,
      count: chunks[0].count,
      parts: [],
    };
    for (const part of chunks) {
      if (
        !entry.parts ||
        entry.group !== part.group ||
        entry.count !== part.count
      )
        throw Error(
          "Выберите части одной копии или отмените предыдущий импорт",
        );
      if (entry.parts.some((p) => p.index === part.index))
        throw Error("Эта часть уже загружена · " + part.index);
      entry.parts.push({ index: part.index, data: part.data });
    }
    entry.token = token;
    await db.staged.put(entry);
    return entry;
  });
}
export async function discard(token: string) {
  await db.transaction("rw", db.staged, async () => {
    if ((await db.staged.get("backup"))?.token !== token)
      throw Error("Состояние импорта изменилось");
    await db.staged.delete("backup");
  });
}
export async function restore(
  rows: Awaited<ReturnType<typeof inspect>>,
  token?: string,
) {
  await db.transaction("rw", db.campaigns, db.files, db.staged, async () => {
    if (token) await discard(token);
    for (const r of rows) {
      initMarkers(r.c);
      await db.campaigns.add(r.c);
      await db.files.bulkAdd(r.files);
    }
  });
}
export const types: Record<string, Asset["mime"]> = {
  mp3: "audio/mpeg",
  wav: "audio/wav",
  ogg: "audio/ogg",
  m4a: "audio/mp4",
  flac: "audio/flac",
  webm: "audio/webm",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  pdf: "application/pdf",
  txt: "text/plain",
  md: "text/markdown",
};
export async function validateFile(data: Blob, mime: string) {
  const header = new Uint8Array(await data.slice(0, 16).arrayBuffer());
  const h = String.fromCharCode(...header);
  const valid: Record<string, boolean> = {
    "image/png": h.startsWith("\x89PNG\r\n\x1a\n"),
    "image/jpeg": h.startsWith("\xff\xd8\xff"),
    "image/webp": h.startsWith("RIFF") && h.slice(8, 12) === "WEBP",
    "application/pdf": h.startsWith("%PDF-"),
    "audio/mpeg":
      h.startsWith("ID3") || (header[0] === 255 && (header[1] & 224) === 224),
    "audio/wav": h.startsWith("RIFF") && h.slice(8, 12) === "WAVE",
    "audio/ogg": h.startsWith("OggS"),
    "audio/flac": h.startsWith("fLaC"),
    "audio/webm": h.startsWith("\x1aE\xdf\xa3"),
    "audio/mp4": h.slice(4, 8) === "ftyp",
    "text/plain": data.size <= 500000,
    "text/markdown": data.size <= 500000,
  };
  if (!valid[mime]) throw Error("Содержимое не соответствует формату " + mime);
}
export function safeName(f: Asset) {
  const ext = Object.keys(types).find((k) => types[k] === f.mime)!;
  return (
    f.name
      .replace(/[\\/<>:"|?*\u202a-\u202e]/g, "_")
      .replace(/\.[^.]*$/, "")
      .slice(0, 100) +
    "." +
    ext
  );
}
export function failure(e: unknown) {
  return /quota/i.test(String(e))
    ? "Недостаточно места. Сохраните резервную копию и освободите место."
    : String(e).slice(0, 220);
}
