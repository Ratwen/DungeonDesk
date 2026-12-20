import { useState } from "preact/hooks";
import type { Entry } from "./core";
import { abilities, skills, mechanics, signed, d20, type Sheet } from "./sheet";
import { Dices, Plus, Trash2 } from "lucide-preact";
import "./sheet.css";

type TextKey = {
  [K in keyof Sheet]-?: NonNullable<Sheet[K]> extends string ? K : never;
}[keyof Sheet];
const labels: Record<TextKey, string> = {
  player: "Игрок",
  species: "Вид / раса",
  background: "Предыстория",
  profession: "Класс",
  subclass: "Подкласс",
  size: "Размер",
  kind: "Тип существа",
  alignment: "Мировоззрение",
  cr: "Опасность (CR)",
  habitat: "Среда обитания",
  treasure: "Сокровища",
  gender: "Пол",
  role: "Роль",
  faction: "Фракция",
  attitude: "Отношение к группе",
  goal: "Цель",
  secret: "Секрет мастера",
  voice: "Манера речи",
  appearance: "Внешность",
  story: "История и характер",
  ideals: "Идеалы",
  bonds: "Привязанности",
  flaws: "Слабости характера",
  hitDice: "Кости хитов",
  conditions: "Состояния",
  acNote: "Источник КД",
  speed: "Скорость и перемещение",
  senses: "Чувства",
  languages: "Языки",
  vulnerable: "Уязвимости",
  resistant: "Сопротивления урону",
  immune: "Иммунитеты к урону",
  conditionImmune: "Иммунитеты к состояниям",
  armor: "Владение доспехами и щитами",
  weapons: "Владение оружием",
  tools: "Инструменты",
  gear: "Снаряжение",
  attunement: "Настройка предметов",
  traits: "Особенности",
  classFeatures: "Умения класса",
  speciesTraits: "Видовые особенности",
  feats: "Черты",
  multiattack: "Мультиатака",
  bonusActions: "Бонусные действия",
  reactions: "Реакции",
  legendary: "Легендарные действия",
  legendaryResistance: "Легендарное сопротивление",
  lair: "Действия логова",
  regional: "Региональные эффекты",
  tactics: "Тактика",
  magic: "Магия и ограничения",
};
const tabs = [
  "Профиль",
  "Проверки",
  "Защита",
  "Атаки",
  "Магия",
  "Запасы",
  "Отыгрыш",
];
const short = ["СИЛ", "ЛОВ", "ТЕЛ", "ИНТ", "МДР", "ХАР"];
const coins = ["Медные", "Серебряные", "Электрум", "Золотые", "Платиновые"];
type Pool = { max: number; used: number };
type Props = {
  entry: Entry;
  edit?: boolean;
  save: () => void;
  onRoll?: (formula: string, name: string) => void;
  recent?: string;
};
export function SheetPanel({ entry, edit, save, onRoll, recent }: Props) {
  const [tab, choose] = useState(0);
  const s: Sheet = entry.sheet ?? {},
    monster = entry.type === "Существо",
    hero = entry.type === "Персонаж",
    m = mechanics(s, monster),
    max = entry.stats?.max ?? 10;
  function commit() {
    entry.sheet = s;
    save();
  }
  function input(
    label: string,
    value: string | undefined,
    change: (v: string) => void,
    long = false,
  ) {
    if (!edit)
      return value ? (
        <div class="sheet-data">
          <small>{label}</small>
          {value}
        </div>
      ) : null;
    return (
      <label>
        {label}
        {long ? (
          <textarea
            rows={2}
            maxLength={20000}
            value={value ?? ""}
            onInput={(e) => {
              change(e.currentTarget.value);
              commit();
            }}
          />
        ) : (
          <input
            maxLength={20000}
            value={value ?? ""}
            onInput={(e) => {
              change(e.currentTarget.value);
              commit();
            }}
          />
        )}
      </label>
    );
  }
  function fields(keys: TextKey[], long = false) {
    return keys.map((k) => input(labels[k], s[k], (v) => (s[k] = v), long));
  }
  function num(
    label: string,
    v: number | undefined,
    set: (x: number | undefined) => void,
    min = 0,
    maxValue = 99999,
    auto?: number,
  ) {
    if (!edit)
      return v !== undefined || auto !== undefined ? (
        <div class="sheet-data">
          <small>{label}</small>
          {v ?? auto}
        </div>
      ) : null;
    return (
      <label>
        {label}
        <input
          type="number"
          min={min}
          max={maxValue}
          placeholder={auto === undefined ? "" : "Авто · " + auto}
          value={v ?? ""}
          onChange={(e) => {
            const el = e.currentTarget,
              value =
                el.value === ""
                  ? undefined
                  : Math.min(maxValue, Math.max(min, Math.trunc(+el.value)));
            el.value = value === undefined ? "" : String(value);
            set(value);
            commit();
          }}
        />
      </label>
    );
  }
  function flag(
    label: string,
    value: boolean | undefined,
    set: (b: boolean) => void,
  ) {
    if (!edit && !value) return null;
    return (
      <label class="row">
        <input
          type="checkbox"
          checked={!!value}
          disabled={!edit}
          onChange={(e) => {
            set(e.currentTarget.checked);
            commit();
          }}
        />
        {label}
      </label>
    );
  }
  function check(name: string, value: number) {
    return edit ? (
      <strong>{signed(value)}</strong>
    ) : (
      <button
        aria-label={"Бросить · " + name}
        title={name + " · " + d20(value)}
        onClick={() => onRoll?.(d20(value), name)}
      >
        <Dices />
        {signed(value)}
      </button>
    );
  }
  function proficiency(type: "skills" | "saves", i: number, title: string) {
    const row = s[type]?.[i] ?? { rank: 0 };
    function change() {
      const list = (s[type] ??= Array.from(
        { length: type === "skills" ? 18 : 6 },
        () => ({ rank: 0 }),
      ));
      list[i] = row;
    }
    if (!edit)
      return row.override !== undefined
        ? "✦"
        : row.rank === 2
          ? "◆◆"
          : row.rank
            ? "◆"
            : "";
    return (
      <>
        <select
          aria-label={"Владение · " + title}
          value={row.rank}
          onChange={(e) => {
            row.rank = +e.currentTarget.value;
            change();
            commit();
          }}
        >
          <option value={0}>Нет</option>
          <option value={1}>Владение</option>
          {type === "skills" && <option value={2}>Экспертиза</option>}
        </select>
        {num(
          "Итог · " + title,
          row.override,
          (x) => {
            row.override = x;
            change();
          },
          -999,
          999,
        )}
      </>
    );
  }
  function pool(p: Pool, title: string, update: () => void) {
    return (
      <div class="sheet-pool">
        <b>{title}</b>
        {edit ? (
          <>
            {num("Всего · " + title, p.max, (n) => {
              p.max = n ?? 0;
              p.used = Math.min(p.used, p.max);
              update();
            })}
            {num(
              "Потрачено · " + title,
              p.used,
              (n) => {
                p.used = n ?? 0;
                update();
              },
              0,
              p.max,
            )}
          </>
        ) : (
          <>
            <button
              aria-label={"Потратить · " + title}
              disabled={p.used >= p.max}
              onClick={() => {
                p.used++;
                update();
                commit();
              }}
            >
              −
            </button>
            <b>
              {p.max - p.used} / {p.max}
            </b>
            <button
              aria-label={"Вернуть · " + title}
              disabled={!p.used}
              onClick={() => {
                p.used--;
                update();
                commit();
              }}
            >
              +
            </button>
          </>
        )}
      </div>
    );
  }
  function remove(label: string, del: () => void) {
    return (
      edit && (
        <button
          aria-label={"Удалить · " + label}
          onClick={() => {
            if (confirm("Удалить запись «" + label + "»?")) {
              del();
              commit();
            }
          }}
        >
          <Trash2 />
          Удалить
        </button>
      )
    );
  }
  function add(label: string, fn: () => void, full: boolean) {
    return (
      edit && (
        <button
          disabled={full}
          onClick={() => {
            fn();
            commit();
          }}
        >
          <Plus />
          {label}
        </button>
      )
    );
  }
  const saves = (i: number) => "Спасбросок · " + abilities[i];
  return (
    <div class={"sheet" + (edit ? " editing" : "")}>
      <div class="sheet-tabs">
        {tabs.map((name, i) => (
          <button aria-pressed={i === tab} onClick={() => choose(i)}>
            {name}
          </button>
        ))}
      </div>
      {!edit && recent && <output aria-live="polite">{recent}</output>}
      {tab === 0 && (
        <>
          <div class="sheet-grid">
            {!monster &&
              fields([
                "player",
                "profession",
                "subclass",
                "species",
                "background",
              ])}
            {!monster && num("Уровень", s.level, (n) => (s.level = n), 1, 20)}
            {fields(["size", "kind", "alignment"])}
            {!hero && fields(["cr", "habitat", "treasure"])}
            {num(
              hero ? "Опыт" : "Опыт (XP)",
              s.xp,
              (n) => (s.xp = n),
              0,
              999999999,
            )}
            {num(
              "Бонус мастерства",
              s.proficiency,
              (n) => (s.proficiency = n),
              -999,
              999,
              m.pb,
            )}
            {fields(["speed", "languages"])}
            {edit && (
              <button
                onClick={() => {
                  entry.stats = {
                    max,
                    ac: 12,
                    actions: "",
                    ...entry.stats,
                    init: 10 + m.init,
                  };
                  commit();
                }}
              >
                В порядок боя · 10 + бонус = {10 + m.init}
              </button>
            )}
            {num(
              "Бонус инициативы",
              s.initBonus,
              (n) => (s.initBonus = n),
              -999,
              999,
              m.init,
            )}
            {num(
              "Пассивное восприятие",
              s.passive,
              (n) => (s.passive = n),
              0,
              99999,
              m.passive,
            )}
          </div>
          {!edit && (
            <div class="ability-strip">
              {abilities.map((name, i) => (
                <div>
                  <small>
                    {short[i]} · {m.scores[i]}
                  </small>
                  {check(name, m.modifiers[i])}
                </div>
              ))}
            </div>
          )}
          {edit && (
            <small>
              Мастерство рассчитывается по уровню или CR (например, 1/2). Пустые
              характеристики считаются равными 10. Укажите итоговый бонус
              вручную для исключений.
            </small>
          )}
          {fields(
            [
              "traits",
              ...(monster
                ? []
                : (["classFeatures", "speciesTraits", "feats"] as TextKey[])),
            ],
            true,
          )}
        </>
      )}
      {tab === 1 && (
        <>
          <div class="wrap">
            <b>Мастерство {signed(m.pb)}</b>
            <span class="space" />
            Инициатива {check("Инициатива", m.init)}
          </div>
          <small>
            {edit
              ? "В поле «Итог» можно заменить расчёт точным бонусом из книги. Очистите его, чтобы вернуть расчёт."
              : "◆ Владение · ◆◆ Экспертиза · ✦ Задан вручную"}
          </small>
          {abilities.map((name, i) => (
            <div class="sheet-stat">
              <div class="wrap">
                <b>{name}</b>
                {edit
                  ? num(
                      "Значение · " + name,
                      s.scores?.[i],
                      (x) => {
                        (s.scores ??= Array(6).fill(10))[i] = x ?? 10;
                      },
                      1,
                      30,
                      10,
                    )
                  : m.scores[i]}
                {check(name, m.modifiers[i])}
              </div>
              <div class="sheet-bonus">
                <span>Спасбросок</span>
                {proficiency("saves", i, saves(i))}
                {check(saves(i), m.saves[i])}
              </div>
              {skills.map(
                ([label, ability], j) =>
                  ability === i && (
                    <div class="sheet-bonus">
                      <span>{label}</span>
                      {proficiency("skills", j, label)}
                      {check(label, m.checks[j])}
                    </div>
                  ),
              )}
            </div>
          ))}
        </>
      )}
      {tab === 2 && (
        <>
          <div class="sheet-grid">
            {num("Текущие HP", s.hp, (n) => (s.hp = n), 0, max, max)}
            {num("Временные HP", s.temp, (n) => (s.temp = n), 0, 99999, 0)}
            {fields(["hitDice", "acNote"])}
            {!monster &&
              num("Потрачено костей хитов", s.spent, (n) => (s.spent = n))}
            {!monster &&
              num(
                "Успехи против смерти",
                s.deathGood,
                (n) => (s.deathGood = n),
                0,
                3,
              )}
            {!monster &&
              num(
                "Провалы против смерти",
                s.deathBad,
                (n) => (s.deathBad = n),
                0,
                3,
              )}
            {flag("Щит учтён в КД", s.shield, (b) => (s.shield = b))}
            {!monster &&
              flag(
                "Героическое вдохновение",
                s.inspiration,
                (b) => (s.inspiration = b),
              )}
          </div>
          {fields(
            [
              "conditions",
              "senses",
              "resistant",
              "vulnerable",
              "immune",
              "conditionImmune",
              "legendaryResistance",
            ],
            true,
          )}
        </>
      )}
      {tab === 3 && (
        <>
          {edit && (
            <small>
              Для броска урона укажите одну формулу, например 2d6+3.
              Дополнительный урон запишите в эффекте.
            </small>
          )}
          {fields(["multiattack"], true)}
          {s.attacks?.map((a, i) => (
            <div class="sheet-stat">
              {edit ? (
                <div class="sheet-grid">
                  {input("Название атаки", a.name, (n) => (a.name = n))}
                  {num("Бонус атаки", a.bonus, (n) => (a.bonus = n), -999, 999)}
                  {num("СЛ спасброска", a.dc, (n) => (a.dc = n))}
                  {input("Урон · формула", a.damage, (n) => (a.damage = n))}
                  {input("Тип урона", a.type, (n) => (a.type = n))}
                  {input("Дальность", a.range, (n) => (a.range = n))}
                </div>
              ) : (
                <div class="wrap">
                  <b>{a.name || "Атака"}</b>
                  {a.bonus !== undefined && check(a.name || "Атака", a.bonus)}
                  {a.dc !== undefined && "СЛ " + a.dc} {a.range}
                  {a.damage && (
                    <button
                      onClick={() => onRoll?.(a.damage, "Урон · " + a.name)}
                    >
                      <Dices />
                      {a.damage} {a.type}
                    </button>
                  )}
                </div>
              )}
              {input(
                "Дополнительный эффект",
                a.notes,
                (n) => (a.notes = n),
                true,
              )}
              {remove(a.name || "Атака " + (i + 1), () =>
                s.attacks!.splice(i, 1),
              )}
            </div>
          ))}
          {add(
            "Добавить атаку",
            () =>
              (s.attacks ??= []).push({
                name: "",
                damage: "",
                type: "",
                range: "",
                notes: "",
              }),
            (s.attacks?.length ?? 0) >= 50,
          )}
          {fields(
            [
              "bonusActions",
              "reactions",
              "legendary",
              "lair",
              "regional",
              "tactics",
            ],
            true,
          )}
          {!edit && !s.attacks?.length && (
            <small>Добавьте оружие или атаку в редакторе карточки.</small>
          )}
        </>
      )}
      {tab === 4 && (
        <>
          {edit ? (
            <label>
              Базовая характеристика
              <select
                value={s.casting ?? ""}
                onChange={(e) => {
                  s.casting =
                    e.currentTarget.value === ""
                      ? undefined
                      : +e.currentTarget.value;
                  commit();
                }}
              >
                <option value="">Не выбрана</option>
                {abilities.map((name, i) => (
                  <option value={i}>{name}</option>
                ))}
              </select>
            </label>
          ) : (
            s.casting !== undefined && (
              <b>
                {abilities[s.casting]} · {signed(m.casting!)}
              </b>
            )
          )}
          <div class="sheet-grid">
            {num(
              "СЛ заклинаний",
              s.spellDC,
              (n) => (s.spellDC = n),
              0,
              99999,
              m.dc,
            )}
            {edit
              ? num(
                  "Бонус атаки заклинанием",
                  s.spellAttack,
                  (n) => (s.spellAttack = n),
                  -999,
                  999,
                  m.spellAttack,
                )
              : m.spellAttack !== undefined && (
                  <div class="row">
                    Атака {check("Атака заклинанием", m.spellAttack)}
                  </div>
                )}
          </div>
          {fields(["magic"], true)}
          {Array.from({ length: 9 }, (_, i) => {
            const p = s.slots?.[i] ?? { max: 0, used: 0 };
            return (
              (edit || p.max > 0) &&
              pool(p, "Ячейки " + (i + 1), () => {
                (s.slots ??= Array.from({ length: 9 }, () => ({
                  max: 0,
                  used: 0,
                })))[i] = p;
              })
            );
          })}
          {s.spells?.map((spell, i) => (
            <div class="sheet-stat">
              <div class="sheet-grid">
                {input("Заклинание", spell.name, (v) => (spell.name = v))}
                {num(
                  "Круг · 0 для заговора",
                  spell.level,
                  (v) => (spell.level = v ?? 0),
                  0,
                  9,
                )}
                {input(
                  "Время накладывания",
                  spell.time,
                  (v) => (spell.time = v),
                )}
                {input("Дистанция", spell.range, (v) => (spell.range = v))}
                {input(
                  "Длительность",
                  spell.duration,
                  (v) => (spell.duration = v),
                )}
                {input(
                  "Компоненты",
                  spell.components,
                  (v) => (spell.components = v),
                )}
                {flag(
                  "Концентрация",
                  spell.concentration,
                  (b) => (spell.concentration = b),
                )}
                {flag("Ритуал", spell.ritual, (b) => (spell.ritual = b))}
              </div>
              {input(
                "Описание заклинания",
                spell.notes,
                (v) => (spell.notes = v),
                true,
              )}
              {remove(spell.name || "Заклинание " + (i + 1), () =>
                s.spells!.splice(i, 1),
              )}
            </div>
          ))}
          {add(
            "Добавить заклинание",
            () =>
              (s.spells ??= []).push({
                name: "",
                level: 0,
                time: "",
                range: "",
                duration: "",
                components: "",
                notes: "",
                concentration: false,
                ritual: false,
              }),
            (s.spells?.length ?? 0) >= 200,
          )}
          {!edit && !s.spells?.length && (
            <small>Здесь появятся подготовленные заклинания и заговоры.</small>
          )}
        </>
      )}
      {tab === 5 && (
        <>
          {s.resources?.map((p, i) => (
            <div class="sheet-stat">
              {edit && input("Название ресурса", p.name, (v) => (p.name = v))}
              {pool(p, p.name || "Запас " + (i + 1), () => {})}
              {input("Восстановление", p.recharge, (v) => (p.recharge = v))}
              {remove(p.name || "Запас " + (i + 1), () =>
                s.resources!.splice(i, 1),
              )}
            </div>
          ))}
          {add(
            "Добавить ресурс",
            () =>
              (s.resources ??= []).push({
                name: "",
                max: 1,
                used: 0,
                recharge: "",
              }),
            (s.resources?.length ?? 0) >= 40,
          )}
          {fields(["gear", "attunement", "armor", "weapons", "tools"], true)}
          <div class="sheet-grid">
            {coins.map((label, i) =>
              num(
                label,
                s.coins?.[i],
                (n) => {
                  (s.coins ??= Array(5).fill(0))[i] = n ?? 0;
                },
                0,
                999999999,
              ),
            )}
          </div>
          {!edit && !s.resources?.length && (
            <small>
              В редакторе можно добавить заряды, ярость или запас легендарных
              действий.
            </small>
          )}
        </>
      )}
      {tab === 6 && (
        <>
          <div class="sheet-grid">
            {fields(["gender", "role", "faction", "attitude", "voice"])}
          </div>
          {fields(
            ["appearance", "story", "goal", "ideals", "bonds", "flaws"],
            true,
          )}
          {edit
            ? fields(["secret"], true)
            : s.secret && (
                <details class="secret">
                  <summary>Секрет мастера</summary>
                  <span>{s.secret}</span>
                </details>
              )}
          {!edit && !s.story && !s.role && (
            <small>Заполните историю или роль персонажа в редакторе.</small>
          )}
        </>
      )}
    </div>
  );
}
