// A measuring tape to pull the price onto the one you see in the game; the field above it takes it typed.
// Green: every price that still earns something.
import { useRef, type KeyboardEvent, type PointerEvent } from "react";
import { useBox } from "@shared/looks/kit";
import { short } from "../deals";

const GAP = 9;

export function PriceTape({ price, limit, around, onPrice }: { price: number; limit: number; around: number; onPrice: (price: number) => void }) {
  const [frame, { width }] = useBox<HTMLDivElement>();
  const drag = useRef<{ x: number; price: number } | null>(null);
  const step = Math.max(1, 10 ** Math.floor(Math.log10(Math.max(10, around))) / 100);
  const set = (next: number) => onPrice(Math.max(1, Math.round(next)));
  const middle = width / 2;
  const place = (value: number) => middle + ((value - price) / step) * GAP;
  const first = Math.max(0, Math.ceil(price / step - middle / GAP));
  const marks = Array.from({ length: Math.max(0, Math.floor(price / step + middle / GAP) - first + 1) }, (_, i) => first + i);

  const onDown = (event: PointerEvent<HTMLDivElement>) => {
    drag.current = { x: event.clientX, price };
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const onKey = (event: KeyboardEvent) => {
    const by = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[event.key];
    if (!by) return;
    event.preventDefault();
    event.stopPropagation();
    set(price + by * step);
  };
  return (
    <div
      ref={frame}
      className="sg-tape"
      role="slider"
      tabIndex={0}
      aria-label="Price in the city"
      aria-valuemin={1}
      aria-valuemax={Math.round(limit * 3)}
      aria-valuenow={price}
      onKeyDown={onKey}
      onPointerDown={onDown}
      onPointerMove={(event) => drag.current && set(drag.current.price - ((event.clientX - drag.current.x) / GAP) * step)}
      onPointerUp={() => (drag.current = null)}
      onPointerCancel={() => (drag.current = null)}
    >
      <svg width={width} height={72} aria-hidden="true">
        <rect width={Math.max(0, Math.min(width, place(limit)))} height={72} className="sg-tape-good" />
        {marks.map((mark) => (
          <path key={mark} d={`M${place(mark * step)} 0V${mark % 10 ? (mark % 5 ? 14 : 22) : 32}`} strokeWidth={mark % 10 ? 1.2 : 2.4} />
        ))}
        {marks.filter((mark) => mark % 10 === 0).map((mark) => (
          <text key={mark} x={place(mark * step)} y={55} textAnchor="middle">{short(mark * step)}</text>
        ))}
        <path d={`M${place(limit)} 0V72`} className="sg-tape-limit" />
      </svg>
    </div>
  );
}
