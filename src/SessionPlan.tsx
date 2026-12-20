import { useState } from "preact/hooks";
import { item, type Campaign, type Entry } from "./core";
import {
  createPlan,
  nextSession,
  openThreads,
  prepReminders,
  previousRecap,
} from "./prep";
import { agenda, dateLabel } from "./world";
import { Paged } from "./Paged";
import { Markdown } from "./markdown";
import {
  ClipboardList,
  Pin,
  Plus,
  Play,
  ScrollText,
  CalendarDays,
} from "lucide-preact";
import "./prep.css";
type Props = {
  c: Campaign;
  save: () => void;
  visit: (id: string) => void;
  open: (name: string) => void;
};
function AddLine({ label, add }: { label: string; add: (v: string) => void }) {
  const [value, set] = useState("");
  return (
    <form
      class="row"
      onSubmit={(e) => {
        e.preventDefault();
        if (value.trim()) {
          add(value.trim());
          set("");
        }
      }}
    >
      <input
        class="grow"
        aria-label={label}
        placeholder={label}
        maxLength={240}
        value={value}
        onInput={(e) => set(e.currentTarget.value)}
      />
      <button aria-label={"Добавить · " + label} disabled={!value.trim()}>
        <Plus />
      </button>
    </form>
  );
}
export function Prep({ c, save, visit, open }: Props) {
  const sessions = c.entries.filter((e) => e.kind === "session"),
    chapters = c.entries.filter((e) => e.kind === "chapter");
  const [target, select] = useState(() =>
    c.live ? nextSession(c) : c.session || nextSession(c),
  );
  const session = sessions.find((e) => e.id === target);
  const [chapter, parent] = useState(
    sessions.find((e) => e.id === c.session)?.parent ?? chapters[0]?.id,
  );
  const recap = previousRecap(c, target);
  const scenes = c.entries.filter(
    (e) => e.kind === "scene" && e.parent === target,
  );
  const reminders = prepReminders(c, target);
  const dates = agenda(c);
  const [tab, change] = useState("План");
  const threads = openThreads(c);
  const pins = new Set(session?.links);
  const pinned = threads.open.filter((e) => pins.has(e.id));
  const index = new Map(c.entries.map((e) => [e.id, e]));
  function start(e: Entry, live: boolean) {
    c.live = live;
    visit(e.id);
  }
  function pin(e: Entry) {
    if (!session) return;
    session.links = pins.has(e.id)
      ? session.links.filter((k) => k !== e.id)
      : [...session.links, e.id];
    save();
  }
  function track(e: Entry) {
    return (
      <div class="prep-track">
        <div class="row">
          <button class="grow" onClick={() => visit(e.id)}>
            {e.name}
          </button>
          {session && (
            <button
              aria-label={"В план · " + e.name}
              aria-pressed={pins.has(e.id)}
              class={pins.has(e.id) ? "chosen" : ""}
              onClick={() => pin(e)}
            >
              <Pin />
            </button>
          )}
        </div>
        {e.phase === "Отложено" && <small>Отложено · </small>}
        {c.world && e.deadline !== undefined && (
          <small class={e.deadline <= c.world.now ? "due-now" : ""}>
            {e.deadline <= c.world.now ? "Срок наступил · " : "Срок · "}
            {dateLabel(c.world, e.deadline)}
          </small>
        )}
        {e.nextStep && (tab === "План" || e.type === "Задача") && (
          <p>{e.nextStep}</p>
        )}
      </div>
    );
  }
  return (
    <div class="prep">
      <div class="wrap">
        <label class="grow">
          Планируемая сессия
          <select
            value={target}
            onChange={(e) => select(e.currentTarget.value)}
          >
            <option value="">Новая сессия</option>
            {sessions.map((s, i) => (
              <option value={s.id}>
                {i + 1} · {s.name}
                {s.id === c.session ? " (текущая)" : ""}
              </option>
            ))}
          </select>
        </label>
        {session && (
          <button onClick={() => select("")}>
            <Plus />
            Новая сессия
          </button>
        )}
      </div>
      {!session && (
        <article>
          {!chapters.length ? (
            <button onClick={() => open("Структура сценария")}>
              Создать арку и главу
            </button>
          ) : (
            <>
              <label>
                Глава
                <select
                  value={chapter}
                  onChange={(e) => parent(e.currentTarget.value)}
                >
                  {chapters.map((h) => (
                    <option value={h.id}>
                      {index.get(h.parent)?.name} / {h.name}
                    </option>
                  ))}
                </select>
              </label>
              <AddLine
                label="Название сессии"
                add={(v) => {
                  const s = createPlan(c, chapter, v);
                  if (!s) return alert("Проверьте главу и лимит записей");
                  select(s.id);
                  save();
                }}
              />
            </>
          )}
        </article>
      )}
      <div class="wrap prep-tabs">
        {["План", "Сюжетные линии", "Напоминания"].map((t, i) => (
          <button
            aria-pressed={t === tab}
            class={tab === t ? "chosen" : ""}
            onClick={() => change(t)}
          >
            {t}
            {i === 1
              ? " · " + threads.groups.length
              : i === 2
                ? " · " + (dates.length + reminders.length)
                : ""}
          </button>
        ))}
      </div>
      {tab === "План" ? (
        <div class="prep-grid" key={target}>
          <div>
            <article>
              <h3>
                <ScrollText />
                Где остановились
              </h3>
              {recap ? (
                <>
                  <small>{index.get(recap.parent)?.name}</small>
                  {recap.nextStep && (
                    <>
                      <Markdown text={recap.nextStep} />
                      {session && !session.nextStep && (
                        <button
                          onClick={() => {
                            session.nextStep = recap.nextStep;
                            save();
                          }}
                        >
                          Взять за начало
                        </button>
                      )}
                    </>
                  )}
                  <details>
                    <summary>Предыдущие итоги</summary>
                    <Markdown text={recap.text} />
                  </details>
                </>
              ) : (
                <p>
                  Здесь появятся итоги предыдущей игры и зацепка на следующую
                  встречу.
                </p>
              )}
            </article>
            {session && (
              <article>
                <h3>
                  <ClipboardList />
                  Заметки мастера
                </h3>
                <label>
                  С чего начать игру
                  <textarea
                    rows={3}
                    value={session.nextStep ?? ""}
                    onInput={(e) => {
                      session.nextStep = e.currentTarget.value;
                      save();
                    }}
                  />
                </label>
                <h4>
                  Подготовить · {session.tasks.filter((t) => t.done).length} /{" "}
                  {session.tasks.length}
                </h4>
                {session.tasks.map((t, i) => (
                  <div class="row">
                    <label class="row grow">
                      <input
                        type="checkbox"
                        checked={t.done}
                        onChange={() => {
                          t.done = !t.done;
                          save();
                        }}
                      />
                      {t.text}
                    </label>
                    <button
                      aria-label={"Убрать пункт · " + t.text}
                      onClick={() => {
                        session.tasks.splice(i, 1);
                        save();
                      }}
                    >
                      ×
                    </button>
                  </div>
                ))}
                <AddLine
                  label="Пункт подготовки"
                  add={(text) => {
                    session.tasks.push({ text, done: false });
                    save();
                  }}
                />
              </article>
            )}
          </div>
          <div>
            {session && (
              <article>
                <h3>Сцены · {scenes.length}</h3>
                <Paged
                  rows={scenes}
                  draw={(s) => (
                    <button class="scene-edit" onClick={() => start(s, false)}>
                      {s.doneAt ? "✓ " : ""}
                      {s.name}
                    </button>
                  )}
                />
                <AddLine
                  label="Название сцены"
                  add={(v) => {
                    if (c.entries.length >= 20000)
                      return alert("Достигнут лимит записей");
                    c.entries.push(item("scene", v, session.id));
                    save();
                  }}
                />
                {scenes.length > 0 && (
                  <button class="primary" onClick={() => start(session, true)}>
                    <Play />
                    Перейти к проведению
                  </button>
                )}
              </article>
            )}
            <article>
              <h3>
                <Pin />В фокусе · {pinned.length}
              </h3>
              {pinned.length ? (
                <Paged rows={pinned} draw={track} />
              ) : (
                <p>
                  {session
                    ? "Закрепите линии и задания, которые хотите затронуть в этой игре."
                    : "Выберите или создайте сессию, чтобы закрепить задания."}
                </p>
              )}
              <button onClick={() => change("Сюжетные линии")}>
                Выбрать из сводки
              </button>
            </article>
            <article>
              <h3>
                <CalendarDays />
                Ближайшие события
              </h3>
              {!dates.length && !reminders.length && (
                <p>Пока нет сроков или ожидаемых последствий.</p>
              )}
              {dates.slice(0, 3).map((r) => (
                <p>
                  {r.title} · {dateLabel(c.world!, r.at)}
                </p>
              ))}
              <button onClick={() => open("Схема связей")}>Схема связей</button>
              {reminders.length > 0 && (
                <button onClick={() => change("Напоминания")}>
                  Последствия решений · {reminders.length}
                </button>
              )}
            </article>
          </div>
        </div>
      ) : tab === "Сюжетные линии" ? (
        <Threads
          key={target}
          data={threads}
          track={track}
          save={save}
          canPin={!!session}
        />
      ) : (
        <div class="prep-grid">
          <article>
            <h3>События и сроки · {dates.length}</h3>
            <button onClick={() => open("Календарь")}>Открыть календарь</button>
            <Paged
              rows={dates}
              draw={(r) => (
                <div class="prep-track">
                  <small class={r.at <= c.world!.now ? "due-now" : ""}>
                    {r.at <= c.world!.now ? "Пора · " : ""}
                    {dateLabel(c.world!, r.at)}
                  </small>
                  {r.task ? (
                    <button onClick={() => visit(r.task.id)}>{r.title}</button>
                  ) : (
                    <p>{r.title}</p>
                  )}
                </div>
              )}
            />
          </article>
          <article>
            <h3>Последствия решений · {reminders.length}</h3>
            {!reminders.length && (
              <p>
                Здесь появятся последствия, связанные с этой сессией, её сценами
                и участниками.
              </p>
            )}
            <Paged
              rows={reminders}
              draw={({ note, o }) => (
                <div class="prep-track">
                  <small>
                    {o.target
                      ? index.get(o.target)?.name
                      : "После игры · " + index.get(o.afterSession!)?.name}
                  </small>
                  <p>{o.text}</p>
                  <button onClick={() => visit(note.id)}>{note.name}</button>
                </div>
              )}
            />
          </article>
        </div>
      )}
    </div>
  );
}
function Threads({
  data,
  track,
  save,
  canPin,
}: {
  data: ReturnType<typeof openThreads>;
  track: (e: Entry) => import("preact").ComponentChildren;
  save: () => void;
  canPin: boolean;
}) {
  const [query, search] = useState(""),
    [paused, toggle] = useState(false);
  const matches = (e: Entry) =>
    (e.name + " " + (e.nextStep ?? ""))
      .toLowerCase()
      .includes(query.trim().toLowerCase());
  const include = (e: Entry) =>
    paused ? e.phase === "Отложено" : e.phase !== "Отложено";
  const groups = data.groups.filter(
    (g) =>
      (include(g.line) || g.tasks.some(include)) &&
      (matches(g.line) || g.tasks.some(matches)),
  );
  const loose = data.loose.filter((e) => include(e) && matches(e));
  return (
    <>
      <div class="wrap">
        <input
          class="grow"
          aria-label="Найти линию или задание"
          placeholder="Найти линию или задание"
          value={query}
          onInput={(e) => search(e.currentTarget.value)}
        />
        <button
          aria-pressed={!paused}
          class={!paused ? "chosen" : ""}
          onClick={() => toggle(false)}
        >
          В работе
        </button>
        <button
          aria-pressed={paused}
          class={paused ? "chosen" : ""}
          onClick={() => toggle(true)}
        >
          Отложено
        </button>
      </div>
      <small>
        {canPin ? "Булавка добавляет запись в план выбранной игры. " : ""}
        Показаны линии, у которых нужный статус есть у самой линии или у её
        задания.
      </small>
      <div class="prep-grid">
        <Paged
          rows={groups}
          draw={({ line, tasks, recent, completed }) => (
            <article key={line.id}>
              <h3>Сюжетная линия · {line.phase ?? "В работе"}</h3>
              {track(line)}
              {line.text && (
                <p>
                  {line.text.slice(0, 240)}
                  {line.text.length > 240 ? "…" : ""}
                </p>
              )}
              {completed > 0 && <small>Выполнено заданий · {completed}</small>}
              {recent && (
                <p>
                  <small>
                    Последнее изменение
                    {recent.worldDate ? " · " + recent.worldDate : ""}
                  </small>
                  <br />
                  {(recent.text || recent.name).slice(0, 200)}
                </p>
              )}
              <label>
                Следующий шаг
                <input
                  value={line.nextStep ?? ""}
                  onInput={(e) => {
                    line.nextStep = e.currentTarget.value;
                    save();
                  }}
                />
              </label>
              {tasks.length > 0 && (
                <details open={!!query || paused}>
                  <summary>Незавершённые задания · {tasks.length}</summary>
                  <Paged rows={tasks} draw={track} />
                </details>
              )}
            </article>
          )}
        />
        {loose.length > 0 && (
          <article>
            <h3>Без открытой линии · {loose.length}</h3>
            <Paged rows={loose} draw={track} />
          </article>
        )}
        {!groups.length && !loose.length && (
          <p>Нет подходящих линий или заданий.</p>
        )}
      </div>
    </>
  );
}

export function LivePlan({ c, visit }: Pick<Props, "c" | "visit">) {
  const session = c.entries.find(
    (e) => e.id === c.session && e.kind === "session",
  );
  if (!session || (!session.nextStep && !session.links.length)) return null;
  const pinned = new Set(session.links);
  const rows = openThreads(c).open.filter((e) => pinned.has(e.id));
  if (!session.nextStep && !rows.length) return null;
  return (
    <details class="previous-game">
      <summary>План на сегодня</summary>
      {session.nextStep && <Markdown text={session.nextStep} />}
      <Paged
        rows={rows}
        draw={(e) => (
          <button class="reminder" onClick={() => visit(e.id)}>
            {e.name}
            {e.nextStep && <small>{e.nextStep}</small>}
          </button>
        )}
      />
    </details>
  );
}
