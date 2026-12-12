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

export const createSheetSchema = z
  .object({
  prompt: z.string().trim().max(1200).default(''),
  character_name: z.string().trim().min(1).max(80).optional(),
  style: stylePresetSchema.default('auto'),
  model: z.string().trim().min(3).max(160).optional(),
  generation_mode: generationModeSchema.default('detailed'),
  expressions: z
    .array(z.string().trim().min(2).max(32))
    .min(1)
    .max(6)
    .default(['happy', 'sad', 'angry', 'surprised']),
  // ~10 MB image once base64-encoded; the web app downscales before sending.
  reference_image: z.string().trim().min(32).max(14_000_000).optional(),
  wait: z.boolean().default(false),
  demo: z.boolean().default(false),
  })
  .refine((v) => v.prompt.length >= 3 || Boolean(v.reference_image), {
    message: 'Describe your character (at least 3 characters) or add a reference image',
    path: ['prompt'],
  });

export type CreateSheetPayload = z.infer<typeof createSheetSchema>;

export const createAnimationsSchema = z.object({
  actions: z
    .array(z.enum(['idle', 'walk', 'run', 'fight', 'jump']))
    .min(1, 'Pick at least one action')
    .max(5),
  frames: z
    .number()
    .int()
    .refine((n) => [4, 6, 8, 12].includes(n), 'frames must be 4, 6, 8 or 12')
    .default(8),
  fps: z.number().int().min(2).max(30).optional(),
  model: z.string().trim().min(3).max(160).optional(),
  wait: z.boolean().default(false),
});
