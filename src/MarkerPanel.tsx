import { useState } from "preact/hooks";
import type { ComponentChildren } from "preact";
import {
  blocks,
  id,
  type Campaign,
  type Entry,
  type Marker,
  type Block,
} from "./core";
import { assigned, catalog, groups, modules, toggle, drop } from "./markers";
import "./markers.css";
type Props = { c: Campaign; e: Entry; save: () => void };
export function Chips({
  rows,
  e,
  visit,
}: {
  rows: Marker[];
  e: Entry;
  visit?: (k: string) => void;
}) {
  return (
    <span class="marks">
      {rows
        .filter((m) => assigned(e, m))
        .map((m) => {
          const ref = m.id.startsWith("@");
          const label = m.icon + " " + m.name;
          return ref && visit ? (
            <button
              style={{ borderColor: m.color }}
              onClick={() => visit(m.id.slice(1))}
            >
              {label}
            </button>
          ) : (
            <span title={m.group} style={{ borderColor: m.color }}>
              {label}
            </span>
          );
        })}
    </span>
  );
}
export function MarkerTools({
  c,
  e,
  save,
  selected = [],
  filter,
}: {
  c: Campaign;
  e?: Entry;
  save: () => void;
  selected?: string[];
  filter?: (ids: string[]) => void;
}) {
  const [search, q] = useState(""),
    [draft, set] = useState<Marker>(),
    [manage, show] = useState(false);
  const rows = catalog(c).filter((m) => m.id !== "@" + e?.id);
  const own = rows.filter((m) => !m.id.startsWith("@"));
  const update = (p: Partial<Marker>) => set({ ...draft!, ...p });
  const swap = (b: Block) => {
    const a = Array.from(new Set([...(c.order ?? []), ...blocks]));
    const i = a.indexOf(b);
    if (i > 0) {
      a.splice(i, 1);
      a.splice(i - 1, 0, b);
      c.order = a;
      save();
    }
  };
  return (
    <details class="marker-tools" open={!!e}>
      <summary>
        {e ? "Маркеры" : "Фильтр по маркерам"} {selected.length || ""}
      </summary>
      <div class="wrap">
        <input
          type="search"
          placeholder="Найти маркер или связь"
          value={search}
          onInput={(ev) => q(ev.currentTarget.value)}
        />
        <button
          onClick={() =>
            set({
              id: id(),
              group: "Роль",
              name: search.trim(),
              color: "#9cc5ec",
              icon: "◆",
              blocks: [],
            })
          }
        >
          Новый маркер
        </button>
        <button
          aria-pressed={manage}
          onClick={() => {
            set(undefined);
            show(!manage);
          }}
        >
          {manage ? "К назначению" : "Настроить маркеры"}
        </button>
        {filter && selected.length > 0 && (
          <button onClick={() => filter([])}>Сбросить маркеры</button>
        )}
      </div>
      {draft && (
        <fieldset>
          <legend>Параметры маркера</legend>
          {(["name", "group", "icon", "color"] as const).map((k, i) => (
            <label>
              {["Имя маркера", "Группа", "Значок", "Цвет"][i]}
              <input
                type={k === "color" ? "color" : "text"}
                maxLength={k === "icon" ? 20 : 120}
                list={k === "group" ? "markgroups" : undefined}
                value={draft[k]}
                onInput={(ev) => update({ [k]: ev.currentTarget.value })}
              />
            </label>
          ))}
          <datalist id="markgroups">
            {[...new Set([...groups, ...own.map((m) => m.group)])]
              .filter((g) => !groups.slice(1, 3).includes(g))
              .map((g) => (
                <option value={g} />
              ))}
          </datalist>
          <div class="wrap">
            {blocks.map((b) => (
              <label class="row">
                <input
                  type="checkbox"
                  checked={draft.blocks.includes(b)}
                  onChange={() =>
                    update({
                      blocks: draft.blocks.includes(b)
                        ? draft.blocks.filter((x) => x !== b)
                        : [...draft.blocks, b],
                    })
                  }
                />
                {b}
              </label>
            ))}
          </div>
          {groups.slice(1, 3).includes(draft.group.trim()) && (
            <p>
              Для этой группы создайте карточку места или фракции и выберите её
              в связях.
            </p>
          )}
          <button
            disabled={
              !draft.name.trim() ||
              !draft.group.trim() ||
              groups.slice(1, 3).includes(draft.group.trim()) ||
              own.some(
                (m) =>
                  m.id !== draft.id &&
                  m.name === draft.name.trim() &&
                  m.group === draft.group.trim(),
              )
            }
            onClick={() => {
              const old = own.find((m) => m.id === draft.id);
              const value = {
                ...draft,
                name: draft.name.trim(),
                group: draft.group.trim(),
                icon: draft.icon.trim() || "◆",
              };
              if (old) {
                Object.assign(old, value);
                if (value.group === "Тип" && !old.legacy)
                  for (const card of c.entries)
                    if (
                      card.marks?.includes(old.id) &&
                      card.marks.filter((k) =>
                        own.some((m) => m.id === k && m.group === "Тип"),
                      ).length === 1
                    )
                      card.type = value.name;
              } else {
                c.markers!.push(value);
                if (e) toggle(c, e, value);
              }
              set(undefined);
              show(false);
              q("");
              save();
            }}
          >
            Сохранить маркер
          </button>
          <button onClick={() => set(undefined)}>Отмена</button>
          {own.some((m) => m.id === draft.id) && (
            <button
              onClick={() => {
                if (
                  confirm(
                    "Убрать маркер со всех карточек? Данные блоков сохранятся.",
                  )
                ) {
                  drop(c, draft);
                  filter?.(selected.filter((k) => k !== draft.id));
                  set(undefined);
                  save();
                }
              }}
            >
              Удалить маркер
            </button>
          )}
        </fieldset>
      )}
      {manage && (
        <>
          <p>Выберите маркер для изменения. Порядок блоков для кампании</p>
          <div class="wrap">
            {Array.from(new Set([...(c.order ?? []), ...blocks])).map(
              (b, i) => (
                <button disabled={!i} onClick={() => swap(b)}>
                  ↑ {b}
                </button>
              ),
            )}
          </div>
        </>
      )}
      <div class="mark-options">
        {[...new Set(rows.map((m) => m.group))].map((group) => {
          const subset = rows.filter(
            (m) =>
              m.group === group &&
              (!manage || !m.id.startsWith("@")) &&
              m.name.toLowerCase().includes(search.toLowerCase()),
          );
          return (
            subset.length > 0 && (
              <div class="marks">
                <b>{group}</b>
                {subset.slice(0, 60).map((m) => {
                  const on = e ? assigned(e, m) : selected.includes(m.id);
                  return (
                    <button
                      key={m.id}
                      aria-label={
                        (manage ? "Изменить " : e ? "Назначить " : "Фильтр ") +
                        m.name
                      }
                      aria-pressed={on}
                      style={{ borderColor: m.color }}
                      onClick={() => {
                        if (manage) set({ ...m });
                        else if (e) {
                          toggle(c, e, m);
                          save();
                        } else
                          filter?.(
                            on
                              ? selected.filter((k) => k !== m.id)
                              : [...selected, m.id],
                          );
                      }}
                    >
                      {on ? "✓ " : m.icon + " "}
                      {m.name}
                    </button>
                  );
                })}
                {subset.length > 60 && (
                  <small>Уточните поиск · ещё {subset.length - 60}</small>
                )}
              </div>
            )
          );
        })}
      </div>
    </details>
  );
}
const nameHidden = (b: Block, i: number) => b === "Сюжетный" && i === 4;
const fields: Record<Block, string[]> = {
  Сюжетный: [
    "Внешность",
    "Манера речи",
    "Мотивация",
    "Отношения",
    "Секреты мастера",
  ],
  Торговец: ["Ассортимент", "Цены", "Условия торговли"],
  Квестодатель: ["Условия выдачи", "Награда"],
  Фракция: ["Руководство", "Цели", "Дипломатия"],
  Локация: ["Особенности места"],
  Боевой: [],
};
const keys = ["appearance", "voice", "goal", "bonds", "secret"] as const;
export function Modules({
  c,
  e,
  save,
  combat,
  visit,
  edit = false,
  compact = false,
}: Props & {
  combat: ComponentChildren;
  edit?: boolean;
  compact?: boolean;
  visit: (k: string) => void;
}) {
  return (
    <>
      {modules(c, e).map((b) => {
        if (b === "Боевой")
          return compact ? (
            <details>
              <summary>Боевые данные</summary>
              {combat}
            </details>
          ) : (
            combat
          );
        const connected = c.entries.filter(
          (r) =>
            r !== e &&
            (b === "Квестодатель"
              ? r.kind === "scene" ||
                (r.kind === "note" &&
                  ["Задача", "Сюжетная линия"].includes(r.type))
              : ["Локация", "Фракция"].includes(b) && r.kind === "card"),
        );
        const related = connected.filter(
          (r) => e.links.includes(r.id) || r.links.includes(e.id),
        );
        const lines = fields[b].map((name, i) => {
          const k = b === "Сюжетный" ? keys[i] : undefined;
          const value = (k ? e.sheet?.[k] : e.extra?.[name]) ?? "";
          return edit ? (
            <label>
              {name}
              <textarea
                value={value}
                onInput={(ev) => {
                  const s = ev.currentTarget.value;
                  if (k) (e.sheet ??= {})[k] = s;
                  else (e.extra ??= {})[name] = s;
                  save();
                }}
              />
            </label>
          ) : value.trim() ? (
            <p class="mark-text">
              <b>{name}</b> {value}
            </p>
          ) : null;
        });
        if (!edit && !lines.some(Boolean) && !related.length) return null;
        return (
          <details key={b} open={edit || b === "Сюжетный"}>
            <summary>{b}</summary>
            {lines.map((line, i) =>
              !edit && line && nameHidden(b, i) ? (
                <details class="secret">
                  <summary>Для мастера</summary>
                  {line}
                </details>
              ) : (
                line
              ),
            )}
            {edit && connected.length > 0 ? (
              <details>
                <summary>
                  {b === "Квестодатель"
                    ? "Задания и сцены"
                    : b === "Фракция"
                      ? "Участники и фракции"
                      : "Места, обитатели и события"}
                </summary>
                {connected.map((r) => (
                  <label class="row">
                    <input
                      type="checkbox"
                      checked={related.includes(r)}
                      onChange={() => {
                        const [source, target] =
                          b === "Квестодатель" || e.links.includes(r.id)
                            ? [e, r]
                            : [r, e];
                        if (related.includes(r)) {
                          r.links = r.links.filter((x) => x !== e.id);
                          e.links = e.links.filter((x) => x !== r.id);
                        } else source.links.push(target.id);
                        save();
                      }}
                    />
                    {r.name} · {r.type}
                  </label>
                ))}
              </details>
            ) : (
              <div class="wrap">
                {related.map((r) => (
                  <button onClick={() => visit(r.id)}>
                    {r.name} · {r.type}
                  </button>
                ))}
              </div>
            )}
          </details>
        );
      })}
    </>
  );
}
