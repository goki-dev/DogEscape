// Makes endless levels in the background, so the next one is ready when the player gets there.
import { levelDef } from './levelgen';

self.onmessage = (e: MessageEvent<number>) => {
  const index = e.data;
  self.postMessage({ index, def: levelDef(index) });
};
