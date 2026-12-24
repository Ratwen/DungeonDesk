import { useState } from "preact/hooks";
import { attitudes, type Campaign, type Relation } from "./core";
import { catalog } from "./markers";
import { Chips } from "./MarkerPanel";
import { network, branches } from "./network";
import { Users, UserRound, Landmark, ArrowRight, Pencil } from "lucide-preact";
import "./network.css";
function color(r: Relation) {
  if (["Вражда", "Недоверие"].includes(r.attitude)) return "#ff9892";
  if (["Союз", "Доверие"].includes(r.attitude)) return "#8ddbc4";
  if (["Долг", "Членство"].includes(r.attitude)) return "#e7c084";
  return "#bbbcd2";
}
export function Network({
  c,
  initial,
  visit,
  edit,
}: {
  c: Campaign;
  initial: string;
  visit: (id: string) => void;
  edit: (from: string, to: string) => void;
}) {
  const graph = network(c, true);
  const label = (r: Relation) => (r.id.startsWith("@") ? r.note : r.attitude);
  const { actors, neighbors } = graph;
  const [center, focus] = useState(() =>
    initial && actors.has(initial)
      ? initial
      : (neighbors.keys().next().value ?? actors.keys().next().value ?? ""),
  );
  const [page, show] = useState(0),
    [filter, set] = useState("");
  const all = branches(graph, center, filter);
  const visible = all.slice(page * 6, page * 6 + 6);
  const actor = actors.get(center)!;
  const focusCard = c.entries.find((e) => e.id === center);
  const rows = Math.max(1, Math.ceil(visible.length / 2));
  function choose(id: string) {
    focus(id);
    show(0);
  }
  function node(id: string) {
    const person = actors.get(id)!;
    const Icon = !id ? Users : person.type === "Фракция" ? Landmark : UserRound;
    return (
      <>
        <small>
          <Icon />
          {person.type}
        </small>
        <strong>{person.name}</strong>
      </>
    );
  }
  function position(i: number) {
    const left = i % 2 === 0;
    const count = left ? rows : Math.floor(visible.length / 2);
    const y = 50 + (100 * (Math.floor(i / 2) - (count - 1) / 2)) / rows;
    return { left, y };
  }
  const name = (id = "") => actors.get(id)!.name;
  return (
    <div class="net">
      <div class="date-fields">
        <label>
          В центре схемы
          <select
            aria-label="В центре схемы"
            value={center}
            onChange={(e) => choose(e.currentTarget.value)}
          >
            {Array.from(actors, ([id, a]) => (
              <option value={id}>
                {a.name} · {a.type} ({neighbors.get(id)?.size ?? 0})
              </option>
            ))}
          </select>
        </label>
        <label>
          Тип связи
          <select
            aria-label="Тип связи"
            value={filter}
            onChange={(e) => {
              set(e.currentTarget.value);
              show(0);
            }}
          >
            <option value="">Все отношения</option>
            {[...attitudes, "Карточки"].map((a) => (
              <option>{a}</option>
            ))}
          </select>
        </label>
      </div>
      <div class="wrap">
        <button
          onClick={() =>
            edit(center || c.entries.find((e) => e.kind === "card")!.id, "")
          }
        >
          Редактор связей
        </button>
        {center && (
          <button onClick={() => visit(center)}>Открыть карточку</button>
        )}
        <span class="space" />
        <small aria-live="polite">Связанных участников · {all.length}</small>
      </div>
      {focusCard && <Chips rows={catalog(c)} e={focusCard} visit={choose} />}
      {visible.length ? (
        <>
          <p>
            Нажмите на участника, чтобы перейти к его связям. Стрелка идёт от
            того, кто проявляет отношение.
          </p>
          <div class="web" style={{ "--rows": rows }}>
            <svg
              viewBox="0 0 1000 100"
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              {visible.map(({ edges }, i) => {
                const { left, y } = position(i);
                return edges.map((r, j) => {
                  const dy = edges.length === 2 ? (j === 0 ? -1 : 1) * 1.6 : 0;
                  const hubY = 50 + (y - 50) * 0.18;
                  const a = (left ? 380 : 620) + " " + (hubY + dy),
                    b = (left ? 270 : 730) + " " + (y + dy);
                  const mid = left ? 325 : 675;
                  const forward = r.from === center;
                  return (
                    <path
                      d={
                        "M" +
                        (forward ? a : b) +
                        " C" +
                        mid +
                        " " +
                        ((forward ? hubY : y) + dy) +
                        " " +
                        mid +
                        " " +
                        ((forward ? y : hubY) + dy) +
                        " " +
                        (forward ? b : a)
                      }
                      stroke={color(r)}
                      vector-effect="non-scaling-stroke"
                      fill="none"
                    />
                  );
                });
              })}
            </svg>
            <div class="hub">{node(center)}</div>
            {visible.map(({ id, edges }, i) => {
              const { left, y } = position(i);
              return (
                <button
                  key={id}
                  class={"branch " + (left ? "west" : "east")}
                  style={{ top: y + "%" }}
                  aria-label={"В центр · " + name(id)}
                  title={name(id)}
                  onClick={() => choose(id)}
                >
                  {node(id)}
                  {edges.map((r) => (
                    <span
                      data-mobile={(r.from === center ? "→ " : "← ") + label(r)}
                      style={{ color: color(r) }}
                    >
                      {(r.from === center) !== left ? "→ " : "← "}
                      {label(r)}
                    </span>
                  ))}
                </button>
              );
            })}
          </div>
          {all.length > 6 && (
            <div class="wrap">
              <button disabled={!page} onClick={() => show(page - 1)}>
                Назад
              </button>
              <small>
                {page + 1} / {Math.ceil(all.length / 6)}
              </small>
              <button
                disabled={(page + 1) * 6 >= all.length}
                onClick={() => show(page + 1)}
              >
                Дальше
              </button>
            </div>
          )}
          <h3>Подробности</h3>
          {visible.flatMap(({ edges }) =>
            edges.map((r) => (
              <button
                class="edge-detail"
                onClick={() =>
                  r.id.startsWith("@")
                    ? visit(r.from === center ? r.to! : r.from)
                    : edit(r.from, r.to ?? "")
                }
              >
                <span>
                  <b>
                    {name(r.from)} <ArrowRight /> {name(r.to)}
                  </b>{" "}
                  · <span style={{ color: color(r) }}>{label(r)}</span>
                  {!r.id.startsWith("@") && r.note && <small>{r.note}</small>}
                </span>
                {!r.id.startsWith("@") && <Pencil />}
              </button>
            )),
          )}
        </>
      ) : (
        <article>
          <h3>{actor.name}</h3>
          {filter
            ? "Нет связей этого типа. Выберите другой фильтр."
            : "Пока нет связей. Откройте редактор и укажите отношение к группе или другой карточке."}
        </article>
      )}
    </div>
  );
}
