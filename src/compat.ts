// marked обращается к последнему токену через Array.at (Chromium 92+).
if (!("at" in Array.prototype)) {
  Object.defineProperty(Array.prototype, "at", {
    configurable: true,
    writable: true,
    value(this: unknown[], index: number) {
      const n = Math.trunc(Number(index)) || 0;
      const i = n < 0 ? this.length + n : n;
      return i < 0 || i >= this.length ? undefined : this[i];
    },
  });
}
export {};
