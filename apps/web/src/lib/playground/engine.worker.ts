import { createMyanLexApplication } from '@myanlex/application';
import type { MyanLexApplication } from '@myanlex/application';
import { compareText, engineBuild, executeLocal } from '@myanlex/playground';

const application = createMyanLexApplication();
let wordApplication: Promise<MyanLexApplication> | undefined;
// The word data (about 1 MB gzipped) is a separate chunk, fetched only when
// words are first needed (segmentation, or word-unit search keys) so the
// other operations stay light.
const needsWords = (request: unknown): boolean => {
  const { operation, payload } = (request ?? {}) as {
    operation?: unknown;
    payload?: { unit?: unknown };
  };
  return (
    operation === 'segment' ||
    (operation === 'search_key' && payload?.unit === 'word')
  );
};
const applicationFor = (request: unknown) =>
  needsWords(request)
    ? (wordApplication ??= import('@myanlex/application/words').then(
        ({ segmentBurmeseWords }) =>
          createMyanLexApplication({ wordSegmenter: segmentBurmeseWords }),
      ))
    : Promise.resolve(application);
self.onmessage = async (event: MessageEvent) => {
  try {
    const message = event.data;
    const value =
      message.type === 'compare'
        ? compareText(message.input, message.output)
        : executeLocal(
            await applicationFor(message.request),
            message.request,
            engineBuild,
            () => performance.now(),
          );
    self.postMessage({ value });
  } catch {
    self.postMessage({ error: 'local_failure' });
  }
};
