import { useState } from "preact/hooks";
import type { Actor, Battle } from "./core";
import { strike, adjustedDamage, focusDC } from "./tactics";
import { signed } from "./sheet";
export function StrikePanel({
  battle,
  onApply,
}: {
  battle: Battle;
  onApply: (target: Actor, damage: number, line: string) => void;
}) {
  const actors = battle.actors;
  const [id, select] = useState(battle.current);
  const attacker = actors.find((a) => a.id === id) ?? actors[0];
  return (
    <div class="tactics">
      <label>
        Атакующий
        <select
          value={attacker.id}
          onChange={(e) => select(e.currentTarget.value)}
        >
          {actors.map((a) => (
            <option value={a.id}>
              {a.name} · {a.hp} HP
            </option>
          ))}
        </select>
      </label>
      <Action
        key={attacker.id}
        attacker={attacker}
        others={actors.filter((a) => a !== attacker)}
        onApply={onApply}
      />
    </div>
  );
}
function Action({
  attacker,
  others,
  onApply,
}: {
  attacker: Actor;
  others: Actor[];
  onApply: (target: Actor, damage: number, line: string) => void;
}) {
  const attacks =
    attacker.attacks?.filter((a) => a.bonus !== undefined && a.damage) ?? [];
  const [choice, pick] = useState(attacks.length ? "0" : "custom");
  const [victim, aim] = useState(
    (others.find((a) => a.side !== attacker.side && a.hp > 0) ?? others[0]).id,
  );
  const target = others.find((a) => a.id === victim)!;
  const [mode, choose] = useState(0),
    [bonus, setBonus] = useState("0"),
    [damage, setDamage] = useState("1d6"),
    [type, setType] = useState("");
  const [result, show] = useState<ReturnType<typeof strike>>(),
    [error, warn] = useState(""),
    [actual, setActual] = useState("");
  const a =
    choice === "custom"
      ? {
          name: "Своя атака",
          bonus: Number(bonus),
          damage,
          type,
          range: "",
          notes: "",
        }
      : attacks[+choice];
  const adjusted = (damage: number) => adjustedDamage(target, a.type, damage);
  const outcome = result?.critical
    ? "Критическое попадание"
    : result?.hit
      ? "Попадание"
      : "Промах";
  const line = result
    ? attacker.name +
      " → " +
      target.name +
      " · " +
      a.name +
      " · d20 [" +
      result.rolls.join(", ") +
      "] " +
      signed(a.bonus!) +
      " = " +
      result.total +
      " против КД " +
      target.ac +
      " · " +
      outcome
    : "";
  function reset() {
    show(undefined);
    warn("");
  }
  function resolve() {
    try {
      if (
        choice === "custom" &&
        (!bonus.trim() || !Number.isInteger(+bonus) || Math.abs(+bonus) > 999)
      )
        throw Error("Укажите целый бонус от −999 до 999.");
      const hit = strike(a, target, mode);
      setActual(String(adjusted(hit.damage)));
      show(hit);
    } catch (e) {
      warn((e as Error).message);
    }
  }
  return (
    <>
      <label>
        Цель
        <select
          value={victim}
          onChange={(e) => {
            aim(e.currentTarget.value);
            reset();
          }}
        >
          {others.map((t) => (
            <option value={t.id}>
              {t.name} · КД {t.ac} · {t.hp} HP {t.temp ? "+" + t.temp : ""}
            </option>
          ))}
        </select>
      </label>
      <label>
        Оружие
        <select
          value={choice}
          onChange={(e) => {
            pick(e.currentTarget.value);
            reset();
          }}
        >
          {attacks.map((a, i) => (
            <option value={i}>
              {a.name} · {signed(a.bonus!)} · {a.damage} {a.type}
            </option>
          ))}
          <option value="custom">Своя атака</option>
        </select>
      </label>
      {choice === "custom" && (
        <div class="grid">
          <label>
            К попаданию
            <input
              type="number"
              value={bonus}
              onInput={(e) => {
                setBonus(e.currentTarget.value);
                reset();
              }}
            />
          </label>
          <label>
            Формула урона
            <input
              value={damage}
              maxLength={24}
              onInput={(e) => {
                setDamage(e.currentTarget.value);
                reset();
              }}
            />
          </label>
          <label>
            Вид урона
            <input
              value={type}
              maxLength={80}
              onInput={(e) => {
                setType(e.currentTarget.value);
                reset();
              }}
            />
          </label>
        </div>
      )}
      {attacker.actions && (
        <details>
          <summary>Действия и особенности</summary>
          <div style={{ whiteSpace: "pre-wrap" }}>{attacker.actions}</div>
        </details>
      )}
      {a.range && <small>Дальность · {a.range}</small>}
      {a.notes && <p>Учтите вручную · {a.notes}</p>}
      <div class="wrap">
        {["Помеха", "Обычно", "Преимущество"].map((name, i) => (
          <button
            aria-pressed={mode === i - 1}
            onClick={() => {
              choose(i - 1);
              reset();
            }}
          >
            {name}
          </button>
        ))}
      </div>
      {error && <output role="alert">{error}</output>}
      {!result ? (
        <button class="primary" onClick={resolve}>
          Бросить атаку
        </button>
      ) : (
        <>
          <div class="estimate">
            <output aria-live="polite">{line}</output>
            {result.hit && (
              <>
                <p>
                  Урон{" "}
                  {result.dice.length > 0 && "[" + result.dice.join(", ") + "]"}{" "}
                  · {result.damage} {a.type} · после защиты{" "}
                  {adjusted(result.damage)}
                </p>
                <label>
                  Итоговый урон
                  <input
                    type="number"
                    min="0"
                    max="999999"
                    value={actual}
                    onInput={(e) => setActual(e.currentTarget.value)}
                  />
                </label>
                {target.focus && +actual > 0 && (
                  <small>
                    {+actual >= target.hp + target.temp
                      ? "Концентрация будет снята"
                      : "Концентрация · Телосложение " +
                        signed(target.conSave ?? 0) +
                        " против СЛ " +
                        focusDC(+actual)}
                  </small>
                )}
              </>
            )}
          </div>
          <button
            class="primary"
            disabled={
              !actual ||
              !Number.isInteger(+actual) ||
              +actual < 0 ||
              +actual > 999999
            }
            onClick={() =>
              onApply(
                target,
                +actual,
                line + (result.hit ? " · урон " + actual + " " + a.type : ""),
              )
            }
          >
            {result.hit ? "Применить урон" : "Записать промах"}
          </button>
          <button onClick={reset}>Сбросить бросок</button>
        </>
      )}
      <small>
        Защита срабатывает при точном совпадении типа урона. Проверьте условия и
        дополнительные эффекты до применения.
      </small>
    </>
  );
}
