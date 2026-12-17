export const android =
  globalThis.location?.origin === "https://appassets.androidplatform.net";
let channel: MessagePort | undefined;
let busy = false;
if (android)
  window.addEventListener("message", (e) => {
    if (!channel && e.data === "DungeonDesk:files" && e.ports[0])
      channel = e.ports[0];
  });
// Send one block at a time. The native side acknowledges after writing to the chosen document.
export async function exportAndroid(data: Blob, name: string) {
  const port = channel;
  if (!port || busy)
    throw Error("Сохранение недоступно. Дождитесь окончания операции.");
  busy = true;
  function request(message: string) {
    return new Promise<string>((resolve, reject) => {
      port!.onmessage = (e) =>
        e.data === "error"
          ? reject(
              Error(
                "Ошибка записи. Проверьте свободное место и повторите экспорт.",
              ),
            )
          : resolve(e.data);
      port!.postMessage(message);
    });
  }
  try {
    if ((await request("open:" + name)) === "cancel") return;
    const step = 96 * 1024;
    for (let i = 0; i < data.size; i += step) {
      const bytes = new Uint8Array(await data.slice(i, i + step).arrayBuffer());
      let binary = "";
      for (let j = 0; j < bytes.length; j += 8192)
        binary += String.fromCharCode(...bytes.subarray(j, j + 8192));
      await request("data:" + btoa(binary));
    }
    await request("close");
  } catch (error) {
    port.postMessage("abort");
    throw error;
  } finally {
    port.onmessage = null;
    busy = false;
  }
}
