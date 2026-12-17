import { renderTone, type Tone } from "./synthesis";
self.onmessage = (event: MessageEvent<Tone>) => {
  const audio = renderTone(event.data);
  postMessage({ tone: event.data, audio }, { transfer: [audio.buffer] });
};
