import { Tables } from "./TablePanel";
import { useState } from "preact/hooks";
import type { Campaign } from "./core";
import { currentScene } from "./chronicle";
import {
  generateFor,
  fields,
  sourceKey,
  genders,
  type Gender,
  type Field,
  settings,
  kinds,
  styles,
  destinations,
  keepIdea,
  type Idea,
  type Place,
  type Kind,
} from "./improv";
import { Dices, ArrowLeft, Check } from "lucide-preact";

type Draft = { choice?: Gender; idea: Idea; style: number; saved?: string };
// Scratch history is scoped to the current campaign and never written to backups.
let owner: string | undefined;
let recent: Draft[] = [];
export function ImprovPanel({
  c,
  save,
  visit,
}: {
  c: Campaign;
  save: () => void;
  visit: (id: string) => void;
}) {
  if (owner !== c.id) {
    owner = c.id;
    recent = [];
  }
  const [draft, set] = useState<Draft>(
    () =>
      recent[0] ??
      (recent[0] = {
        idea: generateFor(c, "NPC", "Город", 0, "Случайный"),
        style: 0,
      }),
  );
  const [link, attach] = useState(true),
    [error, fail] = useState("");
  const [tables, show] = useState(false);
  if (tables)
    return <Tables c={c} save={save} visit={visit} back={() => show(false)} />;
  const scene = currentScene(c);
  const { idea, style, choice = "Случайный" } = draft;
  const person = idea.kind === "Имя" || idea.kind === "NPC";
  const slots = (Object.keys(fields) as Field[]).filter(
    (f) =>
      f === "name" ||
      idea.kind === "NPC" ||
      (idea.kind !== "Имя" && (f === "text" || f === "secret")),
  );
  function bind(field: Field, table: string) {
    const key = sourceKey(idea.kind, field);
    const sources = (c.sources ??= {});
    if (table) sources[key] = table;
    else delete sources[key];
    const fresh = generateFor(
      c,
      idea.kind,
      idea.place,
      style,
      idea.gender ?? choice,
    );
    update({ ...draft, idea: { ...idea, [field]: fresh[field] } });
    save();
  }
  const actions: Record<string, string> = {
    NPC: "Сохранить NPC",
    Локация: "Сохранить локацию",
    Заметка: "В журнал",
    Задача: "Создать задание",
    Событие: "Записать событие",
    Сцена: "Добавить сцену",
  };
  const saved = c.entries.find((e) => e.id === draft.saved);
  const card = destinations(idea.kind).length === 1;
  function update(next: Draft) {
    recent = [next, ...recent.slice(1)];
    set(next);
    fail("");
  }
  function roll(
    kind: Kind = idea.kind,
    place: Place = idea.place,
    origin = style,
    sex = choice,
  ) {
    const carry =
      kind === "NPC" && idea.kind === "Имя" && !saved && idea.name.trim();
    const make = () =>
      generateFor(c, kind, place, origin, carry ? (idea.gender ?? sex) : sex);
    let next = make();
    if (!carry && !c.sources?.[sourceKey(kind, "name")])
      for (let i = 0; i < 6 && next.name === idea.name; i++) next = make();
    recent = [draft, ...recent.slice(1, 11)];
    if (carry) next.name = idea.name;
    recent.unshift({ idea: next, style: origin, choice: sex });
    set(recent[0]);
    fail("");
  }
  function input(key: Field, label: string, long = false) {
    const props = {
      value: idea[key],
      disabled: !!saved,
      maxLength: key === "name" ? 500 : 4000,
      onInput: (e: Event) =>
        update({
          ...draft,
          idea: { ...idea, [key]: (e.target as HTMLInputElement).value },
        }),
    };
    return (
      <label>
        {label}
        {long ? (
          <textarea rows={key === "text" ? 3 : 2} {...props} />
        ) : (
          <input {...props} />
        )}
      </label>
    );
  }
  return (
    <div class="journal improv">
      <div class="idea-tabs">
        <button style={{ gridColumn: "1/-1" }} onClick={() => show(true)}>
          Мои таблицы
        </button>
        {kinds.map((k) => (
          <button
            aria-pressed={idea.kind === k}
            onClick={() => {
              if (k !== idea.kind) roll(k);
            }}
          >
            {k}
          </button>
        ))}
      </div>
      <div class="generator-options">
        {person && (
          <label>
            Пол
            <select
              aria-label="Пол"
              value={choice}
              onChange={(e) =>
                roll(
                  idea.kind,
                  idea.place,
                  style,
                  e.currentTarget.value as Gender,
                )
              }
            >
              {genders.map((g) => (
                <option value={g}>
                  {g === "Случайный" ? g + " · " + idea.gender : g}
                </option>
              ))}
            </select>
          </label>
        )}
        {idea.kind !== "Имя" && (
          <label>
            Обстановка
            <select
              value={idea.place}
              onChange={(e) => roll(idea.kind, e.currentTarget.value as Place)}
            >
              {settings.map((s) => (
                <option>{s}</option>
              ))}
            </select>
          </label>
        )}
        {card && (
          <label>
            Стиль имён
            <select
              value={style}
              onChange={(e) =>
                roll(idea.kind, idea.place, +e.currentTarget.value)
              }
            >
              {styles.map((s, i) => (
                <option value={i}>{s}</option>
              ))}
            </select>
          </label>
        )}
      </div>
      {!saved && !!c.tables?.length && (
        <details class="secret">
          <summary>
            Таблицы генератора ·{" "}
            {slots.filter((f) => c.sources?.[sourceKey(idea.kind, f)]).length}
          </summary>
          <small>
            Выбор заменит только это поле. Своя таблица имеет приоритет над
            полом и стилем. Для имени указывайте полное имя.
          </small>
          <div class="generator-options">
            {slots.map((f) => {
              const label = f === "name" && person ? "Имя" : fields[f];
              return (
                <label>
                  {label}
                  <select
                    aria-label={"Таблица · " + label}
                    value={c.sources?.[sourceKey(idea.kind, f)] ?? ""}
                    onChange={(e) => bind(f, e.currentTarget.value)}
                  >
                    <option value="">Встроенная</option>
                    {c.tables?.map((t) => (
                      <option value={t.id}>{t.name}</option>
                    ))}
                  </select>
                </label>
              );
            })}
          </div>
        </details>
      )}
      <div class="row">
        <button
          disabled={recent.length < 2}
          onClick={() => {
            recent.shift();
            set(recent[0]);
            fail("");
          }}
        >
          <ArrowLeft />
          Предыдущий
        </button>
        <button onClick={() => roll()}>
          <Dices />
          Ещё вариант
        </button>
      </div>
      <article class={idea.kind === "NPC" ? "npc-fields" : ""}>
        {input(
          "name",
          idea.kind === "Имя" || idea.kind === "NPC"
            ? "Имя персонажа"
            : "Название",
        )}
        {idea.kind === "NPC" && (
          <>
            {input("role", "Занятие")}
            {input("voice", "Манера речи", true)}
            {input("goal", "Цель", true)}
          </>
        )}
        {idea.kind !== "Имя" && (
          <>
            {input("text", "Описание", true)}
            <details class="secret">
              <summary>Для мастера</summary>
              {input("secret", "Скрытая деталь", true)}
            </details>
          </>
        )}
      </article>
      {error && <output role="alert">{error}</output>}
      {saved ? (
        <>
          <b>
            <Check /> Сохранено · {saved.name}
          </b>
          <button onClick={() => visit(saved.id)}>Открыть сохранённое</button>
        </>
      ) : (
        <>
          {card && scene && (
            <label class="row">
              <input
                type="checkbox"
                checked={link}
                onChange={() => attach(!link)}
              />
              Связать со сценой «{scene.name}»
            </label>
          )}
          {idea.kind === "Имя" && (
            <small>
              Выберите NPC, чтобы дополнить это имя характером и целью.
            </small>
          )}
          <div class="wrap keep-idea">
            {destinations(idea.kind).map((as, i) => (
              <button
                class={i ? "" : "primary"}
                disabled={!idea.name.trim() || (as === "Сцена" && !c.session)}
                onClick={() => {
                  try {
                    const e = keepIdea(c, idea, as, link);
                    update({ ...draft, saved: e.id });
                    save();
                  } catch (err) {
                    fail((err as Error).message);
                  }
                }}
              >
                {actions[as]}
              </button>
            ))}
          </div>
        </>
      )}
      <small>
        Последние варианты доступны до перезагрузки или смены кампании. В
        кампании останутся только сохранённые записи.
      </small>
    </div>
  );
}
