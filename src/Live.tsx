import { Bonds } from "./Relations";
import type { Campaign, Entry } from "./core";
import { activeTrack, timeline } from "./chronicle";
import { Markdown } from "./markdown";
import { Check, Users, ScrollText } from "lucide-preact";

type LiveProps = {
  c: Campaign;
  scene: Entry;
  visit: (id: string) => void;
  save: () => void;
  open: (tab: string) => void;
};
export function AtHand({ c, scene, visit, save, open }: LiveProps) {
  const index = new Map(c.entries.map((e) => [e.id, e]));
  const cards = scene.links
    .map((id) => index.get(id))
    .filter((e): e is Entry => e?.kind === "card");
  const tasks = c.entries.filter(activeTrack);
  const local = tasks.filter((e) => e.sceneRef === scene.id);
  const other = tasks.filter((e) => e.sceneRef !== scene.id);
  const recent = timeline(c, c.session).slice(0, 2);
  return (
    <div class="at-hand">
      {cards.length > 0 && (
        <>
          <h3>
            <Users />В сцене
          </h3>
          {cards.map((e) => {
            const person = ["NPC", "Персонаж", "Существо"].includes(e.type);
            const met = scene.met?.includes(e.id);
            return (
              <div class="contact" key={e.id}>
                <div class="row">
                  <button class="grow" onClick={() => visit(e.id)}>
                    {e.name}
                  </button>
                  {person && (
                    <button
                      title="Отметить встречу для итогов"
                      aria-label={"Встреча · " + e.name}
                      aria-pressed={!!met}
                      onClick={() => {
                        scene.met = met
                          ? scene.met!.filter((id) => id !== e.id)
                          : [...(scene.met ?? []), e.id];
                        save();
                      }}
                    >
                      <Check />
                    </button>
                  )}
                </div>
                <small>
                  {[
                    e.sheet?.role || e.type,
                    e.sheet?.voice,
                    met ? "Встреча отмечена" : "",
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </small>
                <Bonds c={c} actor={e.id} compact />
                {e.sheet?.goal && <p>Цель · {e.sheet.goal}</p>}
              </div>
            );
          })}
        </>
      )}
      {scene.checks && (
        <div class="check-panel">
          <b>Проверки</b>
          <Markdown text={scene.checks} />
        </div>
      )}
      {tasks.length > 0 && (
        <>
          <h3>
            <ScrollText />В работе · {tasks.length}
          </h3>
          {[...local, ...other].slice(0, 3).map((t) => (
            <button class="reminder" onClick={() => visit(t.id)}>
              {t.name}
              {t.nextStep && <small>{t.nextStep}</small>}
            </button>
          ))}
        </>
      )}
      {recent.length > 0 && (
        <>
          <button class="recent-log" onClick={() => open("Хроника")}>
            Последние записи
          </button>
          {recent.map((n) => (
            <small class="recent-line">
              {n.type} · {n.name}
            </small>
          ))}
        </>
      )}
    </div>
  );
}
export function LastTime({
  c,
  visit,
}: {
  c: Campaign;
  visit: (id: string) => void;
}) {
  const sessions = c.entries.filter((e) => e.kind === "session");
  const prior = sessions.slice(
    0,
    Math.max(
      0,
      sessions.findIndex((s) => s.id === c.session),
    ),
  );
  const recaps = new Map<string, Entry>();
  for (const e of c.entries)
    if (
      e.kind === "note" &&
      e.type === "Итоги сессии" &&
      (!recaps.has(e.parent) || recaps.get(e.parent)!.date < e.date)
    )
      recaps.set(e.parent, e);
  const recap = prior
    .reverse()
    .map((s) => recaps.get(s.id))
    .find(Boolean);
  if (!recap) return null;
  return (
    <details class="previous-game">
      <summary>В прошлый раз · {recap.name}</summary>
      {recap.nextStep && (
        <article>
          <b>С чего начать</b>
          <Markdown text={recap.nextStep} />
        </article>
      )}
      <Markdown text={recap.text} />
      <button onClick={() => visit(recap.id)}>Открыть запись</button>
    </details>
  );
}
export function SceneList({
  c,
  visit,
}: {
  c: Campaign;
  visit: (id: string) => void;
}) {
  const scenes = c.entries.filter(
    (e) => e.kind === "scene" && e.parent === c.session,
  );
  if (!scenes.length) return null;
  return (
    <div class="route">
      <small>
        Сцены · {scenes.filter((e) => e.doneAt).length} / {scenes.length}
      </small>
      {scenes.map((e, i) => (
        <button
          aria-current={e.id === c.active ? "step" : undefined}
          aria-label={"К сцене " + (i + 1) + " · " + e.name}
          onClick={() => visit(e.id)}
        >
          <span>{e.doneAt ? "✓" : i + 1}</span>
          {e.name}
        </button>
      ))}
    </div>
  );
}
