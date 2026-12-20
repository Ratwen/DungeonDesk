import { type Campaign, type Entry, item } from "./core";
import { tracks, activeTrack } from "./chronicle";
import { consequences } from "./outcomes";

export function openThreads(c: Campaign) {
  const open = c.entries.filter(
    (e) => tracks(e) && (activeTrack(e) || e.phase === "Отложено"),
  );
  const lines = open.filter((e) => e.type === "Сюжетная линия");
  const children = new Map(lines.map((e) => [e.id, [] as Entry[]]));
  const loose: Entry[] = [];
  for (const e of open)
    if (e.type === "Задача") (children.get(e.thread ?? "") ?? loose).push(e);
  const recent = new Map<string, Entry>(),
    closed = new Map<string, number>();
  for (const e of c.entries) {
    if (e.kind !== "note" || !e.thread || !children.has(e.thread)) continue;
    if (e.type === "Задача") {
      if (e.phase === "Выполнено")
        closed.set(e.thread, (closed.get(e.thread) ?? 0) + 1);
      continue;
    }
    if (e.type !== "Событие" && e.type !== "Решение") continue;
    const last = recent.get(e.thread);
    if (!last || last.date <= e.date) recent.set(e.thread, e);
  }
  const groups = lines.map((line) => ({
    line,
    tasks: children.get(line.id)!,
    recent: recent.get(line.id),
    completed: closed.get(line.id) ?? 0,
  }));
  return { groups, loose, open };
}
export function previousRecap(c: Campaign, target: string) {
  if (target && !c.entries.some((e) => e.id === target && e.kind === "session"))
    return;
  const prior = new Map<string, number>();
  for (const e of c.entries) {
    if (e.id === target) break;
    if (e.kind === "session") prior.set(e.id, prior.size);
  }
  let recap: Entry | undefined;
  for (const e of c.entries) {
    if (e.kind !== "note" || e.type !== "Итоги сессии" || !prior.has(e.parent))
      continue;
    if (
      !recap ||
      prior.get(e.parent)! > prior.get(recap.parent)! ||
      (e.parent === recap.parent && e.date >= recap.date)
    )
      recap = e;
  }
  return recap;
}
export function prepReminders(c: Campaign, target: string) {
  const earlier = new Set<string>();
  for (const e of c.entries) {
    if (e.id === target) break;
    if (e.kind === "session") earlier.add(e.id);
  }
  const relevant = new Set([target]);
  for (const scene of c.entries)
    if (scene.kind === "scene" && scene.parent === target) {
      relevant.add(scene.id);
      for (const card of scene.links) relevant.add(card);
    }
  return consequences(c).filter(
    ({ o }) =>
      o.state === "waiting" &&
      ((o.target && relevant.has(o.target)) ||
        (o.afterSession && earlier.has(o.afterSession))),
  );
}
export function nextSession(c: Campaign) {
  const sessions = c.entries.filter((e) => e.kind === "session");
  const index = sessions.findIndex((s) => s.id === c.session);
  return sessions[index + 1]?.id ?? "";
}
export function createPlan(c: Campaign, chapter: string, title: string) {
  if (
    !title.trim() ||
    !c.entries.some((e) => e.kind === "chapter" && e.id === chapter) ||
    c.entries.length >= 20000
  )
    return;
  const session = item("session", title.trim(), chapter);
  c.entries.push(session);
  return session;
}

export function participants(scenes: Entry[], index: Map<string, Entry>) {
  const cast = new Map<Entry, Entry[]>();
  for (const scene of scenes)
    for (const id of new Set(scene.links)) {
      const card = index.get(id);
      if (card?.kind !== "card") continue;
      const appearances = cast.get(card);
      if (appearances) appearances.push(scene);
      else cast.set(card, [scene]);
    }
  return Array.from(cast, ([card, appearances]) => ({ card, appearances }));
}
