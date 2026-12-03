import { createMyanLexApplication } from '@myanlex/application';
import type { MyanLexApplication } from '@myanlex/application';
import { compareText, engineBuild, executeLocal } from '@myanlex/playground';

const application = createMyanLexApplication();
let wordApplication: Promise<MyanLexApplication> | undefined;
// The word data (about 1 MB gzipped) is a separate chunk, fetched only when
// word segmentation is first run so the other operations stay light.
const applicationFor = (operation: unknown) =>
  operation === 'segment'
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
            await applicationFor(message.request?.operation),
            message.request,
            engineBuild,
            () => performance.now(),
          );
    self.postMessage({ value });
  } catch {
    self.postMessage({ error: 'local_failure' });
  }
};
