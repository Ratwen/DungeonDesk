import { Deadline } from "./Calendar";
import { useState } from "preact/hooks";
import { type Campaign, type Entry, phases } from "./core";
import {
  activeTrack,
  progress,
  summary,
  saveRecap,
  timeline,
  tracks,
  logNote,
} from "./chronicle";
import { ReminderList } from "./Consequences";
import { Paged } from "./Paged";
import "./journal.css";
type Props = {
  c: Campaign;
  save: () => void;
  visit: (id: string) => void;
  quick: (type: string) => void;
  exportText: (text: string) => void;
};
export const pages = ["Хроника", "Задания", "Последствия", "Итоги"];
export function Journal({
  c,
  save,
  visit,
  quick,
  exportText,
  tab: initial,
}: Props & { tab: string }) {
  const [tab, open] = useState(initial);
  const [session, select] = useState(c.session),
    [filter, setFilter] = useState(""),
    [query, search] = useState("");
  const s = c.entries.find((e) => e.id === session && e.kind === "session");
  const byId = new Map(c.entries.map((e) => [e.id, e]));
  const events = timeline(c, session).filter(
    (e) =>
      (!filter || e.type === filter) &&
      [e.name, e.text, e.sceneRef && byId.get(e.sceneRef)?.name]
        .join(" ")
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  return (
    <div class="journal">
      <div class="journal-tabs">
        {pages.map((t) => (
          <button aria-pressed={tab === t} onClick={() => open(t)}>
            {t}
          </button>
        ))}
      </div>
      {tab === "Последствия" && (
        <ReminderList c={c} save={save} visit={visit} />
      )}
      {tab !== "Задания" && tab !== "Последствия" && (
        <label>
          Сессия журнала
          <select
            value={session}
            onChange={(e) => select(e.currentTarget.value)}
          >
            <option value="">Вне сессий</option>
            {c.entries
              .filter((e) => e.kind === "session")
              .map((e) => (
                <option value={e.id}>{e.name}</option>
              ))}
          </select>
        </label>
      )}
      {tab === "Хроника" && (
        <>
          {session === c.session && (
            <div class="wrap">
              <button onClick={() => quick("Событие")}>+ Событие</button>
              <button onClick={() => quick("Решение")}>+ Решение</button>
            </div>
          )}
          <div class="row">
            <input
              type="search"
              aria-label="Найти в хронике"
              placeholder="Текст или сцена"
              value={query}
              onInput={(e) => search(e.currentTarget.value)}
            />
            <select
              aria-label="Фильтр хроники"
              value={filter}
              onChange={(e) => setFilter(e.currentTarget.value)}
            >
              <option value="">Все записи</option>
              {["Событие", "Решение", "Заметка"].map((t) => (
                <option>{t}</option>
              ))}
            </select>
          </div>
          {!events.length && <p>Записей пока нет.</p>}
          <Paged
            key={session + filter + query}
            rows={events}
            draw={(e) => (
              <article class="event" key={e.id}>
                <small>
                  {new Date(e.date).toLocaleString("ru", {
                    day: "numeric",
                    month: "short",
                    hour: "2-digit",
                    minute: "2-digit",
                  })}{" "}
                  · {e.type} {e.worldDate}{" "}
                  {e.sceneRef && " · " + (byId.get(e.sceneRef)?.name ?? "")}
                </small>
                {e.name && !e.text.startsWith(e.name) && <b>{e.name}</b>}
                <p>{e.text}</p>
                {!!e.outcomes?.length && (
                  <small>Последствия · {e.outcomes.length}</small>
                )}
                <button onClick={() => visit(e.id)}>Открыть запись</button>
              </article>
            )}
          />
        </>
      )}
      {tab === "Задания" && <Threads c={c} save={save} visit={visit} />}
      {tab === "Итоги" &&
        (s ? (
          <Recap
            key={s.id}
            c={c}
            session={s}
            save={save}
            exportText={exportText}
          />
        ) : (
          <p>Выберите сессию для подведения итогов.</p>
        ))}
    </div>
  );
}
type Context = { c: Campaign; save: () => void };
export function TrackFields({ c, e, save }: { e: Entry } & Context) {
  return (
    <>
      <label>
        Состояние задания
        <select
          value={e.phase ?? "В работе"}
          onChange={(ev) => {
            progress(
              c,
              e,
              ev.currentTarget.value as NonNullable<Entry["phase"]>,
            );
            save();
          }}
        >
          {phases.map((p) => (
            <option>{p}</option>
          ))}
        </select>
      </label>
      <Deadline c={c} e={e} save={save} />
      {e.type === "Задача" && (
        <label>
          Сюжетная линия
          <select
            value={e.thread ?? ""}
            onChange={(ev) => {
              e.thread = ev.currentTarget.value || undefined;
              save();
            }}
          >
            <option value="">Без линии</option>
            {c.entries
              .filter((x) => tracks(x) && x.type === "Сюжетная линия")
              .map((t) => (
                <option value={t.id}>{t.name}</option>
              ))}
          </select>
        </label>
      )}
      <label>
        Следующий шаг
        <input
          maxLength={500000}
          value={e.nextStep ?? ""}
          onInput={(ev) => {
            e.nextStep = ev.currentTarget.value;
            save();
          }}
        />
      </label>
    </>
  );
}
function Threads({
  c,
  save,
  visit,
}: Context & { visit: (id: string) => void }) {
  const [name, rename] = useState(""),
    [type, kind] = useState("Задача"),
    [thread, choose] = useState(""),
    [phase, filter] = useState(""),
    [expanded, expand] = useState("");
  const rows = c.entries.filter(tracks);
  const lines = rows.filter((e) => e.type === "Сюжетная линия");
  const visible = rows
    .filter(
      (e) =>
        (!phase || phase === (e.phase ?? "В работе")) &&
        (!thread || e.id === thread || e.thread === thread),
    )
    .reverse();
  return (
    <>
      <form
        class="journal"
        onSubmit={(ev) => {
          ev.preventDefault();
          if (!name.trim()) return;
          const e = logNote(c, type, name.trim());
          e.name = name.trim();
          e.text = "";
          if (type === "Задача" && thread) e.thread = thread;
          if (type === "Сюжетная линия") {
            choose(e.id);
            kind("Задача");
          }
          expand(e.id);
          rename("");
          filter("");
          save();
        }}
      >
        <div class="row">
          <select
            aria-label="Что создать"
            value={type}
            onChange={(e) => kind(e.currentTarget.value)}
          >
            <option>Задача</option>
            <option>Сюжетная линия</option>
          </select>
          <button type="submit" disabled={!name.trim()}>
            Добавить
          </button>
        </div>
        <input
          aria-label="Название задания или линии"
          maxLength={150}
          placeholder={
            type === "Задача" ? "Что нужно сделать?" : "Название линии"
          }
          value={name}
          onInput={(e) => rename(e.currentTarget.value)}
        />
      </form>
      <div class="row">
        <select
          aria-label="Линия для списка и новых заданий"
          value={thread}
          onChange={(e) => choose(e.currentTarget.value)}
        >
          <option value="">Все линии</option>
          {lines.map((l) => (
            <option value={l.id}>{l.name}</option>
          ))}
        </select>
        <select
          aria-label="Фильтр состояния"
          value={phase}
          onChange={(e) => filter(e.currentTarget.value)}
        >
          <option value="">Все состояния</option>
          {phases.map((p) => (
            <option>{p}</option>
          ))}
        </select>
      </div>
      <small>
        Открыто во всей кампании · {rows.filter(activeTrack).length}. Новая
        задача попадёт в выбранную линию.
      </small>
      <Paged
        key={phase + thread}
        rows={visible}
        draw={(e) => (
          <article key={e.id}>
            <button
              class="thread-title"
              aria-expanded={expanded === e.id}
              onClick={() => expand(expanded === e.id ? "" : e.id)}
            >
              <b>{e.name}</b>
              <small>{e.phase ?? "В работе"}</small>
            </button>
            <small>
              {e.type === "Сюжетная линия"
                ? "Сюжетная линия"
                : (lines.find((l) => l.id === e.thread)?.name ??
                  "Задача без линии")}
            </small>
            {expanded === e.id ? (
              <>
                <TrackFields c={c} e={e} save={save} />
                <button onClick={() => visit(e.id)}>Открыть запись</button>
              </>
            ) : (
              e.nextStep && <p>{e.nextStep}</p>
            )}
          </article>
        )}
      />
    </>
  );
}
function Recap({
  c,
  session,
  save,
  exportText,
}: Context & { session: Entry; exportText: (text: string) => void }) {
  const existing = c.entries
    .filter(
      (e) =>
        e.kind === "note" &&
        e.parent === session.id &&
        e.type === "Итоги сессии",
    )
    .sort((a, b) => b.date.localeCompare(a.date))[0];
  const [text, write] = useState(
    () => existing?.text ?? summary(c, session.id).slice(0, 500000),
  );
  const [next, plan] = useState(existing?.nextStep ?? "");
  function store(body: string, step: string) {
    write(body);
    plan(step);
    saveRecap(c, session, body, step, existing);
    save();
  }
  return (
    <>
      <small>
        Для мастера ·{" "}
        {existing
          ? "Правки сохраняются в журнале."
          : "Проверьте черновик. Первая правка сохранит его в журнале."}
      </small>
      <label>
        Как прошла игра
        <textarea
          rows={10}
          value={text}
          maxLength={500000}
          onInput={(e) => store(e.currentTarget.value, next)}
        />
      </label>
      <label>
        С чего начать следующую игру
        <textarea
          rows={2}
          maxLength={500000}
          value={next}
          onInput={(e) => store(text, e.currentTarget.value)}
        />
      </label>
      <div class="wrap">
        {!existing ? (
          <button class="primary" onClick={() => store(text, next)}>
            Сохранить итоги
          </button>
        ) : (
          <button
            onClick={() => {
              if (
                confirm(
                  "Заменить текст итогов свежей сводкой? Ручные правки текста будут потеряны. План следующей игры сохранится.",
                )
              )
                store(summary(c, session.id).slice(0, 500000), next);
            }}
          >
            Пересобрать итоги
          </button>
        )}
        <button
          onClick={() =>
            exportText(
              "# " +
                session.name +
                "\n\n" +
                text +
                (next ? "\n\n### Следующая игра\n\n" + next : ""),
            )
          }
        >
          Скачать Markdown
        </button>
      </div>
    </>
  );
}
