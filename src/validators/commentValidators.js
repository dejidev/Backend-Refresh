import { z } from 'zod';

// Trim first, so "   " counts as empty
const text = z
  .string({ message: 'text is required' })
  .trim()
  .min(1, 'Comment cannot be empty')
  .max(2000, 'Comment must be 2000 characters or less');

const isSpoiler = z.boolean({ message: 'isSpoiler must be true or false' });

// POST /movies/:id/comments   body: { text, isSpoiler?, parentId? }
const createCommentSchema = z
  .object({
    text,
    isSpoiler: isSpoiler.default(false),
    parentId: z.uuid('parentId must be a comment id').nullable().optional(), // set = this is a reply
  })
  .strict('Only text, isSpoiler and parentId can be sent');

// PATCH /comments/:id   body: any of { text, isSpoiler }
const updateCommentSchema = z
  .object({ text: text.optional(), isSpoiler: isSpoiler.optional() })
  .strict('Only text and isSpoiler can be changed')
  .refine((body) => Object.keys(body).length > 0, { message: 'Send text and/or isSpoiler' });

const page = z.coerce.number().int().min(1).default(1);
const limit = z.coerce.number().int().min(1).max(50, 'Limit must be 50 or less').default(20);

// GET /movies/:id/comments?sort=newest|top&page=&limit=
const listCommentsQuerySchema = z.object({
  sort: z.enum(['newest', 'top'], { message: 'sort must be newest or top' }).default('newest'),
  page,
  limit,
});

// GET /comments/:id/replies?page=&limit=
const listRepliesQuerySchema = z.object({ page, limit });

export { createCommentSchema, updateCommentSchema, listCommentsQuerySchema, listRepliesQuerySchema };
