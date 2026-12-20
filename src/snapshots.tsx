import { useEffect, useState } from "preact/hooks";
import { liveQuery } from "dexie";
import { id, schema } from "./core";
import {
  db,
  archive,
  blob,
  seal,
  saveFile,
  failure,
  type Snapshot,
} from "./db";

const interval = 15 * 60 * 1000;
const flag = "desk.auto.";
const enabled = () => localStorage.getItem("desk.snapshots") !== "off";
let queue = Promise.resolve();
const scheduled = new Set<string>();
const markers = new Map<string, string>();
function getMarker(key: string) {
  return markers.get(key) ?? localStorage.getItem(flag + key);
}
export function forgetMarker(key: string) {
  markers.delete(key);
  localStorage.removeItem(flag + key);
}
function enqueue(campaign: string, force: boolean) {
  const task = queue.then(async () => {
    const previous = await db.snapshots.where({ campaign }).toArray();
    if (!force && !enabled()) return;
    if (!force && previous.some((r) => r.created > Date.now() - interval))
      return;
    const marker = getMarker(campaign);
    const portable = await db.portable.get(campaign);
    const content = await db.transaction(
      "r",
      db.files,
      db.campaigns,
      async () => {
        const raw = await db.campaigns.get(campaign);
        if (!raw) return;
        const c = schema.parse(raw);
        return {
          c,
          parts: portable
            ? []
            : await Promise.all(c.files.map((f) => blob(c, f.id))),
        };
      },
    );
    if (!content) return;
    const data = portable
      ? await archive([content.c], true)
      : await seal([content.c], content.parts);
    await db.transaction("rw", db.snapshots, db.campaigns, async () => {
      if (!(await db.campaigns.get(campaign))) return;
      const dated = await db.snapshots.where({ campaign }).sortBy("created");
      await db.snapshots.bulkDelete(dated.slice(0, -2).map((s) => s.id));
      await db.snapshots.add({
        id: id(),
        campaign,
        name: content.c.name + (portable ? " · без медиа" : ""),
        created: Date.now(),
        data,
      });
    });
    if (marker === getMarker(campaign)) forgetMarker(campaign);
  });
  queue = task.catch(() => {});
  return task;
}
export function edited(campaign: string) {
  if (!enabled()) return;
  const marker = id();
  markers.set(campaign, marker);
  try {
    localStorage.setItem(flag + campaign, marker);
  } catch {
    /* Keep the in-memory marker if storage is full. */
  }
}
export function startSnapshots(
  ids: () => string[],
  report: (e: unknown) => void,
) {
  function check() {
    if (!enabled()) return;
    for (const key of ids()) {
      if (!getMarker(key) || scheduled.has(key)) continue;
      scheduled.add(key);
      void enqueue(key, false)
        .catch((e) => report("Автокопия не создана. " + failure(e)))
        .finally(() => scheduled.delete(key));
    }
  }
  window.setInterval(check, 60000);
}
export function Snapshots({
  campaign,
  open,
  flush,
  report,
}: {
  campaign: string;
  open: (s: Snapshot) => Promise<void>;
  flush: () => Promise<void>;
  report: (e: unknown) => void;
}) {
  const [rows, set] = useState<Snapshot[]>([]),
    [busy, working] = useState(false),
    [on, toggle] = useState(enabled);
  useEffect(() => {
    const sub = liveQuery(() =>
      db.snapshots.orderBy("created").reverse().toArray(),
    ).subscribe({ next: set, error: report });
    return () => sub.unsubscribe();
  }, []);
  async function run(fn: () => Promise<unknown>) {
    if (busy) return;
    working(true);
    try {
      await fn();
    } catch (e) {
      report(e);
    } finally {
      working(false);
    }
  }
  return (
    <article>
      <h3>Локальные копии</h3>
      <label class="row">
        <input
          type="checkbox"
          checked={on}
          onChange={(e) => {
            const yes = e.currentTarget.checked;
            localStorage.setItem("desk.snapshots", yes ? "on" : "off");
            toggle(yes);
            if (yes) edited(campaign);
          }}
        />
        Автокопии каждые 15 минут при изменениях
      </label>
      <p>
        До трёх версий каждой кампании. Для кампаний на флешке здесь сохраняется
        текстовая копия без медиа. При очистке данных они исчезнут. Скачайте
        важные копии отдельно.
      </p>
      <button
        disabled={busy}
        onClick={() =>
          run(async () => {
            await flush();
            await enqueue(campaign, true);
          })
        }
      >
        Создать копию сейчас
      </button>
      {busy && <small role="status">Обработка копии…</small>}
      {rows.map((s) => (
        <div key={s.id} class="wrap saved-pad">
          <b>{s.name}</b>
          <small>
            {new Date(s.created).toLocaleString("ru")} ·{" "}
            {(s.data.size / 1048576).toFixed(2)} МиБ
          </small>
          <button disabled={busy} onClick={() => run(() => open(s))}>
            Открыть копию
          </button>
          <button
            disabled={busy}
            onClick={() =>
              run(async () =>
                saveFile(s.data, "DungeonDesk-" + s.created + ".ddesk"),
              )
            }
          >
            Скачать копию
          </button>
          <button
            disabled={busy}
            onClick={() => {
              if (confirm("Удалить эту локальную копию?"))
                void run(() => db.snapshots.delete(s.id));
            }}
          >
            Удалить копию
          </button>
        </div>
      ))}
    </article>
  );
}
