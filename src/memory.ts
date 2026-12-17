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

import type { Battle } from "./core";
// Retain at least the last undo even for an exceptionally large encounter.
export class BattleHistory {
  private rows: string[] = [];
  get length() {
    return this.rows.length;
  }
  push(b: Battle) {
    this.rows.push(JSON.stringify(b));
    this.trim();
  }
  trim(budget = smallMemory ? 1024 * 1024 : 4 * 1024 * 1024) {
    let used = 0;
    for (let i = this.length - 1; i >= 0; i--) {
      used += this.rows[i].length;
      if ((used > budget && i < this.length - 1) || this.length - i > 30) {
        this.rows.splice(0, i + 1);
        break;
      }
    }
  }
  pop(): Battle | undefined {
    const last = this.rows.pop();
    return last ? JSON.parse(last) : undefined;
  }
}
