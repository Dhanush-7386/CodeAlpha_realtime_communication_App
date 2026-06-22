import { z } from 'zod';

export const roomIdSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9_-]{8}$/, 'Invalid room code');

export const createRoomSchema = z.object({}).strict();

export const joinRoomSchema = z
  .object({
    roomId: roomIdSchema,
  })
  .strict();

export const leaveRoomSchema = z.object({}).strict();

export const mediaStateSchema = z
  .object({
    camera: z.boolean(),
    microphone: z.boolean(),
    screenSharing: z.boolean(),
  })
  .strict();

const targetPeerId = z.string().uuid();
const sessionDescription = (type) =>
  z
    .object({
      type: z.literal(type),
      sdp: z.string().min(1).max(200_000),
    })
    .strict();

export const videoOfferSchema = z
  .object({
    targetPeerId,
    description: sessionDescription('offer'),
  })
  .strict();

export const videoAnswerSchema = z
  .object({
    targetPeerId,
    description: sessionDescription('answer'),
  })
  .strict();

export const iceCandidateSchema = z
  .object({
    targetPeerId,
    candidate: z
      .object({
        candidate: z.string().max(8192),
        sdpMid: z.string().max(256).nullable().optional(),
        sdpMLineIndex: z.number().int().min(0).max(65_535).nullable().optional(),
        usernameFragment: z.string().max(256).nullable().optional(),
      })
      .strict()
      .nullable(),
  })
  .strict();
