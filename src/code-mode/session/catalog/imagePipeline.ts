// Client image pipeline (I2-2/MC-5, F22-T2): sniff -> orient -> strip -> resize once -> encode once. Pure parts (magic-byte sniff, header dims, EXIF orientation, resize/token math) run anywhere; decode/resize/encode runs only in `processImageBytes` with webview canvas APIs. Decode-matrix experiment recorded as fixture tests: PNG/JPEG/WebP stills decode; HEIC/GIF refuse-with-remedy (M-11 branch, no conversion ships); undecodable = named refusal, never silent pass-through. Canvas re-encode strips EXIF/GPS; a compliant still passes through byte-identical (never re-encode an already-compressed image).
import type { CodingModel, ImageTokenAccounting } from '../../bridge/shapes/catalog.ts';
export type SniffedFormat = 'png' | 'jpeg' | 'webp' | 'gif' | 'heic' | 'heif' | 'unknown';
export interface SniffResult { format: SniffedFormat; mime: string | null }
export interface ImageDimensions { width: number; height: number }
export interface ResizeBudget { maxDimensionPx?: number; maxBytes?: number }
export interface ResizeTarget { width: number; height: number; scale: number; resized: boolean }
export interface ImageTokenEstimate { tokens: number | null; basis: 'catalog' | 'unknown' }
export interface ImagePipelineRefusal { format: SniffedFormat; reason: string; remedy: string }
export type ImagePipelineAction = 'passthrough' | 'resize' | 'refuse';
export interface ImagePipelinePlan {
  action: ImagePipelineAction; format: SniffedFormat; mime: string | null;
  sourceDims: ImageDimensions | null; orientation: number;
  orientedDims: ImageDimensions | null; targetDims: ImageDimensions | null;
  requiresReencode: boolean; tokenEstimate: ImageTokenEstimate;
  resizeReason?: string; refusal?: ImagePipelineRefusal;
}
export type ProcessImageResult =
  | { ok: true; bytes: Uint8Array; mime: string; width: number; height: number; plan: ImagePipelinePlan }
  | { ok: false; refusal: ImagePipelineRefusal; plan: ImagePipelinePlan };
export const IMAGE_CONVERT_REMEDY = 'Convert the image to PNG or JPEG, then attach it again.';
const HEIC_BRANDS = new Set(['heic', 'heix', 'hevc', 'heim', 'heis', 'hevm', 'hevs', 'mif1', 'msf1', 'heif']);
const asc = (b: Uint8Array, s: number, n: number): string => { let o = ''; for (let i = s; i < s + n && i < b.length; i += 1) o += String.fromCharCode(b[i] as number); return o; };
const be32 = (b: Uint8Array, a: number): number => (((b[a] ?? 0) << 24) | ((b[a + 1] ?? 0) << 16) | ((b[a + 2] ?? 0) << 8) | (b[a + 3] ?? 0)) >>> 0;
const le16 = (b: Uint8Array, a: number): number => (b[a] ?? 0) | ((b[a + 1] ?? 0) << 8);
const le24 = (b: Uint8Array, a: number): number => (b[a] ?? 0) | ((b[a + 1] ?? 0) << 8) | ((b[a + 2] ?? 0) << 16);
/** Magic-byte sniff only (never MIME-or-extension), I2-2. */
export function sniffImageFormat(bytes: Uint8Array): SniffResult {
  if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return { format: 'png', mime: 'image/png' };
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return { format: 'jpeg', mime: 'image/jpeg' };
  const head6 = asc(bytes, 0, 6);
  if (head6 === 'GIF87a' || head6 === 'GIF89a') return { format: 'gif', mime: null };
  if (bytes.length >= 12 && asc(bytes, 0, 4) === 'RIFF' && asc(bytes, 8, 4) === 'WEBP') return { format: 'webp', mime: 'image/webp' };
  if (bytes.length >= 12 && asc(bytes, 4, 4) === 'ftyp') {
    const brand = asc(bytes, 8, 4).toLowerCase();
    if (brand.startsWith('hei') || HEIC_BRANDS.has(brand)) return { format: brand === 'mif1' || brand === 'msf1' ? 'heif' : 'heic', mime: null };
  }
  return { format: 'unknown', mime: null };
}
function jpegDimensions(bytes: Uint8Array): ImageDimensions | null {
  let at = 2;
  while (at + 4 <= bytes.length) {
    if (bytes[at] !== 0xff) return null;
    const m = bytes[at + 1] as number;
    if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) {
      const h = ((bytes[at + 5] ?? 0) << 8) | (bytes[at + 6] ?? 0); const w = ((bytes[at + 7] ?? 0) << 8) | (bytes[at + 8] ?? 0);
      return w > 0 && h > 0 ? { width: w, height: h } : null;
    }
    if (m === 0xd8 || m === 0x01 || (m >= 0xd0 && m <= 0xd9)) { at += 2; continue; }
    const len = ((bytes[at + 2] ?? 0) << 8) | (bytes[at + 3] ?? 0);
    if (len < 2) return null;
    at += 2 + len;
  }
  return null;
}
function webpDimensions(bytes: Uint8Array): ImageDimensions | null {
  const kind = asc(bytes, 12, 4);
  if (kind === 'VP8X' && bytes.length >= 30) return { width: le24(bytes, 24) + 1, height: le24(bytes, 27) + 1 };
  if (kind === 'VP8 ' && bytes.length >= 30 && bytes[23] === 0x9d && bytes[24] === 0x01 && bytes[25] === 0x2a) {
    const w = le16(bytes, 26) & 0x3fff; const h = le16(bytes, 28) & 0x3fff;
    return w > 0 && h > 0 ? { width: w, height: h } : null;
  }
  if (kind === 'VP8L' && bytes.length >= 25 && bytes[20] === 0x2f) { const p = le24(bytes, 21); return { width: (p & 0x3fff) + 1, height: ((p >> 14) & 0x3fff) + 1 }; }
  return null;
}
function heicDimensions(bytes: Uint8Array): ImageDimensions | null {
  for (let i = 0; i + 16 <= bytes.length; i += 1) if (asc(bytes, i, 4) === 'ispe') { const w = be32(bytes, i + 8); const h = be32(bytes, i + 12); return w > 0 && h > 0 ? { width: w, height: h } : null; }
  return null;
}
/** Header-only dimensions; null when absent/truncated. */
export function sniffDimensions(bytes: Uint8Array, format: SniffedFormat): ImageDimensions | null {
  if (format === 'png') { if (bytes.length < 24 || asc(bytes, 12, 4) !== 'IHDR') return null; const w = be32(bytes, 16); const h = be32(bytes, 20); return w > 0 && h > 0 ? { width: w, height: h } : null; }
  if (format === 'gif') { if (bytes.length < 10) return null; const w = le16(bytes, 6); const h = le16(bytes, 8); return w > 0 && h > 0 ? { width: w, height: h } : null; }
  if (format === 'jpeg') return jpegDimensions(bytes);
  if (format === 'webp') return webpDimensions(bytes);
  if (format === 'heic' || format === 'heif') return heicDimensions(bytes);
  return null;
}
function tiffOrientation(bytes: Uint8Array, base: number): number {
  const le = asc(bytes, base, 2) === 'II';
  const r16 = (a: number): number => (le ? le16(bytes, a) : (((bytes[a] ?? 0) << 8) | (bytes[a + 1] ?? 0)));
  const ifd = base + r16(base + 4); const count = r16(ifd);
  for (let i = 0; i < count; i += 1) { const e = ifd + 2 + i * 12; if (r16(e) === 0x0112) { const v = r16(e + 8); return v >= 1 && v <= 8 ? v : 1; } }
  return 1;
}
/** JPEG EXIF orientation (1..8); 1 when absent/unreadable. */
export function jpegExifOrientation(bytes: Uint8Array): number {
  let at = 2;
  while (at + 4 <= bytes.length) {
    if (bytes[at] !== 0xff) return 1;
    const m = bytes[at + 1] as number; const len = ((bytes[at + 2] ?? 0) << 8) | (bytes[at + 3] ?? 0);
    if (len < 2) return 1;
    if (m === 0xe1 && asc(bytes, at + 4, 6) === 'Exif\0\0') return tiffOrientation(bytes, at + 10);
    at += 2 + len;
  }
  return 1;
}
/** Dimensions after EXIF orientation (5-8 swap axes). */
export function orientedDimensions(dims: ImageDimensions, orientation: number): ImageDimensions {
  return orientation >= 5 && orientation <= 8 ? { width: dims.height, height: dims.width } : { ...dims };
}
/** Budget from catalog facts only; absent = no client-imposed cap. */
export function budgetFromModel(model: CodingModel | null | undefined): ResizeBudget {
  const budget: ResizeBudget = {};
  const cap = model?.imageTokens?.resizeCapPx ?? model?.limits?.maxImageDimensionPx;
  if (cap !== undefined && cap > 0) budget.maxDimensionPx = Math.floor(cap);
  const maxBytes = model?.limits?.maxImageBytes;
  if (maxBytes !== undefined && maxBytes > 0) budget.maxBytes = Math.floor(maxBytes);
  return budget;
}
/** Downscale-only target: cap on longest side, floor >= 1. */
export function computeResizeTarget(oriented: ImageDimensions, budget: ResizeBudget): ResizeTarget {
  const longest = Math.max(oriented.width, oriented.height, 1);
  const scale = budget.maxDimensionPx !== undefined && budget.maxDimensionPx > 0 ? Math.min(1, Math.floor(budget.maxDimensionPx) / longest) : 1;
  return { width: Math.max(1, Math.floor(oriented.width * scale)), height: Math.max(1, Math.floor(oriented.height * scale)), scale, resized: scale < 1 };
}
/** Per-model token estimate over stated formulas; null = unknown (I2-3). */
export function estimateImageTokens(dims: ImageDimensions, descriptor: ImageTokenAccounting | undefined): ImageTokenEstimate {
  if (descriptor === undefined) return { tokens: null, basis: 'unknown' };
  if (descriptor.maxTokensPerImage !== undefined) return { tokens: descriptor.maxTokensPerImage, basis: 'catalog' };
  if (descriptor.mode === 'patch-formula' && descriptor.patchPx !== undefined) {
    const patches = Math.ceil(dims.width / descriptor.patchPx) * Math.ceil(dims.height / descriptor.patchPx);
    return { tokens: Math.floor(patches * (descriptor.multiplier ?? 1) + (descriptor.baseFee ?? 0)), basis: 'catalog' };
  }
  if (descriptor.mode === 'tile-formula' && descriptor.perTileTokens !== undefined) return { tokens: Math.ceil(dims.width / 512) * Math.ceil(dims.height / 512) * descriptor.perTileTokens, basis: 'catalog' };
  if (descriptor.mode === 'fixed' && descriptor.tokensPerTile !== undefined) return { tokens: descriptor.tokensPerTile, basis: 'catalog' };
  return { tokens: null, basis: 'unknown' };
}
function refuse(format: SniffedFormat, reason: string, remedy: string): ImagePipelinePlan {
  return { action: 'refuse', format, mime: null, sourceDims: null, orientation: 1, orientedDims: null, targetDims: null, requiresReencode: false, tokenEstimate: { tokens: null, basis: 'unknown' }, refusal: { format, reason, remedy } };
}
/**
 * Pure plan (no decode): passthrough only for a compliant still;
 * resize for oversize/oriented/over-byte-cap; named refusal for
 * HEIC/GIF/unknown/truncated-header inputs.
 */
export function planImagePipeline(bytes: Uint8Array, opts: { model?: CodingModel | null; modelId?: string; budget?: ResizeBudget } = {}): ImagePipelinePlan {
  const { format, mime } = sniffImageFormat(bytes);
  if (format === 'heic' || format === 'heif') return refuse(format, 'HEIC/HEIF cannot be decoded in this app\'s webview (recorded F22 finding).', IMAGE_CONVERT_REMEDY);
  if (format === 'gif') return refuse(format, 'GIF cannot be sent by the still-image pipeline (animation would be lost).', IMAGE_CONVERT_REMEDY);
  if (format === 'unknown') return refuse(format, 'Unrecognized image format (magic bytes match no supported still image).', IMAGE_CONVERT_REMEDY);
  const sourceDims = sniffDimensions(bytes, format);
  if (sourceDims === null) return refuse(format, 'Image header is missing or truncated, so its dimensions cannot be verified.', 'Attach the complete image file again, or convert it to PNG or JPEG.');
  const orientation = format === 'jpeg' ? jpegExifOrientation(bytes) : 1;
  const oriented = orientedDimensions(sourceDims, orientation);
  const budget = opts.budget ?? budgetFromModel(opts.model);
  const target = computeResizeTarget(oriented, budget);
  const overBytes = budget.maxBytes !== undefined && bytes.length > budget.maxBytes;
  const requiresReencode = target.resized || orientation !== 1 || overBytes;
  const dims = target.resized ? { width: target.width, height: target.height } : oriented;
  return {
    action: requiresReencode ? 'resize' : 'passthrough', format, mime, sourceDims, orientation,
    orientedDims: oriented, targetDims: { width: target.width, height: target.height }, requiresReencode,
    tokenEstimate: estimateImageTokens(dims, opts.model?.imageTokens),
    ...(target.resized ? { resizeReason: `resized ${Math.max(oriented.width, oriented.height)}px->${Math.max(target.width, target.height)}px for ${opts.modelId ?? opts.model?.id ?? 'selected model'}` } : {}),
  };
}
function drawOriented(ctx: CanvasRenderingContext2D, bitmap: ImageBitmap, plan: ImagePipelinePlan): void {
  const t = plan.targetDims as ImageDimensions; const o = plan.orientation;
  const transforms: Record<number, () => void> = {
    2: () => { ctx.translate(t.width, 0); ctx.scale(-1, 1); },
    3: () => { ctx.translate(t.width, t.height); ctx.rotate(Math.PI); },
    4: () => { ctx.translate(0, t.height); ctx.scale(1, -1); },
    5: () => { ctx.rotate(Math.PI / 2); ctx.scale(1, -1); },
    6: () => { ctx.translate(t.width, 0); ctx.rotate(Math.PI / 2); },
    7: () => { ctx.translate(t.width, t.height); ctx.rotate(Math.PI / 2); ctx.scale(-1, 1); },
    8: () => { ctx.translate(0, t.height); ctx.rotate(-Math.PI / 2); },
  };
  ctx.save(); transforms[o]?.(); const swap = o >= 5 && o <= 8;
  ctx.drawImage(bitmap, 0, 0, swap ? bitmap.height : bitmap.width, swap ? bitmap.width : bitmap.height);
  ctx.restore();
}
/**
 * Execute once (browser-only resize branch): decode, orient, draw at
 * target, encode once (PNG; JPEG q85 only when a compressed source
 * was resized, I2-2). No DOM decode APIs = named refusal.
 */
export async function processImageBytes(bytes: Uint8Array, opts: Parameters<typeof planImagePipeline>[1] = {}): Promise<ProcessImageResult> {
  const plan = planImagePipeline(bytes, opts);
  if (plan.action === 'refuse' && plan.refusal !== undefined) return { ok: false, refusal: plan.refusal, plan };
  if (plan.action === 'passthrough' && plan.mime !== null && plan.targetDims !== null) return { ok: true, bytes, mime: plan.mime, width: plan.targetDims.width, height: plan.targetDims.height, plan };
  const doc = (globalThis as { document?: Document }).document;
  if (doc === undefined || plan.targetDims === null || plan.mime === null) {
    return { ok: false, refusal: { format: plan.format, reason: 'No browser image decoder is available in this context, so the image cannot be oriented/resized safely.', remedy: 'Attach the image from the app window, or convert it to PNG or JPEG at the selected size.' }, plan };
  }
  try {
    const bitmap = await createImageBitmap(new Blob([bytes as BlobPart], { type: plan.mime }));
    const canvas = doc.createElement('canvas'); canvas.width = plan.targetDims.width; canvas.height = plan.targetDims.height;
    const ctx = canvas.getContext('2d'); if (ctx === null) throw new Error('canvas 2d context unavailable');
    drawOriented(ctx, bitmap, plan); bitmap.close();
    const useJpeg = plan.format !== 'png' && plan.sourceDims !== null && Math.max(plan.targetDims.width, plan.targetDims.height) < Math.max(plan.sourceDims.width, plan.sourceDims.height);
    const outBlob = await new Promise<Blob | null>((resolve) => { if (useJpeg) canvas.toBlob(resolve, 'image/jpeg', 0.85); else canvas.toBlob(resolve, 'image/png'); });
    if (outBlob === null) throw new Error('canvas encode failed');
    return { ok: true, bytes: new Uint8Array(await outBlob.arrayBuffer()), mime: useJpeg ? 'image/jpeg' : 'image/png', width: plan.targetDims.width, height: plan.targetDims.height, plan };
  } catch {
    return { ok: false, refusal: { format: plan.format, reason: `The ${plan.format} image could not be decoded in this webview.`, remedy: IMAGE_CONVERT_REMEDY }, plan };
  }
}
