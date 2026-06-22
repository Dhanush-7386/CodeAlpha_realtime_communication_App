import { z } from 'zod';

const envelope = (body) =>
  z.object({
    body,
    params: z.object({}).strict(),
    query: z.object({}).strict(),
  });

const email = z.string().trim().toLowerCase().email().max(254);
const password = z
  .string()
  .min(12)
  .max(128)
  .regex(/[a-z]/, 'Password must contain a lowercase letter')
  .regex(/[A-Z]/, 'Password must contain an uppercase letter')
  .regex(/[0-9]/, 'Password must contain a number');

export const signupSchema = envelope(
  z
    .object({
      email,
      password,
      displayName: z.string().trim().min(2).max(60),
    })
    .strict(),
);

export const loginSchema = envelope(
  z
    .object({
      email,
      password: z.string().min(1).max(128),
    })
    .strict(),
);

export const emptySchema = envelope(z.object({}).strict());

