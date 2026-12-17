import { z } from "zod";
import type { Mixer } from "./audio";
import { beds } from "./synthesis";
const key = "desk.resume.v1";
const id = z.string().max(64);
const state = z.object({
  campaign: id,
  page: z.number().int().min(0).max(8),
  fileId: id,
  selected: id,
  note: id,
  layers: z
    .array(
      z.object({ key: z.string().max(65), level: z.number().min(0).max(1) }),
    )
    .max(4),
  files: z
    .array(
      z.object({
        channel: z.union([z.literal(0), z.literal(1)]),
        key: id,
        time: z.number().finite().nonnegative(),
      }),
    )
    .max(2),
});
let last = "";
export function checkpoint(
  mix: Mixer,
  page: number,
  fileId: string,
  selected: string,
  note: string,
) {
  const parked = mix.parked;
  const layers = parked?.layers ?? mix.env.snapshot();
  const files =
    parked?.cold ??
    [0, 1].flatMap((channel) => {
      const voice = mix.slots[channel];
      if (
        !voice ||
        !(parked ? parked.channels.includes(channel) : !voice.el.paused)
      )
        return [];
      return [
        { channel, key: voice.key, time: Math.floor(voice.el.currentTime) },
      ];
    });
  const text = JSON.stringify({
    campaign: mix.c.id,
    page,
    fileId,
    selected,
    note,
    layers,
    files,
  });
  if (text === last) return;
  try {
    localStorage.setItem(key, text);
    last = text;
  } catch {
    // Never let a failed checkpoint block the actual campaign write.
    try {
      localStorage.removeItem(key);
    } catch {
      /* storage disabled */
    }
  }
}
export function recover(mix: Mixer) {
  try {
    const result = state.safeParse(
      JSON.parse(localStorage.getItem(key) ?? "null"),
    );
    const c = mix.c;
    if (!result.success || result.data.campaign !== c.id) return;
    const s = result.data;
    const layers = s.layers.filter((l) =>
      l.key.startsWith("@")
        ? Object.prototype.hasOwnProperty.call(beds, l.key.slice(1))
        : c.files.some((f) => f.id === l.key && f.role === "bed"),
    );
    const cold = s.files.filter((f) =>
      c.files.some((a) => a.id === f.key && a.mime.startsWith("audio/")),
    );
    if (layers.length || cold.length)
      mix.parked = { layers, channels: cold.map((f) => f.channel), cold };
    if (
      ![2, 3].includes(s.page) ||
      !c.files.some((f) => f.id === s.fileId && !f.mime.startsWith("audio/"))
    )
      s.fileId = "";
    if (
      !c.entries.some(
        (e) =>
          e.id === s.selected &&
          ((s.page === 1 && e.kind === "card") ||
            (s.page === 4 && e.kind === "note")),
      )
    )
      s.selected = "";
    if (!c.entries.some((e) => e.id === s.note && e.kind === "note"))
      s.note = "";
    return s;
  } catch {
    return;
  }
}
