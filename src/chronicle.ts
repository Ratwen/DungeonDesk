import { dateLabel } from "./world";
import { id, item, type Campaign, type Entry } from "./core";
export const tracks = (e: Entry) =>
  e.kind === "note" && (e.type === "Задача" || e.type === "Сюжетная линия");
export const activeTrack = (e: Entry) =>
  tracks(e) && (!e.phase || e.phase === "В работе");
export function currentScene(c: Campaign) {
  return c.entries.find(
    (e) => e.id === c.active && e.kind === "scene" && e.parent === c.session,
  );
}
export function resumeScene(c: Campaign, session: string) {
  const s = c.entries.find((e) => e.id === session);
  const scenes = c.entries.filter(
    (e) => e.kind === "scene" && e.parent === session,
  );
  return scenes.find((e) => e.id === s?.lastScene) ?? scenes[0];
}
export function rememberScene(c: Campaign) {
  const scene = currentScene(c);
  const session = c.entries.find(
    (e) => e.kind === "session" && e.id === c.session,
  );
  if (session && scene && c.live) session.lastScene = scene.id;
}
export function logNote(c: Campaign, type: string, text: string) {
  const n = item(
    "note",
    text.trim().split("\n")[0].slice(0, 80) || "Быстрая заметка",
    c.session,
  );
  n.type = type;
  if (c.world) n.worldDate = dateLabel(c.world);
  n.text = text;
  n.sceneRef = currentScene(c)?.id;
  c.entries.push(n);
  return n;
}
export function progress(
  c: Campaign,
  e: Entry,
  phase: NonNullable<Entry["phase"]>,
) {
  if (!tracks(e) || phase === (e.phase ?? "В работе")) return;
  e.phase = phase;
  const event = logNote(c, "Событие", e.name.slice(0, 490000) + " · " + phase);
  event.thread = e.type === "Задача" ? e.thread : e.id;
  event.links = [e.id];
}
export function detach(entries: Entry[], ids: Set<string>) {
  for (const e of entries) {
    for (const key of ["thread", "sceneRef", "lastScene"] as const)
      if (e[key] && ids.has(e[key]!)) delete e[key];
    for (const o of e.outcomes ?? []) {
      if (o.afterSession && ids.has(o.afterSession)) delete o.afterSession;
      if (o.target && ids.has(o.target)) delete o.target;
      if (o.event && ids.has(o.event)) delete o.event;
    }
    if (e.met) e.met = e.met.filter((id) => !ids.has(id));
  }
}
export function timeline(c: Campaign, session: string) {
  return c.entries
    .filter(
      (e) =>
        e.kind === "note" &&
        e.parent === session &&
        !tracks(e) &&
        e.type !== "Итоги сессии" &&
        !!(e.text.trim() || e.name !== "Быстрая заметка"),
    )
    .reverse()
    .sort((a, b) => b.date.localeCompare(a.date));
}
export function summary(c: Campaign, session: string) {
  const index = new Map(c.entries.map((e) => [e.id, e]));
  const s = index.get(session);
  const scenes = c.entries.filter(
    (e) => e.kind === "scene" && e.parent === session,
  );
  const met = new Set(scenes.flatMap((e) => e.met ?? []));
  const events = timeline(c, session).reverse();
  const lines: string[] = [];
  function section(title: string, values: string[]) {
    if (values.length)
      lines.push(
        "### " + title,
        "",
        ...values.map((v) => "- " + v.replaceAll("\n", "\n  ")),
        "",
      );
  }
  const end =
    scenes.find((e) => e.id === s?.lastScene) ??
    scenes.find((e) => e.id === c.active);
  if (end) lines.push("**Остановились** · " + end.name, "");
  section(
    "Пройденные сцены",
    scenes
      .filter((e) => e.doneAt)
      .sort((a, b) => a.doneAt!.localeCompare(b.doneAt!))
      .map((e) => e.name),
  );
  section(
    "Выполненные пункты",
    scenes.flatMap((e) =>
      e.tasks.filter((t) => t.done).map((t) => e.name + " · " + t.text),
    ),
  );
  section(
    "Встречи",
    Array.from(met).flatMap((id) =>
      index.get(id)?.kind === "card" ? [index.get(id)!.name] : [],
    ),
  );
  section(
    "Хроника",
    events.map((e) => {
      const place = e.sceneRef && index.get(e.sceneRef)?.name;
      return [e.worldDate, e.type, place, e.text || e.name]
        .filter(Boolean)
        .join(" · ");
    }),
  );
  section(
    "Открытые линии и задания на момент составления",
    c.entries
      .filter(activeTrack)
      .map((e) => [e.type, e.name, e.nextStep].filter(Boolean).join(" · ")),
  );
  const text = lines.join("\n").trim();
  return text.length > 500000
    ? text.slice(0, 499900) +
        "\n\n[Сводка сокращена. Полные записи доступны в журнале.]"
    : text;
}
export function saveRecap(
  c: Campaign,
  session: Entry,
  text: string,
  next: string,
  previous?: Entry,
) {
  const n =
    previous ??
    item("note", "Итоги · " + session.name.slice(0, 490000), session.id);
  n.text = text;
  n.type = "Итоги сессии";
  n.nextStep = next;
  n.date = new Date().toISOString();
  if (!previous) c.entries.push(n);
  return n;
}

export function setRelation(
  c: Campaign,
  data: Omit<import("./core").Relation, "id">,
) {
  const rows = (c.relations ??= []);
  const prev = rows.find((r) => r.from === data.from && r.to === data.to);
  if (prev?.attitude === data.attitude && prev.note === data.note) return;
  const from = c.entries.find((e) => e.id === data.from && e.kind === "card"),
    to = c.entries.find((e) => e.id === data.to && e.kind === "card");
  if (
    !from ||
    (data.to && !to) ||
    from === to ||
    (!prev && rows.length >= 5000)
  )
    throw Error("Проверьте участников и лимит связей");
  const event = logNote(
    c,
    "Событие",
    from.name.slice(0, 120) +
      " → " +
      (to?.name.slice(0, 120) ?? "Группа игроков") +
      " · " +
      (prev ? prev.attitude + " → " : "") +
      data.attitude +
      (data.note ? "\n" + data.note : ""),
  );
  event.links = to ? [from.id, to.id] : [from.id];
  if (prev) Object.assign(prev, data);
  else rows.push({ ...data, id: id() });
}
