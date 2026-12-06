import { useCallback, useEffect, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { useTranslation } from '../../../i18n/LanguageContext';
import type { Stroke } from '../types';
import { CANVAS_SIZE, PEN_COLOURS, PEN_WIDTHS } from '../types';

/** Points closer than this (in 0..1000 units) are dropped: keeps drawings small in the DB. */
const MIN_STEP = 4;

interface DrawCanvasProps {
  strokes: Stroke[];
  onChange: (strokes: Stroke[]) => void;
  disabled?: boolean;
}

function paint(ctx: CanvasRenderingContext2D, stroke: Stroke, scale: number) {
  const p = stroke.p;
  if (p.length < 2) return;
  ctx.strokeStyle = PEN_COLOURS[stroke.c] ?? PEN_COLOURS[0];
  ctx.lineWidth = (PEN_WIDTHS[stroke.w] ?? PEN_WIDTHS[0]) * scale;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(p[0] * scale, p[1] * scale);
  if (p.length === 2) ctx.lineTo(p[0] * scale + 0.1, p[1] * scale);
  for (let i = 2; i + 1 < p.length; i += 2) ctx.lineTo(p[i] * scale, p[i + 1] * scale);
  ctx.stroke();
}

/** Phone drawing pad. Raw pointer events (repo convention), strokes on a 0..1000 square. */
export function DrawCanvas({ strokes, onChange, disabled = false }: DrawCanvasProps) {
  const { t } = useTranslation();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const liveRef = useRef<Stroke | null>(null);
  const [colour, setColour] = useState(0);
  const [width, setWidth] = useState(1);

  const redraw = useCallback(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const scale = canvas.width / CANVAS_SIZE;
    ctx.fillStyle = '#fffdf6';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    for (const s of strokes) paint(ctx, s, scale);
    if (liveRef.current) paint(ctx, liveRef.current, scale);
  }, [strokes]);

  // Match the backing store to the displayed size (crisp on high-DPI phones).
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const resize = () => {
      const side = Math.round(canvas.getBoundingClientRect().width * window.devicePixelRatio);
      if (side > 0 && canvas.width !== side) {
        canvas.width = side;
        canvas.height = side;
      }
      redraw();
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    return () => observer.disconnect();
  }, [redraw]);

  const toUnits = (e: ReactPointerEvent<HTMLCanvasElement>): [number, number] => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * CANVAS_SIZE;
    const y = ((e.clientY - rect.top) / rect.height) * CANVAS_SIZE;
    const clamp = (v: number) => Math.round(Math.min(CANVAS_SIZE, Math.max(0, v)));
    return [clamp(x), clamp(y)];
  };

  const onPointerDown = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (disabled) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    liveRef.current = { c: colour, w: width, p: toUnits(e) };
    redraw();
  };

  const onPointerMove = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const live = liveRef.current;
    if (!live) return;
    const [x, y] = toUnits(e);
    const n = live.p.length;
    if (Math.hypot(x - live.p[n - 2], y - live.p[n - 1]) < MIN_STEP) return;
    live.p.push(x, y);
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const scale = canvas.width / CANVAS_SIZE;
    // Draw just the new segment; a full redraw per move is too slow on older phones.
    paint(ctx, { ...live, p: live.p.slice(-4) }, scale);
  };

  const onPointerUp = () => {
    const live = liveRef.current;
    if (!live) return;
    liveRef.current = null;
    onChange([...strokes, live]);
  };

  return (
    <div className="sb-pad">
      <canvas
        ref={canvasRef}
        className="sb-pad-canvas"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      />
      <div className="sb-pad-tools">
        <div className="sb-pad-colours">
          {PEN_COLOURS.map((c, i) => (
            <button
              key={c}
              type="button"
              className={`sb-swatch ${colour === i ? 'sb-swatch-on' : ''}`}
              style={{ background: c }}
              onClick={() => setColour(i)}
              aria-label={c}
            />
          ))}
        </div>
        <div className="sb-pad-row">
          {PEN_WIDTHS.map((w, i) => (
            <button
              key={w}
              type="button"
              className={`sb-width ${width === i ? 'sb-width-on' : ''}`}
              onClick={() => setWidth(i)}
              aria-label={`${w}`}
            >
              <span style={{ width: 4 + i * 6, height: 4 + i * 6 }} />
            </button>
          ))}
          <button type="button" className="sb-tool" disabled={disabled || strokes.length === 0} onClick={() => onChange(strokes.slice(0, -1))}>
            {t('sketch.undo')}
          </button>
          <button type="button" className="sb-tool" disabled={disabled || strokes.length === 0} onClick={() => onChange([])}>
            {t('sketch.clear')}
          </button>
        </div>
      </div>
    </div>
  );
}
