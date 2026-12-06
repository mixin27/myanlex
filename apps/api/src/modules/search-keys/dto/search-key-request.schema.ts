import { z } from 'zod';

/** Options shared by `/v1/search-keys` and its batch route. */
export const searchKeyOptionsShape = {
  from: z.enum(['unicode', 'zawgyi']).optional(),
  validateSource: z.boolean().optional(),
  unit: z.enum(['syllable', 'word']).optional(),
  romanize: z.boolean().optional(),
};

export const searchKeyRequestSchema = z.strictObject({
  text: z.string(),
  ...searchKeyOptionsShape,
});
