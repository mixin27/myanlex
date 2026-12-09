import * as application from '@myanlex/application';
import * as core from '@myanlex/core';
import { localSuite, wordSuite } from './local-suite.mjs';

// Trap worker-specific network attempts as well as running the browser offline.
const denied = () => {
  throw new Error('Unexpected engine network access');
};
globalThis.fetch = denied;
globalThis.XMLHttpRequest = class {
  constructor() {
    denied();
  }
};
globalThis.WebSocket = class {
  constructor() {
    denied();
  }
};
// The word entry is a separate chunk, loaded on demand as an application
// would, before the page goes offline.
const words = await import('@myanlex/application/words');
globalThis.onmessage = () => {
  try {
    globalThis.postMessage({
      result: {
        local: localSuite(application, core),
        words: wordSuite(application, words),
      },
    });
  } catch (error) {
    globalThis.postMessage({ error: String(error) });
  }
};
globalThis.postMessage({ ready: true });
