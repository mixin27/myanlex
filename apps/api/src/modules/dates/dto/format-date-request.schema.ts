import { isIsoCalendarDate } from '@myanlex/application';
import { z } from 'zod';

export const formatDateRequestSchema = z.strictObject({
  date: z.string().refine(isIsoCalendarDate),
  style: z.enum(['full', 'long', 'medium', 'short']),
});
