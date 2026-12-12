import { z } from 'zod';

export const stylePresetSchema = z.enum([
  'auto',
  'pixel-art',
  'anime',
  '2d-cartoon',
  '3d-render',
  'watercolor',
  'comic',
]);

export const generationModeSchema = z.enum(['detailed', 'fast']);

export const createSheetSchema = z.object({
  prompt: z.string().trim().min(3, 'Prompt must be at least 3 characters').max(1200),
  character_name: z.string().trim().min(1).max(80).optional(),
  style: stylePresetSchema.default('auto'),
  model: z.string().trim().min(3).max(160).optional(),
  generation_mode: generationModeSchema.default('detailed'),
  expressions: z
    .array(z.string().trim().min(2).max(32))
    .min(1)
    .max(6)
    .default(['happy', 'sad', 'angry', 'surprised']),
  wait: z.boolean().default(false),
  demo: z.boolean().default(false),
});

export type CreateSheetPayload = z.infer<typeof createSheetSchema>;
