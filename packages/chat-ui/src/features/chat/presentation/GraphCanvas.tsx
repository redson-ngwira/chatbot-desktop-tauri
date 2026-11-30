import JXG from 'jsxgraph';
import { useEffect, useId, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, ArrowUp, ArrowDown, Minus, Plus, RotateCcw } from 'lucide-react';
import type { PresentationCurve } from '../../../shared/lib/presentation';
import { evaluateMath, validBounds } from '../../../shared/lib/presentation/math';
import { curveColors } from './graphColors';
interface Props {
  curves: (PresentationCurve | null)[];
  hidden: number[];
  bounds: number[];
  initialBounds: number[];
  onBounds: (bounds: number[]) => void;
  onProbe: (x: number | null) => void;
}
export default function GraphCanvas(props: Props) {
  const id = 'graph-' + useId().replace(/:/g, ''),
    host = useRef<HTMLDivElement>(null),
    board = useRef<JXG.Board | null>(null),
    latest = useRef(props),
    lastBounds = useRef(props.bounds),
    frame = useRef<number | undefined>(undefined);
  latest.current = props;
  const [failure, setFailure] = useState(false);
  useEffect(() => {
    if (!host.current) return;
    let chart: JXG.Board | null = null,
      resize: ResizeObserver | undefined;
    try {
      chart = JXG.JSXGraph.initBoard(id, {
        boundingbox: latest.current.bounds as [number, number, number, number],
        axis: true,
        grid: true,
        showCopyright: false,
        showNavigation: false,
        keepaspectratio: false,
        pan: { enabled: true, needShift: true, needTwoFingers: true },
        zoom: { wheel: true, needShift: true, min: 1e-4, max: 1e5 },
        maxBoundingBox: [-1e6, 1e6, 1e6, -1e6],
        description:
          'Interactive function graph. Shift-drag to pan, Shift-scroll to zoom. Use the buttons and coordinate input for keyboard access.',
      });
      board.current = chart;
      chart.on('boundingbox', () => {
        const bounds = board.current?.getBoundingBox();
        if (
          bounds &&
          validBounds(bounds) &&
          bounds.some((v, i) => Math.abs(v - lastBounds.current[i]) > 1e-9)
        ) {
          lastBounds.current = bounds;
          latest.current.onBounds(bounds);
        }
      });
      if (typeof ResizeObserver !== 'undefined') {
        resize = new ResizeObserver((entries) => {
          const box = entries[0]?.contentRect;
          if (board.current && box && box.width > 0 && box.height > 0)
            board.current.resizeContainer(box.width, box.height, true, true);
        });
        resize.observe(host.current);
      }
    } catch {
      setFailure(true);
    }
    return () => {
      resize?.disconnect();
      if (frame.current !== undefined) cancelAnimationFrame(frame.current);
      if (chart) JXG.JSXGraph.freeBoard(chart);
      board.current = null;
    };
  }, [id]);
  useEffect(() => {
    const chart = board.current;
    if (!chart) return;
    const plots: JXG.GeometryElement[] = [];
    try {
      chart.suspendUpdate();
      props.curves.forEach((curve, index) => {
        if (!curve) return;
        const attributes = {
          strokeColor: curveColors[index % curveColors.length],
          strokeWidth: 2,
          visible: !props.hidden.includes(index),
          highlight: false,
          doAdvancedPlot: true,
          recursionDepthHigh: 8,
          recursionDepthLow: 5,
          numberPointsHigh: 512,
          numberPointsLow: 128,
        };
        plots.push(
          chart.create(
            'functiongraph',
            [
              (x: number) => {
                const value = evaluateMath(curve.tree, x);
                return Number.isFinite(value) && Math.abs(value) <= 1e12 ? value : NaN;
              },
            ],
            attributes,
          ),
        );
      });
      chart.unsuspendUpdate();
    } catch {
      chart.unsuspendUpdate();
      setFailure(true);
    }
    return () => {
      if (board.current === chart) for (const plot of plots) chart.removeObject(plot);
    };
  }, [props.curves, props.hidden]);
  useEffect(() => {
    const chart = board.current;
    if (!chart || !validBounds(props.bounds)) return;
    const current = chart.getBoundingBox();
    if (props.bounds.some((v, i) => Math.abs(v - current[i]) > 1e-9)) {
      lastBounds.current = props.bounds;
      chart.setBoundingBox(props.bounds as [number, number, number, number], false);
    }
  }, [props.bounds]);
  return (
    <div className="graph-canvas-wrap">
      {failure && (
        <p className="graph-error" role="status">
          The interactive plot could not load. The equations and coordinate inspector remain
          available.
        </p>
      )}
      <div
        id={id}
        className="graph-host"
        ref={host}
        aria-label="Function graph"
        role="img"
        onPointerMove={(event) => {
          if (frame.current !== undefined) return;
          const native = event.nativeEvent;
          frame.current = requestAnimationFrame(() => {
            frame.current = undefined;
            const coords = board.current?.getUsrCoordsOfMouse(native);
            if (coords && Number.isFinite(coords[0])) latest.current.onProbe(coords[0]);
          });
        }}
      />
      <div className="graph-controls">
        {[
          { label: 'Pan left', dx: -0.2, dy: 0, Icon: ArrowLeft },
          { label: 'Pan right', dx: 0.2, dy: 0, Icon: ArrowRight },
          { label: 'Pan up', dx: 0, dy: 0.2, Icon: ArrowUp },
          { label: 'Pan down', dx: 0, dy: -0.2, Icon: ArrowDown },
        ].map(({ label, dx, dy, Icon }) => (
          <button
            type="button"
            key={label}
            className="icon-button"
            aria-label={label}
            onClick={() => {
              const chart = board.current;
              if (!chart) return;
              const [l, t, r, b] = chart.getBoundingBox();
              const x = (r - l) * dx,
                y = (t - b) * dy;
              const bounds = [l + x, t + y, r + x, b + y];
              if (validBounds(bounds))
                chart.setBoundingBox(bounds as [number, number, number, number], false);
            }}
          >
            <Icon size={14} />
          </button>
        ))}
        <button
          type="button"
          className="icon-button"
          aria-label="Zoom in"
          onClick={() => board.current?.zoomIn()}
        >
          <Plus size={16} />
        </button>
        <button
          type="button"
          className="icon-button"
          aria-label="Zoom out"
          onClick={() => board.current?.zoomOut()}
        >
          <Minus size={16} />
        </button>
        <button
          type="button"
          className="icon-button"
          aria-label="Reset graph view"
          onClick={() => {
            lastBounds.current = props.initialBounds;
            board.current?.setBoundingBox(
              props.initialBounds as [number, number, number, number],
              false,
            );
            props.onBounds(props.initialBounds);
          }}
        >
          <RotateCcw size={15} />
        </button>
      </div>
    </div>
  );
}
