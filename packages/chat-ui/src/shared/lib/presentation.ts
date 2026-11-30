import { presentationSchema, type Presentation } from './presentation/schema';
export { blockSchema, curveSchema, stateSchema } from './presentation/schema';
export type {
  Presentation,
  PresentationBlock,
  PresentationImage,
  PresentationCurve,
  PresentationState,
  WidgetState,
} from './presentation/schema';
export function parsePresentation(raw: unknown): Presentation | undefined {
  try {
    if (typeof raw === 'string') {
      if (raw.length > 1200000) return;
      raw = JSON.parse(raw);
    }
    if (JSON.stringify(raw)?.length > 1200000) return;
    const result = presentationSchema.safeParse(raw);
    return result.success ? result.data : undefined;
  } catch {
    return;
  }
}
export function presentationProgram(view: Presentation): string {
  const literal = (value: unknown) =>
    JSON.stringify(value)
      .replace(/</g, '\\u003c')
      .replace(/>/g, '\\u003e')
      .replace(/\u2028/g, '\\u2028')
      .replace(/\u2029/g, '\\u2029');
  return `root = ChatResponse(${literal(view.version === 1 ? view.title : '')}, ${literal(view.blocks)})`;
}

export type { TopicCard, VideoCard, PlaceCard } from './presentation/discovery';
