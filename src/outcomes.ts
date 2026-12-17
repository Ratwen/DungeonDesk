import { id, type Campaign, type Entry, type Outcome } from "./core";
import { currentScene, logNote } from "./chronicle";
export function addOutcome(e: Entry) {
  const o: Outcome = { id: id(), text: "", state: "waiting" };
  (e.outcomes ??= []).push(o);
  return o;
}
export function consequences(c: Campaign) {
  return c.entries
    .filter((e) => e.kind === "note" && e.outcomes?.length)
    .reverse()
    .flatMap((note) =>
      note.outcomes!.filter((o) => o.text.trim()).map((o) => ({ note, o })),
    );
}
export function due(c: Campaign) {
  const scene = currentScene(c);
  if (!scene || !c.live) return [];
  const targets = new Set([scene.id, c.session, ...scene.links]);
  return consequences(c).filter(
    ({ o }) => o.state === "waiting" && o.target && targets.has(o.target),
  );
}
export function resolveOutcome(c: Campaign, note: Entry, o: Outcome) {
  if (o.state !== "waiting" || !o.text.trim()) return;
  const event = logNote(c, "Событие", o.text.trim());
  event.links = [note.id];
  o.state = "played";
  o.event = event.id;
  return event;
}
