import { z } from 'zod';

export const updateProfileSchema = z.object({
  body: z
    .object({
      displayName: z.string().trim().min(2).max(60).optional(),
      avatarUrl: z
        .union([
          z.literal(null),
          z
            .string()
            .trim()
            .url()
            .max(2048)
            .refine((value) => value.startsWith('https://'), 'Avatar URL must use HTTPS'),
        ])
        .optional(),
    })
    .strict()
    .refine(
      (value) => value.displayName !== undefined || value.avatarUrl !== undefined,
      'At least one profile field is required',
    ),
  params: z.object({}).strict(),
  query: z.object({}).strict(),
});

