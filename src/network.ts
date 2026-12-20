import type { Campaign, Relation } from "./core";
// The empty id represents the player party. Real entry ids are nonempty.
export function network(c: Campaign) {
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
  return { actors, neighbors };
}
export function branches(
  graph: ReturnType<typeof network>,
  center: string,
  filter: string,
) {
  return Array.from(graph.neighbors.get(center) ?? []).flatMap(([id, rows]) => {
    const edges = rows.filter((r) => !filter || r.attitude === filter);
    return edges.length ? [{ id, edges }] : [];
  });
}
