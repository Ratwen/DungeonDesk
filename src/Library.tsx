import { useState } from "preact/hooks";
import { bestiary, attribution } from "./bestiary";
import type { Entry } from "./core";
import { attackLine, mechanics, abilities } from "./sheet";
import { reward } from "./tactics";
import { Paged } from "./Paged";
import "./tactics.css";
export function Library({
  onCopy,
  onJoin,
}: {
  onCopy: (e: Entry) => void;
  onJoin: (e: Entry) => void;
}) {
  const [search, find] = useState(""),
    [kind, pick] = useState(""),
    [cr, choose] = useState("");
  const rows = bestiary.filter(
    (e) =>
      (!kind || kind === e.sheet?.kind) &&
      (!cr || cr === e.sheet?.cr) &&
      [
        e.name,
        e.sheet?.kind,
        e.sheet?.traits,
        e.sheet?.immune,
        ...(e.sheet?.attacks ?? []).map((a) => a.name),
      ]
        .join(" ")
        .toLowerCase()
        .includes(search.trim().toLowerCase()),
  );
  return (
    <div class="tactics">
      <input
        type="search"
        aria-label="Поиск в SRD"
        placeholder="Название, атака, особенность…"
        value={search}
        onInput={(e) => find(e.currentTarget.value)}
      />
      <div class="row">
        <select
          aria-label="Категория SRD"
          value={kind}
          onChange={(e) => pick(e.currentTarget.value)}
        >
          <option value="">Все виды</option>
          {Array.from(new Set(bestiary.map((e) => e.sheet?.kind))).map((k) => (
            <option>{k}</option>
          ))}
        </select>
        <select
          aria-label="Опасность SRD"
          value={cr}
          onChange={(e) => choose(e.currentTarget.value)}
        >
          <option value="">Любой CR</option>
          {Array.from(new Set(bestiary.map((e) => e.sheet?.cr))).map((k) => (
            <option value={k}>CR {k}</option>
          ))}
        </select>
      </div>
      <small>
        Найдено {rows.length} из {bestiary.length} · раскройте для просмотра
      </small>
      <Paged
        rows={rows}
        draw={(e) => {
          const s = e.sheet!,
            m = mechanics(s, true);
          return (
            <details key={e.id} class="creature">
              <summary>
                <b>{e.name}</b> · CR {s.cr} · {reward(e)} XP
                <small>
                  {s.kind} · КД {e.stats?.ac} · {e.stats?.max} HP · инициатива{" "}
                  {e.stats?.init}
                </small>
              </summary>
              <p>
                {s.size} · {s.speed} · восприятие {m.passive}
              </p>
              <p>
                {abilities
                  .map((name, i) => name.slice(0, 3) + " " + m.scores[i])
                  .join(" · ")}
              </p>
              {s.immune && <p>Иммунитет · {s.immune}</p>}
              {s.vulnerable && <p>Уязвимость · {s.vulnerable}</p>}
              <p>
                {s.traits} {s.multiattack}
              </p>
              {s.attacks?.map((a) => (
                <p>{attackLine(a)}</p>
              ))}
              <p>
                {s.reactions} {s.bonusActions}
              </p>
              <div class="wrap">
                <button onClick={() => onCopy(e)}>В энциклопедию</button>
                <button onClick={() => onJoin(e)}>Сразу в бой</button>
              </div>
            </details>
          );
        }}
      />
      <details>
        <summary>Об источнике · SRD 5.2.1</summary>Сокращённая русская адаптация
        и игровые расчёты. <small>{attribution}</small>
      </details>
    </div>
  );
}
