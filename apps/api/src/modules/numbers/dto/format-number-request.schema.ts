import { isBurmeseNumberValue } from '@myanlex/application';
import { z } from 'zod';

export const formatNumberRequestSchema = z.strictObject({
  value: z.string().refine(isBurmeseNumberValue),
  style: z.enum(['digits', 'words']),
});
