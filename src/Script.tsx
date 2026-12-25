import { useState, useRef } from "preact/hooks";
import {
  Quote,
  Eye,
  ArrowUp,
  ArrowDown,
  Trash2,
  BookOpen,
  Signpost,
  Dices,
} from "lucide-preact";
import { type Entry } from "./core";
import { Markdown } from "./markdown";
import "./script.css";
type Line = NonNullable<Entry["script"]>[number];
const titles = {
  say: "Для зачитывания",
  note: "Мастеру",
  check: "Проверка",
  choice: "Развилка",
};
const icons = { say: Quote, note: Eye, check: Dices, choice: Signpost };
export function sequence(e: Entry): Line[] {
  return (
    e.script ?? [
      { kind: "say", text: e.read },
      { kind: "note", text: e.text },
    ]
  );
}
export function ScriptEditor({ e, save }: { e: Entry; save: () => void }) {
  const root = useRef<HTMLDivElement>(null);
  const lines = sequence(e);
  function commit(index?: number) {
    e.script = lines;
    // Keep a plain-text fallback for copies opened by the earlier preview.
    const fallback = (value: string) => (value.length <= 500000 ? value : "");
    e.read = fallback(
      lines
        .filter((x) => x.kind === "say")
        .map((x) => x.text)
        .filter(Boolean)
        .join("\n\n"),
    );
    e.text = fallback(
      lines
        .filter((x) => x.kind !== "say")
        .map((x) => x.text)
        .filter(Boolean)
        .join("\n\n"),
    );
    save();
    if (index !== undefined)
      requestAnimationFrame(() =>
        root.current?.querySelectorAll("textarea")[index]?.focus(),
      );
  }
  return (
    <div ref={root} class="script-edit">
      <h3>Ход сцены</h3>
      <p>
        Выделите часть описания, чтобы отделить слова для игроков. Фрагменты
        идут сверху вниз.
      </p>
      {lines.map((line, i) => {
        const Icon = icons[line.kind];
        return (
          <div class={"beat " + line.kind} key={i}>
            <div class="wrap">
              <Icon />
              <select
                aria-label={"Вид фрагмента " + (i + 1)}
                value={line.kind}
                onChange={(ev) => {
                  line.kind = ev.currentTarget.value as Line["kind"];
                  commit();
                }}
              >
                {Object.entries(titles).map(([v, label]) => (
                  <option value={v}>{label}</option>
                ))}
              </select>
              <span class="space" />
              {[-1, 1].map((d) => (
                <button
                  aria-label={(d === 1 ? "Ниже" : "Выше") + " · " + (i + 1)}
                  disabled={!lines[i + d]}
                  onClick={() => {
                    lines.splice(i, 1);
                    lines.splice(i + d, 0, line);
                    commit(i + d);
                  }}
                >
                  {d === 1 ? <ArrowDown /> : <ArrowUp />}
                </button>
              ))}
              <button
                aria-label={"Удалить фрагмент " + (i + 1)}
                disabled={lines.length === 1}
                onClick={() => {
                  if (!line.text.trim() || confirm("Удалить этот фрагмент?")) {
                    lines.splice(i, 1);
                    commit();
                  }
                }}
              >
                <Trash2 />
              </button>
            </div>
            <textarea
              aria-label={
                line.kind === "note" ? "Описание · Markdown" : titles[line.kind]
              }
              maxLength={500000}
              value={line.text}
              rows={Math.min(14, Math.max(3, line.text.split("\n").length))}
              placeholder={
                line.kind === "say"
                  ? "Текст, который услышат игроки"
                  : "Описание, условия или подсказка мастеру"
              }
              onInput={(ev) => {
                line.text = ev.currentTarget.value;
                commit();
              }}
            />
            <div class="wrap">
              {line.kind !== "say" && (
                <button
                  onMouseDown={(ev) => ev.preventDefault()}
                  onClick={() => {
                    const t = root.current!.querySelectorAll("textarea")[i];
                    const a = t.selectionStart,
                      b = t.selectionEnd;
                    if (!line.text.slice(a, b).trim()) {
                      t.focus();
                      alert(
                        "Сначала выделите слова для игроков в этом фрагменте.",
                      );
                      return;
                    }
                    const parts: Line[] = [];
                    if (a) parts.push({ ...line, text: line.text.slice(0, a) });
                    parts.push({ kind: "say", text: line.text.slice(a, b) });
                    if (b < line.text.length)
                      parts.push({ ...line, text: line.text.slice(b) });
                    lines.splice(i, 1, ...parts);
                    commit(a ? i + 1 : i);
                  }}
                >
                  Выделенное вслух
                </button>
              )}
              {(["say", "note"] as const).map((kind) => (
                <button
                  onClick={() => {
                    lines.splice(i + 1, 0, { kind, text: "" });
                    commit(i + 1);
                  }}
                >
                  {kind === "say" ? "+ Вслух" : "+ Мастеру"}
                </button>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}
export function ScriptView({
  e,
  read,
}: {
  e: Entry;
  read: (n: number) => void;
}) {
  let count = 0;
  return (
    <div class="script-view">
      {sequence(e).map((line) => {
        if (!line.text.trim()) return null;
        const Icon = icons[line.kind],
          say = line.kind === "say",
          index = say ? count++ : 0;
        return (
          <article class={"beat " + line.kind + (say ? " quote" : "")}>
            <h3>
              <Icon />
              {titles[line.kind]}
              {say && (
                <button onClick={() => read(index)}>
                  <BookOpen /> Читать {index + 1}
                </button>
              )}
            </h3>
            <Markdown text={line.text} />
          </article>
        );
      })}
    </div>
  );
}
export function Reader({ e, start }: { e: Entry; start: number }) {
  const [i, set] = useState(start),
    [size, resize] = useState(22);
  const parts = sequence(e).filter((x) => x.kind === "say" && x.text.trim());
  return (
    <div class="reader">
      <div class="wrap">
        <button
          aria-label="Предыдущий фрагмент"
          disabled={!i}
          onClick={() => set(i - 1)}
        >
          ←
        </button>
        <b>
          {i + 1} / {parts.length}
        </b>
        <button
          aria-label="Следующий фрагмент"
          disabled={i + 1 >= parts.length}
          onClick={() => set(i + 1)}
        >
          →
        </button>
        <span class="space" />
        <button disabled={size <= 16} onClick={() => resize(size - 2)}>
          А−
        </button>
        <button disabled={size >= 36} onClick={() => resize(size + 2)}>
          А+
        </button>
      </div>
      <div class="reading" key={i} style={{ fontSize: size + "px" }}>
        <Markdown text={parts[i]?.text ?? ""} />
      </div>
    </div>
  );
}
