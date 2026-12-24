import { useState } from "preact/hooks";
import type { Campaign } from "./core";
export function Routes({
  c,
  visit,
  save,
}: {
  c: Campaign;
  visit: (id: string) => void;
  save: () => void;
}) {
  const scenes = c.entries.filter((r) => r.kind === "scene");
  const [focus, center] = useState(c.active),
    [target, set] = useState(""),
    [condition, describe] = useState("");
  const scene = scenes.find((s) => s.id === focus) ?? scenes[0];
  if (!scene) return <p>Добавьте сцену через структуру сценария.</p>;
  const local = scenes.filter((s) => s.parent === scene.parent);
  const i = local.indexOf(scene);
  const labels = (s: typeof scene) =>
    [c.entries.find((x) => x.id === s.parent)?.name, s.name]
      .filter(Boolean)
      .join(" · ");
  const edges = scene.routes ?? [];
  const incoming = scenes.filter(
    (s) => s.routes?.some((r) => r.to === scene.id) || s === local[i - 1],
  );
  const next = local[i + 1];
  const outcomes = c.entries
    .filter((e) => e.sceneRef === scene.id)
    .flatMap((e) => e.outcomes ?? []);
  return (
    <>
      <label>
        В центре
        <select
          value={scene.id}
          onChange={(ev) => {
            center(ev.currentTarget.value);
            set("");
            describe("");
          }}
        >
          {scenes.map((s) => (
            <option value={s.id}>{labels(s)}</option>
          ))}
        </select>
      </label>
      <div class="routes">
        <div>
          {incoming.map((s) => (
            <button onClick={() => center(s.id)}>{s.name} →</button>
          ))}
        </div>
        <button class="primary" onClick={() => visit(scene.id)}>
          Открыть · {scene.name}
        </button>
        <div>
          {next && (
            <button onClick={() => center(next.id)}>
              → {next.name} · по порядку
            </button>
          )}
          {edges.map((r) => (
            <article>
              <button onClick={() => center(r.to)}>
                ↳ {scenes.find((s) => s.id === r.to)?.name}
              </button>
              <label>
                Условие перехода
                <input
                  value={r.when}
                  onInput={(ev) => {
                    r.when = ev.currentTarget.value;
                    save();
                  }}
                />
              </label>
              <button
                onClick={() => {
                  scene.routes = edges.filter((x) => x !== r);
                  save();
                }}
              >
                Убрать переход
              </button>
            </article>
          ))}
        </div>
      </div>
      {scene.branches && <p class="mark-text">{scene.branches}</p>}
      {outcomes.map((o) => (
        <p>
          {o.state === "played" ? "✓" : o.state === "cancelled" ? "×" : "→"}{" "}
          {o.text} {o.target && c.entries.find((e) => e.id === o.target)?.name}
        </p>
      ))}
      <label>
        Альтернативный путь
        <select value={target} onChange={(ev) => set(ev.currentTarget.value)}>
          <option value="">Выберите сцену</option>
          {scenes
            .filter((s) => s !== scene)
            .map((s) => (
              <option value={s.id}>{labels(s)}</option>
            ))}
        </select>
      </label>
      <label>
        Если
        <input
          value={condition}
          onInput={(ev) => describe(ev.currentTarget.value)}
        />
      </label>
      <button
        disabled={!target || scene.id === target}
        onClick={() => {
          scene.routes = [...edges, { to: target, when: condition }];
          set("");
          describe("");
          save();
        }}
      >
        Добавить переход
      </button>
    </>
  );
}
