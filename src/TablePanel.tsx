import { useState } from "preact/hooks";
import { id, type Campaign, type RollTable } from "./core";
import { drawRow, parseTable, keepRow } from "./tables";
type Result = ReturnType<typeof drawRow> & { table: RollTable; saved?: string };
export function Tables({
  c,
  save,
  visit,
  back,
}: {
  c: Campaign;
  save: () => void;
  visit: (id: string) => void;
  back: () => void;
}) {
  const list = c.tables ?? [];
  const [editing, edit] = useState<RollTable>(),
    [name, title] = useState(""),
    [raw, input] = useState(""),
    [history, set] = useState<Result[]>([]);
  const result = history[0];
  function start(t: RollTable = { id: id(), name: "", rows: [] }) {
    edit(t);
    title(t.name);
    input(
      t.rows
        .map(
          (r) =>
            (r.weight === 1 && !r.text.includes("|") ? "" : r.weight + " | ") +
            r.text,
        )
        .join("\n"),
    );
  }
  if (editing) {
    const exists = list.includes(editing);
    return (
      <div class="world">
        <label>
          Название таблицы
          <input
            maxLength={80}
            value={name}
            onInput={(e) => title(e.currentTarget.value)}
          />
        </label>
        <p>
          Один вариант на строку. Вес от 1 до 999 перед чертой задаёт частоту.
          Без веса все варианты равновероятны.
        </p>
        <label>
          Варианты
          <textarea
            rows={9}
            placeholder={"3 | Стража меняет караул\nЗакрывают городские ворота"}
            value={raw}
            onInput={(e) => input(e.currentTarget.value)}
          />
        </label>
        <div class="wrap">
          <button
            onClick={() => {
              const parsed = parseTable(editing.id, name, raw);
              if (!parsed.success) {
                const index = parsed.error.issues[0].path[1];
                return alert(
                  typeof index === "number"
                    ? "Проверьте вес и текст варианта № " +
                        (index + 1) +
                        " (до 500 символов)"
                    : "Укажите название и от 1 до 500 вариантов",
                );
              }
              if (
                list.some((t) => t !== editing && t.name === parsed.data.name)
              )
                return alert("Такое название уже есть");
              c.tables = [parsed.data, ...list.filter((t) => t !== editing)];
              edit(undefined);
              save();
            }}
          >
            Сохранить таблицу
          </button>
          <button onClick={() => edit(undefined)}>Отмена</button>
          {exists && (
            <button
              onClick={() => {
                if (confirm("Удалить таблицу «" + editing.name + "»?")) {
                  c.tables = list.filter((t) => t !== editing);
                  if (c.sources)
                    for (const key of Object.keys(c.sources))
                      if (c.sources[key] === editing.id) delete c.sources[key];
                  set(history.filter((r) => r.table.id !== editing.id));
                  edit(undefined);
                  save();
                }
              }}
            >
              Удалить таблицу
            </button>
          )}
        </div>
      </div>
    );
  }
  function roll(t: RollTable) {
    set([{ ...drawRow(t), table: t }, ...history.slice(0, 9)]);
  }
  function update(fields: Partial<Result>) {
    set([{ ...result, ...fields }, ...history.slice(1)]);
  }
  return (
    <div class="world">
      <div class="wrap">
        <button onClick={back}>К генераторам</button>
        <button disabled={list.length >= 100} onClick={() => start()}>
          Новая таблица
        </button>
      </div>
      {result && (
        <article>
          <h3>
            {result.table.name} · {result.roll} из {result.total}
          </h3>
          <textarea
            aria-label="Результат таблицы"
            rows={3}
            disabled={!!result.saved}
            value={result.text}
            maxLength={4000}
            onInput={(e) => update({ text: e.currentTarget.value })}
          />
          <div class="wrap">
            <button
              onClick={() => roll(list.find((t) => t.id === result.table.id)!)}
            >
              Ещё вариант
            </button>
            {history.length > 1 && (
              <button onClick={() => set(history.slice(1))}>Предыдущий</button>
            )}
            {result.saved ? (
              <button onClick={() => visit(result.saved!)}>
                Открыть запись
              </button>
            ) : (
              ["Заметка", "Задача", "NPC", "Локация"].map((t) => (
                <button
                  disabled={!result.text.trim()}
                  onClick={() => {
                    try {
                      const e = keepRow(c, result.table, result.text, t);
                      update({ saved: e.id });
                      save();
                    } catch (err) {
                      alert(String(err));
                    }
                  }}
                >
                  {t === "Заметка" ? "В журнал" : "+ " + t}
                </button>
              ))
            )}
          </div>
        </article>
      )}
      <h3>Мои таблицы · {list.length}</h3>
      {!list.length && (
        <p>
          Создайте таблицу слухов, имён или дорожных встреч. Нажмите на
          название, чтобы выбрать случайную строку.
        </p>
      )}
      {list.map((t) => (
        <article class="wrap">
          <button class="grow" onClick={() => roll(t)}>
            {t.name}
          </button>
          <button
            aria-label={"Изменить таблицу " + t.name}
            onClick={() => start(t)}
          >
            Изменить
          </button>
        </article>
      ))}
    </div>
  );
}
