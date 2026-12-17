import { useState } from "preact/hooks";
import type { Campaign, Entry, Outcome } from "./core";
import { addOutcome, consequences, due, resolveOutcome } from "./outcomes";
import { Paged } from "./Paged";
type Props = { c: Campaign; save: () => void };
const labels = { waiting: "Ожидает", played: "Сыграно", cancelled: "Отменено" };
function Target({ c, o, save }: Props & { o: Outcome }) {
  const [term, search] = useState("");
  const index = new Map(c.entries.map((e) => [e.id, e]));
  const title = (e: Entry) =>
    e.kind === "scene"
      ? (index.get(e.parent)?.name ?? "") + " / " + e.name
      : e.type + " · " + e.name;
  const options = c.entries.filter((e) =>
    ["scene", "session", "card"].includes(e.kind),
  );
  const selected = o.target ? index.get(o.target) : null;
  const matches = options.filter(
    (e) =>
      e !== selected &&
      title(e).toLowerCase().includes(term.trim().toLowerCase()),
  );
  return (
    <>
      {options.length > 40 && (
        <input
          placeholder="Найти сцену или карточку"
          aria-label="Поиск привязки"
          type="search"
          value={term}
          onInput={(e) => search(e.currentTarget.value)}
        />
      )}
      <label>
        Когда напомнить
        <select
          value={o.afterSession ? "@later" : (o.target ?? "")}
          onChange={(e) => {
            const value = e.currentTarget.value;
            o.afterSession = value === "@later" ? c.session : undefined;
            o.target = value === "@later" ? undefined : value || undefined;
            save();
          }}
        >
          <option value="">Только в дневнике</option>
          {(c.session || o.afterSession) && (
            <option value="@later">
              Со следующей сессии · после{" "}
              {index.get(o.afterSession ?? c.session)?.name}
            </option>
          )}
          {selected && (
            <option value={selected.id}>
              {selected.kind === "session"
                ? "Сессия · " + selected.name
                : title(selected)}
            </option>
          )}
          {matches.slice(0, 100).map((e) => (
            <option key={e.id} value={e.id}>
              {e.kind === "session" ? "Сессия · " + e.name : title(e)}
            </option>
          ))}
        </select>
      </label>
      {matches.length > 100 && (
        <small>Показаны первые 100 вариантов. Уточните поиск.</small>
      )}
    </>
  );
}
export function OutcomeEditor({ c, note, save }: Props & { note: Entry }) {
  return (
    <div class="journal consequences">
      {note.outcomes?.map((o, i) => (
        <div class="outcome" key={o.id}>
          {o.state === "waiting" ? (
            <>
              <label>
                Последствие {i + 1}
                <textarea
                  rows={2}
                  placeholder="Что изменится из-за выбора группы?"
                  maxLength={4000}
                  value={o.text}
                  onInput={(e) => {
                    o.text = e.currentTarget.value;
                    save();
                  }}
                />
              </label>
              <Target c={c} save={save} o={o} />
              <small>
                Карточка напомнит о последствии в связанных с ней сценах.
              </small>
              <button
                onClick={() => {
                  if (!o.text.trim() || confirm("Удалить последствие?")) {
                    note.outcomes = note.outcomes!.filter((x) => x !== o);
                    save();
                  }
                }}
              >
                Убрать последствие
              </button>
            </>
          ) : (
            <p>
              {labels[o.state]} · {o.text}
            </p>
          )}
        </div>
      ))}
      <button
        disabled={
          (note.outcomes?.length ?? 0) >= 40 ||
          (!note.text.trim() &&
            (!note.name.trim() || note.name === "Быстрая заметка"))
        }
        onClick={() => {
          addOutcome(note);
          save();
        }}
      >
        + Последствие
      </button>
    </div>
  );
}
type ListProps = Props & { visit: (id: string) => void };
export function ReminderList({
  c,
  visit,
  save,
  live = false,
}: ListProps & { live?: boolean }) {
  const [filter, set] = useState("waiting");
  const index = new Map(c.entries.map((e) => [e.id, e]));
  const rows = live
    ? due(c)
    : consequences(c).filter(({ o }) => o.state === filter);
  if (live && !rows.length) return null;
  const body = (
    <div class="journal consequences">
      {!live && (
        <>
          <select
            aria-label="Состояние последствия"
            value={filter}
            onChange={(e) => set(e.currentTarget.value)}
          >
            {Object.entries(labels).map(([v, t]) => (
              <option value={v}>{t}</option>
            ))}
          </select>
          {filter === "waiting" && rows.length > 0 && (
            <small>
              «Сыграно» добавит событие в{" "}
              {index.get(c.session)?.name ?? "журнал вне сессий"}.
            </small>
          )}
          {!rows.length && (
            <small>
              Здесь появятся последствия, добавленные к решениям игроков.
            </small>
          )}
        </>
      )}
      <Paged
        key={filter}
        rows={rows}
        draw={({ note, o }) => (
          <article key={o.id}>
            <small>
              {note.name} ·{" "}
              {o.afterSession
                ? "После сессии «" + index.get(o.afterSession)?.name + "»"
                : o.target
                  ? index.get(o.target)?.name
                  : "Только в дневнике"}
            </small>
            <p>{o.text}</p>
            <div class="wrap">
              {o.state === "waiting" && (
                <>
                  <button
                    class="primary"
                    onClick={() => {
                      resolveOutcome(c, note, o);
                      save();
                    }}
                  >
                    Сыграно
                  </button>
                  <button
                    onClick={() => {
                      o.state = "cancelled";
                      save();
                    }}
                  >
                    Отменить
                  </button>
                </>
              )}
              {o.state === "cancelled" && (
                <button
                  onClick={() => {
                    o.state = "waiting";
                    save();
                  }}
                >
                  Вернуть
                </button>
              )}
              <button onClick={() => visit(note.id)}>К решению</button>
              {o.event && (
                <button onClick={() => visit(o.event!)}>К событию</button>
              )}
            </div>
          </article>
        )}
      />
    </div>
  );
  return live ? (
    <details class="secret">
      <summary>Последствия решений · {rows.length}</summary>
      {body}
    </details>
  ) : (
    body
  );
}
