import { z } from 'zod';
import type { ImageGeneration } from '../types';

const imageGeneration = z.object({
  state: z.enum(['generating', 'saving', 'complete', 'error', 'stopped']),
  prompt: z.string().max(32000).optional(),
  provider: z.string().max(200).optional(),
  model: z.string().max(256).optional(),
  width: z.number().int().min(0).max(16000).optional(),
  height: z.number().int().min(0).max(16000).optional(),
  startedAt: z.number().int().nonnegative(),
  durationMs: z.number().nonnegative().optional(),
  error: z.string().max(600).optional(),
});

export function parseImageGeneration(value: unknown): ImageGeneration | undefined {
  const parsed = imageGeneration.safeParse(value);
  return parsed.success ? parsed.data : undefined;
}
