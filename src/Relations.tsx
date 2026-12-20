import { Network } from "./WebPanel";
import { useState } from "preact/hooks";
import { attitudes, type Campaign, type Relation } from "./core";
import { setRelation } from "./chronicle";
import { Paged } from "./Paged";
function label(c: Campaign, r: Relation) {
  const name = (id?: string) =>
    id ? c.entries.find((e) => e.id === id)?.name : "Группа игроков";
  return (
    name(r.from) +
    " → " +
    name(r.to) +
    " · " +
    r.attitude +
    (r.note ? " · " + r.note : "")
  );
}
export function Bonds({
  c,
  actor,
  compact,
}: {
  c: Campaign;
  actor: string;
  compact?: boolean;
}) {
  const rows =
    c.relations?.filter((r) => r.from === actor || r.to === actor) ?? [];
  return (
    <>
      {rows.slice(0, compact ? 3 : 20).map((r) => (
        <p>{label(c, r)}</p>
      ))}
    </>
  );
}
export function Relations({
  c,
  save,
  initial,
  visit,
  map,
}: {
  visit: (id: string) => void;
  map: boolean;
  c: Campaign;
  save: () => void;
  initial: string;
}) {
  const cards = c.entries.filter((e) => e.kind === "card");
  const focus = cards.find((e) => e.id === initial)?.id;
  const [from, source] = useState(focus ?? cards[0]?.id),
    [to, target] = useState(""),
    [only, filter] = useState(!!focus);
  const [graph, display] = useState(map);
  const [center, focusOn] = useState(initial);
  if (!cards.length) return <p>Добавьте NPC или фракцию в энциклопедию.</p>;
  const rows = c.relations ?? [],
    current = rows.find((r) => r.from === from && r.to === (to || undefined));
  function choose(a: string, b = "") {
    source(a);
    target(b);
  }
  if (graph)
    return (
      <Network
        c={c}
        initial={center}
        visit={visit}
        edit={(a, b) => {
          choose(a, b);
          filter(true);
          display(false);
        }}
      />
    );
  return (
    <div class="world">
      <button
        onClick={() => {
          focusOn(from);
          display(true);
        }}
      >
        Схема связей
      </button>
      <div class="date-fields">
        <label>
          Кто
          <select value={from} onChange={(e) => choose(e.currentTarget.value)}>
            {cards.map((e) => (
              <option value={e.id}>
                {e.name} · {e.type}
              </option>
            ))}
          </select>
        </label>
        <label>
          К кому
          <select value={to} onChange={(e) => target(e.currentTarget.value)}>
            <option value="">Группа игроков</option>
            {cards
              .filter((e) => e.id !== from)
              .map((e) => (
                <option value={e.id}>
                  {e.name} · {e.type}
                </option>
              ))}
          </select>
        </label>
      </div>
      <Editor
        key={from + ":" + to + ":" + current?.id}
        current={current}
        apply={(attitude, note) => {
          setRelation(c, { from, to: to || undefined, attitude, note });
          save();
        }}
        disabled={!current && rows.length >= 5000}
      />
      <div class="wrap">
        {to && (
          <button onClick={() => choose(to, from)}>Поменять стороны</button>
        )}
        {current && (
          <button
            onClick={() => {
              if (confirm("Удалить связь? Записи в журнале сохранятся.")) {
                c.relations = rows.filter((r) => r !== current);
                save();
              }
            }}
          >
            Удалить связь
          </button>
        )}
      </div>
      <h3>Связи · {rows.length}</h3>
      <label>
        <input type="checkbox" checked={only} onChange={() => filter(!only)} />{" "}
        Только с участием {cards.find((e) => e.id === from)?.name}
      </label>
      <Paged
        rows={rows.filter((r) => !only || r.from === from || r.to === from)}
        draw={(r) => (
          <article>
            <button onClick={() => choose(r.from, r.to)}>{label(c, r)}</button>
          </article>
        )}
      />
    </div>
  );
}
function Editor({
  current,
  apply,
  disabled,
}: {
  current?: Relation;
  apply: (a: Relation["attitude"], n: string) => void;
  disabled: boolean;
}) {
  const [a, att] = useState<Relation["attitude"]>(
      current?.attitude ?? "Нейтралитет",
    ),
    [note, write] = useState(current?.note ?? "");
  return (
    <>
      <label>
        Отношение
        <select
          value={a}
          onChange={(e) => att(e.currentTarget.value as Relation["attitude"])}
        >
          {attitudes.map((t) => (
            <option>{t}</option>
          ))}
        </select>
      </label>
      <label>
        Причина или обязательство
        <input
          maxLength={500}
          value={note}
          onInput={(e) => write(e.currentTarget.value)}
        />
      </label>
      <button
        disabled={
          disabled || (current?.attitude === a && current.note === note.trim())
        }
        onClick={() => apply(a, note.trim())}
      >
        {current ? "Обновить связь" : "Сохранить связь"}
      </button>
      <p>Изменения попадут в хронику. Встречное отношение задаётся отдельно.</p>
    </>
  );
}
