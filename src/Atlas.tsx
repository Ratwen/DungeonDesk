import { assigned, catalog } from "./markers";
import { Chips } from "./MarkerPanel";
import { useState, useEffect, useRef } from "preact/hooks";
import { blob, saveFile, safeName } from "./db";
import type { Asset, Campaign } from "./core";
import { smallMemory } from "./memory";
import { preview, region } from "./images";
import { Markdown } from "./markdown";
export default function Atlas({
  c,
  f,
  save,
  visit,
}: {
  c: Campaign;
  f: Asset;
  save: () => void;
  visit: (id: string) => void;
}) {
  const [marker, chooseMarker] = useState("");
  const markers = catalog(c),
    index = new Map(c.entries.map((e) => [e.id, e]));
  const pass = (key: string) => {
    if (!marker) return true;
    const entry = index.get(key),
      m = markers.find((m) => m.id === marker);
    return !!entry && !!m && assigned(entry, m);
  };
  const [text, set] = useState(""),
    [adding, mark] = useState(false),
    [selected, select] = useState(-1);
  const [detail, details] = useState(false),
    [ready, loaded] = useState(false);
  const [mini, showMini] = useState(false),
    [category, filter] = useState(""),
    [hidePins, hide] = useState(false);
  const [thumb, setThumb] = useState(""),
    [box, bounds] = useState([0, 0, 1, 1]),
    [resize, refresh] = useState(0);
  const [crop, setCrop] = useState<Awaited<ReturnType<typeof region>>>();
  const [problem, fail] = useState("");
  const canvas = useRef<HTMLCanvasElement>(null),
    origin = useRef([0, 0]),
    pointers = useRef(new Map<number, number[]>());
  const v = f.view ?? (f.view = { x: 0, y: 0, zoom: 1, pins: [] }),
    pin = v.pins[selected];
  useEffect(() => {
    let mounted = true;
    loaded(false);
    const target = canvas.current;
    const source = f.mime.startsWith("image")
      ? preview(
          c,
          f.id,
          detail ? (smallMemory ? 2400 : 3600) : smallMemory ? 1536 : 2400,
          () => mounted,
          target!,
        )
      : f.mime.startsWith("text")
        ? blob(c, f.id)
        : Promise.resolve(undefined);
    source
      .then(async (data) => {
        if (!mounted) return;
        loaded(true);
        if (!data) return;
        if (f.mime.startsWith("text")) {
          if (data.size <= 500000) set(await data.text());
          return;
        }
      })
      .catch((e) => {
        if (mounted) fail(String(e));
      });
    return () => {
      mounted = false;
      if (target) target.width = target.height = 1;
    };
  }, [detail]);
  useEffect(() => {
    if (!ready || !canvas.current) return;
    const el = canvas.current;
    const update = () => refresh((n) => n + 1);
    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", update);
      return () => window.removeEventListener("resize", update);
    }
    const watcher = new ResizeObserver(update);
    watcher.observe(el.parentElement!.parentElement!);
    return () => watcher.disconnect();
  }, [ready]);
  useEffect(() => {
    if (!ready || !canvas.current || !mini) return;
    const el = canvas.current,
      t = document.createElement("canvas");
    const scale = 200 / Math.max(el.width, el.height);
    t.width = Math.max(1, Math.round(el.width * scale));
    t.height = Math.max(1, Math.round(el.height * scale));
    t.getContext("2d")!.drawImage(el, 0, 0, t.width, t.height);
    setThumb(t.toDataURL());
  }, [ready, mini, detail]);
  useEffect(() => {
    setCrop(undefined);
    if (!ready || !canvas.current) return;
    const el = canvas.current,
      rect = el.getBoundingClientRect(),
      outer = el.parentElement!.parentElement!.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const area = [
      (outer.left - rect.left) / rect.width,
      (outer.top - rect.top) / rect.height,
      (outer.right - rect.left) / rect.width,
      (outer.bottom - rect.top) / rect.height,
    ].map((n) => Math.max(0, Math.min(1, n)));
    bounds(area);
    if (!detail || v.zoom < 2 || typeof createImageBitmap === "undefined")
      return;
    let alive = true,
      url = "";
    const timer = setTimeout(() => {
      void region(c, f.id, area, () => alive)
        .then((tile) => {
          if (!tile) return;
          url = tile.url;
          if (alive) setCrop(tile);
          else URL.revokeObjectURL(url);
        })
        .catch(() => {
          /* Keep the overview if the decoder cannot crop. */
        });
    }, 240);
    return () => {
      alive = false;
      clearTimeout(timer);
      if (url) URL.revokeObjectURL(url);
    };
  }, [ready, detail, v.zoom, v.x, v.y, resize]);
  function center(x: number, y: number) {
    const r = canvas.current!.getBoundingClientRect();
    v.x = (0.5 - x) * r.width;
    v.y = (0.5 - y) * r.height;
    save();
  }
  function zoom(n: number) {
    v.zoom = Math.max(0.25, Math.min(8, n));
  }
  function release(id: number) {
    if (pointers.current.delete(id) && !pointers.current.size) save();
  }
  const dist = () => {
    const [a, b] = Array.from(pointers.current.values());
    return Math.hypot(a[0] - b[0], a[1] - b[1]);
  };
  return (
    <>
      {problem ? (
        <p role="alert">{problem}</p>
      ) : f.mime.startsWith("image") ? (
        <>
          <div class="wrap">
            {["−", "+", "Сброс", "Метка"].map((t, i) => (
              <button
                class={i === 3 && adding ? "chosen" : ""}
                onClick={() => {
                  if (i === 3) mark(!adding);
                  else if (i === 2) {
                    v.x = v.y = 0;
                    zoom(1);
                  } else zoom(v.zoom * (i ? 1.25 : 0.8));
                  save();
                }}
              >
                {t}
              </button>
            ))}
            <button
              disabled={!ready}
              aria-pressed={detail}
              onClick={() => details(!detail)}
            >
              {detail ? "Обзор" : "Детали"}
            </button>
            <button
              disabled={!ready}
              aria-pressed={mini}
              onClick={() => showMini(!mini)}
            >
              Мини-карта
            </button>
            <small role="status">
              {ready
                ? canvas.current?.width +
                  " × " +
                  canvas.current?.height +
                  " · " +
                  Math.round(v.zoom * 100) +
                  "%"
                : "Загрузка карты…"}
            </small>
          </div>
          <div
            class="atlas"
            onPointerDown={(e) => {
              if (!ready) return;
              if (adding) {
                const r = canvas.current!.getBoundingClientRect(),
                  x = (e.clientX - r.left) / r.width,
                  y = (e.clientY - r.top) / r.height;
                if (x < 0 || y < 0 || x > 1 || y > 1) return;
                v.pins.push({
                  x,
                  y,
                  name: "Метка",
                  note: "",
                  category: "",
                  link: "",
                  hidden: false,
                });
                mark(false);
                select(v.pins.length - 1);
                save();
                return;
              }
              if (pointers.current.size >= 2) return;
              if (!pointers.current.size) {
                const box = canvas.current!.getBoundingClientRect();
                origin.current = [
                  box.left + box.width / 2 - v.x,
                  box.top + box.height / 2 - v.y,
                ];
              }
              e.currentTarget.setPointerCapture(e.pointerId);
              pointers.current.set(e.pointerId, [e.clientX, e.clientY]);
            }}
            onPointerMove={(e) => {
              const p = pointers.current,
                a = p.get(e.pointerId);
              if (!a) return;
              const d = p.size === 2 ? dist() : 0;
              const dx = e.clientX - a[0],
                dy = e.clientY - a[1];
              p.set(e.pointerId, [e.clientX, e.clientY]);
              if (d) {
                const [first, second] = Array.from(p.values());
                const scale = v.zoom;
                zoom((scale * dist()) / d);
                // Keep the map coordinate under the old midpoint under the new midpoint.
                const delta = 1 - v.zoom / scale;
                v.x +=
                  dx / 2 +
                  ((first[0] + second[0] - dx) / 2 - origin.current[0] - v.x) *
                    delta;
                v.y +=
                  dy / 2 +
                  ((first[1] + second[1] - dy) / 2 - origin.current[1] - v.y) *
                    delta;
              } else {
                v.x += dx;
                v.y += dy;
              }
              const el = canvas.current!.parentElement!;
              el.style.setProperty("--pin-scale", String(1 / v.zoom));
              el.style.transform =
                "translate(" + v.x + "px," + v.y + "px) scale(" + v.zoom + ")";
            }}
            onPointerUp={(e) => release(e.pointerId)}
            onPointerCancel={(e) => release(e.pointerId)}
            onLostPointerCapture={(e) => release(e.pointerId)}
          >
            <div
              style={{
                position: "relative",
                "--pin-scale": String(1 / v.zoom),
                width: "100%",
                transform:
                  "translate(" +
                  v.x +
                  "px," +
                  v.y +
                  "px) scale(" +
                  v.zoom +
                  ")",
              }}
            >
              <canvas aria-label={f.name} ref={canvas} />
              {crop && (
                <img
                  class="map-region"
                  alt=""
                  src={crop.url}
                  style={{
                    left: crop.left * 100 + "%",
                    top: crop.top * 100 + "%",
                    width: crop.width * 100 + "%",
                    height: crop.height * 100 + "%",
                  }}
                />
              )}
              {v.pins.map(
                (p, i) =>
                  !hidePins &&
                  !p.hidden &&
                  pass(p.link) &&
                  (!category || p.category === category) && (
                    <button
                      style={{
                        position: "absolute",
                        top: p.y * 100 + "%",
                        left: p.x * 100 + "%",
                        transform:
                          "translate(-50%,-50%) scale(var(--pin-scale))",
                      }}
                      class="primary"
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={() => select(i)}
                    >
                      {i + 1}
                    </button>
                  ),
              )}
            </div>
            {mini && ready && thumb && (
              <button
                class="map-mini"
                aria-label="Перейти по мини-карте"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  const r = e.currentTarget.getBoundingClientRect();
                  if (!e.detail) center(0.5, 0.5);
                  else
                    center(
                      (e.clientX - r.left) / r.width,
                      (e.clientY - r.top) / r.height,
                    );
                }}
              >
                <img src={thumb} alt="" />
                <span
                  style={{
                    left: box[0] * 100 + "%",
                    top: box[1] * 100 + "%",
                    width: (box[2] - box[0]) * 100 + "%",
                    height: (box[3] - box[1]) * 100 + "%",
                  }}
                />
              </button>
            )}
          </div>
          {!!v.pins.length && (
            <div class="wrap">
              <button aria-pressed={hidePins} onClick={() => hide(!hidePins)}>
                {hidePins ? "Показать метки" : "Скрыть метки"}
              </button>
              <select
                aria-label="Маркер карточки"
                value={marker}
                onChange={(ev) => {
                  chooseMarker(ev.currentTarget.value);
                  select(-1);
                }}
              >
                <option value="">Все маркеры</option>
                {markers.map((m) => (
                  <option value={m.id}>
                    {m.icon} {m.name} · {m.group}
                  </option>
                ))}
              </select>
              <select
                aria-label="Категория меток"
                value={category}
                onChange={(e) => filter(e.currentTarget.value)}
              >
                <option value="">Все категории меток</option>
                {[
                  ...new Set(v.pins.map((p) => p.category).filter(Boolean)),
                ].map((name) => (
                  <option value={name}>{name}</option>
                ))}
              </select>
            </div>
          )}
          <div class="wrap">
            {v.pins.map(
              (p, i) =>
                pass(p.link) &&
                (!category || category === p.category) && (
                  <button
                    onClick={() => {
                      select(i);
                      if (ready) center(p.x, p.y);
                    }}
                  >
                    {i + 1}. {p.name}
                    {p.hidden ? " · скрыта" : ""}
                    {p.category ? " · " + p.category : ""}
                  </button>
                ),
            )}
          </div>
          {pin && (
            <article>
              {(["name", "category", "note"] as const).map((k, i) => (
                <label>
                  {["Название метки", "Категория", "Заметка мастера"][i]}
                  <input
                    value={pin[k]}
                    onInput={(e) => {
                      if (k === "category") filter("");
                      pin[k] = e.currentTarget.value;
                      save();
                    }}
                  />
                </label>
              ))}
              <select
                value={pin.link}
                onChange={(e) => {
                  pin.link = e.currentTarget.value;
                  save();
                }}
              >
                <option value="">Без связи</option>
                {c.entries
                  .filter((r) => r.kind === "card")
                  .map((r) => (
                    <option value={r.id}>{r.name}</option>
                  ))}
              </select>
              {index.has(pin.link) && (
                <Chips rows={markers} e={index.get(pin.link)!} visit={visit} />
              )}
              {pin.link && (
                <button onClick={() => visit(pin.link)}>К карточке</button>
              )}
              <button
                onClick={() => {
                  pin.hidden = !pin.hidden;
                  save();
                }}
              >
                {pin.hidden ? "Показать" : "Скрыть"}
              </button>
              <button
                onClick={() => {
                  filter("");
                  v.pins.splice(selected, 1);
                  select(-1);
                  save();
                }}
              >
                Удалить метку
              </button>
            </article>
          )}
        </>
      ) : f.mime === "text/markdown" ? (
        <Markdown text={text} />
      ) : f.mime === "application/pdf" ? (
        <article>
          <h3>PDF · {(f.size / 1048576).toFixed(2)} МиБ</h3>
          <p>
            Откройте скачанный документ в системной программе просмотра PDF.
          </p>
        </article>
      ) : (
        <pre>{text}</pre>
      )}
      <button onClick={async () => saveFile(await blob(c, f.id), safeName(f))}>
        Скачать для открытия в системе
      </button>
    </>
  );
}
