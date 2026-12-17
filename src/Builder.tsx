import { useState } from "preact/hooks";
import { type Entry, type Battle } from "./core";
import { assemble, budget, reward, type Group } from "./tactics";
import { bestiary } from "./bestiary";
import { Paged } from "./Paged";
const tiers = ["Низкая", "Умеренная", "Высокая"];
export function Builder({
  entries,
  onFinish,
}: {
  entries: Entry[];
  onFinish: (battle: Battle, name?: string) => void;
}) {
  const heroes = entries.filter(
    (e) => e.kind === "card" && e.type === "Персонаж",
  );
  const [groups, change] = useState<Group[]>([]),
    [level, setLevel] = useState(1),
    [extra, setExtra] = useState(heroes.length ? 0 : 4),
    [tier, setTier] = useState(1),
    [random, roll] = useState(true),
    [search, find] = useState(""),
    [name, rename] = useState(""),
    [source, choose] = useState("SRD");
  const result = budget(groups, extra, level);
  const total = groups.reduce((sum, g) => sum + g.count, 0);
  function adjust(entry: Entry, party: boolean, n: number) {
    const old = groups.find((g) => g.entry === entry);
    if (old)
      change(
        groups
          .map((g) => (g === old ? { ...g, count: g.count + n } : g))
          .filter((g) => g.count > 0),
      );
    else change([...groups, { entry, party, count: 1 }]);
  }
  function number(
    label: string,
    n: number,
    min: number,
    set: (n: number) => void,
  ) {
    return (
      <label>
        {label}
        <input
          type="number"
          min={min}
          max="20"
          value={n}
          onChange={(e) => {
            const x = Math.max(
              min,
              Math.min(20, Math.trunc(+e.currentTarget.value)),
            );
            e.currentTarget.value = String(x);
            set(x);
          }}
        />
      </label>
    );
  }
  const left = result.totals[tier] - result.xp;
  const candidates = (
    source === "SRD"
      ? bestiary
      : entries.filter(
          (e) => e.kind === "card" && ["NPC", "Существо"].includes(e.type),
        )
  ).filter((e) =>
    [e.name, e.tags, e.sheet?.kind, e.sheet?.cr]
      .join(" ")
      .toLowerCase()
      .includes(search.trim().toLowerCase()),
  );
  function finish(save: boolean) {
    const b = assemble(groups, random);
    for (const actor of b.actors)
      if (bestiary.some((e) => e.id === actor.source)) delete actor.source;
    onFinish(b, save ? name.trim() : undefined);
  }
  return (
    <div class="tactics">
      <b>Группа · {result.heroes}</b>
      {heroes.length > 0 && (
        <div class="wrap">
          {heroes.map((e) => (
            <button
              disabled={total >= 60 && !groups.some((g) => g.entry === e)}
              aria-pressed={groups.some((g) => g.entry === e)}
              onClick={() =>
                adjust(e, true, groups.some((g) => g.entry === e) ? -1 : 1)
              }
            >
              {e.name} · ур. {e.sheet?.level ?? "?"}
            </button>
          ))}
        </div>
      )}
      <div class="grid">
        {number("Героев без карточек", extra, 0, setExtra)}
        {number("Их уровень", level, 1, setLevel)}
      </div>
      <small>
        Герои без карточек учитываются только в бюджете. В трекер попадут
        выбранные карточки.
      </small>
      <div class="estimate">
        <b>
          Противники · {result.foes} · {result.xp} XP
        </b>
        <div class="wrap">
          {tiers.map((t, i) => (
            <button aria-pressed={tier === i} onClick={() => setTier(i)}>
              {t} · {result.totals[i]}
            </button>
          ))}
        </div>
        <output aria-live="polite">
          {!result.heroes
            ? "Укажите состав группы"
            : result.missing.length
              ? "Нет данных · " + result.missing.join(", ")
              : !result.foes
                ? "Добавьте противников"
                : (tiers[result.tier] ?? "Выше высокой") +
                  " · " +
                  (left >= 0 ? "Осталось " + left : "Превышение на " + -left) +
                  " XP"}
        </output>
        {result.heroes > 0 && result.foes > 2 * result.heroes && (
          <small>
            Противников больше чем вдвое. У группы может не хватить действий.
          </small>
        )}
      </div>
      {groups
        .filter((g) => !g.party)
        .map(({ entry: e, count }) => (
          <div class="row">
            <span class="grow">
              {e.name} × {count} ·{" "}
              {reward(e) === undefined ? "?" : reward(e)! * count} XP
            </span>
            <button
              aria-label={"Убрать · " + e.name}
              onClick={() => adjust(e, false, -1)}
            >
              −
            </button>
            <button
              disabled={total >= 60}
              aria-label={"Ещё · " + e.name}
              onClick={() => adjust(e, false, 1)}
            >
              +
            </button>
          </div>
        ))}
      <label class="row">
        <input
          type="checkbox"
          checked={random}
          onChange={() => roll(!random)}
        />
        Бросить инициативу при сборке
      </label>
      <button
        class="primary"
        disabled={!result.foes || total > 60}
        onClick={() => finish(false)}
      >
        Начать столкновение
      </button>
      <div class="row">
        <input
          aria-label="Название столкновения"
          placeholder="Название шаблона"
          maxLength={100}
          value={name}
          onInput={(e) => rename(e.currentTarget.value)}
        />
        <button
          disabled={!result.foes || !name.trim() || total > 60}
          onClick={() => finish(true)}
        >
          В шаблоны
        </button>
      </div>
      {total >= 60 && <small>Лимит конструктора — 60 участников.</small>}
      <div class="wrap">
        {["SRD", "Кампания"].map((t) => (
          <button aria-pressed={source === t} onClick={() => choose(t)}>
            {t}
          </button>
        ))}
      </div>
      <input
        type="search"
        aria-label="Поиск противника"
        placeholder="Название, тип или CR"
        value={search}
        onInput={(e) => find(e.currentTarget.value)}
      />
      {!candidates.length && <small>Подходящих противников нет.</small>}
      <Paged
        key={source + search}
        rows={[...candidates]}
        draw={(e) => (
          <button
            class="candidate"
            disabled={total >= 60}
            aria-label={"Добавить · " + e.name}
            onClick={() => adjust(e, false, 1)}
          >
            + {e.name}
            <small>
              CR {e.sheet?.cr ?? "?"} · {reward(e) ?? "?"} XP
            </small>
          </button>
        )}
      />
      <small>
        Ориентировочная сложность по бюджету D&D 2024. Позиции, особые
        способности и состояние группы учитывает мастер.
      </small>
    </div>
  );
}
