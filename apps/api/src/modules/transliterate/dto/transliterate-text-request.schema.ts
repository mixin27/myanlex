import { z } from 'zod';

export const transliterateTextRequestSchema = z.strictObject({
  text: z.string(),
  scheme: z.enum(['ala-lc-2011', 'bgn-pcgn-1970']),
});
