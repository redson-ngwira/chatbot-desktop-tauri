import { createLibrary, defineComponent, Renderer } from '@openuidev/react-lang';
import { useCallback, useMemo, useState, type ReactNode } from 'react';
import { z } from 'zod/v4';
import {
  presentationProgram,
  type Presentation,
  type PresentationBlock,
} from '../../../shared/lib/presentation';
import RichBlock from './RichBlock';

const Response = defineComponent({
  name: 'ChatResponse',
  description:
    'A validated visual response from the Redchats presentation catalog versions 1, 2 and 3.',
  // The full versioned document is validated before program compilation. Keep
  // opaque data here so OpenUI does not reinterpret recursive math trees.
  props: z.object({ title: z.string(), blocks: z.array(z.unknown()) }),
  component: ({ props }) => (
    <div className="visual-content">
      {props.title && <h3>{props.title}</h3>}
      {props.blocks.map((block, index) => (
        <RichBlock
          key={(block as PresentationBlock).id ?? index}
          block={block as PresentationBlock}
        />
      ))}
    </div>
  ),
});
const library = createLibrary({ components: [Response], root: 'ChatResponse' });

export default function OpenUIResponse({
  view,
  fallback,
}: {
  view: Presentation;
  fallback: ReactNode;
}) {
  const program = useMemo(() => presentationProgram(view), [view]);
  const [failed, setFailed] = useState(false);
  const onError = useCallback((errors: { severity?: string }[]) => {
    setFailed(errors.some((error) => error.severity !== 'warning'));
  }, []);
  // There is deliberately no toolProvider, action handler, remote query loader,
  // HTML renderer or executable component supplied to this runtime.
  return failed ? (
    fallback
  ) : (
    <Renderer
      response={program}
      library={library}
      isStreaming={false}
      publishObservability={false}
      onError={onError}
    />
  );
}
