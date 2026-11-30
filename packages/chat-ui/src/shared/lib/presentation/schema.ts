import { z } from 'zod/v4';
import { validMathTree, validBounds, type MathNode } from './math';
import { text, title, imageSchema } from './common';
export { imageSchema } from './common';
import { topicSchema, videoSchema, placeSchema, centerSchema } from './discovery';
export const curveSchema = z
  .object({ expression: text(240), label: title, tree: z.custom<MathNode>(validMathTree) })
  .strict();
export const widgetSchema = z
  .object({
    overrides: z.record(z.string().regex(/^[0-5]$/), text(240)).optional(),
    index: z.number().int().min(0).max(19).optional(),
    answers: z.array(z.number().int().min(-1).max(5)).max(20).optional(),
    revealed: z.array(z.boolean()).max(20).optional(),
    hidden: z.array(z.number().int().min(0).max(9)).max(10).optional(),
    bounds: z.array(z.number()).length(4).refine(validBounds).optional(),
    expressions: z.array(text(240)).max(4).optional(),
  })
  .strict();
export const stateSchema = z
  .object({
    revision: z.number().int().min(0).max(1000001),
    blocks: z.record(z.string().regex(/^b\d{1,2}$/), widgetSchema),
  })
  .strict();
export const blockSchema = z
  .object({
    id: z
      .string()
      .regex(/^b\d{1,2}$/)
      .optional(),
    type: z.enum([
      'markdown',
      'table',
      'comparison',
      'metrics',
      'bar_chart',
      'function_graph',
      'quiz',
      'image_gallery',
      'steps',
      'topic_cards',
      'video_cards',
      'map',
      'choice_form',
    ]),
    title,
    choices: z
      .array(
        z
          .object({
            prompt: text(500).refine((v) => !!v.trim()),
            options: z
              .array(text(200).refine((v) => !!v.trim()))
              .min(2)
              .max(6),
          })
          .strict(),
      )
      .min(1)
      .max(4)
      .optional(),
    quizMode: z.enum(['inline', 'step']).optional(),
    layout: z.enum(['grid', 'mosaic']).optional(),
    topics: z.array(topicSchema).min(1).max(6).optional(),
    videos: z.array(videoSchema).min(1).max(8).optional(),
    places: z.array(placeSchema).max(12).optional(),
    center: centerSchema.optional(),
    zoom: z.number().int().min(1).max(18).optional(),
    text: text(12000).optional(),
    columns: z.array(title).min(1).max(10).optional(),
    rows: z
      .array(z.array(text(2000)).min(1).max(10))
      .min(1)
      .max(120)
      .optional(),
    labels: z.array(title).min(1).max(24).optional(),
    values: z.array(z.number().finite().min(-1e15).max(1e15)).min(1).max(24).optional(),
    unit: text(32).optional(),
    curves: z.array(curveSchema).min(1).max(6).optional(),
    bounds: z.array(z.number()).length(4).refine(validBounds).optional(),
    questions: z
      .array(
        z
          .object({
            prompt: text(1500).refine((v) => !!v.trim()),
            options: z
              .array(text(600).refine((v) => !!v.trim()))
              .min(2)
              .max(6),
            answer: z.number().int().min(0).max(5),
            explanation: text(2000).refine((v) => !!v.trim()),
            hint: text(600).optional(),
          })
          .strict(),
      )
      .min(1)
      .max(20)
      .optional(),
    images: z.array(imageSchema).min(1).max(8).optional(),
    steps: z
      .array(
        z
          .object({
            title,
            text: text(3000).refine((value) => !!value.trim()),
            image: imageSchema.optional(),
          })
          .strict(),
      )
      .min(1)
      .max(12)
      .optional(),
  })
  .strict();
export const presentationSchema = z
  .object({
    id: z.string().length(32).optional(),
    version: z.union([z.literal(1), z.literal(2), z.literal(3)]),
    title,
    blocks: z.array(blockSchema).min(1).max(24),
    fallback: text(96000),
    state: stateSchema.optional(),
  })
  .strict()
  .superRefine((view, ctx) => {
    const bad = () => ctx.addIssue({ code: 'custom', message: 'Inconsistent response data' });
    if (
      view.version === 1 &&
      (view.blocks.length > 8 ||
        view.blocks.some((b) => !['table', 'comparison', 'metrics', 'bar_chart'].includes(b.type)))
    )
      bad();
    if (view.version >= 2 && (!view.id || view.blocks.some((b, i) => b.id !== `b${i}`))) bad();
    let cards = 0;
    if (
      view.version < 3 &&
      view.blocks.some((b) => ['topic_cards', 'video_cards', 'map'].includes(b.type))
    )
      bad();
    let curves = 0,
      questions = 0,
      images = 0,
      extras = 0;
    for (const b of view.blocks) {
      const groups = [
        !!b.text,
        !!(b.columns?.length || b.rows?.length || b.labels?.length || b.values?.length || b.unit),
        !!(b.curves?.length || b.bounds?.length),
        !!(b.questions?.length || b.quizMode),
        !!(b.images?.length || b.layout),
        !!b.steps?.length,
        !!b.topics?.length,
        !!b.videos?.length,
        !!(b.places?.length || b.center || b.zoom),
        !!b.choices?.length,
      ];
      const group = {
        markdown: 0,
        table: 1,
        comparison: 1,
        metrics: 1,
        bar_chart: 1,
        function_graph: 2,
        quiz: 3,
        image_gallery: 4,
        steps: 5,
        topic_cards: 6,
        video_cards: 7,
        map: 8,
        choice_form: 9,
      }[b.type];
      if (groups.some((present, i) => present && i !== group)) bad();
      if (
        b.type === 'choice_form' &&
        (!b.choices?.length ||
          b.choices.some((q) => new Set(q.options.map((o) => o.trim())).size !== q.options.length))
      )
        bad();
      if (b.type === 'markdown' && !b.text?.trim()) bad();
      if (
        (b.type === 'table' || b.type === 'comparison') &&
        (!b.columns?.length ||
          !b.rows?.length ||
          b.rows.some((r) => r.length !== b.columns!.length) ||
          b.labels ||
          b.values ||
          b.unit)
      )
        bad();
      if (
        (b.type === 'metrics' || b.type === 'bar_chart') &&
        (!b.labels?.length || b.labels.length !== b.values?.length || b.columns || b.rows)
      )
        bad();
      if (b.type === 'function_graph' && (!b.curves?.length || !b.bounds)) bad();
      if (
        b.type === 'quiz' &&
        (!b.questions?.length ||
          b.questions.some(
            (q) =>
              q.answer >= q.options.length ||
              new Set(q.options.map((v) => v.trim())).size !== q.options.length,
          ))
      )
        bad();
      if (b.type === 'topic_cards' && !b.topics?.length) bad();
      if (b.type === 'video_cards' && !b.videos?.length) bad();
      if (b.type === 'map' && (!b.center || !b.zoom)) bad();
      cards += (b.topics?.length ?? 0) + (b.videos?.length ?? 0) + (b.places?.length ?? 0);
      images += b.topics?.filter((t) => t.image).length ?? 0;
      if (b.type === 'image_gallery' && !b.images?.length) bad();
      if (b.type === 'steps' && !b.steps?.length) bad();
      curves += b.curves?.length ?? 0;
      questions += b.questions?.length ?? 0;
      images += (b.images?.length ?? 0) + (b.steps?.filter((s) => s.image).length ?? 0);
      const state = b.id ? view.state?.blocks[b.id] : undefined;
      if (state) {
        extras += state.expressions?.length ?? 0;
        if (b.type === 'quiz') {
          if (
            (state.index ?? 0) >= (b.questions?.length ?? 0) ||
            state.answers?.length !== b.questions?.length ||
            state.revealed?.length !== b.questions?.length ||
            state.hidden?.length ||
            state.bounds ||
            state.expressions?.length ||
            Object.keys(state.overrides ?? {}).length ||
            state.answers?.some(
              (a, i) => a >= b.questions![i].options.length || (state.revealed?.[i] && a < 0),
            )
          )
            bad();
        } else if (b.type === 'function_graph') {
          if (Object.keys(state.overrides ?? {}).some((i) => Number(i) >= (b.curves?.length ?? 0)))
            bad();
          if (
            state.index ||
            state.answers?.length ||
            state.revealed?.length ||
            state.hidden?.some(
              (i) => i >= (b.curves?.length ?? 0) + (state.expressions?.length ?? 0),
            )
          )
            bad();
        } else bad();
      }
    }
    if (cards > 32 || curves > 24 || questions > 40 || images > 32 || extras > 8) bad();
    if (
      view.state &&
      Object.keys(view.state.blocks).some((id) => !view.blocks.some((b) => b.id === id))
    )
      bad();
  });
export type Presentation = z.infer<typeof presentationSchema>;
export type PresentationBlock = z.infer<typeof blockSchema>;
export type PresentationImage = z.infer<typeof imageSchema>;
export type PresentationCurve = z.infer<typeof curveSchema>;
export type WidgetState = z.infer<typeof widgetSchema>;
export type PresentationState = z.infer<typeof stateSchema>;
