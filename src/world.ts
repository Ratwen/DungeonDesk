import { z } from "zod";
import type { Campaign } from "./core";
export const DAY = 1440,
  MAX = 9999999999;
export const tick = z.number().int().min(0).max(MAX);
export const worldSchema = z.object({
  now: tick,
  months: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(40),
        days: z.number().int().min(1).max(100),
      }),
    )
    .min(1)
    .max(24),
  events: z
    .array(
      z.object({
        id: z.string().regex(/^[a-zA-Z0-9_-]{1,64}$/),
        title: z.string().trim().min(1).max(160),
        at: tick,
        yearly: z.boolean(),
      }),
    )
    .max(2000),
});
export type World = z.infer<typeof worldSchema>;
export function newWorld(): World {
  return {
    now: 480,
    months: [
      "Стужа",
      "Метель",
      "Оттепель",
      "Капель",
      "Цветение",
      "Солнцеворот",
      "Зной",
      "Жатва",
      "Листопад",
      "Туманы",
      "Заморозки",
      "Первый снег",
    ].map((name) => ({ name, days: 30 })),
    events: [],
  };
}
export const yearDays = (w: World) =>
  w.months.reduce((sum, m) => sum + m.days, 0);
export function parts(w: World, at: number) {
  const days = Math.floor(at / DAY),
    span = yearDays(w);
  let month = 0,
    offset = days % span;
  while (offset >= w.months[month].days) {
    offset -= w.months[month].days;
    month++;
  }
  return {
    year: Math.floor(days / span) + 1,
    month,
    day: offset + 1,
    time: clock(at),
  };
}
export function clock(at: number) {
  return [Math.floor((at % DAY) / 60), at % 60]
    .map((n) => String(n).padStart(2, "0"))
    .join(":");
}
export function dateLabel(w: World, at = w.now) {
  const p = parts(w, at);
  return (
    p.day + " · " + w.months[p.month].name + " · год " + p.year + " · " + p.time
  );
}
export function moment(
  w: World,
  year: number,
  month: number,
  day: number,
  time: string,
) {
  const [hour, min] = time.split(":").map(Number);
  if (
    !Number.isInteger(year) ||
    year < 1 ||
    !w.months[month] ||
    !Number.isInteger(day) ||
    day < 1 ||
    day > w.months[month].days ||
    !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)
  )
    return undefined;
  const days =
    (year - 1) * yearDays(w) +
    w.months.slice(0, month).reduce((s, m) => s + m.days, 0) +
    day -
    1;
  const at = days * DAY + hour * 60 + min;
  return at <= MAX ? at : undefined;
}
export function parseMonths(raw: string) {
  const months = raw
    .trim()
    .split("\n")
    .map((line) => {
      const m = /^(.+?)\s+(\d+)$/.exec(line.trim());
      return m ? { name: m[1], days: Number(m[2]) } : null;
    });
  return worldSchema.shape.months.safeParse(months);
}
export function agenda(c: Campaign) {
  const w = c.world;
  if (!w) return [];
  return [
    ...w.events.map((event) => ({
      title: event.title,
      at: event.at,
      event,
      task: undefined,
    })),
    ...c.entries.flatMap((task) =>
      task.kind === "note" &&
      ["Задача", "Сюжетная линия"].includes(task.type) &&
      (!task.phase || task.phase === "В работе") &&
      task.deadline !== undefined
        ? [{ title: task.name, at: task.deadline, task, event: undefined }]
        : [],
    ),
  ].sort((a, b) => a.at - b.at);
}
export function dismiss(w: World, event: World["events"][number]) {
  const period = yearDays(w) * DAY;
  const next =
    event.at + (Math.floor((w.now - event.at) / period) + 1) * period;
  if (event.yearly && event.at <= w.now && next <= MAX) event.at = next;
  else w.events = w.events.filter((e) => e !== event);
}
