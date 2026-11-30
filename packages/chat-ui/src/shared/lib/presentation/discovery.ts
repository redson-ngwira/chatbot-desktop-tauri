import { z } from 'zod/v4';
import { text, title, publicURL, imageSchema } from './common';
export const sourceSchema = z
  .object({
    url: z.string().max(4096).refine(publicURL),
    title: text(1200),
    snippet: text(10000).optional(),
    publisher: text(1200).optional(),
    date: text(160).optional(),
  })
  .strict();
export const topicSchema = z
  .object({ title, description: text(2000), source: sourceSchema, image: imageSchema.optional() })
  .strict();
export function youTubeID(raw: string): string | undefined {
  try {
    const u = new URL(raw),
      host = u.hostname.toLowerCase().replace(/^www\./, ''),
      parts = u.pathname.split('/').filter(Boolean);
    let id = '';
    if (host === 'youtu.be') id = parts.join('/');
    else if (host === 'youtube.com' || host === 'm.youtube.com') {
      if (u.pathname === '/watch') id = u.searchParams.get('v') ?? '';
      else if (parts.length === 2 && ['shorts', 'embed'].includes(parts[0])) id = parts[1];
    }
    return /^[A-Za-z0-9_-]{11}$/.test(id) ? id : undefined;
  } catch {
    return;
  }
}
export const videoSchema = z
  .object({
    summary: text(3000).optional(),
    reason: text(600).optional(),
    id: z.string().length(32),
    url: z.string().max(4096).refine(publicURL),
    title: text(1200),
    description: text(7200).optional(),
    thumbnail: z.string().max(4096).refine(publicURL).optional(),
    creator: text(640).optional(),
    duration: text(160).optional(),
    published: text(160).optional(),
    embedId: z
      .string()
      .regex(/^[A-Za-z0-9_-]{11}$/)
      .optional(),
  })
  .strict()
  .refine((v) => !v.embedId || v.embedId === youTubeID(v.url));
export const centerSchema = z.tuple([
  z.number().finite().min(-90).max(90),
  z.number().finite().min(-180).max(180),
]);
export const placeSchema = z
  .object({
    id: z.string().length(32),
    title: text(1200),
    coordinates: centerSchema,
    sourceUrl: z.string().max(4096).refine(publicURL),
    address: text(2400).optional(),
    description: text(7200).optional(),
    thumbnail: z.string().max(4096).refine(publicURL).optional(),
    retrievedAt: z.number().int().min(0).max(1e15),
    rating: z
      .object({
        value: z.number().finite().min(0).max(10),
        best: z.number().finite().positive().max(10),
        count: z.number().int().min(0).max(1e9),
      })
      .strict()
      .refine((r) => r.value <= r.best)
      .optional(),
  })
  .strict();
export type TopicCard = z.infer<typeof topicSchema>;
export type VideoCard = z.infer<typeof videoSchema>;
export type PlaceCard = z.infer<typeof placeSchema>;
