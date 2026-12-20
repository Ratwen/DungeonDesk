import type { ComponentChildren } from "preact";
import { useState } from "preact/hooks";
import {
  Hammer,
  Ship,
  Snowflake,
  Clock,
  House,
  Castle,
  Megaphone,
  MoveUpRight,
  Sword,
  Scroll,
  Key,
  Heart,
  Orbit,
  Anchor,
  Snail,
  Landmark,
  Cog,
  Lock,
  Link,
  Bird,
  Coins,
  Sparkles,
  DoorOpen,
  CloudDrizzle,
  CircleDot,
  Magnet,
  Wine,
  Trees,
  Moon,
  Flame,
  Mountain,
  CloudRain,
  Wind,
  Waves,
  Footprints,
  DoorClosed,
  Bell,
  CloudLightning,
  GitBranch,
  Droplet,
  AudioLines,
  Volume2,
  Save,
  Square,
  Trash2,
  Play,
  Check,
  Plus,
  SlidersHorizontal,
} from "lucide-preact";
import { beds, cues } from "./synthesis";
import { available, layerName, limit } from "./atmosphere";
import { id, type Entry, type Asset } from "./core";
import type { Mixer } from "./audio";
import { Paged } from "./Paged";
import "./pad.css";

const icons = {
  forge: Hammer,
  ship: Ship,
  blizzard: Snowflake,
  clock: Clock,
  roof: House,
  ruins: Castle,
  horn: Megaphone,
  arrow: MoveUpRight,
  blade: Sword,
  anvil: Hammer,
  scroll: Scroll,
  rocks: Mountain,
  lockpick: Key,
  heartbeat: Heart,
  portal: Orbit,
  raven: Bird,
  forest: Trees,
  night: Moon,
  fire: Flame,
  cave: Mountain,
  rain: CloudRain,
  wind: Wind,
  river: Waves,
  steps: Footprints,
  knock: DoorClosed,
  bell: Bell,
  thunder: CloudLightning,
  twig: GitBranch,
  walk: Footprints,
  drop: Droplet,
  surf: Anchor,
  marsh: Snail,
  shrine: Landmark,
  mill: Cog,
  latch: Lock,
  chains: Link,
  owl: Bird,
  coins: Coins,
  spell: Sparkles,
  door: DoorOpen,
  splash: CloudDrizzle,
  gong: CircleDot,
  horse: Magnet,
  glass: Wine,
};
type Props = {
  mix: Mixer;
  save: () => void;
  scene?: Entry;
  open: () => void;
  quick?: boolean;
  upload?: (kind: string, title: string) => ComponentChildren;
  meta?: (f: Asset) => ComponentChildren;
};
export function Pad({ mix, scene, save, open, quick, upload, meta }: Props) {
  const c = mix.c,
    env = mix.env;
  const session = c.entries.find(
    (e) => e.id === c.session && e.kind === "session",
  );
  const [tab, change] = useState(quick && session?.panels?.length ? 3 : 0),
    [search, find] = useState("");
  const current = env.snapshot();
  const sets = available(c);
  const active = [...sets]
    .reverse()
    .find(
      (a) =>
        !mix.slots[1] &&
        a.layers.length === current.length &&
        a.layers.every((l) => env.voices.get(l.key)?.level === l.level),
    );
  function level(i: number, label: string) {
    return (
      <label class="pad-level">
        <Volume2 />
        {label}
        <input
          type="range"
          min={0}
          max={100}
          value={Math.round(c.vol[i] * 100)}
          onInput={(e) => {
            c.vol[i] = +e.currentTarget.value / 100;
            mix.volume();
            mix.redraw();
          }}
          onChange={save}
          onPointerCancel={save}
        />
        <small>{Math.round(c.vol[i] * 100)}%</small>
      </label>
    );
  }
  function attach(key: string) {
    if (scene) {
      if (
        scene.preset &&
        !confirm("Заменить общий пресет этой сцены отдельной атмосферой?")
      )
        return;
      scene.atmosphere = key;
      scene.preset = "";
      save();
    }
  }
  function store(bind = false) {
    const name = prompt("Название атмосферы")?.trim();
    if (!name) return;
    const a = { id: id(), name, layers: env.snapshot() };
    (c.atmospheres ??= []).push(a);
    if (bind) attach(a.id);
    else save();
  }
  function toggle(key: string) {
    if (mix.slots[1]) mix.stop(1);
    env.toggle(key);
  }
  const files = c.files
    .filter((f) => f.role === "bed" || f.role === "cue")
    .filter((f) =>
      (f.name + " " + f.tags + " " + f.group)
        .toLowerCase()
        .includes(search.toLowerCase()),
    );
  const list = (
    <>
      <div class="wrap">
        {upload?.("bed", "Добавить фон")}
        {upload?.("cue", "Добавить эффект")}
      </div>
      {files.length > 0 || search ? (
        <input
          placeholder="Найти свой звук"
          value={search}
          onInput={(e) => find(e.currentTarget.value)}
        />
      ) : (
        <p>
          Загрузите зацикленный фон или короткий эффект. Музыкальные треки
          добавляются отдельно в «Музыке».
        </p>
      )}
      <Paged
        key={search}
        rows={files}
        draw={(f) => (
          <div class="own-pad" key={f.id}>
            <button
              aria-pressed={
                f.role === "bed"
                  ? env.voices.has(f.id)
                  : mix.slots[2]?.key === f.id
              }
              onClick={() =>
                f.role === "bed" ? toggle(f.id) : mix.play(2, f.id)
              }
            >
              <Play />
              {f.name}
              <small>{f.role === "bed" ? "Фон" : "Эффект"}</small>
            </button>
            {!quick && meta?.(f)}
          </div>
        )}
      />
    </>
  );
  return (
    <div class={"pad " + (quick ? "compact" : "")}>
      {!quick && (
        <div class="row">
          <h2>Саундпад</h2>
          <span class="space" />
          <button onClick={open}>
            <AudioLines />К музыке
          </button>
        </div>
      )}
      <div class="pad-tabs">
        {["Атмосфера", "Эффекты", "Свои звуки", "Панели"].map((t, i) => (
          <button aria-pressed={tab === i} onClick={() => change(i)}>
            {t}
          </button>
        ))}
      </div>
      {tab === 0 && (
        <>
          <div class="pad-picks">
            {sets.map((a) => (
              <button
                class={active?.id === a.id ? "lit" : ""}
                onClick={() => mix.applyAtmosphere(a.id)}
              >
                {active?.id === a.id && <Check />}
                {a.name}
              </button>
            ))}
          </div>
          <div class="pad-grid">
            {(Object.keys(beds) as (keyof typeof beds)[]).map((k) => {
              const Icon = icons[k],
                key = "@" + k,
                v = env.voices.get(key);
              return (
                <button
                  aria-label={beds[k]}
                  class={"tile " + k}
                  aria-pressed={!!v}
                  onClick={() => toggle(key)}
                >
                  <Icon />
                  <b>{beds[k]}</b>
                  <span class="dot" />
                  {v && (
                    <small>
                      {v.src ? Math.round(v.level * 100) + "%" : "…"}
                    </small>
                  )}
                </button>
              );
            })}
          </div>
          <article class="console">
            <div class="row">
              <h3>
                <SlidersHorizontal />
                Слои · {current.length} / {limit}
              </h3>
              <span class="space" />
              <button
                aria-label="Остановить фон"
                onClick={() => mix.applyAtmosphere("quiet")}
              >
                <Square />
                Стоп
              </button>
            </div>
            {current.map((l) => (
              <div class="layer" key={l.key}>
                <b>{layerName(c, l.key)}</b>
                <input
                  type="range"
                  aria-label={"Слой " + layerName(c, l.key)}
                  min={0}
                  max={100}
                  value={Math.round(l.level * 100)}
                  onInput={(e) => env.set(l.key, +e.currentTarget.value / 100)}
                />
                <small>{Math.round(l.level * 100)}%</small>
                <button
                  aria-label={"Убрать " + layerName(c, l.key)}
                  onClick={() => toggle(l.key)}
                >
                  ×
                </button>
              </div>
            ))}
            {!current.length && (
              <small>
                {mix.slots[1]
                  ? "Звучит фон старого пресета. Выбор слоя заменит его."
                  : "Выберите готовую атмосферу или включите несколько звуков."}
              </small>
            )}
            {level(1, "Весь фон")}
            <div class="wrap">
              {current.length > 0 && (
                <button onClick={() => store()}>
                  <Save />
                  Сохранить микс
                </button>
              )}
              {scene && (current.length > 0 || active) && (
                <button
                  class="primary"
                  disabled={!!active && scene.atmosphere === active.id}
                  onClick={() => (active ? attach(active.id) : store(true))}
                >
                  {scene.atmosphere === active?.id && !!active ? (
                    <Check />
                  ) : (
                    <Plus />
                  )}
                  К сцене «{scene.name}»
                </button>
              )}
            </div>
            {scene?.atmosphere && (
              <small>
                Привязано · {sets.find((a) => a.id === scene.atmosphere)?.name}
              </small>
            )}
          </article>
          {!quick && (
            <>
              <label class="row">
                <input
                  type="checkbox"
                  checked={!!c.autoAtmosphere}
                  onChange={() => {
                    c.autoAtmosphere = !c.autoAtmosphere;
                    save();
                  }}
                />
                Менять фон при переходе к сцене в режиме проведения
              </label>
              {c.atmospheres?.map((a) => (
                <div class="wrap saved-pad">
                  <button onClick={() => mix.applyAtmosphere(a.id)}>
                    <Play />
                    {a.name}
                  </button>
                  <button
                    disabled={!current.length}
                    onClick={() => {
                      if (confirm("Обновить микс во всех связанных сценах?")) {
                        a.layers = env.snapshot();
                        save();
                      }
                    }}
                  >
                    Обновить
                  </button>
                  <button
                    aria-label={"Удалить микс " + a.name}
                    onClick={() => {
                      if (confirm("Удалить атмосферу и отвязать её от сцен?")) {
                        c.atmospheres = c.atmospheres?.filter((r) => r !== a);
                        for (const r of c.entries)
                          if (r.atmosphere === a.id) r.atmosphere = "";
                        save();
                      }
                    }}
                  >
                    <Trash2 />
                  </button>
                </div>
              ))}
            </>
          )}
        </>
      )}
      {tab === 3 &&
        (session ? (
          <SessionPads
            key={session.id}
            session={session}
            mix={mix}
            save={save}
          />
        ) : (
          <p>Сначала создайте сессию в сценарии.</p>
        ))}
      {tab === 1 && (
        <>
          <div class="pad-grid cues">
            {(Object.keys(cues) as (keyof typeof cues)[]).map((k) => {
              const Icon = icons[k];
              return (
                <button
                  class="tile"
                  aria-pressed={env.cue?.key === "@" + k}
                  onClick={() => {
                    mix.stop(2);
                    env.effect(k);
                  }}
                >
                  <Icon />
                  {cues[k]}
                </button>
              );
            })}
          </div>
        </>
      )}
      {(tab === 1 || tab === 3) && (
        <>
          {level(2, "Эффекты")}
          <button
            onClick={() => {
              env.stopCue();
              mix.stop(2);
            }}
          >
            <Square />
            Остановить эффект
          </button>
        </>
      )}
      {tab === 2 && list}
    </div>
  );
}

function SessionPads({
  session,
  mix,
  save,
}: {
  session: Entry;
  mix: Mixer;
  save: () => void;
}) {
  const [editing, edit] = useState(false);
  const panels = session.panels ?? [],
    panel = panels.find((p) => p.id === session.activePanel) ?? panels[0];
  const sounds = new Map([
    ...Object.entries(cues).map(([k, v]) => ["@" + k, v] as const),
    ...mix.c.files
      .filter((f) => f.role === "cue")
      .map((f) => [f.id, f.name] as const),
  ]);
  function nameOf(title: string, initial = "") {
    return prompt(title, initial)?.trim().slice(0, 64);
  }
  function select(key?: string) {
    session.activePanel = key;
    save();
  }
  function create() {
    const name = nameOf("Название панели");
    if (!name) return;
    const key = id();
    session.panels = [...panels, { id: key, name, buttons: [] }];
    edit(true);
    select(key);
  }
  function move(i: number, to: number) {
    const list = panel.buttons;
    list.splice(to, 0, ...list.splice(i, 1));
    save();
  }
  return (
    <>
      <div class="wrap">
        <h3>{session.name}</h3>
        <span class="space" />
        <button disabled={panels.length >= 16} onClick={create}>
          <Plus />
          Новая панель
        </button>
      </div>
      {panel ? (
        <>
          <div class="pad-picks">
            {panels.map((p) => (
              <button
                class={p === panel ? "lit" : ""}
                aria-pressed={p === panel}
                onClick={() => {
                  edit(false);
                  select(p.id);
                }}
              >
                {p.name}
              </button>
            ))}
            <span class="space" />
            <button onClick={() => edit(!editing)}>
              {editing ? <Check /> : <SlidersHorizontal />}
              {editing ? "Готово" : "Настроить"}
            </button>
          </div>
          {editing && (
            <>
              <div class="wrap">
                <button
                  onClick={() => {
                    const name = nameOf("Название панели", panel.name);
                    if (name) {
                      panel.name = name;
                      save();
                    }
                  }}
                >
                  Переименовать
                </button>
                <button
                  onClick={() => {
                    if (confirm("Удалить панель «" + panel.name + "»?")) {
                      session.panels = panels.filter((p) => p !== panel);
                      edit(false);
                      select(session.panels[0]?.id);
                    }
                  }}
                >
                  <Trash2 />
                  Удалить панель
                </button>
              </div>
              <select
                aria-label="Добавить на панель"
                disabled={panel.buttons.length >= 12}
                value=""
                onChange={(e) => {
                  const key = e.currentTarget.value;
                  e.currentTarget.value = "";
                  if (key) {
                    panel.buttons.push({
                      key,
                      label: sounds.get(key)!.trim().slice(0, 64) || "Эффект",
                    });
                    save();
                  }
                }}
              >
                <option value="">
                  Добавить эффект · {panel.buttons.length} / 12
                </option>
                {Array.from(sounds, ([key, label]) => (
                  <option value={key}>{label}</option>
                ))}
              </select>
            </>
          )}
          {!editing && !panel.buttons.length && (
            <p>Откройте «Настроить», чтобы добавить звуки.</p>
          )}
          <div class="pad-grid session-grid">
            {panel.buttons.map(({ key, label }, i) => {
              const built = key.startsWith("@"),
                tone = key.slice(1) as keyof typeof cues,
                Icon = built ? icons[tone] : AudioLines;
              return (
                <div>
                  <button
                    class="tile"
                    aria-label={"Играть · " + label}
                    aria-pressed={
                      built
                        ? mix.env.cue?.key === key
                        : mix.slots[2]?.key === key
                    }
                    onClick={() => {
                      if (built) {
                        mix.stop(2);
                        mix.env.effect(tone);
                      } else mix.play(2, key);
                    }}
                  >
                    <Icon />
                    <b>{label}</b>
                    {label !== sounds.get(key) && (
                      <small>{sounds.get(key)}</small>
                    )}
                  </button>
                  {editing && (
                    <>
                      <button
                        class="caption"
                        onClick={() => {
                          const name = nameOf("Подпись кнопки", label);
                          if (name) {
                            panel.buttons[i].label = name;
                            save();
                          }
                        }}
                      >
                        Подпись
                      </button>
                      <div class="row">
                        <button
                          aria-label={"Раньше · " + label}
                          disabled={!i}
                          onClick={() => move(i, i - 1)}
                        >
                          ←
                        </button>
                        <button
                          aria-label={"Позже · " + label}
                          disabled={i === panel.buttons.length - 1}
                          onClick={() => move(i, i + 1)}
                        >
                          →
                        </button>
                        <button
                          aria-label={"Убрать · " + label}
                          onClick={() => {
                            panel.buttons.splice(i, 1);
                            save();
                          }}
                        >
                          <Trash2 />
                        </button>
                      </div>
                    </>
                  )}
                </div>
              );
            })}
          </div>
        </>
      ) : (
        <p>
          Создайте панель для эпизода. Добавьте встроенные эффекты или записи из
          «Своих звуков». В игре откройте последнюю выбранную панель через Alt +
          S.
        </p>
      )}
    </>
  );
}
