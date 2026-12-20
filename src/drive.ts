import { type Campaign, id } from "./core";
import { db, blob, failure } from "./db";
import {
  type Disk,
  type Folder,
  stamp,
  publish,
  readDisk,
  lookup,
  mediaFile,
} from "./portable";

export type Link = {
  id: string;
  uid: string;
  digest: string;
  local: string;
  revision: number;
  name: string;
  keys: [string, string][];
  fork?: boolean;
};
type Mount = { folder: Folder; base: Disk; lock: FileSystemWritableFileStream };
export const links = new Map<string, Link>();
const mounted = new Map<string, Mount>();
const readers = new Map<string, Folder>();
const messages = new Map<string, string>();
const timers = new Map<string, number>();
const queue = new Map<string, Promise<void>>();
const picker =
  typeof window === "undefined"
    ? undefined
    : (
        window as Window & {
          showDirectoryPicker?: (o: {
            mode: string;
            id: string;
          }) => Promise<Folder>;
        }
      ).showDirectoryPicker;
export const supported = !!picker;
export const pickFolder = () =>
  picker!.call(window, { mode: "readwrite", id: "dungeondesk" });
export const attached = (key: string) => mounted.has(key);
export const connected = () =>
  Array.from(mounted.keys())[0] as string | undefined;
export const writing = () => queue.size > 0 || timers.size > 0;
export let checking = "";
let redraw = () => {};
export async function initialize(fn: () => void) {
  redraw = fn;
  for (const link of await db.portable.toArray()) links.set(link.id, link);
}
export function status(key: string) {
  const link = links.get(key);
  if (!link) return "";
  if (link.fork) return "Конфликт · локальная ветка";
  if (messages.has(key)) return messages.get(key);
  if (!mounted.has(key)) return "Флешка не подключена · локальная копия";
  if (queue.has(key) || timers.has(key)) return "Запись на флешку…";
  return "На флешке · версия " + link.revision;
}
export async function external(c: Campaign, k: string) {
  const link = links.get(c.id),
    folder = readers.get(c.id);
  const entry = c.files.find((f) => f.id === k),
    key = link?.keys.find(([file]) => file === k)?.[1];
  if (!link || !entry || !key) throw Error("Файл недоступен");
  if (!folder) throw Error("Подключите флешку в разделе «Кампании»");
  try {
    return await mediaFile(folder, entry, key);
  } catch (e) {
    messages.set(c.id, "Проверьте носитель · " + entry.name);
    redraw();
    throw e;
  }
}
async function acquire(folder: Folder) {
  const file = await folder.getFileHandle("dd-lock", { create: true });
  try {
    return await file.createWritable({
      mode: "exclusive",
    } as FileSystemCreateWritableOptions);
  } catch {
    throw Error(
      "Папка занята или закрыта для записи. Завершите работу с ней в других окнах.",
    );
  }
}
async function info(c: Campaign, d: Disk, folder: Folder): Promise<Link> {
  return {
    id: c.id,
    uid: d.uid,
    revision: d.revision,
    local: await stamp(d.campaign),
    name: folder.name,
    digest: d.digest,
    keys: Array.from(lookup(d)),
  };
}
async function sync(key: string) {
  const m = mounted.get(key);
  if (!m) return;
  const c = await db.campaigns.get(key);
  if (!c) throw Error("Локальная копия недоступна");
  const link = links.get(key)!;
  const { current } = await readDisk(m.folder);
  if (current?.digest !== m.base.digest)
    throw Error("Флешка изменилась. Подключите папку заново.");
  if ((await stamp(c)) === link.local) return;
  const disk = await publish(m.folder, c, m.base, (f) => blob(c, f.id));
  const updated = await info(c, disk, m.folder);
  await db.transaction("rw", db.portable, db.files, async () => {
    await db.portable.put(updated);
    await db.files.bulkDelete(
      c.files
        .filter((f) => !link.keys.some(([k]) => k === f.id))
        .map((f) => [key, f.id] as [string, string]),
    );
  });
  m.base = disk;
  links.set(key, updated);
}
function cancel(key: string) {
  clearTimeout(timers.get(key));
  timers.delete(key);
}
export function changed(key: string) {
  if (!attached(key)) {
    if (links.has(key)) messages.delete(key);
    return;
  }
  cancel(key);
  timers.set(
    key,
    window.setTimeout(() => void flush(key).catch(() => {}), 1300),
  );
  redraw();
}
export async function release(key: string) {
  cancel(key);
  const m = mounted.get(key);
  mounted.delete(key);
  readers.delete(key);
  if (m) {
    for (const link of links.values())
      if (link.uid === m.base.uid) readers.delete(link.id);
    await m.lock.abort().catch(() => {});
  }
  redraw();
}
export function flush(key: string) {
  cancel(key);
  const task: Promise<void> = (queue.get(key) ?? Promise.resolve())
    .then(() => sync(key))
    .then(() => {
      messages.delete(key);
    })
    .catch(async (e) => {
      await release(key);
      messages.set(key, "Только локально · " + failure(e));
      throw e;
    })
    .finally(() => {
      if (queue.get(key) === task) queue.delete(key);
      redraw();
    });
  queue.set(key, task);
  redraw();
  return task;
}

export async function connect(folder: Folder, source?: Campaign) {
  if (connected()) throw Error("Сначала завершите запись текущей флешки");
  const existing = await readDisk(folder);
  if (source) {
    const dir = folder as Folder & { keys: () => AsyncIterable<string> };
    for await (const name of dir.keys())
      if (name !== "dd-lock")
        throw Error("Для создания выберите отдельную пустую папку на флешке.");
  } else if (!existing.current)
    throw Error("В этой папке нет кампании DungeonDesk");
  const old = Array.from(links.values()).find(
    (l) => !l.fork && l.uid === existing.current?.uid,
  );
  if (old && mounted.has(old.id))
    throw Error(
      "Кампания уже подключена. Перед повторным открытием завершите запись.",
    );
  const lock = await acquire(folder);
  let keep = false;
  try {
    const disk = source
      ? await publish(folder, source, undefined, (f) => blob(source, f.id))
      : existing.current!;
    if (!source && (await readDisk(folder)).current?.digest !== disk.digest)
      throw Error("Версия изменилась во время подключения");
    if (
      existing.broken &&
      !confirm(
        "Одна версия повреждена. Открыть проверенную версию № " +
          disk.revision +
          "?",
      )
    )
      return;
    const local = old && (await db.campaigns.get(old.id));
    const changedHere = local && (await stamp(local)) !== old!.local;
    const changedThere = old && old.digest !== disk.digest;
    const fork =
      old && changedThere && (changedHere || disk.revision <= old.revision);
    if (
      fork &&
      !confirm(
        "Версии разошлись. Сохранить местные правки отдельно и открыть версию флешки? Автоматического объединения не будет.",
      )
    )
      return;
    const key = old && !fork ? old.id : id();
    const c = local && !changedThere ? local : { ...disk.campaign, id: key };
    const link = await info(c, disk, folder);
    await db.transaction(
      "rw",
      db.portable,
      db.campaigns,
      db.previews,
      async () => {
        if (old && fork) await db.portable.update(old.id, { fork: true });
        if (!local || changedThere) {
          await db.campaigns.put(c);
          await db.previews.where("campaign").equals(key).delete();
        }
        await db.portable.put(link);
      },
    );
    if (fork && old) old.fork = true;
    for (const entry of links.values())
      if (entry.uid === disk.uid) readers.set(entry.id, folder);
    links.set(key, link);
    mounted.set(key, { base: disk, folder, lock });
    readers.set(key, folder);
    messages.delete(key);
    keep = true;
    if (changedHere && !changedThere) changed(key);
    return c;
  } finally {
    if (!keep) await lock.abort().catch(() => {});
  }
}
export async function disconnect(key: string) {
  await flush(key);
  const m = mounted.get(key);
  if (!m) throw Error("Подключите флешку заново");
  try {
    for (const [i, f] of m.base.campaign.files.entries()) {
      checking = "Проверка медиа · " + (i + 1) + " из " + m.base.media.length;
      redraw();
      await mediaFile(m.folder, f, m.base.media[i]);
    }
  } catch (e) {
    await release(key);
    messages.set(key, "Ошибка проверки носителя · " + failure(e));
    redraw();
    throw e;
  } finally {
    checking = "";
  }
  await release(key);
  messages.set(key, "Запись завершена · можно извлечь через систему");
  redraw();
}
