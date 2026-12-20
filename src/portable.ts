import { z } from "zod";
import { type Campaign, type Asset, id } from "./core";
import { checksum, validateCampaign, validateFile } from "./db";

const hash = z.string().regex(/^[0-9a-f]{64}$/);
const header = z.object({
  format: z.literal("DungeonDesk USB 1"),
  uid: z.string().regex(/^[a-f0-9]{24}$/),
  revision: z.number().int().positive().safe(),
  media: z.array(hash).max(20000),
  campaign: z.unknown(),
  digest: hash,
});
export type Disk = {
  uid: string;
  revision: number;
  media: string[];
  campaign: Campaign;
  digest: string;
};
export type Folder = FileSystemDirectoryHandle;
const slots = ["desk-a.json", "desk-b.json"];
const limit = 16 * 1024 * 1024;
const mediaName = (digest: string) => "dd-" + hash.parse(digest) + ".bin";
const absent = (e: unknown) => e instanceof Error && e.name === "NotFoundError";
export async function stamp(c: Campaign) {
  return checksum([{ ...validateCampaign(c), id: "local" }], new Blob());
}
export async function readDisk(folder: Folder) {
  const valid: Disk[] = [];
  let broken = false;
  for (const [i, name] of slots.entries()) {
    let file: File;
    try {
      file = await (await folder.getFileHandle(name)).getFile();
    } catch (e) {
      if (absent(e)) continue;
      throw e;
    }
    if (file.size > limit)
      throw Error("Слишком большой файл описания кампании");
    const text = await file.text();
    try {
      const { digest, ...payload } = header.parse(JSON.parse(text));
      if (
        payload.revision % 2 !== i ||
        (await checksum(payload, new Blob())) !== digest
      )
        throw Error();
      const campaign = validateCampaign(payload.campaign);
      if (
        campaign.id !== payload.uid ||
        campaign.files.length !== payload.media.length
      )
        throw Error();
      valid.push({ ...payload, digest, campaign });
    } catch {
      broken = true;
    }
  }
  if (!valid.length && broken)
    throw Error(
      "Обе версии на носителе недоступны. Сохраните локальную кампанию.",
    );
  if (valid.length === 2 && valid[0].uid !== valid[1].uid)
    throw Error("Обнаружены разные кампании в одной папке");
  const current = valid.sort((a, b) => b.revision - a.revision)[0] as
    | Disk
    | undefined;
  return { current, broken };
}
async function write(folder: Folder, name: string, data: Blob) {
  const file = await folder.getFileHandle(name, { create: true });
  const stream = await file.createWritable();
  try {
    await stream.write(data);
    await stream.close();
  } catch (e) {
    await stream.abort().catch(() => {});
    throw e;
  }
}
export async function mediaFile(
  folder: Folder,
  f: Asset,
  key: string,
  verify = true,
) {
  const file = await (await folder.getFileHandle(mediaName(key))).getFile();
  if (file.size !== f.size || (verify && (await checksum([], file)) !== key))
    throw Error("Повреждён файл · " + f.name);
  const data = file.slice(0, file.size, f.mime);
  await validateFile(data, f.mime);
  return data;
}
export function lookup(d: Disk) {
  return new Map(d.campaign.files.map((f, i) => [f.id, d.media[i]]));
}
export async function publish(
  folder: Folder,
  source: Campaign,
  base: Disk | undefined,
  load: (f: Asset) => Promise<Blob>,
) {
  const campaign = validateCampaign(source);
  const uid = base?.uid ?? id();
  campaign.id = uid;
  const media: string[] = [];
  const known = base && lookup(base);
  const revision = (base?.revision ?? 0) + 1;
  const check = async () => {
    const { current } = await readDisk(folder);
    if (current?.digest !== base?.digest)
      throw Error("Версия на флешке изменилась. Подключите папку заново.");
  };
  await check();
  for (const f of campaign.files) {
    let key = known?.get(f.id);
    if (!key) {
      const file = await load(f);
      if (file.size !== f.size) throw Error("Размер материала изменился");
      await validateFile(file, f.mime);
      key = await checksum([], file);
      let found = false;
      try {
        await mediaFile(folder, f, key);
        found = true;
      } catch (e) {
        if (!absent(e)) throw e;
      }
      if (!found) {
        await write(folder, mediaName(key), file);
        await mediaFile(folder, f, key);
      }
    }
    media.push(key);
  }
  const body = { format: "DungeonDesk USB 1", uid, revision, media, campaign };
  const digest = await checksum(body, new Blob());
  const data = new Blob([JSON.stringify({ ...body, digest })]);
  if (data.size > limit) throw Error("Описание кампании больше 16 МиБ");
  await check();
  await write(folder, slots[revision % 2], data);
  const { current } = await readDisk(folder);
  if (current?.digest !== digest)
    throw Error("Не удалось подтвердить запись на носитель");
  return current;
}
