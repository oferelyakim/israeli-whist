import type { Drawing, Stroke } from '../types';
import { CANVAS_SIZE, PEN_COLOURS, PEN_WIDTHS } from '../types';

function strokePath(points: readonly number[]): string {
  if (points.length < 2) return '';
  let d = `M${points[0]} ${points[1]}`;
  if (points.length === 2) return `${d}l0.1 0`; // a dot
  for (let i = 2; i + 1 < points.length; i += 2) d += `L${points[i]} ${points[i + 1]}`;
  return d;
}

function strokeKey(stroke: Stroke, index: number): string {
  return `${index}:${stroke.p.length}`;
}

interface DrawingViewProps {
  drawing: Drawing | undefined;
  /** Replay the strokes one after another, as if being drawn. */
  animate?: boolean;
  className?: string;
}

/** Renders a drawing as SVG. With `animate`, each stroke draws itself in order. */
export function DrawingView({ drawing, animate = false, className }: DrawingViewProps) {
  const strokes = drawing?.strokes ?? [];
  const perStroke = strokes.length > 0 ? Math.min(0.5, 6 / strokes.length) : 0;

  return (
    <svg
      className={`sb-drawing ${className ?? ''}`}
      viewBox={`0 0 ${CANVAS_SIZE} ${CANVAS_SIZE}`}
      preserveAspectRatio="xMidYMid meet"
      role="img"
    >
      <rect x="0" y="0" width={CANVAS_SIZE} height={CANVAS_SIZE} fill="#fffdf6" />
      {strokes.map((stroke, i) => (
        <path
          key={strokeKey(stroke, i)}
          d={strokePath(stroke.p ?? [])}
          fill="none"
          stroke={PEN_COLOURS[stroke.c] ?? PEN_COLOURS[0]}
          strokeWidth={PEN_WIDTHS[stroke.w] ?? PEN_WIDTHS[0]}
          strokeLinecap="round"
          strokeLinejoin="round"
          pathLength={animate ? 1 : undefined}
          className={animate ? 'sb-stroke-anim' : undefined}
          style={animate ? { animationDelay: `${i * perStroke}s`, animationDuration: `${Math.max(perStroke, 0.15)}s` } : undefined}
        />
      ))}
    </svg>
  );
}
