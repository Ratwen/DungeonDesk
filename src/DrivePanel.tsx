import type { Campaign } from "./core";
import { supported, links, attached, connected, status } from "./drive";
import { HardDrive } from "lucide-preact";

export function DrivePanel({
  c,
  run,
}: {
  c: Campaign;
  run: (action: "copy" | "open" | "flush" | "disconnect") => void;
}) {
  const link = links.get(c.id);
  const current = connected();
  if (!supported && !link)
    return /Windows|Linux/.test(navigator.userAgent) &&
      !/Android/.test(navigator.userAgent) ? (
      <p>
        Для работы с флешкой откройте DungeonDesk в Chromium, Chrome или Edge с
        доступом к папкам.
      </p>
    ) : null;
  return (
    <article class="usb">
      <h3>
        <HardDrive />
        Кампания на флешке
      </h3>
      {link && (
        <p role="status">
          {link.name} · {status(c.id)}
        </p>
      )}
      {link?.fork && (
        <p>
          Ваши правки сохранены отдельно. Подключите основную USB-кампанию и
          выберите здесь «Дублировать», чтобы получить самостоятельную копию с
          медиа.
        </p>
      )}
      {attached(c.id) ? (
        <>
          <p>
            Изменения записываются автоматически. Перед извлечением завершите
            запись и дождитесь подтверждения.
          </p>
          <div class="wrap">
            <button onClick={() => run("flush")}>Записать сейчас</button>
            <button class="primary" onClick={() => run("disconnect")}>
              Завершить запись
            </button>
          </div>
        </>
      ) : current ? (
        <p>
          Подключена папка «{links.get(current)?.name}». Выберите её кампанию
          USB и завершите запись перед сменой носителя.
        </p>
      ) : supported ? (
        <>
          <p>
            {link
              ? "Откройте прежнюю папку, чтобы сверить версии и подключить медиа."
              : "Для новой копии выберите пустую папку. Исходная кампания останется на устройстве."}
          </p>
          <div class="wrap">
            <button class="primary" onClick={() => run("open")}>
              Открыть с флешки
            </button>
            <button onClick={() => run("copy")}>Создать копию на флешке</button>
          </div>
        </>
      ) : (
        <p>Для подключения откройте приложение в Chromium или Edge.</p>
      )}
      <details>
        <summary>Что останется на устройстве</summary>
        <p>
          Данные кампании и ещё не перенесённые материалы сохраняются локально.
          Медиа открываются с носителя по запросу. Автокопии USB содержат текст
          без медиа. Полный архив скачивайте при подключённом носителе.
        </p>
        <p>
          Одна папка на кампанию. Не открывайте её на двух устройствах
          одновременно. После перезапуска снова выберите папку. При конфликте
          версии сохраняются отдельно.
        </p>
      </details>
    </article>
  );
}
