// Chromium touch dragging on range controls may ignore a tap outside the thumb.
export function touchRange(e: PointerEvent) {
  const target = e.target;
  if (
    e.pointerType !== "touch" ||
    !e.isPrimary ||
    !(target instanceof HTMLInputElement) ||
    target.type !== "range" ||
    target.disabled
  )
    return;
  const el = target;
  const id = e.pointerId;
  e.preventDefault();
  el.setPointerCapture(id);
  const r = el.getBoundingClientRect();
  const min = Number(el.min),
    max = Number(el.max);
  function move(event: PointerEvent) {
    if (event.pointerId !== id) return;
    const fraction = (event.clientX - r.left - 9) / Math.max(1, r.width - 18);
    el.value = String(min + (max - min) * Math.max(0, Math.min(1, fraction)));
    el.dispatchEvent(new Event("input", { bubbles: true }));
  }
  function done(event: PointerEvent) {
    if (event.pointerId !== id) return;
    el.removeEventListener("pointermove", move);
    el.removeEventListener("lostpointercapture", done);
    el.dispatchEvent(new Event("change", { bubbles: true }));
  }
  el.addEventListener("pointermove", move);
  el.addEventListener("lostpointercapture", done);
  move(e);
}
