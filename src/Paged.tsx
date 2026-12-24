import { useState } from "preact/hooks";
import type { ComponentChildren } from "preact";
export function Paged<T>({
  rows,
  grid,
  group,
  draw,
}: {
  rows: T[];
  grid?: boolean;
  group?: (r: T) => string;
  draw: (row: T) => ComponentChildren;
}) {
  const [limit, more] = useState(40);
  if (group)
    rows = rows.slice().sort((a, b) => group(a).localeCompare(group(b), "ru"));
  const items = rows.slice(0, limit).map((r, i) => (
    <>
      {group && (!i || group(rows[i - 1]) !== group(r)) && (
        <h3 style={{ gridColumn: "1/-1" }}>{group(r)}</h3>
      )}
      {draw(r)}
    </>
  ));
  return (
    <>
      {grid ? <div class="card-grid">{items}</div> : items}
      {rows.length > limit && (
        <button class="more" onClick={() => more(limit + 40)}>
          Показать ещё · осталось {rows.length - limit}
        </button>
      )}
    </>
  );
}
