import { z } from 'zod';

import { searchKeyOptionsShape } from '../../search-keys/dto/search-key-request.schema.js';

const batchItemSchema = z.strictObject({
  id: z.string().min(1).max(128),
  text: z.string(),
});

/** Detect, normalize, syllabify, validate, tokenize and segment. */
export const batchTextRequestSchema = z.strictObject({
  items: z.array(batchItemSchema),
});

export const batchSyllabifyRequestSchema = batchTextRequestSchema;

export const batchConvertRequestSchema = z.strictObject({
  items: z.array(
    z.strictObject({
      id: z.string().min(1).max(128),
      text: z.string(),
      validateSource: z.boolean().optional(),
      from: z.enum(['unicode', 'zawgyi']),
      to: z.enum(['unicode', 'zawgyi']),
    }),
  ),
});

export const batchTransliterateRequestSchema = z.strictObject({
  items: z.array(batchItemSchema),
  scheme: z.enum(['ala-lc-2011', 'bgn-pcgn-1970']),
});

export const batchSearchKeyRequestSchema = z.strictObject({
  items: z.array(batchItemSchema),
  ...searchKeyOptionsShape,
});
