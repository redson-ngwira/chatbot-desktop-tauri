import { z } from 'zod/v4';
export const text = (max: number) =>
  z
    .string()
    .max(max)
    .refine((value) => !/[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/.test(value));
export const title = text(160).refine((value) => !!value.trim());
export function publicURL(value: string): boolean {
  try {
    const u = new URL(value),
      host = u.hostname.toLowerCase().replace(/\.$/, '');
    if (
      u.protocol !== 'https:' ||
      u.username ||
      u.password ||
      (u.port && u.port !== '443') ||
      !host.includes('.') ||
      host.includes(':') ||
      /^(?:127\.|10\.|192\.168\.|169\.254\.|0\.)/.test(host) ||
      /^172\.(?:1[6-9]|2\d|3[01])\./.test(host) ||
      /\.(?:localhost|local|internal|test)$/.test(host)
    )
      return false;
    return true;
  } catch {
    return false;
  }
}

export const imageSchema = z
  .object({
    id: z.string().length(32),
    url: z.string().max(4096).refine(publicURL),
    sourceUrl: z.string().max(4096).refine(publicURL),
    title: text(1200),
    attribution: text(400).optional(),
    license: text(100).optional(),
  })
  .strict();
