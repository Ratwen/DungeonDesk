import { ScriptEditor, ScriptView, Reader } from "./Script";
import { Routes } from "./Routes";
import { initMarkers, modules, assigned, catalog } from "./markers";
import { Modules, MarkerTools, Chips } from "./MarkerPanel";
import {
  detach,
  logNote,
  rememberScene,
  resumeScene,
  tracks,
} from "./chronicle";
import { ImprovPanel } from "./ImprovPanel";
import { OutcomeEditor, ReminderList } from "./Consequences";
import * as drive from "./drive";
import { DrivePanel } from "./DrivePanel";
import { Prep, LivePlan } from "./SessionPlan";
import { Relations, Bonds } from "./Relations";
import { Calendar, CalendarButton } from "./Calendar";
import { Journal, TrackFields, pages as journalTabs } from "./Journal";
import { AtHand, SceneList, LastTime } from "./Live";
import { currentScene } from "./chronicle";
import { liveQuery } from "dexie";
import { stage, discard, type Staged } from "./db";
import { forgetMarker, edited, Snapshots, startSnapshots } from "./snapshots";
import { checkpoint, recover } from "./recovery";
import { touchRange } from "./touch";
import { cues } from "./synthesis";
import { Pad } from "./Pad";
import { android } from "./android";
import { available, layerName, unlinkCue, withoutFile } from "./atmosphere";
import { AudioLines } from "lucide-preact";
import { BattleHistory, smallMemory, setMemory } from "./memory";
import { clearSamples } from "./atmosphere";
import { Illustration, clearThumbnails } from "./images";
import { Paged } from "./Paged";
import "./compat";
import { StrikePanel } from "./StrikePanel";
import { initiative, injure } from "./tactics";
import { Builder } from "./Builder";
import { Library as CreatureLibrary } from "./Library";
import { copyMonster } from "./bestiary";
import { SheetPanel } from "./SheetPanel";
import { CreatureEditor, Effects } from "./encounters";
import { summon } from "./core";
import { render, type ComponentChildren } from "preact";
import { useEffect, useState } from "preact/hooks";
import { lazy, Suspense } from "preact/compat";
import {
  BookOpen,
  Library,
  Map as MapIcon,
  FolderOpen,
  ScrollText,
  Music,
  Settings,
  Layers,
  Menu,
  PanelRight,
  Maximize,
  NotebookPen,
  ChevronLeft,
  ChevronRight,
  Plus,
  ChevronDown,
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
  Swords,
  Dices,
  Eraser,
  Undo2,
  Trash2,
  X,
  EyeOff,
  Shield,
  Check,
  Lock,
  Users,
  Landmark,
  MapPin,
  ClipboardList,
  Edit3,
  Search,
  Headphones,
  Repeat,
  Shuffle,
  CloudOff,
  Download,
  ArrowLeft,
} from "lucide-preact";
import {
  create,
  demo,
  id,
  item,
  fighter,
  blank,
  turn,
  roll,
  health,
  schema,
  type Entry,
  type Campaign,
  type Asset,
  type Battle,
  type Actor,
} from "./core";
import {
  archive,
  split,
  join,
  validateFile,
  db,
  backup,
  blob,
  saveFile,
  inspect,
  restore,
  types,
  failure,
} from "./db";
import { Mixer } from "./audio";
import { Markdown } from "./markdown";
import { ru } from "./labels";
import "./style.css";
const Atlas = lazy(() => import("./Atlas"));
const icons = [
  BookOpen,
  Library,
  MapIcon,
  FolderOpen,
  ScrollText,
  Music,
  Layers,
  Settings,
];
let c: Campaign,
  all: Campaign[] = [],
  mix: Mixer,
  page = 0,
  left = innerWidth >= 1000,
  right = innerWidth >= 800,
  modal = "",
  selected = "",
  query = "",
  filter = "",
  error = "",
  saving = 0,
  dirty = false,
  usage = "",
  update: ServiceWorker | undefined,
  offline = false;
let quickId = "";
let redraw = () => {},
  history = new BattleHistory(),
  expr = "1d20",
  mode = 0,
  amount = 1,
  activeActor = "",
  fileId = "",
  pending = Promise.resolve();
document.addEventListener("pointerdown", touchRange);
let pauseHidden =
  (localStorage.getItem("pauseHidden") ?? (android ? "yes" : "no")) === "yes";
function remember() {
  if (android && mix)
    checkpoint(
      mix,
      page,
      fileId,
      selected,
      modal === "Быстрая заметка" ? quickId : "",
    );
}
function background() {
  remember();
  clearThumbnails();
  if (pauseHidden) mix?.park();
  if (smallMemory) clearSamples();
}
document.addEventListener("visibilitychange", () => {
  if (document.hidden) background();
});
window.addEventListener("pagehide", background);
window.addEventListener("desk-pause", background);
window.addEventListener("desk-trim", () => {
  history.trim(512 * 1024);
  redraw();
  clearThumbnails();
  clearSamples();
});
const root = document.getElementById("app")!;
function fail(e: unknown) {
  error = failure(e);
  redraw();
}
window.onunhandledrejection = (e) => fail(e.reason);
function save() {
  redraw();
  // Coalesce edits that arrive while another snapshot is being written.
  if (saving >= 2) return;
  const target = c;
  saving++;
  pending = pending.then(async () => {
    try {
      await db.campaigns.put(target);
      edited(target.id);
      drive.changed(target.id);
      dirty = false;
    } catch (e) {
      dirty = true;
      fail(e);
    } finally {
      saving--;
      redraw();
    }
  });
}
let compactLayout = innerWidth < 800;
window.addEventListener("resize", () => {
  if (compactLayout !== innerWidth < 800) {
    compactLayout = innerWidth < 800;
    right = !compactLayout;
    left = innerWidth >= 1000;
    redraw();
  }
});
window.onbeforeunload = (e) => {
  if (dirty || saving || drive.writing() || driveBusy) {
    e.preventDefault();
    e.returnValue = "";
  }
};
function openModal(m = "") {
  if (modal === "Быстрая заметка" && m !== modal && quickId) {
    const draft = by(quickId);
    quickId = "";
    if (
      draft?.kind === "note" &&
      !draft.text.trim() &&
      draft.name === "Быстрая заметка" &&
      !draft.outcomes?.some((o) => o.text.trim())
    ) {
      c.entries = c.entries.filter((e) => e !== draft);
      save();
    }
  }
  modal = m;
  redraw();
}
let scope = "";
function setScope(value: string) {
  scope = value;
}
let returnTo = "";
function go(i: number) {
  returnTo = "";
  if (i !== 1) scope = "";
  page = i;
  selected = query = filter = fileId = "";
  if (innerWidth < 1000) left = false;
  if (innerWidth < 800) right = false;
  openModal();
}
async function switchTo(next: Campaign) {
  await pending;
  if (dirty) return fail("Сначала сохраните изменения");
  mix?.silence();
  clearThumbnails();
  if (smallMemory) clearSamples();
  c = next;
  initMarkers(c);
  mix = new Mixer(c, () => redraw(), fail);
  localStorage.setItem("current", c.id);
  history = new BattleHistory();
  activeActor = "";
  go(0);
}
async function addCampaign(next: Campaign) {
  await db.campaigns.add(next);
  all.push(next);
  edited(next.id);
  await switchTo(next);
}
const by = (k: string) => c.entries.find((e) => e.id === k);
const children = (k: string) =>
  c.entries.filter((e) => e.parent === k && e.kind === "scene");
function visit(k: string): void {
  const e = by(k);
  if (!e) return;
  if (e.kind === "session" && c.live) {
    const scene = resumeScene(c, k);
    if (scene) return visit(scene.id);
  }
  if (e.kind === "card" || e.kind === "note") {
    go(e.kind === "card" ? 1 : 4);
    selected = k;
    redraw();
    return;
  }
  go(0);
  if (c.live && c.active !== k && e.kind === "scene") mix.scene(e);
  c.active = k;
  if (e.kind === "session") c.session = k;
  if (e.kind === "scene") {
    c.session = e.parent;
    rememberScene(c);
  }
  save();
}
function add(kind: Entry["kind"], parent = "", type = filter) {
  const name = prompt(ru.tree[kind] + " — название")?.trim();
  if (!name) return;
  const e = item(kind, name, parent);
  if (kind === "card" && type) e.type = type;
  c.entries.push(e);
  if (page === 0) c.live = false;
  visit(e.id);
  save();
}
function quick(type = "Заметка") {
  const n = logNote(c, type, "");
  quickId = n.id;
  openModal("Быстрая заметка");
  save();
}
function btn(
  title: string,
  action: () => void,
  child: ComponentChildren,
  cls = "",
) {
  return (
    <button title={title} aria-label={title} class={cls} onClick={action}>
      {child}
    </button>
  );
}
function field(
  label: string,
  value: string,
  set: (v: string) => void,
  multi = false,
) {
  const props = {
    value,
    onInput: (e: Event) => {
      set((e.target as HTMLInputElement).value);
      save();
    },
  };
  return (
    <label>
      {label}
      {multi ? <textarea rows={4} {...props} /> : <input {...props} />}
    </label>
  );
}
function pick(
  label: string,
  value: string,
  values: string[][],
  set: (v: string) => void,
) {
  return (
    <label>
      {label}
      <select
        value={value}
        onChange={(e) => {
          set(e.currentTarget.value);
          save();
        }}
      >
        {values.map(([k, t]) => (
          <option value={k}>{t}</option>
        ))}
      </select>
    </label>
  );
}
const options = (rows: { id: string; name: string }[]) => [
  ["", "Не выбрано"],
  ...rows.map((e) => [e.id, e.name]),
];
function Del({ run }: { run: () => void }) {
  return btn(
    "Удалить",
    () => {
      if (confirm("Удалить без возможности отмены?")) run();
    },
    <Trash2 />,
  );
}
function remove(e: Entry) {
  const ids = new Set([e.id]);
  for (let i = 0; i < 3; i++)
    for (const r of c.entries)
      if (ids.has(r.parent) && r.kind !== "note") ids.add(r.id);
  c.entries = c.entries.filter((r) => !ids.has(r.id));
  detach(c.entries, ids);
  if (c.relations)
    c.relations = c.relations.filter(
      (r) => !ids.has(r.from) && (!r.to || !ids.has(r.to)),
    );
  for (const r of c.entries) {
    r.links = r.links.filter((k) => !ids.has(k));
    if (r.routes) r.routes = r.routes.filter((x) => !ids.has(x.to));
  }
  for (const f of c.files) {
    if (ids.has(f.session)) f.session = "";
    for (const pin of f.view?.pins || []) if (ids.has(pin.link)) pin.link = "";
  }
  for (const note of c.entries)
    if (note.kind === "note" && ids.has(note.parent)) note.parent = "";
  if (ids.has(c.session)) c.session = "";
  if (ids.has(c.active)) c.active = "";
  selected = "";
  save();
}
function Media({ k }: { k: string }) {
  return <Illustration c={c} k={k} />;
}
function Editor({ e }: { e: Entry }) {
  const scene = e.kind === "scene",
    card = e.kind === "card",
    note = e.kind === "note";
  const inputs = (pairs: Record<string, string>) =>
    Object.entries(pairs).map(([k, l]) =>
      field(
        l,
        String(e[k as keyof Entry]),
        (v) => Object.assign(e, { [k]: v }),
        k !== "tags",
      ),
    );
  return (
    <article class="editor">
      <div class="row">
        <b>{ru.tree[e.kind]}</b>
        <span class="space" />
        <Del run={() => remove(e)} />
      </div>
      {field("Название", e.name, (v) => (e.name = v))}
      {card && <MarkerTools c={c} e={e} save={save} />}
      {note && (
        <label>
          Тип
          <input
            list="types"
            value={e.type}
            onInput={(ev) => {
              e.type = ev.currentTarget.value;
              save();
            }}
          />
          <datalist id="types">
            {(card ? ru.card : ru.note).map((t) => (
              <option value={t} />
            ))}
          </datalist>
        </label>
      )}
      {note &&
        pick(
          "Сессия",
          e.parent,
          options(c.entries.filter((r) => r.kind === "session")),
          (v) => {
            e.parent = v;
            delete e.sceneRef;
          },
        )}
      {note &&
        pick(
          "Сцена записи",
          e.sceneRef ?? "",
          options(children(e.parent)),
          (v) => (e.sceneRef = v || undefined),
        )}
      {scene ? (
        <ScriptEditor key={e.id} e={e} save={save} />
      ) : (
        inputs({ text: "Описание · Markdown" })
      )}
      {(note || card) &&
        !!e.secret &&
        field("Скрытая деталь", e.secret, (v) => (e.secret = v), true)}
      {note && (e.type === "Решение" || !!e.outcomes?.length) && (
        <OutcomeEditor c={c} note={e} save={save} />
      )}
      {tracks(e) && <TrackFields c={c} e={e} save={save} />}
      {note &&
        e.type === "Итоги сессии" &&
        field(
          "С чего начать следующую игру",
          e.nextStep ?? "",
          (v) => (e.nextStep = v),
          true,
        )}
      {card && (
        <Modules
          c={c}
          e={e}
          save={save}
          visit={visit}
          edit
          combat={
            <>
              <CreatureEditor entry={e} save={save} />
              {e.sheet || /D&D|5[eе]/i.test(c.system) ? (
                <SheetPanel key={e.id} entry={e} edit save={save} />
              ) : (
                <button
                  onClick={() => {
                    e.sheet = {};
                    save();
                  }}
                >
                  Добавить лист D&D 5e
                </button>
              )}
            </>
          }
        />
      )}
      {card && (
        <details>
          <summary>Произвольные поля</summary>
          {inputs({ fields: "Произвольные поля" })}
          {e.tags && <small>Исходные теги · {e.tags}</small>}
        </details>
      )}
      {scene && (
        <>
          <fieldset class="scene-sound">
            <legend>Звук сцены</legend>
            {pick(
              "Быстрый эффект",
              e.cue || "",
              [
                ["", "Без эффекта"],
                ...Object.entries(cues).map(([k, t]) => ["@" + k, t]),
                ...audio()
                  .filter((f) => f.role === "cue")
                  .map((f) => [f.id, f.name]),
              ],
              (v) => (e.cue = v),
            )}
            {pick(
              "Атмосфера сцены",
              e.atmosphere || "",
              [
                ["", "Оставить текущий фон"],
                ...available(c).map((a) => [a.id, a.name]),
              ],
              (v) => {
                e.atmosphere = v;
                if (v) e.preset = "";
              },
            )}
            {pick(
              "Музыка сцены",
              e.track || "",
              [
                ["", "Оставить текущую музыку"],
                ...audio()
                  .filter((f) => !f.role || f.role === "music")
                  .map((f) => [f.id, f.name]),
              ],
              (v) => {
                e.track = v;
                if (v) e.preset = "";
              },
            )}
            <div class="wrap">
              <button onClick={() => openModal("Саундпад")}>
                <AudioLines />
                Собрать атмосферу
              </button>
              {(e.atmosphere || e.track) && (
                <button onClick={() => mix.scene(e, true)}>
                  <Play />
                  Прослушать
                </button>
              )}
            </div>
            <small>
              Фон и музыка выбираются отдельно. Общий пресет заменяет оба
              назначения.
            </small>
          </fieldset>
          {inputs({
            secret: "Заметки мастера",
            start: "Начало",
            end: "Завершение",
            checks: "Проверки и сложность",
            branches: "Развилки",
            reward: "Награды",
          })}
          <h3>События</h3>
          {e.tasks.map((t, i) => (
            <div class="row">
              <input
                aria-label="Событие"
                value={t.text}
                onInput={(ev) => {
                  t.text = ev.currentTarget.value;
                  save();
                }}
              />
              <Del
                run={() => {
                  e.tasks.splice(i, 1);
                  save();
                }}
              />
            </div>
          ))}
          <button
            onClick={() => {
              e.tasks.push({ text: "", done: false });
              save();
            }}
          >
            + Событие
          </button>
          {c.presets.length > 0 &&
            pick("Пресет", e.preset, options(c.presets), (v) => {
              e.preset = v;
              if (v) {
                e.atmosphere = "";
                e.track = "";
              }
            })}
          {pick(
            "Столкновение",
            e.template,
            options(c.templates),
            (v) => (e.template = v),
          )}
        </>
      )}
      {(scene || card) && (
        <>
          {pick(
            "Изображение или карта",
            e.image,
            options(images()),
            (v) => (e.image = v),
          )}
          <details>
            <summary>
              Дополнительные материалы ({e.gallery?.length || 0})
            </summary>
            {c.files
              .filter((f) => !f.mime.startsWith("audio"))
              .map((f) => (
                <label class="row">
                  <input
                    type="checkbox"
                    checked={e.gallery?.includes(f.id) || false}
                    onChange={() => {
                      const g = e.gallery || [];
                      e.gallery = g.includes(f.id)
                        ? g.filter((k) => k !== f.id)
                        : [...g, f.id];
                      save();
                    }}
                  />
                  {f.name}
                </label>
              ))}
            {!c.files.some((f) => !f.mime.startsWith("audio")) && (
              <p>Сначала импортируйте файлы в «Материалы».</p>
            )}
          </details>
          <details>
            <summary>Связи с карточками ({e.links.length})</summary>
            {c.entries
              .filter((r) => r.kind === "card" && r !== e)
              .map((r) => (
                <label class="row">
                  <input
                    type="checkbox"
                    checked={e.links.includes(r.id)}
                    onChange={() => {
                      e.links = e.links.includes(r.id)
                        ? e.links.filter((k) => k !== r.id)
                        : [...e.links, r.id];
                      save();
                    }}
                  />
                  {r.name}
                </label>
              ))}
          </details>
        </>
      )}
    </article>
  );
}
function attachments(e: Entry) {
  return (
    <div class="wrap">
      {Array.from(
        new Set(
          [
            e.image,
            ...(e.gallery || []),
            ...c.files
              .filter((f) =>
                f.view?.pins.some(
                  (p) =>
                    !p.hidden &&
                    p.link &&
                    (p.link === e.id || e.links.includes(p.link)),
                ),
              )
              .map((f) => f.id),
          ].filter(Boolean),
        ),
      )
        .map((k) => c.files.find((f) => f.id === k))
        .map(
          (f) =>
            f && (
              <button
                onClick={() => {
                  if (page === 0 && c.live) {
                    peekKey = f.id;
                    openModal("Материал сцены");
                    return;
                  }
                  go(3);
                  returnTo = e.id;
                  fileId = f.id;
                  redraw();
                }}
              >
                <FolderOpen />
                {f.name}
              </button>
            ),
        )}
    </div>
  );
}
function links(e: Entry) {
  const back = c.entries.filter((r) => r.links.includes(e.id));
  return (
    <>
      {[e.links.map(by), back].map(
        (rows, i) =>
          rows.length > 0 && (
            <div class="wrap">
              <small>{i ? "Обратные ссылки" : "Связи"}</small>
              {rows.map(
                (r) =>
                  r && (
                    <button class="chip" onClick={() => visit(r.id)}>
                      {r.name}
                    </button>
                  ),
              )}
            </div>
          ),
      )}
    </>
  );
}
function Tree() {
  const draw = (parent: string, level: number): ComponentChildren => {
    const kind = (["arc", "chapter", "session", "scene"] as const)[level];
    return (
      <div class="tree">
        {c.entries
          .filter((e) => e.parent === parent && e.kind === kind)
          .map((e) => (
            <div>
              <button
                class={e.id === c.active ? "chosen" : ""}
                onClick={() => visit(e.id)}
              >
                {ru.tree[kind]} · {e.name}
              </button>
              {level < 3 && draw(e.id, level + 1)}
            </div>
          ))}
        <button class="gold" onClick={() => add(kind, parent)}>
          <Plus />
          {ru.tree[kind]}
        </button>
      </div>
    );
  };
  return draw("", 0);
}
let readingIndex = 0;
function Scenario() {
  const e = by(c.active),
    scenes = children(c.session),
    i = scenes.findIndex((r) => r === e);
  return (
    <>
      <div class="row heading" style={{ flexWrap: "wrap" }}>
        <h2>Сценарий</h2>
        <button onClick={() => openModal("План сессии")}>
          <ClipboardList />
          План сессии
        </button>
        <button onClick={() => openModal("Граф кампании")}>
          Граф кампании
        </button>
        <CalendarButton c={c} open={() => openModal("Календарь")} />
        <span class="space" />
        <div class="switch">
          {["Подготовка", "Проведение"].map((t, j) => (
            <button
              class={+c.live === j ? "chosen" : ""}
              onClick={() => {
                c.live = !!j;
                if (j && i < 0 && scenes.length)
                  c.active = resumeScene(c, c.session)!.id;
                if (j) rememberScene(c);
                if (j && by(c.active)) mix.scene(by(c.active)!);
                save();
              }}
            >
              {t}
            </button>
          ))}
        </div>
      </div>
      {!e ? (
        <Tree />
      ) : !c.live ? (
        <>
          <button onClick={() => openModal("Структура сценария")}>
            <Layers /> Структура сценария
          </button>
          <Editor e={e} />
        </>
      ) : (
        <>
          <div class="hero run-title">
            <button onClick={() => openModal("Структура сценария")}>
              {e.doneAt && <Check />}
              {i >= 0
                ? "Сцена " + (i + 1) + " из " + scenes.length
                : ru.tree[e.kind]}{" "}
              <ChevronDown />
            </button>
            <h1>{e.name}</h1>
            <div class="arrows">
              {btn(
                "Предыдущая сцена",
                () =>
                  visit(scenes[(i - 1 + scenes.length) % scenes.length]?.id),
                <ChevronLeft />,
              )}
              {btn(
                "Следующая сцена",
                () => visit(scenes[(i + 1) % scenes.length]?.id),
                <ChevronRight />,
              )}
            </div>
          </div>
          <div class="wrap sound-strip">
            {e.cue && (
              <button
                onClick={() => {
                  const k = e.cue!;
                  if (k.startsWith("@")) {
                    mix.stop(2);
                    mix.env.effect(k.slice(1) as keyof typeof cues);
                  } else mix.play(2, k);
                }}
              >
                <Play />
                {e.cue.startsWith("@")
                  ? cues[e.cue.slice(1) as keyof typeof cues]
                  : audio().find((f) => f.id === e.cue)?.name}
              </button>
            )}
            {e.atmosphere && (
              <button
                class="chip"
                onClick={() => mix.applyAtmosphere(e.atmosphere!)}
              >
                <AudioLines />
                {available(c).find((a) => a.id === e.atmosphere)?.name}
              </button>
            )}
            {e.track && (
              <button onClick={() => mix.play(0, e.track!)}>
                <Music />
                {audio().find((f) => f.id === e.track)?.name}
              </button>
            )}
            {e.track && e.atmosphere && (
              <button class="primary" onClick={() => mix.scene(e, true)}>
                Включить оба
              </button>
            )}
            {c.presets.some((p) => p.id === e.preset) && (
              <button
                onClick={() => {
                  mix.preset(e.preset);
                  save();
                }}
              >
                <Music /> Включить пресет
              </button>
            )}
            {c.templates.some((t) => t.id === e.template) && (
              <button onClick={() => loadBattle(e.template)}>Начать бой</button>
            )}
            {e.kind === "scene" && (
              <div class="run-actions">
                {" "}
                <button class="primary" onClick={() => quick("Событие")}>
                  + Событие
                </button>
                <button onClick={() => quick("Решение")}>+ Решение</button>
              </div>
            )}
          </div>
          {e.kind === "scene" && (
            <>
              <ReminderList key={e.id} c={c} save={save} visit={visit} live />
              <LastTime c={c} visit={visit} />
              <LivePlan c={c} visit={visit} />
            </>
          )}
          <ScriptView
            key={e.id}
            e={e}
            read={(i) => {
              readingIndex = i;
              openModal("Чтение вслух");
            }}
          />{" "}
          {e.tasks.length > 0 && (
            <article>
              <h3>
                <ClipboardList />
                События сцены
                <span class="space" />
                <small>
                  {e.tasks.filter((t) => t.done).length} / {e.tasks.length}
                </small>
              </h3>
              {e.tasks.map((t) => (
                <label class={"task " + (t.done ? "done" : "")}>
                  <input
                    type="checkbox"
                    checked={t.done}
                    onChange={() => {
                      t.done = !t.done;
                      save();
                    }}
                  />
                  {t.text}
                </label>
              ))}
            </article>
          )}
          {e.secret && (
            <details class="secret">
              <summary>
                <Lock />
                Заметки мастера
              </summary>
              <Markdown text={e.secret} />
            </details>
          )}
          {[
            [e.start, "Начало"],
            [e.end, "Завершение"],
            [
              e.kind !== "scene" || !right || combatId === c.id ? e.checks : "",
              "Проверки",
            ],
            [e.branches, "Развилки"],
            [e.reward, "Награды"],
          ].map(
            ([v, t]) =>
              v && (
                <article>
                  <h3>{t}</h3>
                  <Markdown text={v} />
                </article>
              ),
          )}
          {e.image && <Media k={e.image} />}
          {attachments(e)}
          {e.kind === "scene" ? (
            <>
              <div class="wrap journal-tools">
                <button onClick={() => openModal("Импровизация")}>
                  Импровизация
                </button>
                {journalTabs
                  .filter((tab) => tab !== "Последствия")
                  .map((tab) => (
                    <button onClick={() => openModal(tab)}>{tab}</button>
                  ))}
              </div>
              {(!right || combatId === c.id) && hand(e)}
              <div class="wrap journal-tools">
                <button
                  class="done-scene"
                  aria-pressed={!!e.doneAt}
                  onClick={() => {
                    e.doneAt = e.doneAt ? undefined : new Date().toISOString();
                    rememberScene(c);
                    save();
                  }}
                >
                  <Check />
                  {e.doneAt ? "Сцена пройдена" : "Отметить пройденной"}
                </button>
                {e.routes?.map(
                  (r) =>
                    by(r.to) && (
                      <button onClick={() => visit(r.to)}>
                        ↳ {by(r.to)?.name} {r.when && " · " + r.when}
                      </button>
                    ),
                )}
                {scenes[i + 1] && (
                  <button onClick={() => visit(scenes[i + 1].id)}>
                    Дальше · {scenes[i + 1].name}
                    <ChevronRight />
                  </button>
                )}
              </div>
            </>
          ) : (
            links(e)
          )}
        </>
      )}
    </>
  );
}
function journalTools() {
  return (
    <div class="wrap journal-tools">
      <CalendarButton c={c} open={() => openModal("Календарь")} />
      {journalTabs.map((tab) => (
        <button onClick={() => openModal(tab)}>{tab}</button>
      ))}
    </div>
  );
}

function CardCombat({ e }: { e: Entry }) {
  const [recent, setRecent] = useState("");
  return (
    <article>
      <div class="wrap">
        <b>
          HP {e.sheet?.hp ?? e.stats?.max ?? 10} / {e.stats?.max ?? 10}
          {e.sheet?.temp ? " +" + e.sheet.temp : ""} · КД {e.stats?.ac ?? 12} ·
          Инициатива {e.stats?.init ?? 10}
        </b>
        <button
          onClick={() => {
            battle((b) => summon(b, e));
            showCombat(true);
            redraw();
          }}
        >
          Добавить в бой
        </button>
      </div>
      <Markdown text={e.stats?.actions || ""} />
      {mode !== 0 && (e.sheet || /D&D|5[eе]/i.test(c.system)) && (
        <button
          onClick={() => {
            mode = 0;
            redraw();
          }}
        >
          {mode > 0 ? "Преимущество" : "Помеха"} · выключить для d20
        </button>
      )}
      {(e.sheet || /D&D|5[eе]/i.test(c.system)) && (
        <SheetPanel
          key={e.id}
          entry={e}
          save={save}
          onRoll={(formula, name) =>
            setRecent(
              dice(
                formula,
                e.name.slice(0, 100) + " · " + name.slice(0, 100),
                !name.startsWith("Урон · "),
              ),
            )
          }
          recent={recent === c.rolls[0] ? recent : ""}
        />
      )}
    </article>
  );
}
let peekKey = "";
function glance(k: string) {
  const e = by(k);
  if (e?.kind !== "card") return visit(k);
  if (!e.marks) initMarkers(c);
  peekKey = k;
  openModal("В сцене");
}
function Glance() {
  const e = by(peekKey);
  if (!e) return null;
  return (
    <>
      <h3>{e.name}</h3>
      <Chips rows={catalog(c)} e={e} visit={glance} />
      <Modules
        e={e}
        c={c}
        save={save}
        compact
        visit={glance}
        combat={<CardCombat e={e} />}
      />
      <Bonds c={c} actor={e.id} compact />
      <Markdown text={e.text} />
      <Markdown text={e.fields} />
      {e.secret && (
        <details>
          <summary>Для мастера</summary>
          <Markdown text={e.secret} />
        </details>
      )}
      {attachments(e)}
      <Media k={e.image} />
      <div class="wrap">
        <button onClick={() => openModal()}>Вернуться к сцене</button>
        <button onClick={() => visit(e.id)}>Открыть полностью</button>
      </div>
    </>
  );
}
function SceneMaterial() {
  const f = c.files.find((x) => x.id === peekKey);
  const scene = by(c.active);
  return (
    f && (
      <>
        <h3>{f.name}</h3>
        <Suspense fallback="Загрузка…">
          <Atlas key={f.id} c={c} f={f} save={save} visit={glance} />
        </Suspense>
        <button onClick={() => openModal()}>
          {scene?.name || "Вернуться к сцене"}
        </button>
      </>
    )
  );
}
function Records() {
  const [chosen, selectMarks] = useState<string[]>([]),
    [grid, setGrid] = useState(false),
    [group, setGroup] = useState("");
  if (page === 1 && c.entries.some((r) => r.kind === "card" && !r.marks))
    initMarkers(c);
  const marks = page === 1 ? catalog(c) : [];
  const groupName = (r: Entry) =>
    marks.find((m) => m.group === group && assigned(r, m))?.name ??
    "Без группы";

  const shelfType =
    scope === "places"
      ? "Локация"
      : scope === "factions"
        ? "Фракция"
        : scope === "people"
          ? "NPC"
          : filter;
  const types = new Map(marks.map((m) => [m.id, m]));
  const member = (r: Entry, k: string) =>
    !!r.marks?.some((id) => {
      const m = types.get(id);
      if (!m) return false;
      if (k === "places")
        return (
          m.blocks.includes("Локация") ||
          (m.group === "Тип" &&
            ["Локация", "Регион", "Город", "Государство"].includes(
              m.legacy ?? m.name,
            ))
        );
      return k === "people"
        ? m.group === "Тип" && ["NPC", "Персонаж"].includes(m.legacy ?? m.name)
        : m.blocks.includes("Фракция") ||
            (m.group === "Тип" &&
              ["Фракция", "Клан", "Организация"].includes(m.legacy ?? m.name));
    });
  const card = page === 1,
    kind = card ? "card" : "note",
    e = by(selected),
    rows = c.entries.filter((r) => r.kind === kind);
  if (e && e.kind === kind)
    return (
      <>
        <div class="row">
          <button
            onClick={() => {
              selected = "";
              redraw();
            }}
          >
            <ArrowLeft />К списку
          </button>
          <button onClick={() => openModal("Редактирование")}>
            <Edit3 />
            Изменить
          </button>
        </div>
        {c.live && currentScene(c) && (
          <button onClick={() => go(0)}>Вернуться к сцене</button>
        )}
        <h1>{e.name}</h1>
        {card && (
          <>
            <button onClick={() => openModal("Отношения")}>Отношения</button>
            <button onClick={() => openModal("Схема связей")}>
              Схема связей
            </button>
            <Bonds c={c} actor={e.id} />
          </>
        )}
        {card ? (
          <Chips rows={marks} e={e} visit={visit} />
        ) : (
          <small>
            {e.type} · {e.tags} {by(e.parent)?.name}
          </small>
        )}
        <Media k={e.image} />
        <Markdown text={e.text} />
        <Markdown text={e.fields} />
        {e.secret && (
          <details class="secret">
            <summary>Для мастера</summary>
            <Markdown text={e.secret} />
          </details>
        )}
        {!card && e.sceneRef && by(e.sceneRef) && (
          <button onClick={() => visit(e.sceneRef!)}>
            К сцене · {by(e.sceneRef)?.name}
          </button>
        )}
        {!card && !modal && (e.type === "Решение" || !!e.outcomes?.length) && (
          <OutcomeEditor c={c} note={e} save={save} />
        )}
        {tracks(e) && !modal && <TrackFields c={c} e={e} save={save} />}
        {e.type === "Итоги сессии" && e.nextStep && (
          <article>
            <b>Следующая игра</b>
            <Markdown text={e.nextStep} />
          </article>
        )}
        {attachments(e)}
        {card && (
          <Modules
            c={c}
            e={e}
            save={save}
            visit={visit}
            combat={<CardCombat e={e} />}
          />
        )}
        {links(e)}
      </>
    );
  return (
    <>
      <div class="wrap">
        <h2>{ru.nav[page]}</h2>
        {card && (
          <button onClick={() => openModal("Схема связей")}>
            Схема связей
          </button>
        )}
        {card && (
          <button onClick={() => openModal("Отношения")}>Отношения</button>
        )}
        <button onClick={() => openModal("Импровизация")}>Импровизация</button>
        <button
          class="primary"
          onClick={() =>
            add(kind, card ? "" : c.session, card ? shelfType : filter)
          }
        >
          <Plus />
          Создать
        </button>
        {card ? (
          <Upload title="Импорт Markdown" kind="md" />
        ) : (
          <button
            onClick={() =>
              saveFile(
                new Blob([
                  rows
                    .map(
                      (r) =>
                        "## " +
                        r.name +
                        " · " +
                        r.date +
                        " · " +
                        r.type +
                        " · " +
                        (by(r.parent)?.name || "") +
                        "\n\n" +
                        [r.text, r.phase, r.nextStep]
                          .filter(Boolean)
                          .join("\n\n"),
                    )
                    .join("\n\n"),
                ]),
                "journal.md",
              )
            }
          >
            Экспорт MD
          </button>
        )}
      </div>
      {!card && journalTools()}
      {card && (
        <div class="shelves">
          {[
            ["people", "Персонажи"],
            ["factions", "Фракции"],
            ["places", "Локации"],
          ].map(([key, title]) => (
            <button
              aria-label={title}
              aria-pressed={scope === key}
              onClick={() => {
                setScope(scope === key ? "" : key);
                query = filter = "";
                selectMarks([]);
                redraw();
              }}
            >
              {key === "people" ? (
                <Users />
              ) : key === "places" ? (
                <MapPin />
              ) : (
                <Landmark />
              )}
              <b>{title}</b>
              <span>{rows.filter((r) => member(r, key)).length}</span>
            </button>
          ))}
        </div>
      )}
      {card && (
        <div class="wrap">
          {[
            ["", "Все карточки"],
            ["Существо", "Бестиарий"],
            ["Персонаж", "Герои"],
            ["NPC", "NPC"],
            ["Артефакт", "Артефакты"],
          ].map(([k, t]) => (
            <button
              class={!scope && filter === k ? "chosen" : ""}
              onClick={() => {
                setScope("");
                if (!k) {
                  query = "";
                  selectMarks([]);
                }
                filter = k;
                redraw();
              }}
            >
              {t}
            </button>
          ))}
        </div>
      )}
      {card && !scope && (
        <div class="wrap combat-tools">
          <button onClick={() => openModal("Конструктор столкновений")}>
            Собрать столкновение
          </button>
          <button onClick={() => openModal("Бестиарий SRD")}>
            Бестиарий SRD
          </button>
        </div>
      )}
      <SearchBox />
      {card && (
        <>
          <div class="mark-bar">
            <MarkerTools
              c={c}
              save={save}
              selected={chosen}
              filter={selectMarks}
            />
            <div class="wrap">
              <button onClick={() => setGrid(!grid)}>
                {grid ? "Список" : "Сетка"}
              </button>
              <label class="row">
                Группировка
                <select
                  value={group}
                  onChange={(ev) => setGroup(ev.currentTarget.value)}
                >
                  <option value="">Нет</option>
                  {[...new Set(marks.map((m) => m.group))].map((g) => (
                    <option>{g}</option>
                  ))}
                </select>
              </label>
            </div>
          </div>
        </>
      )}
      {(!scope || !card) &&
        pick(
          "Тип",
          filter,
          [
            ["", "Все"],
            ...(card
              ? marks
                  .filter((m) => m.group === "Тип")
                  .map((m) => [m.legacy ?? m.name, m.name])
              : [...new Set(rows.map((r) => r.type))].map((t) => [t, t])),
          ],
          (v) => {
            setScope("");
            filter = v;
          },
        )}
      {card && scope && !rows.some((r) => member(r, scope)) && (
        <article>
          {scope === "people"
            ? "Пока нет героев и NPC."
            : scope === "places"
              ? "Пока нет локаций, городов, регионов и государств."
              : "Пока нет фракций, кланов и организаций."}
          <button class="primary" onClick={() => add("card", "", shelfType)}>
            {scope === "people"
              ? "Создать NPC"
              : scope === "places"
                ? "Создать локацию"
                : "Создать фракцию"}
          </button>
        </article>
      )}
      <Paged
        key={scope + query + filter + chosen.join() + group}
        grid={card && grid}
        group={card && group ? groupName : undefined}
        rows={rows
          .slice()
          .reverse()
          .filter(
            (r) =>
              (!card || !scope || member(r, scope)) &&
              (!filter ||
                (card
                  ? marks.some(
                      (m) =>
                        m.group === "Тип" &&
                        (m.legacy ?? m.name) === filter &&
                        assigned(r, m),
                    )
                  : r.type === filter)) &&
              (!card ||
                chosen.every((id) =>
                  marks.some((m) => m.id === id && assigned(r, m)),
                )) &&
              matches(
                r.name,
                r.text,
                card
                  ? query
                    ? marks
                        .filter((m) => assigned(r, m))
                        .map((m) => m.name)
                        .join(" ") +
                      " " +
                      Object.values(r.extra ?? {}).join(" ")
                    : ""
                  : r.tags,
                r.fields,
                r.type,
                r.stats?.actions || "",
                r.nextStep || "",
                r.phase || "",
                query && r.sheet
                  ? Object.values(r.sheet)
                      .flat()
                      .map((x) =>
                        x && typeof x === "object"
                          ? Object.values(x).join(" ")
                          : x,
                      )
                      .join(" ")
                  : "",
              ),
          )}
        draw={(r) => (
          <button class="record" key={r.id} onClick={() => visit(r.id)}>
            {r.image && <Illustration c={c} k={r.image} thumb />}
            <b>{r.name}</b>
            <small>
              {card ? <Chips rows={marks} e={r} /> : r.type}{" "}
              {tracks(r) ? (r.phase ?? "В работе") : ""}{" "}
              {r.sheet &&
                modules(c, r).includes("Боевой") &&
                [
                  r.sheet.profession,
                  r.sheet.level ? "ур. " + r.sheet.level : "",
                  r.sheet.cr ? "CR " + r.sheet.cr : "",
                ]
                  .filter(Boolean)
                  .join(" · ")}
              {card ? "" : new Date(r.date).toLocaleString("ru")}
            </small>
            <ChevronRight />
          </button>
        )}
      />
    </>
  );
}
function matches(...args: string[]) {
  return args.join(" ").toLowerCase().includes(query.toLowerCase());
}
function SearchBox() {
  return (
    <div class="row">
      <Search />
      <input
        placeholder="Поиск по названию, тегам и тексту"
        value={query}
        onInput={(e) => {
          query = e.currentTarget.value;
          redraw();
        }}
      />
    </div>
  );
}
function battle(fn: (b: Battle) => void) {
  const b = c.battle;
  history.push(b);
  fn(b);
  c.battle.actors.sort((a, b) => b.init - a.init);
  save();
}
function loadBattle(k: string) {
  const t = c.templates.find((r) => r.id === k);
  if (t) {
    battle(() => (c.battle = JSON.parse(JSON.stringify(t.battle))));
    showCombat(true);
    openModal();
  }
}
function editActor(a?: Actor) {
  activeActor = a?.id || "";
  openModal(a ? "Участник" : "Добавить участника");
}
function ActorForm() {
  const a = c.battle.actors.find((x) => x.id === activeActor);
  const [draft, set] = useState<Actor>(() =>
    a ? JSON.parse(JSON.stringify(a)) : fighter(""),
  );
  return (
    <form
      onSubmit={(ev) => {
        ev.preventDefault();
        if (!draft.name.trim()) return;
        draft.max = Math.max(1, draft.max);
        draft.hp = Math.min(draft.hp, draft.max);
        battle((b) => {
          if (a) Object.assign(a, draft);
          else b.actors.push(draft);
        });
        openModal();
      }}
    >
      <label>
        Имя
        <input
          required
          value={draft.name}
          onInput={(e) => set({ ...draft, name: e.currentTarget.value })}
        />
      </label>
      <div class="grid">
        {Object.entries({
          init: "Инициатива",
          hp: "HP",
          max: "Макс. HP",
          temp: "Врем. HP",
          ac: "КД",
          duration: "Раундов эффекта",
        }).map(([k, l]) => (
          <label>
            {l}
            <input
              type="number"
              required
              min={k === "init" ? -999 : 0}
              max="99999"
              value={String(draft[k as keyof Actor])}
              onInput={(e) => set({ ...draft, [k]: +e.currentTarget.value })}
            />
          </label>
        ))}
      </div>
      <label>
        Состояние
        <input
          value={draft.status}
          onInput={(e) => set({ ...draft, status: e.currentTarget.value })}
        />
      </label>
      <label class="row">
        <input
          type="checkbox"
          checked={draft.focus}
          onChange={() => set({ ...draft, focus: !draft.focus })}
        />
        Концентрация
      </label>
      <div class="grid">
        {(["initiativeBonus", "conSave"] as const).map((field, i) => (
          <label>
            {i ? "Спасбросок Телосложения" : "Бонус инициативы"}
            <input
              type="number"
              min="-999"
              max="999"
              value={draft[field] ?? ""}
              placeholder={i ? "0" : "Без переброса"}
              onInput={(e) =>
                set({
                  ...draft,
                  [field]:
                    e.currentTarget.value === ""
                      ? undefined
                      : +e.currentTarget.value,
                })
              }
            />
          </label>
        ))}
      </div>
      <Effects draft={draft} set={set} />
      {draft.actions && (
        <article>
          <h3>Действия</h3>
          <Markdown text={draft.actions} />
        </article>
      )}
      <label class="row">
        <input
          type="checkbox"
          checked={draft.hidden}
          onChange={() => set({ ...draft, hidden: !draft.hidden })}
        />
        Скрыт от игроков
      </label>
      <div class="row">
        <button class="primary" type="submit">
          Сохранить
        </button>
        {a && (
          <button
            type="button"
            onClick={() => {
              battle((b) => {
                b.actors = b.actors.filter((x) => x !== a);
                if (a.id === b.current) b.current = "";
              });
              openModal();
            }}
          >
            Удалить
          </button>
        )}
      </div>
    </form>
  );
}
function dice(v = expr, label = "", useMode = true) {
  try {
    const result = (label ? label + " · " : "") + roll(v, useMode ? mode : 0);
    c.rolls = [result, ...c.rolls].slice(0, 40);
    save();
    return result;
  } catch (e) {
    fail(e);
    return "";
  }
}
function recordHit(a: Actor, damage: number, line: string) {
  const note = damage ? injure(a, damage) : "";
  if (line || note)
    c.rolls = [
      [line || a.name, note].filter(Boolean).join(" · ").slice(0, 2000),
      ...c.rolls,
    ].slice(0, 40);
}
let combatId = sessionStorage.getItem("desk.battle") ?? "";
function showCombat(show: boolean) {
  combatId = show ? c.id : "";
  sessionStorage.setItem("desk.battle", combatId);
  right = true;
  if (innerWidth < 1000) left = false;
  redraw();
}
function hand(scene: Entry) {
  return (
    <AtHand
      key={scene.id}
      c={c}
      scene={scene}
      save={save}
      visit={glance}
      open={openModal}
    />
  );
}
function Combat() {
  const b = c.battle;
  return (
    <>
      <div class="row">
        <h3>
          <Swords />
          Инициатива
        </h3>
        <span class="space" />
        {btn("Управление боем", () => openModal("Управление боем"), <Layers />)}
        {btn("Добавить участника", () => editActor(), <Plus />)}
      </div>
      {b.actors.length >= 2 && (
        <button class="strike-open" onClick={() => openModal("Атака по цели")}>
          Атака по цели
        </button>
      )}
      <div class="row round">
        {btn(
          "Предыдущий ход",
          () => battle((b) => turn(b, -1)),
          <ChevronLeft />,
        )}
        <b>Раунд {b.round}</b>
        {btn(
          "Следующий ход",
          () => battle((b) => turn(b, 1)),
          <ChevronRight />,
        )}
      </div>
      {b.actors.map((a) => (
        <div class={"actor " + (b.current === a.id ? "current" : "")}>
          <button class="who" onClick={() => editActor(a)}>
            <strong>{a.init}</strong>
            <span>
              {a.hidden && <EyeOff />}
              {a.name}
              <small>
                {[
                  a.side === "enemy"
                    ? "Враг"
                    : a.side === "party"
                      ? "Герой"
                      : "",
                  a.hp === 0 ? "0 HP" : a.hp * 2 <= a.max ? "Ранен" : "",
                ]
                  .filter(Boolean)
                  .join(" · ")}{" "}
                {a.effects?.map((f) => (
                  <small>
                    {f.name} {f.rounds || "∞"}
                  </small>
                ))}
                {a.status} {a.duration || ""} {a.focus ? "◆ Конц." : ""}
              </small>
            </span>
            <Shield />
            {a.ac}
          </button>
          <div class="hp">
            {btn(
              "Урон " + a.name,
              () => battle(() => recordHit(a, amount, "")),
              "−",
            )}
            <div>
              <div>
                {a.hp} / {a.max} HP {a.temp ? "+" + a.temp : ""}
              </div>
              <div class="bar">
                <div
                  style={{
                    width: Math.min(100, (a.hp / (a.max || 1)) * 100) + "%",
                  }}
                />
              </div>
            </div>
            {btn(
              "Лечение " + a.name,
              () => battle(() => health(a, amount)),
              "+",
            )}
          </div>
        </div>
      ))}
      <div class="row">
        <small>Урон / лечение</small>
        <input
          type="number"
          min="1"
          max="99999"
          aria-label="Величина"
          value={amount}
          onInput={(e) =>
            (amount = Math.min(
              99999,
              Math.max(1, Math.floor(+e.currentTarget.value)),
            ))
          }
        />
        <button
          disabled={!history.length}
          title="Отменить"
          onClick={() => {
            c.battle = history.pop()!;
            save();
          }}
        >
          <Undo2 />
        </button>
      </div>
    </>
  );
}
function DicePanel() {
  return (
    <>
      <div class="row">
        <h3>
          <Dices />
          Кости
        </h3>
        <span class="space" />
        <button
          disabled={!c.rolls.length}
          aria-label="Очистить историю бросков"
          title="Очистить историю бросков"
          onClick={() => {
            c.rolls = [];
            save();
          }}
        >
          <Eraser />
          Очистить
        </button>
      </div>
      <div class="wrap dice">
        {[4, 6, 8, 10, 12, 20, 100].map((n) => (
          <button onClick={() => dice("d" + n)}>d{n}</button>
        ))}
      </div>
      <div class="row">
        <input
          id="dice-input"
          aria-label="Формула"
          placeholder="2d6+3"
          onKeyDown={(e) => {
            if (e.key === "Enter" && expr.trim()) dice();
          }}
          value={expr}
          onInput={(e) => (expr = e.currentTarget.value)}
        />
        {btn(
          "Очистить формулу",
          () => {
            expr = "";
            const el = document.getElementById(
              "dice-input",
            ) as HTMLInputElement;
            el.value = "";
            el.focus();
          },
          <X />,
        )}
        {btn("Бросить", () => dice(), <Dices />, "primary")}
      </div>
      {pick(
        "Режим броска",
        String(mode),
        [
          ["0", "Обычный"],
          ["1", "Преимущество"],
          ["-1", "Помеха"],
        ],
        (v) => (mode = +v),
      )}
      <div class="roll-log" aria-label="История бросков">
        {c.rolls.map((s) => (
          <p>{s}</p>
        ))}
      </div>
    </>
  );
}
function BattleTools() {
  return (
    <>
      {c.battle.actors.some((a) => a.initiativeBonus !== undefined) && (
        <button
          onClick={() => {
            battle((b) => initiative(b));
            openModal();
          }}
        >
          Перебросить инициативу по бонусам
        </button>
      )}
      <button
        class="primary"
        onClick={() => openModal("Конструктор столкновений")}
      >
        Собрать столкновение
      </button>
      <button
        onClick={() => {
          const name = prompt("Имя шаблона");
          if (name) {
            c.templates.push({
              id: id(),
              name,
              battle: JSON.parse(JSON.stringify(c.battle)),
            });
            save();
          }
        }}
      >
        Сохранить как шаблон
      </button>
      <button
        onClick={() => {
          battle(() => (c.battle = blank()));
          openModal();
        }}
      >
        Очистить бой
      </button>
      {c.templates.map((t) => (
        <div class="row">
          <button onClick={() => loadBattle(t.id)}>{t.name}</button>
          <Del
            run={() => {
              c.templates = c.templates.filter((r) => r !== t);
              save();
            }}
          />
        </div>
      ))}
      <h3>Добавить из энциклопедии</h3>
      {c.entries
        .filter((e) => e.kind === "card" && modules(c, e).includes("Боевой"))
        .map((e) => (
          <button
            onClick={() => {
              battle((b) => summon(b, e));
              openModal();
            }}
          >
            + {e.name}
          </button>
        ))}
    </>
  );
}
function images() {
  return c.files.filter((f) => f.mime.startsWith("image"));
}
const audio = () => c.files.filter((f) => f.mime.startsWith("audio"));
let importing = false;
async function importCopy(input: File[] | Staged) {
  if (importing) throw Error("Импорт уже идёт");
  importing = true;
  redraw();
  try {
    const job = Array.isArray(input) ? await stage(input) : input;
    if (job.parts && job.parts.length !== job.count) return;
    const file = job.parts
      ? await join(job.parts.map((p) => p.data))
      : job.data;
    let rows: Awaited<ReturnType<typeof inspect>>;
    try {
      rows = await inspect(file);
    } catch (e) {
      await discard(job.token);
      throw e;
    }
    if (
      !confirm(
        "Восстановить как новые кампании?\n" +
          rows
            .map(
              ({ c }) =>
                c.name +
                " · записей " +
                c.entries.length +
                " · файлов " +
                c.files.length,
            )
            .join("\n") +
          "\n" +
          (file.size / 1048576).toFixed(2) +
          " МиБ",
      )
    ) {
      await discard(job.token);
      return;
    }
    await pending;
    if (dirty) throw Error("Сохраните изменения перед импортом");
    await restore(rows, job.token);
    all.push(...rows.map((r) => r.c));
    await switchTo(rows[0].c);
  } finally {
    importing = false;
    redraw();
  }
}
function ResumeImport() {
  const [job, set] = useState<Staged>();
  useEffect(() => {
    const sub = liveQuery(() => db.staged.get("backup")).subscribe({
      next: set,
      error: fail,
    });
    return () => sub.unsubscribe();
  }, []);
  if (importing)
    return page === 6 ? (
      <p role="status">Проверка и восстановление архива…</p>
    ) : null;
  if (!job) return null;
  if (page !== 6)
    return (
      <button onClick={() => go(6)}>Незавершённый импорт · Кампании</button>
    );
  const received = new Set(job.parts?.map((p) => p.index));
  const missing = job.parts
    ? Array.from({ length: job.count! }, (_, i) => i + 1).filter(
        (n) => !received.has(n),
      )
    : [];
  return (
    <article>
      <h3>Незавершённый импорт</h3>
      <p>{job.name}</p>
      {missing.length ? (
        <p>
          Через «Восстановить» добавьте недостающие части ·{" "}
          {missing.slice(0, 24).join(", ")}
          {missing.length > 24 ? "…" : ""}
        </p>
      ) : (
        <button onClick={() => importCopy(job).catch(fail)}>
          Продолжить импорт
        </button>
      )}
      <button
        onClick={() => {
          if (confirm("Удалить временные данные импорта?"))
            void discard(job.token).catch(fail);
        }}
      >
        Отменить импорт
      </button>
    </article>
  );
}
async function upload(file: File, kind: string) {
  const target = c;
  if (kind === "backup") return importCopy([file]);
  const ext = file.name.split(".").pop()!.toLowerCase(),
    mime = types[ext];
  if (
    !Object.prototype.hasOwnProperty.call(types, ext) ||
    !file.size ||
    file.size > 536870912 ||
    ((mime.startsWith("text") || kind === "md") && file.size > 500000)
  )
    throw Error("Недопустимый формат или размер файла");
  if (kind === "md") {
    if (ext !== "md") throw Error("Требуется .md");
    const r = item("card", file.name.slice(0, -3));
    r.text = await file.text();
    if (target !== c) return;
    c.entries.push(r);
    save();
    return;
  }
  if (
    ["audio", "bed", "cue"].includes(kind) !== mime.startsWith("audio") ||
    (kind === "map" && !mime.startsWith("image"))
  )
    throw Error("Неверный тип файла");
  const f: Asset = {
    name: file.name,
    id: id(),
    mime,
    size: file.size,
    role:
      kind === "bed" || kind === "cue"
        ? kind
        : kind === "audio"
          ? "music"
          : undefined,
    group: kind === "map" ? "Карты" : "",
    session: c.session,
    tags: "",
  };
  await pending;
  if (target !== c) return;
  await validateFile(file, mime);
  if (c !== target) return;
  const next = [...c.files, f];
  schema.parse({ ...c, files: next });
  await db.transaction("rw", db.files, db.campaigns, async () => {
    await db.files.add({
      campaign: target.id,
      id: f.id,
      data: file.slice(0, file.size, mime),
    });
    await db.campaigns.update(target.id, { files: next });
  });
  target.files = next;
  edited(target.id);
  drive.changed(target.id);
  redraw();
}
let imports = Promise.resolve();
function Upload({ title, kind }: { title: string; kind: string }) {
  return (
    <label class="upload">
      <Plus />
      {title}
      <input
        type="file"
        multiple
        accept={
          (
            {
              backup: ".ddesk,.ddpart",
              md: ".md",
              bed: ".mp3,.ogg,.wav,.flac,.webm,.m4a",
              cue: ".mp3,.ogg,.wav,.flac,.webm,.m4a",
              audio: ".mp3,.ogg,.wav,.flac,.webm,.m4a",
              map: ".png,.jpg,.jpeg,.webp",
            } as Record<string, string>
          )[kind] || ".pdf,.md,.txt,.png,.jpg,.jpeg,.webp"
        }
        onChange={(e) => {
          const target = c;
          const files = Array.from(e.currentTarget.files || []);
          if (kind === "backup" && files.length) {
            e.currentTarget.value = "";
            imports = imports.then(() => importCopy(files)).catch(fail);
            return;
          }
          for (const file of files)
            imports = imports
              .then(() => {
                if (c === target) return upload(file, kind);
              })
              .catch(fail);
          e.currentTarget.value = "";
        }}
      />
    </label>
  );
}
async function deleteFile(f: Asset) {
  const target = c;
  await pending;
  const next = target.files.filter((x) => x !== f);
  await db.transaction("rw", db.files, db.campaigns, db.previews, async () => {
    await db.previews.where("[campaign+id]").equals([target.id, f.id]).delete();
    await db.files.delete([target.id, f.id]);
    await db.campaigns.update(target.id, { files: next });
  });
  target.files = next;
  withoutFile(target, f.id);
  if (target === c) mix.env.remove(f.id, true);
  if (target.cover === f.id) target.cover = "";
  for (const e of target.entries) {
    if (e.cue === f.id) e.cue = "";
    if (e.image === f.id) e.image = "";
    e.gallery = e.gallery?.filter((k) => k !== f.id);
  }
  for (const p of target.presets) {
    if (p.music === f.id) p.music = "";
    if (p.ambient === f.id) p.ambient = "";
  }
  if (target === c) {
    mix.slots.forEach((v, i) => {
      if (v?.key === f.id) mix.stop(i);
    });
    fileId = "";
    save();
  }
}
function FileMeta({ f }: { f: Asset }) {
  return (
    <details>
      <summary>Свойства и удаление</summary>
      {field("Название", f.name, (v) => (f.name = v))}
      {f.mime.startsWith("audio") &&
        pick(
          "Раздел аудио",
          f.role || "music",
          [
            ["music", "Музыка"],
            ["bed", "Саундпад · фон"],
            ["cue", "Саундпад · эффект"],
          ],
          (v) => {
            if (
              (c.atmospheres?.some((a) =>
                a.layers.some((l) => l.key === f.id),
              ) ||
                c.presets.some(
                  (a) =>
                    a.layers?.some((l) => l.key === f.id) ||
                    a.music === f.id ||
                    a.ambient === f.id,
                ) ||
                c.entries.some((e) => e.track === f.id || e.cue === f.id)) &&
              !confirm(
                "Перенос уберёт этот файл из связанных миксов, пресетов и сцен. Продолжить?",
              )
            )
              return;
            for (const p of c.presets) {
              if (p.music === f.id) p.music = "";
              if (p.ambient === f.id) p.ambient = "";
            }
            if (v !== "bed") {
              mix.env.remove(f.id, true);
              for (const a of c.atmospheres || [])
                a.layers = a.layers.filter((l) => l.key !== f.id);
              for (const p of c.presets)
                p.layers = p.layers?.filter((l) => l.key !== f.id);
            }
            if (v !== "music") {
              for (const e of c.entries) if (e.track === f.id) e.track = "";
              if (mix.slots[0]?.key === f.id) mix.stop(0);
            }
            if (v !== "cue") unlinkCue(c, f.id);
            f.role = v as Asset["role"];
          },
        )}
      {field(
        page === 5 ? "Плейлист" : "Категория",
        f.group,
        (v) => (f.group = v),
      )}
      {field("Теги", f.tags, (v) => (f.tags = v))}
      {pick(
        "Сессия",
        f.session,
        options(c.entries.filter((r) => r.kind === "session")),
        (v) => (f.session = v),
      )}
      <Del run={() => deleteFile(f)} />
    </details>
  );
}
function volume(i: number) {
  return (
    <input
      aria-label={"Громкость " + ru.channels[i]}
      type="range"
      min="0"
      max="1"
      step=".01"
      value={c.vol[i]}
      onInput={(e) => {
        c.vol[i] = +e.currentTarget.value;
        mix.volume();
        redraw();
      }}
      onChange={save}
      onPointerCancel={save}
    />
  );
}
function MusicDesk() {
  return (
    <>
      <div class="wrap">
        <h2>Музыка</h2>
        <button onClick={() => go(8)}>
          <AudioLines />К саундпаду
        </button>
        <Upload kind="audio" title="Добавить музыку" />
      </div>
      <article>
        {ru.channels.map((name, i) => (
          <div class="row">
            <b>{name}</b>
            {volume(i)}
            {i < 3 &&
              btn(
                "Остановить " + name,
                () => {
                  mix.stop(i, true);
                  if (i === 1) mix.env.apply([]);
                  if (i === 2) mix.env.stopCue();
                },
                <X />,
              )}
          </div>
        ))}
        <div class="wrap">
          {btn(
            "Повтор",
            () => {
              mix.repeat = (mix.repeat + 1) % 3;
              const v = mix.slots[0];
              if (v) v.el.loop = mix.repeat === 2;
              redraw();
            },
            <>
              <Repeat />
              {["Выкл", "Список", "Трек"][mix.repeat]}
            </>,
          )}
          {btn(
            "Перемешать",
            () => {
              mix.shuffle = !mix.shuffle;
              redraw();
            },
            <Shuffle />,
            mix.shuffle ? "chosen" : "",
          )}
          <button
            onClick={() => {
              const name = prompt("Название пресета");
              if (name) {
                c.presets.push({
                  id: id(),
                  name,
                  music: mix.slots[0]?.key || "",
                  ambient: mix.slots[1]?.key || "",
                  layers: mix.env.snapshot(),
                  vol: [...c.vol],
                  playlist: mix.playlist,
                  repeat: mix.repeat,
                  shuffle: mix.shuffle,
                });
                save();
              }
            }}
          >
            Сохранить пресет
          </button>
        </div>
        <label class="row">
          <input
            type="checkbox"
            checked={!!c.autoMusic}
            onChange={() => {
              c.autoMusic = !c.autoMusic;
              save();
            }}
          />
          Включать музыку или общий пресет при переходе к сцене
        </label>
        {c.presets.map((p) => (
          <div class="row">
            <button
              onClick={() => {
                mix.preset(p.id);
                save();
              }}
            >
              <Play />
              {p.name}
            </button>
            <Del
              run={() => {
                c.presets = c.presets.filter((x) => x !== p);
                for (const e of c.entries) if (e.preset === p.id) e.preset = "";
                save();
              }}
            />
          </div>
        ))}
      </article>
      {pick(
        "Плейлист",
        mix.playlist,
        [
          ["", "Вся библиотека"],
          ...Array.from(
            new Set(
              audio()
                .filter((f) => !f.role || f.role === "music")
                .map((f) => f.group)
                .filter(Boolean),
            ),
          ).map((s) => [s, s]),
        ],
        (v) => (mix.playlist = v),
      )}
      <SearchBox />
      <Paged
        key={query + mix.playlist}
        rows={mix.list().filter((f) => matches(f.name, f.tags, f.group))}
        draw={(f) => (
          <article>
            <b>{f.name}</b>
            <div class="wrap">
              {ru.channels.slice(0, 3).map((t, i) => (
                <button
                  class={mix.slots[i]?.key === f.id ? "chosen" : ""}
                  onClick={() => mix.play(i, f.id)}
                >
                  <Play />
                  {t}
                </button>
              ))}
            </div>
            <FileMeta f={f} />
          </article>
        )}
      />
    </>
  );
}
function Player() {
  const v = mix.slots[0];
  return (
    <footer>
      <button class="track" onClick={() => go(5)}>
        <span class="album">
          <Music />
        </span>
        <span>
          {audio().find((f) => f.id === v?.key)?.name || "Выбрать музыку"}
          <small>
            {mix.env
              .snapshot()
              .map((l) => layerName(c, l.key))
              .join(" · ") ||
              audio().find((f) => f.id === mix.slots[1]?.key)?.name ||
              "Музыкальный пульт"}
          </small>
        </span>
      </button>
      <div class="row">
        {btn("Предыдущий трек", () => mix.next(-1), <SkipBack />)}
        {btn(
          "Воспроизведение",
          () => (mix.list().length ? mix.toggle() : go(5)),
          v && !v.el.paused ? <Pause /> : <Play />,
          "play",
        )}
        {btn("Следующий трек", () => mix.next(), <SkipForward />)}
      </div>
      <div class="row master">
        <Volume2 />
        {volume(3)}
      </div>
      {btn(
        "Быстрый саундпад",
        () => openModal("Саундпад"),
        <>
          <Headphones />
          {mix.env.voices.size > 0 && (
            <span class="pad-count">{mix.env.voices.size}</span>
          )}
        </>,
      )}
      {btn("Выключить все звуки", () => mix.silence(), <VolumeX />, "mute")}
    </footer>
  );
}
function LibraryView() {
  const f = c.files.find((f) => f.id === fileId);
  const files =
    page === 2 ? images() : c.files.filter((f) => !f.mime.startsWith("audio"));
  const [category, choose] = useState(""),
    [session, chooseSession] = useState("");
  const rows = files.filter(
    (f) =>
      (!category || category === f.group) &&
      (!session || session === f.session) &&
      matches(f.name, f.tags, f.group, by(f.session)?.name || ""),
  );
  return (
    <>
      <div class="wrap">
        <h2>{ru.nav[page]}</h2>
        <Upload kind={page === 2 ? "map" : "docs"} title="Импорт" />
      </div>
      {f ? (
        <>
          <button
            onClick={() => {
              if (returnTo) return visit(returnTo);
              fileId = "";
              redraw();
            }}
          >
            <ArrowLeft /> {by(returnTo)?.name || "Назад"}
          </button>
          <h3>{f.name}</h3>
          <Suspense fallback="Загрузка…">
            <Atlas key={f.id} c={c} f={f} save={save} visit={visit} />
          </Suspense>
          <FileMeta f={f} />
        </>
      ) : (
        <>
          <SearchBox />
          <div class="grid filters">
            <label>
              Категория
              <select
                value={category}
                onChange={(ev) => choose(ev.currentTarget.value)}
              >
                <option value="">Все категории</option>
                {Array.from(
                  new Set(files.map((x) => x.group).filter(Boolean)),
                ).map((t) => (
                  <option value={t}>{t}</option>
                ))}
              </select>
            </label>
            <label>
              Сессия
              <select
                value={session}
                onChange={(ev) => chooseSession(ev.currentTarget.value)}
              >
                <option value="">Все сессии</option>
                {c.entries
                  .filter((r) => r.kind === "session")
                  .map((r) => (
                    <option value={r.id}>{r.name}</option>
                  ))}
              </select>
            </label>
          </div>
          <small>Найдено · {rows.length}</small>
          <Paged
            key={query + category + session}
            rows={rows}
            draw={(f) => (
              <button
                key={f.id}
                class="record"
                onClick={() => {
                  fileId = f.id;
                  redraw();
                }}
              >
                {f.mime.startsWith("image") ? (
                  <Illustration c={c} k={f.id} thumb />
                ) : (
                  <span class="filetype">
                    {f.mime.split("/")[1].toUpperCase()}
                  </span>
                )}
                <span>
                  {f.name}
                  <small>
                    {[f.group, f.tags, by(f.session)?.name]
                      .filter(Boolean)
                      .join(" · ")}
                  </small>
                </span>
                <ChevronRight />
              </button>
            )}
          />
        </>
      )}
    </>
  );
}
async function duplicate() {
  const target = c;
  const parts = [];
  for (const f of target.files)
    parts.push({ id: f.id, data: await blob(target, f.id) });
  const next = schema.parse({
    ...target,
    id: id(),
    name: target.name + " (копия)",
  });
  await restore([
    { c: next, files: parts.map((f) => ({ ...f, campaign: next.id })) },
  ]);
  all.push(next);
  await switchTo(next);
}
async function erase() {
  await pending;
  if (dirty) return;
  const target = c;
  if (drive.attached(target.id))
    return fail("Сначала завершите запись на флешку");
  const next = all.filter((r) => r !== target);
  if (!next.length) next.push(create("Новая кампания"));
  await db.transaction(
    "rw",
    db.files,
    db.campaigns,
    db.previews,
    db.portable,
    async () => {
      await db.portable.delete(target.id);
      await db.previews.where("campaign").equals(target.id).delete();
      await db.files.where("campaign").equals(target.id).delete();
      await db.campaigns.delete(target.id);
      if (all.length === 1) await db.campaigns.add(next[0]);
    },
  );
  drive.links.delete(target.id);
  await drive.release(target.id);
  forgetMarker(target.id);
  all = next;
  await switchTo(all[0]);
}
let driveBusy = false;
async function handleDrive(action: "copy" | "open" | "flush" | "disconnect") {
  if (driveBusy) return;
  const target = c;
  driveBusy = true;
  redraw();
  try {
    const folder =
      action === "open" || action === "copy" ? await drive.pickFolder() : null;
    await imports;
    await pending;
    if (dirty || target !== c)
      throw Error("Проверьте локальное сохранение кампании");
    if (folder) {
      const next = await drive.connect(
        folder,
        action === "copy" ? target : undefined,
      );
      if (!next) return;
      all = all.filter((r) => r.id !== next.id);
      all.push(next);
      await switchTo(next);
      go(6);
    } else if (action === "disconnect") {
      mix.silence();
      await drive.disconnect(c.id);
    } else await drive.flush(c.id);
  } catch (e) {
    if (!(e instanceof DOMException && e.name === "AbortError")) fail(e);
  } finally {
    driveBusy = false;
    redraw();
  }
}
function Campaigns() {
  return (
    <>
      <h2>Кампании</h2>
      <div class="wrap">
        <button
          class="primary"
          onClick={() => {
            const name = prompt("Название кампании")?.trim();
            if (name) addCampaign(create(name));
          }}
        >
          <Plus />
          Новая кампания
        </button>
        <Upload title="Восстановить" kind="backup" />
      </div>
      <DrivePanel c={c} run={handleDrive} />
      {all.map((r) => (
        <button
          class={"record " + (r === c ? "chosen" : "")}
          onClick={() => switchTo(r)}
        >
          {r.name}
          {r.archived ? " · Архив" : ""}
          {drive.links.get(r.id)?.fork
            ? " · USB · конфликт"
            : drive.links.has(r.id)
              ? " · USB"
              : ""}
          <small>{r.system}</small>
        </button>
      ))}
      <article>
        <h3>Текущая кампания</h3>
        <Media k={c.cover} />
        <label>
          Название кампании
          <input
            value={c.name}
            onInput={(e) => {
              c.name = e.currentTarget.value;
              redraw();
              if (c.name.trim()) save();
            }}
            onBlur={() => {
              c.name = c.name.trim() || "Без названия";
              save();
            }}
          />
        </label>
        {field("Система", c.system, (v) => (c.system = v))}
        {field("Описание", c.description, (v) => (c.description = v), true)}
        {pick(
          "Обложка из материалов",
          c.cover,
          options(images()),
          (v) => (c.cover = v),
        )}
        <div class="wrap">
          <button
            onClick={() => {
              c.archived = !c.archived;
              save();
            }}
          >
            {c.archived ? "Из архива" : "В архив"}
          </button>
          <button onClick={duplicate}>Дублировать</button>
          <Del run={erase} />
        </div>
      </article>
      <Copies />
      <Snapshots
        campaign={c.id}
        report={fail}
        flush={async () => {
          await pending;
          if (dirty) throw Error("Сначала сохраните изменения");
        }}
        open={async (s) => {
          await upload(new File([s.data], s.name + ".ddesk"), "backup");
        }}
      />
    </>
  );
}
function Copies() {
  const [parts, set] = useState<Blob[]>([]);
  const [busy, working] = useState(false);
  async function exportData(run: () => Promise<unknown>) {
    if (busy) return;
    working(true);
    try {
      await run();
    } catch (e) {
      fail(e);
    } finally {
      working(false);
    }
  }
  return (
    <article>
      <h3>
        <Download />
        Резервные копии
      </h3>
      <p>
        Браузер или система могут очистить данные. Регулярно сохраняйте копию
        вне устройства.
      </p>
      <div class="wrap">
        <button disabled={busy} onClick={() => exportData(() => backup([c]))}>
          Экспорт кампании
        </button>
        <button
          disabled={busy}
          onClick={() => exportData(() => backup([c], true))}
        >
          Без медиа
        </button>
        <button disabled={busy} onClick={() => exportData(() => backup(all))}>
          Все кампании
        </button>
        <button
          disabled={busy}
          onClick={() => exportData(async () => set(split(await archive([c]))))}
        >
          По частям · 64 МиБ
        </button>
      </div>
      {busy && <p role="status">Подготовка копии и проверка целостности…</p>}
      {parts.length > 0 && (
        <>
          <p>
            Скачайте каждую часть. Для восстановления выберите все части
            одновременно.
          </p>
          <div class="wrap">
            {parts.map((p, i) => (
              <button
                onClick={() =>
                  saveFile(p, "DungeonDesk-" + (i + 1) + ".ddpart")
                }
              >
                {i + 1} / {parts.length}
              </button>
            ))}
          </div>
        </>
      )}
    </article>
  );
}
async function quota() {
  const q = await navigator.storage?.estimate?.();
  usage = q
    ? [q.usage || 0, q.quota || 0]
        .map((n) => (n / 1048576).toFixed(1))
        .join(" из ") + " МиБ"
    : "Квота неизвестна";
  redraw();
}
function Preferences() {
  useEffect(() => {
    quota();
  }, []);
  return (
    <>
      <h2>Настройки</h2>
      {location.search === "?desktop=debian" && (
        <button
          disabled={dirty || !!saving || driveBusy || drive.writing()}
          onClick={() => {
            if (confirm("Закрыть DungeonDesk?"))
              fetch("/desk-exit", {
                method: "POST",
                headers: { "X-Desk-Exit": "1" },
              })
                .then((r) => {
                  if (!r.ok) throw Error();
                })
                .catch(() =>
                  fail(
                    new Error("Не удалось закрыть окно. Используйте Alt+F4."),
                  ),
                );
          }}
        >
          Закрыть DungeonDesk
        </button>
      )}
      <small>
        Шрифт Adys Regular и Bold © Кристина Костова · adysfont.com · CC BY-ND
        4.0 · без изменений
      </small>
      <article>
        <label>
          Размер текста · {c.font} px
          <input
            type="range"
            min="14"
            max="28"
            value={c.font}
            onInput={(e) => {
              c.font = +e.currentTarget.value;
              redraw();
            }}
            onChange={save}
            onPointerCancel={save}
          />
        </label>
        <label class="row">
          <input
            type="checkbox"
            checked={smallMemory}
            onChange={(e) => {
              setMemory(e.currentTarget.checked);
              history.trim();
              clearThumbnails();
              clearSamples();
              redraw();
            }}
          />
          Экономия памяти · планшеты с 2 ГБ
        </label>
        <small>
          Размер карты для просмотра до {smallMemory ? 1536 : 2400} пикселей.
          Оригиналы сохраняются.
        </small>
        <label class="row">
          <input
            type="checkbox"
            checked={pauseHidden}
            onChange={(e) => {
              pauseHidden = e.currentTarget.checked;
              localStorage.setItem("pauseHidden", pauseHidden ? "yes" : "no");
              redraw();
            }}
          />
          Пауза при сворачивании
        </label>
        <small>
          {pauseHidden
            ? "После возврата можно продолжить трек и заново включить фон. Разовые эффекты не повторяются."
            : "Воспроизведение продолжится, если система разрешает звук в фоне."}
        </small>
        <p>{usage}</p>
        <button
          onClick={async () => {
            clearThumbnails();
            await db.previews.clear();
            await quota();
          }}
        >
          Очистить кеш карт
        </button>
        {navigator.storage?.persist && (
          <button
            onClick={async () =>
              alert(
                (await navigator.storage.persist())
                  ? "Постоянное хранение включено"
                  : "Браузер не предоставил разрешение",
              )
            }
          >
            Запросить постоянное хранение
          </button>
        )}
        <p>{offline ? "Оболочка доступна офлайн" : "Кеш ещё не готов"}</p>
        <p>
          Alt + S — саундпад · Alt + N — заметка · Alt + 1–8 — разделы · Alt + I
          — инициатива · Esc — закрыть окно
        </p>
      </article>
      <Copies />
    </>
  );
}
function toggleRight() {
  right = !right;
  if (innerWidth < 1000) left = false;
  redraw();
}
function SoundPad({ quick = false }: { quick?: boolean }) {
  const e = by(c.active);
  return (
    <Pad
      quick={quick}
      mix={mix}
      scene={e?.kind === "scene" ? e : undefined}
      save={save}
      open={() => go(5)}
      upload={(kind, title) => <Upload title={title} kind={kind} />}
      meta={(f) => <FileMeta f={f} />}
    />
  );
}
function Dialog() {
  useEffect(() => {
    const root = document.querySelector<HTMLElement>("[role=dialog]")!;
    const prev = document.activeElement as HTMLElement | null;
    if (!root.contains(prev))
      root
        .querySelector<HTMLElement>("textarea,input:not([type=hidden]),button")
        ?.focus();
    function cycle(e: KeyboardEvent) {
      if (e.key !== "Tab") return;
      const list = Array.from(
        root.querySelectorAll<HTMLElement>(
          "button,input,textarea,select,summary,a[href]",
        ),
      ).filter((n) => n.getClientRects().length && !n.matches(":disabled"));
      const i = list.indexOf(document.activeElement as HTMLElement);
      if (
        i < 0 ||
        (!e.shiftKey && i === list.length - 1) ||
        (e.shiftKey && i === 0)
      ) {
        e.preventDefault();
        list[e.shiftKey ? list.length - 1 : 0]?.focus();
      }
    }
    document.addEventListener("keydown", cycle);
    return () => {
      document.removeEventListener("keydown", cycle);
      if (prev?.isConnected) prev.focus({ preventScroll: true });
    };
  }, [modal]);
  const n = by(modal === "Быстрая заметка" ? quickId : selected);
  return (
    <div
      class="shade"
      onClick={(e) => {
        if (e.target === e.currentTarget) openModal();
      }}
    >
      <section
        class={
          modal === "Саундпад"
            ? "pad-dialog"
            : [
                  "Чтение вслух",
                  "Материал сцены",
                  "Граф кампании",
                  "План сессии",
                  "Схема связей",
                  "Отношения",
                ].includes(modal)
              ? "prep-dialog"
              : modal === "Календарь"
                ? "calendar-dialog"
                : ""
        }
        role="dialog"
        aria-modal="true"
        aria-label={modal}
      >
        <div class="row">
          <h2>{journalTabs.includes(modal) ? "Дневник сессии" : modal}</h2>
          {modal === "Саундпад" &&
            btn(
              "Остановить все каналы",
              () => mix.silence(),
              <VolumeX />,
              "mute",
            )}
          <span class="space" />
          {btn("Закрыть", () => openModal(), <X />)}
        </div>
        {modal === "Чтение вслух" && by(c.active) ? (
          <Reader e={by(c.active)!} start={readingIndex} />
        ) : modal === "Граф кампании" ? (
          <Routes c={c} save={save} visit={visit} />
        ) : modal === "В сцене" ? (
          <Glance key={peekKey} />
        ) : modal === "Материал сцены" ? (
          <SceneMaterial />
        ) : modal === "План сессии" ? (
          <Prep c={c} save={save} visit={visit} open={openModal} />
        ) : modal === "Отношения" || modal === "Схема связей" ? (
          <Relations
            c={c}
            save={save}
            initial={selected}
            visit={visit}
            map={modal === "Схема связей"}
          />
        ) : modal === "Календарь" ? (
          <Calendar c={c} save={save} visit={visit} />
        ) : modal === "Импровизация" ? (
          <ImprovPanel c={c} save={save} visit={visit} />
        ) : journalTabs.includes(modal) ? (
          <Journal
            tab={modal}
            c={c}
            save={save}
            visit={visit}
            quick={quick}
            exportText={(text) =>
              saveFile(
                new Blob([text], { type: "text/markdown;charset=utf-8" }),
                "session.md",
              )
            }
          />
        ) : modal === "Атака по цели" && c.battle.actors.length >= 2 ? (
          <StrikePanel
            battle={c.battle}
            onApply={(target, damage, line) => {
              if (damage) battle(() => recordHit(target, damage, line));
              else {
                recordHit(target, 0, line);
                save();
              }
              openModal();
            }}
          />
        ) : modal === "Конструктор столкновений" ? (
          <Builder
            entries={c.entries}
            onFinish={(encounter, name) => {
              if (name) {
                c.templates.push({ id: id(), name, battle: encounter });
                save();
                openModal("Управление боем");
                return;
              }
              if (
                c.battle.actors.length &&
                !confirm(
                  "Заменить текущий бой новым? Изменение можно отменить в трекере.",
                )
              )
                return;
              battle(() => (c.battle = encounter));
              showCombat(true);
              openModal();
            }}
          />
        ) : modal === "Бестиарий SRD" ? (
          <CreatureLibrary
            onCopy={(e) => {
              const copy = copyMonster(e);
              c.entries.push(copy);
              visit(copy.id);
              save();
            }}
            onJoin={(e) => {
              battle((b) => {
                const a = summon(b, e);
                delete a.source;
                a.side = "enemy";
              });
              showCombat(true);
              openModal();
            }}
          />
        ) : modal === "Структура сценария" ? (
          <Tree />
        ) : modal === "Быстрая заметка" && n ? (
          <>
            {pick(
              "Вид записи",
              n.type,
              ru.note.filter((t) => t !== "Итоги сессии").map((t) => [t, t]),
              (v) => (n.type = v),
            )}
            {n.sceneRef && <small>{by(n.sceneRef)?.name}</small>}
            <textarea
              autoFocus
              maxLength={500000}
              rows={7}
              placeholder="Запишите мысль…"
              value={n.text}
              onInput={(e) => {
                n.text = e.currentTarget.value;
                n.name =
                  n.text.trim().split("\n")[0].slice(0, 55) ||
                  "Быстрая заметка";
                save();
              }}
            />
            {(n.type === "Решение" || !!n.outcomes?.length) && (
              <OutcomeEditor c={c} note={n} save={save} />
            )}
            <button class="primary" onClick={() => openModal()}>
              Готово
            </button>
          </>
        ) : modal === "Редактирование" && n ? (
          <Editor e={n} />
        ) : modal === "Управление боем" ? (
          <BattleTools />
        ) : modal === "Саундпад" ? (
          <SoundPad quick />
        ) : (
          <ActorForm />
        )}
      </section>
    </div>
  );
}
function ReturnAudio() {
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    const buttons = document.querySelectorAll<HTMLButtonElement>(
      ".resume-audio button",
    );
    buttons[0]?.focus({ preventScroll: true });
    function trap(e: KeyboardEvent) {
      e.stopImmediatePropagation();
      if (e.key === "Escape") {
        e.preventDefault();
        mix.silence();
      }
      if (e.key === "Tab") {
        e.preventDefault();
        buttons[document.activeElement === buttons[0] ? 1 : 0]?.focus();
      }
    }
    window.addEventListener("keydown", trap, true);
    return () => {
      window.removeEventListener("keydown", trap, true);
      if (prev?.isConnected) prev.focus({ preventScroll: true });
    };
  }, []);
  return (
    <div class="shade resume-audio">
      <section role="dialog" aria-modal="true" aria-label="Звук на паузе">
        <h2>{mix.parked?.cold ? "Сессия восстановлена" : "Звук на паузе"}</h2>
        <p>
          {mix.parked?.channels.includes(0)
            ? "Трек продолжится с места остановки. "
            : ""}
          {mix.parked?.layers.length ? "Слои атмосферы начнутся заново." : ""}
        </p>
        <div class="wrap">
          <button class="primary" onClick={() => mix.wake()}>
            <Play />
            Продолжить звук
          </button>
          <button onClick={() => mix.silence()}>
            <VolumeX />
            Оставить тишину
          </button>
        </div>
      </section>
    </div>
  );
}
function App() {
  const [, force] = useState(0);
  redraw = () => force((n) => n + 1);
  useEffect(() => {
    remember();
  });

  const live = page === 0 && c.live ? currentScene(c) : undefined;
  const View = [
    Scenario,
    Records,
    LibraryView,
    LibraryView,
    Records,
    MusicDesk,
    Campaigns,
    Preferences,
    SoundPad,
  ][page];
  return (
    <div class="shell" style={{ "--font": c.font + "px" }}>
      <header>
        {btn(
          "Навигация",
          () => {
            left = !left;
            if (innerWidth < 1000) right = false;
            redraw();
          },
          <Menu />,
        )}
        <div class="brand">
          <img src="/icon-192.png" />
          DungeonDesk
        </div>
        <div class="selector">
          <Layers />
          <select
            aria-label="Кампания"
            value={c.id}
            onChange={(e) => {
              const k = e.currentTarget.value;
              if (k === "manage") go(6);
              else switchTo(all.find((r) => r.id === k)!);
            }}
          >
            {all
              .filter((r) => !r.archived || r === c)
              .map((r) => (
                <option value={r.id}>
                  {drive.links.has(r.id) ? "USB · " : ""}
                  {r.name}
                </option>
              ))}
            <option value="manage">Все кампании…</option>
          </select>
        </div>
        <div class="selector session">
          <BookOpen />
          <select
            aria-label="Сессия"
            value={c.session}
            onChange={(e) => {
              const k = e.currentTarget.value;
              if (k)
                visit((c.live ? resumeScene(c, k) : children(k)[0])?.id || k);
              else openModal("Структура сценария");
            }}
          >
            {c.entries
              .filter((r) => r.kind === "session")
              .map((r, i) => (
                <option value={r.id}>
                  Сессия {i + 1} · {r.name}
                </option>
              ))}
            <option value="">Структура…</option>
          </select>
        </div>
        <span class="space" />
        {btn(
          "Быстрая заметка",
          () => quick(),
          <>
            <NotebookPen />
            <span>Заметка</span>
          </>,
          "note",
        )}
        {document.fullscreenEnabled &&
          btn(
            "Полный экран",
            () =>
              document.fullscreenElement
                ? document.exitFullscreen()
                : document.documentElement.requestFullscreen(),
            <Maximize />,
            "full",
          )}
        {btn("Панель мастера", toggleRight, <PanelRight />)}
      </header>
      <div class="body">
        {left && (
          <nav>
            {[0, 1, 2, 3, 4, 8, 5, 6, 7].map((i) => {
              const Icon = icons[i] || AudioLines;
              return (
                <button
                  class={page === i ? "active" : ""}
                  onClick={() => go(i)}
                >
                  <Icon />
                  {ru.nav[i] || "Саундпад"}
                </button>
              );
            })}
            {live && <SceneList c={c} visit={visit} />}
            <span class="space" />
            <small>
              {offline ? <Check /> : <CloudOff />}
              {dirty
                ? "Ошибка записи"
                : saving
                  ? "Сохранение…"
                  : drive.links.has(c.id)
                    ? drive.status(c.id)
                    : offline
                      ? "Сохранено локально"
                      : "Локальная база"}
            </small>
          </nav>
        )}
        <main
          key={
            page + "-" + c.id + "-" + c.active + "-" + selected + "-" + fileId
          }
        >
          {driveBusy && (
            <div class="shade usb-busy" role="status">
              <article>
                {drive.checking || "Проверяю носитель…"} Не извлекайте флешку.
              </article>
            </div>
          )}
          {drive.links.has(c.id) && page !== 6 && (
            <button class="usb-indicator" onClick={() => go(6)}>
              USB · {drive.status(c.id)}
            </button>
          )}
          <ResumeImport />
          <View />
        </main>
        {right && (
          <aside>
            {combatId !== c.id && live && (
              <>
                {live.checks && (
                  <div class="check-panel">
                    <b>Проверки</b>
                    <Markdown text={live.checks} />
                  </div>
                )}
                {hand(live)}
              </>
            )}
            <button
              class="battle-switch"
              aria-pressed={combatId === c.id}
              onClick={() => showCombat(combatId !== c.id)}
            >
              <Swords />
              {combatId === c.id ? "Скрыть бой" : "Открыть бой"}
            </button>
            {combatId === c.id && <Combat />}
            <DicePanel />
          </aside>
        )}
      </div>
      <Player />
      {modal && <Dialog key={modal} />}
      {mix.parked && <ReturnAudio />}
      {error ? (
        <div class="alert" role="alert">
          {error}
          {dirty && (
            <button
              onClick={() => {
                error = "";
                save();
              }}
            >
              Повторить
            </button>
          )}
          <button
            onClick={() => {
              error = "";
              redraw();
            }}
          >
            Закрыть
          </button>
        </div>
      ) : (
        update && (
          <div class="alert">
            <button
              onClick={async () => {
                await pending;
                if (
                  !dirty &&
                  confirm("Сохранено. Перезапустить для обновления?")
                )
                  update?.postMessage("activate");
              }}
            >
              Обновление готово
            </button>
          </div>
        )
      )}
    </div>
  );
}
window.onkeydown = (e) => {
  if (driveBusy) {
    e.preventDefault();
    return;
  }
  if (e.key === "Escape") openModal();
  if (!e.altKey || modal) return;
  if (e.code === "KeyI") {
    e.preventDefault();
    openModal("Импровизация");
  } else if (e.code === "KeyN") quick();
  else if (e.code === "KeyS") openModal("Саундпад");
  else if (e.code === "KeyI") toggleRight();
  else if (/^[1-8]$/.test(e.key)) go(+e.key - 1);
  else return;
  e.preventDefault();
};
async function boot() {
  await drive.initialize(() => redraw());
  all = await db.campaigns.toArray();
  if (!all.length) {
    const d = demo();
    await db.campaigns.add(d);
    all.push(d);
  }
  await switchTo(
    all.find((r) => r.id === localStorage.getItem("current")) || all[0],
  );
  if (android) {
    const restored = recover(mix);
    if (restored) {
      page = restored.page;
      selected = restored.selected;
      fileId = restored.fileId;
      if (restored.note) {
        quickId = restored.note;
        modal = "Быстрая заметка";
      }
    }
    window.setInterval(remember, 5000);
  }
  startSnapshots(() => all.map((c) => c.id), fail);
  render(<App />, root);
  if (android) {
    offline = true;
    redraw();
    return;
  }
  if (import.meta.env.PROD && "serviceWorker" in navigator) {
    const sw = navigator.serviceWorker;
    let controlled = !!sw.controller;
    sw.oncontrollerchange = () => {
      if (controlled && !dirty && !saving) location.reload();
      controlled = true;
    };
    const reg = await sw.register("/sw.js");
    const check = () => {
      if (reg.waiting && sw.controller) {
        update = reg.waiting;
        redraw();
      }
    };
    check();
    reg.onupdatefound = () => {
      const worker = reg.installing;
      if (worker) worker.onstatechange = check;
    };
    await sw.ready;
    offline = true;
    redraw();
  }
}
boot().catch((e) => {
  if (!c) root.textContent = failure(e);
  else fail(e);
});
