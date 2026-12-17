import { useState } from "preact/hooks";
import type { ComponentChildren } from "preact";
export function Paged<T>({
  rows,
  draw,
}: {
  rows: T[];
  draw: (row: T) => ComponentChildren;
}) {
  const [limit, more] = useState(40);
  return (
    <>
      {rows.slice(0, limit).map(draw)}
      {rows.length > limit && (
        <button class="more" onClick={() => more(limit + 40)}>
          Показать ещё · осталось {rows.length - limit}
        </button>
      )}
    </>
  );
}
