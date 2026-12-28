import { z } from 'zod';
import { readBody, requireRole, respond } from '@/lib/http';
import { addSuggestion } from '@/lib/store';
import { personPatchSchema } from '@/lib/tree';

const suggestionSchema = z.object({
  personId: z.string(),
  changes: personPatchSchema,
  message: z.string().trim().max(1000).default(''),
});

export const POST = (request: Request) =>
  respond(async () => {
    await requireRole('admin', 'family');
    const { personId, changes, message } = suggestionSchema.parse(await readBody(request));
    await addSuggestion(personId, changes, message);
  });
