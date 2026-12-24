import type { Campaign, Relation } from "./core";
// The empty id represents the player party. Real entry ids are nonempty.
export function network(c: Campaign, references = false) {
  const cards = c.entries.filter((e) => e.kind === "card");
  const actors = new Map(
    cards.map((e) => [e.id, { name: e.name, type: e.type }]),
  );
  actors.set("", { name: "Группа игроков", type: "Герои" });
  const neighbors = new Map<string, Map<string, Relation[]>>();
  function connect(a: string, b: string, r: Relation) {
    let links = neighbors.get(a);
    if (!links) {
      links = new Map();
      neighbors.set(a, links);
    }
    const list = links.get(b);
    if (list) list.push(r);
    else links.set(b, [r]);
  }
  for (const r of c.relations ?? []) {
    const to = r.to ?? "";
    if (!actors.has(r.from) || !actors.has(to) || to === r.from) continue;
    connect(r.from, to, r);
    connect(to, r.from, r);
  }
  if (references) {
    for (const card of cards)
      for (const to of card.links) {
        if (
          !actors.has(to) ||
          !to ||
          to === card.id ||
          neighbors.get(card.id)?.has(to)
        )
          continue;
        const r: Relation = {
          id: "@" + card.id + to,
          from: card.id,
          to,
          attitude: "Нейтралитет",
          note: actors.get(to)!.type,
        };
        connect(card.id, to, r);
        connect(to, card.id, r);
      }
  }
  return { actors, neighbors };
}
export function branches(
  graph: ReturnType<typeof network>,
  center: string,
  filter: string,
) {
  return Array.from(graph.neighbors.get(center) ?? []).flatMap(([id, rows]) => {
    const edges = rows.filter(
      (r) =>
        !filter || (r.id.startsWith("@") ? "Карточки" : r.attitude) === filter,
    );
    return edges.length ? [{ id, edges }] : [];
  });
}
