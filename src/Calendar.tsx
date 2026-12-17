import { useState } from "preact/hooks";
import { id, type Campaign, type Entry } from "./core";
import { logNote } from "./chronicle";
import {
  agenda,
  DAY,
  MAX,
  dateLabel,
  dismiss,
  moment,
  newWorld,
  parseMonths,
  parts,
  type World,
} from "./world";
import { Paged } from "./Paged";
import "./world.css";
type Props = { c: Campaign; save: () => void };
export function CalendarButton({ c, open }: { c: Campaign; open: () => void }) {
  const w = c.world;
  const due = w ? agenda(c).filter((r) => r.at <= w.now) : [];
  return (
    <button aria-label="Календарь" onClick={open}>
      Календарь{w && " · " + dateLabel(w)}
      {due.length > 0 && " · Пора: " + due.length}
    </button>
  );
}
function Picker({
  w,
  at,
  set,
}: {
  w: World;
  at: number;
  set: (n: number) => void;
}) {
  const { year, month, day, time } = parts(w, at);
  return (
    <div class="date-fields">
      <label>
        Год
        <input
          type="number"
          min="1"
          value={year}
          onChange={(e) =>
            set(moment(w, +e.currentTarget.value, month, day, time) ?? at)
          }
        />
      </label>
      <label>
        Месяц
        <select
          value={month}
          onChange={(e) => {
            const m = +e.currentTarget.value;
            set(
              moment(w, year, m, Math.min(day, w.months[m].days), time) ?? at,
            );
          }}
        >
          {w.months.map((m, i) => (
            <option value={i}>{m.name}</option>
          ))}
        </select>
      </label>
      <label>
        День
        <input
          type="number"
          min="1"
          max={w.months[month].days}
          value={day}
          onChange={(e) =>
            set(moment(w, year, month, +e.currentTarget.value, time) ?? at)
          }
        />
      </label>
      <label>
        Время
        <input
          type="time"
          value={time}
          onChange={(e) =>
            set(moment(w, year, month, day, e.currentTarget.value) ?? at)
          }
        />
      </label>
    </div>
  );
}
export function Deadline({ c, e, save }: Props & { e: Entry }) {
  const w = c.world ?? newWorld();
  function set(n?: number) {
    c.world = w;
    e.deadline = n;
    save();
  }
  return e.deadline === undefined ? (
    <button type="button" onClick={() => set(Math.min(MAX, w.now + DAY))}>
      Назначить срок
    </button>
  ) : (
    <details>
      <summary>
        Срок · {dateLabel(w, e.deadline)} {w.now >= e.deadline && "· Пора"}
      </summary>
      <Picker w={w} at={e.deadline} set={set} />
      <button type="button" onClick={() => set()}>
        Убрать срок
      </button>
    </details>
  );
}
export function Calendar({
  c,
  save,
  visit,
}: Props & { visit: (id: string) => void }) {
  const w = c.world ?? newWorld();
  const [at, set] = useState(w.now),
    [title, name] = useState(""),
    [yearly, repeat] = useState(false),
    [raw, config] = useState(
      w.months.map((m) => m.name + " " + m.days).join("\n"),
    );
  const rows = agenda(c),
    { month, day } = parts(w, at);
  const marked = new Set(rows.map((r) => Math.floor(r.at / DAY)));
  function commit() {
    c.world = w;
    save();
  }
  function advance(n: number) {
    w.now = n;
    set(n);
    commit();
  }
  return (
    <div class="world">
      <h3>Сейчас · {dateLabel(w)}</h3>
      <div class="wrap">
        {[10, 60, 480, DAY].map((n, i) => (
          <button disabled={w.now + n > MAX} onClick={() => advance(w.now + n)}>
            {["+10 мин", "+1 час", "+8 часов", "+1 день"][i]}
          </button>
        ))}
      </div>
      <div class="world-grid">
        <section>
          <Picker w={w} at={at} set={set} />
          <div class="days">
            {Array.from({ length: w.months[month].days }, (_, i) => {
              const n = at + (i + 1 - day) * DAY;
              return (
                <button
                  disabled={n > MAX}
                  class={i + 1 === day ? "chosen" : ""}
                  onClick={() => set(n)}
                >
                  {i + 1}
                  {marked.has(Math.floor(n / DAY)) && "•"}
                </button>
              );
            })}
          </div>
          <div class="wrap">
            <button onClick={() => set(w.now)}>Сегодня</button>
            <button
              disabled={!!c.world && at === w.now}
              onClick={() => advance(at)}
            >
              Установить дату
            </button>
          </div>
          <label>
            Название события
            <input
              maxLength={160}
              value={title}
              onInput={(e) => name(e.currentTarget.value)}
            />
          </label>
          <div class="wrap">
            <label>
              <input
                type="checkbox"
                checked={yearly}
                onChange={() => repeat(!yearly)}
              />{" "}
              Каждый год
            </label>
            <button
              disabled={!title.trim() || w.events.length >= 2000}
              onClick={() => {
                w.events.push({ id: id(), title: title.trim(), at, yearly });
                name("");
                repeat(false);
                commit();
              }}
            >
              Добавить событие
            </button>
          </div>
        </section>
        <section>
          <h3>События и сроки</h3>
          {!rows.length && (
            <p>
              Выберите день и время для нового события. Сроки активных заданий
              появятся здесь автоматически.
            </p>
          )}
          <Paged
            rows={rows}
            draw={({ at: n, title, event, task }) => (
              <article>
                <small>
                  {n <= w.now
                    ? "Пора · "
                    : Math.floor(n / DAY) === Math.floor(w.now / DAY)
                      ? "Сегодня · "
                      : ""}
                  {dateLabel(w, n)}
                  {event?.yearly && " · ежегодно"}
                </small>
                <div class="wrap">
                  <button onClick={() => set(n)}>{title}</button>
                  {task ? (
                    <button onClick={() => visit(task.id)}>
                      Открыть задание
                    </button>
                  ) : (
                    event && (
                      <>
                        {n <= w.now && (
                          <button
                            onClick={() => {
                              logNote(c, "Событие", title);
                              dismiss(w, event);
                              commit();
                            }}
                          >
                            Сыграно
                          </button>
                        )}
                        <button
                          onClick={() => {
                            if (confirm("Удалить событие «" + title + "»?")) {
                              w.events = w.events.filter((x) => x !== event);
                              commit();
                            }
                          }}
                        >
                          Удалить
                        </button>
                      </>
                    )
                  )}
                </div>
              </article>
            )}
          />
        </section>
      </div>
      <details>
        <summary>Настроить месяцы</summary>
        <p>
          До 24 строк в формате «Название 30», от 1 до 100 дней. Сохраняется
          число дней от начала мира. Даты сроков и событий пересчитаются, старые
          записи журнала сохранят прежние даты.
        </p>
        <textarea
          rows={6}
          aria-label="Месяцы"
          value={raw}
          onInput={(e) => config(e.currentTarget.value)}
        />
        <button
          onClick={() => {
            const result = parseMonths(raw);
            if (!result.success)
              return alert("Проверьте названия и число дней");
            w.months = result.data;
            commit();
          }}
        >
          Применить месяцы
        </button>
      </details>
    </div>
  );
}
