import { android } from "./android";
const ram =
  typeof navigator !== "undefined"
    ? Reflect.get(navigator, "deviceMemory")
    : undefined;
const pref = globalThis.localStorage?.getItem("smallMemory");
export let smallMemory =
  pref === null || pref === undefined
    ? android || Number(ram) <= 2
    : pref === "yes";
export function setMemory(low: boolean) {
  localStorage.setItem("smallMemory", low ? "yes" : "no");
  smallMemory = low;
}
export function cachePut<K, V>(
  cache: Map<K, V>,
  key: K,
  value: V,
  max: number,
) {
  cache.delete(key);
  while (cache.size >= max) cache.delete(cache.keys().next().value!);
  cache.set(key, value);
}
