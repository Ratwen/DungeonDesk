import { useEffect, useRef, useState } from "preact/hooks";
import { smallMemory, cachePut } from "./memory";
import { blob, db, cachePreview } from "./db";
import type { Campaign } from "./core";

// Parse dimensions before decoding. A tiny compressed file may expand to hundreds of MiB.
export function dimensions(b: Uint8Array): [number, number] {
  const d = new DataView(b.buffer, b.byteOffset, b.byteLength);
  if (b.length >= 24 && b[0] === 137) return [d.getUint32(16), d.getUint32(20)];
  if (b[0] === 255 && b[1] === 216) {
    let i = 2;
    while (i + 9 < b.length && b[i] === 255) {
      while (b[i] === 255) i++;
      const tag = b[i++];
      if (tag === 218 || tag === 217) break;
      if (tag >= 192 && tag <= 207 && ![196, 200, 204].includes(tag))
        return [d.getUint16(i + 5), d.getUint16(i + 3)];
      const len = d.getUint16(i);
      if (len < 2) break;
      i += len;
    }
  }
  if (b.length >= 30 && b[0] === 82) {
    const tag = String.fromCharCode(...b.slice(12, 16));
    if (tag === "VP8X")
      return [
        1 + (d.getUint32(24, true) & 0xffffff),
        1 + (d.getUint32(26, true) >>> 8),
      ];
    if (tag === "VP8L")
      return [
        1 + (d.getUint32(21, true) & 16383),
        1 + ((d.getUint32(21, true) >>> 14) & 16383),
      ];
    if (tag === "VP8 ")
      return [d.getUint16(26, true) & 16383, d.getUint16(28, true) & 16383];
  }
  throw Error(
    "Размер изображения не определён. Пересохраните его в PNG или JPEG.",
  );
}
export async function measure(data: Blob) {
  const bytes = new Uint8Array(await data.slice(0, 262144).arrayBuffer());
  const [w, h] = dimensions(bytes);
  const maxPixels =
    bytes[0] === 255 && typeof createImageBitmap === "function"
      ? 64000000
      : 32000000;
  if (!w || !h || w * h > maxPixels || Math.max(w, h) > 16384)
    throw Error(
      "Для просмотра уменьшите изображение до " +
        maxPixels / 1000000 +
        " Мп и 16 384 пикселей по стороне.",
    );
  return [w, h];
}
let queue = Promise.resolve();
const thumbnails = new Map<string, Blob>();
export function clearThumbnails() {
  thumbnails.clear();
}
export function preview(
  c: Campaign,
  k: string,
  limit: number,
  alive: () => boolean,
  target?: HTMLCanvasElement,
) {
  const token = c.id + "/" + k;
  const task = queue.then(async () => {
    if (!alive()) return;
    if (limit === 120 && thumbnails.has(token)) return thumbnails.get(token);
    const reusable = target || limit === 120;
    const cached = reusable
      ? await db.previews.get([c.id, k, limit]).catch(() => undefined)
      : undefined;
    if (!alive()) return;
    const data = cached?.data ?? (await blob(c, k));
    const [w, h] = await measure(data);
    const scale = Math.min(1, limit / Math.max(w, h));
    if (scale === 1 && !target) return data;
    if (!alive()) return;
    const canvas = target ?? document.createElement("canvas");
    try {
      canvas.width = Math.max(1, Math.round(w * scale));
      canvas.height = Math.max(1, Math.round(h * scale));
      const ctx = canvas.getContext("2d")!;
      if (typeof createImageBitmap === "function") {
        const bit = await createImageBitmap(data, {
          resizeWidth: canvas.width,
          resizeHeight: canvas.height,
          resizeQuality: "medium",
        });
        try {
          ctx.drawImage(bit, 0, 0, canvas.width, canvas.height);
        } finally {
          bit.close();
        }
      } else {
        if (w * h > 12000000)
          throw Error("Сначала уменьшите изображение до 12 Мп.");
        const src = URL.createObjectURL(data);
        try {
          const img = new Image();
          img.src = src;
          await img.decode();
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        } finally {
          URL.revokeObjectURL(src);
        }
      }
      if (!alive() || (target && (cached || scale === 1))) return;
      const result = await new Promise<Blob>((resolve, reject) =>
        canvas.toBlob(
          (b) =>
            b ? resolve(b) : reject(Error("Не удалось создать миниатюру")),
          "image/webp",
          0.88,
        ),
      ).catch((e) => {
        if (!target) throw e;
        return undefined;
      });
      if (!result) return;
      if (reusable && alive() && !cached)
        await cachePreview(c.id, k, limit, result).catch(() => {});
      if (limit === 120 && alive())
        cachePut(thumbnails, token, result, smallMemory ? 16 : 64);
      return target ? undefined : result;
    } finally {
      if (!target) canvas.width = canvas.height = 1;
    }
  });
  queue = task.then(
    () => {},
    () => {},
  );
  return task;
}
export function Illustration({
  c,
  k,
  thumb = false,
}: {
  c: Campaign;
  k: string;
  thumb?: boolean;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const [url, set] = useState(""),
    [error, fail] = useState("");
  const f = c.files.find((f) => f.id === k && f.mime.startsWith("image"));
  useEffect(() => {
    let alive = true,
      src = "";
    set("");
    fail("");
    if (!f) return;
    function load() {
      preview(c, k, thumb ? 120 : smallMemory ? 960 : 1500, () => alive)
        .then((b) => {
          if (alive && b) set((src = URL.createObjectURL(b)));
        })
        .catch((e) => {
          if (alive) fail(String(e));
        });
    }
    let observer: IntersectionObserver | undefined;
    if (thumb && typeof IntersectionObserver !== "undefined") {
      observer = new IntersectionObserver(
        (rows) => {
          if (rows.some((r) => r.isIntersecting)) {
            observer?.disconnect();
            load();
          }
        },
        { rootMargin: "120px" },
      );
      observer.observe(ref.current!);
    } else load();
    return () => {
      alive = false;
      observer?.disconnect();
      if (src) URL.revokeObjectURL(src);
    };
  }, [c.id, k, thumb, smallMemory]);
  if (!f) return null;
  return (
    <span ref={ref} class={thumb ? "thumb" : "illustration"}>
      {url ? (
        <img class="photo" alt={thumb ? "" : f.name} src={url} loading="lazy" />
      ) : error ? (
        thumb ? (
          "—"
        ) : (
          error
        )
      ) : null}
    </span>
  );
}

// Serialize crops with preview decoding. Skip stale requests after a pan or navigation.
export function region(
  c: Campaign,
  id: string,
  box: number[],
  alive: () => boolean,
) {
  const task = queue.then(async () => {
    if (!alive()) return;
    const file = await blob(c, id),
      [w, h] = await measure(file);
    const [l, t, r, b] = box;
    const x = Math.floor(l * w),
      y = Math.floor(t * h);
    const width = Math.ceil(r * w) - x,
      height = Math.ceil(b * h) - y;
    if (!alive() || width < 1 || height < 1) return;
    const scale = Math.min(
      1,
      (smallMemory ? 1280 : 1920) / Math.max(width, height),
    );
    const bit = await createImageBitmap(file, x, y, width, height, {
      resizeWidth: Math.max(1, Math.round(width * scale)),
      resizeHeight: Math.max(1, Math.round(height * scale)),
      resizeQuality: "high",
    });
    try {
      if (!alive()) return;
      const tile = document.createElement("canvas");
      tile.width = bit.width;
      tile.height = bit.height;
      try {
        tile.getContext("2d")!.drawImage(bit, 0, 0);
        const data = await new Promise<Blob | null>((resolve) =>
          tile.toBlob(resolve, "image/webp", 0.96),
        );
        if (data && alive())
          return {
            url: URL.createObjectURL(data),
            left: x / w,
            top: y / h,
            width: width / w,
            height: height / h,
          };
      } finally {
        tile.width = tile.height = 1;
      }
    } finally {
      bit.close();
    }
  });
  queue = task.then(
    () => {},
    () => {},
  );
  return task;
}
