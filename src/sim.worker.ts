// 风雨推演 Worker：只做消息收发，推演逻辑在 sim-core.ts。

import { simulateYear } from './sim-core';
import { SimDoneMsg, SimEventMsg, SimRunMsg } from './types';

const ctx: Worker = self as unknown as Worker;

ctx.onmessage = (e: MessageEvent) => {
  const msg = e.data as SimRunMsg;
  if (msg.type !== 'run') return;

  const summary = simulateYear(
    msg.roof,
    msg.geom,
    msg.year,
    msg.seed,
    (idx, name) => ctx.postMessage({ type: 'season', idx, name }),
    (ev) => {
      const out: SimEventMsg = { type: 'event', ...ev };
      ctx.postMessage(out);
    },
  );

  const done: SimDoneMsg = { type: 'done', summary };
  ctx.postMessage(done);
};

export {};
