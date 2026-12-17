import type { Actor, Entry } from "./core";
import { id } from "./core";

export function CreatureEditor({
  entry,
  save,
}: {
  entry: Entry;
  save: () => void;
}) {
  const stats = entry.stats ?? { max: 10, ac: 12, init: 10, actions: "" };
  return (
    <fieldset>
      <legend>Параметры боя</legend>
      <small>
        Инициатива задаёт готовое значение для порядка ходов. Бонус к броску
        указывается отдельно в профиле.
      </small>
      <div class="grid">
        {(["max", "ac", "init"] as const).map((key, i) => (
          <label>
            {["Максимум HP", "Класс доспеха", "Инициатива существа"][i]}
            <input
              type="number"
              min={i === 2 ? -999 : i === 0 ? 1 : 0}
              max="99999"
              value={stats[key]}
              onChange={(ev) => {
                const el = ev.currentTarget;
                stats[key] = Math.max(
                  +el.min,
                  Math.min(+el.max, Math.trunc(+el.value)),
                );
                if (entry.sheet?.hp !== undefined)
                  entry.sheet.hp = Math.min(stats.max, entry.sheet.hp);
                entry.stats = stats;
                save();
              }}
            />
          </label>
        ))}
      </div>
      <label>
        Действия и способности
        <textarea
          rows={3}
          value={stats.actions}
          onInput={(ev) => {
            stats.actions = ev.currentTarget.value;
            entry.stats = stats;
            save();
          }}
        />
      </label>
    </fieldset>
  );
}
export function Effects({
  draft,
  set,
}: {
  draft: Actor;
  set: (a: Actor) => void;
}) {
  const rows = draft.effects || [];
  return (
    <fieldset>
      <legend>Дополнительные эффекты</legend>
      <small>0 раундов — до снятия вручную</small>
      {rows.map((r, i) => (
        <div key={r.id} class="row effect">
          <label>
            Эффект {i + 1}
            <input
              required
              value={r.name}
              onInput={(e) => {
                r.name = e.currentTarget.value;
                set({ ...draft });
              }}
            />
          </label>
          <label>
            Раундов
            <input
              type="number"
              required
              min={0}
              max={9999}
              value={r.rounds}
              onInput={(e) => {
                r.rounds = +e.currentTarget.value;
                set({ ...draft });
              }}
            />
          </label>
          <button
            type="button"
            aria-label={"Снять эффект " + (i + 1)}
            onClick={() =>
              set({ ...draft, effects: rows.filter((x) => x !== r) })
            }
          >
            ×
          </button>
        </div>
      ))}
      <button
        type="button"
        onClick={() =>
          set({
            ...draft,
            effects: [...rows, { id: id(), name: "", rounds: 1 }],
          })
        }
      >
        + Эффект
      </button>
    </fieldset>
  );
}
