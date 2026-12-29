// A pair of brass scales: the item with its price on the left, the silver it brings after tax on the right.
// They tip to the side that weighs more and swing until they rest; then nothing is drawn any more.
import { useEffect, useRef } from "react";
import { calm, cutOut, useBox } from "@shared/looks/kit";
import { silver } from "../deals";

const clamp = (low: number, high: number, value: number) => Math.max(low, Math.min(high, value));
const random = (seed: number) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;

type Shape = { cx: number; top: number; arm: number; pan: number; chain: number };

const brass = (id: string, axis: string) =>
  `<linearGradient id="${id}" ${axis}><stop stop-color="#7d5a1f"/><stop offset=".22" stop-color="#d9ad55"/><stop offset=".42" stop-color="#fbe9b0"/><stop offset=".62" stop-color="#cf9f45"/><stop offset="1" stop-color="#6d4a16"/></linearGradient>`;

/** One hanging pan: its chains and inside, what lies in it, its bowl and the figure on it. */
function hanging({ pan: w, chain: h }: Shape, name: string, side: number, inside: string, size: number) {
  const rim = w * 0.13;
  return `<g data-part="${name}"><path d="M0 0L${-w} ${h}M0 0L${w} ${h}M0 0L${side * w * 0.15} ${h + rim}" stroke="#7d5a1f" stroke-width="${Math.max(1.6, w / 52)}"/>
  <ellipse cx="0" cy="${h}" rx="${w}" ry="${rim}" fill="url(#sc-in)"/>${inside}
  <path d="M${-w} ${h}A${w} ${rim} 0 0 0 ${w} ${h}C${w * 0.86} ${h + w * 0.42} ${w * 0.3} ${h + w * 0.5} 0 ${h + w * 0.5}S${-w * 0.86} ${h + w * 0.42} ${-w} ${h}Z" fill="url(#sc-x)"/>
  <path d="M${-w} ${h}A${w} ${rim} 0 0 0 ${w} ${h}" fill="none" stroke="#fdf0c4" stroke-width="3"/>
  <text data-part="${name}-text" y="${h + w * 0.33}" text-anchor="middle" font-family="Marcellus Look" font-size="${size}" fill="#3a2708"></text></g>`;
}

function draw(width: number, height: number, narrow: boolean, id: string): [string, Shape] {
  const cx = width / 2;
  const arm = Math.min(width * 0.3, height * (narrow ? 0.46 : 0.5));
  const u = arm / 330;
  // the name and the profit stand above it; the lower pan stays clear of the ground
  const top = narrow ? 34 : Math.max(74 * u + 8, 146);
  const bottom = height - (narrow ? 12 : 26);
  const bowl = arm * (narrow ? 0.44 : 0.42);
  const shape: Shape = { cx, top, arm, pan: bowl, chain: Math.max(60, Math.min(height * 0.42, bottom - top - arm * 0.28 - bowl * 0.5 - 12)) };
  const { pan, chain } = shape;
  const item = pan * 1.35;
  const text = Math.max(17, 28 * u);
  const svg = `<defs>${brass("sc-x", 'x1="0" x2="1" y1="0" y2="0"')}${brass("sc-y", 'x1="0" x2="0" y1="0" y2="1"')}
  <linearGradient id="sc-in" x1="0" x2="1"><stop stop-color="#8a6222"/><stop offset=".6" stop-color="#e2bb68"/><stop offset="1" stop-color="#f7e2a6"/></linearGradient>
  <radialGradient id="sc-ball" cx=".36" cy=".3" r=".8"><stop stop-color="#fff4cc"/><stop offset=".4" stop-color="#dcae54"/><stop offset="1" stop-color="#6d4a16"/></radialGradient>
  <linearGradient id="sc-coin" x1="0" x2="1"><stop stop-color="#7c858a"/><stop offset=".3" stop-color="#f4f7f8"/><stop offset=".6" stop-color="#b6bfc4"/><stop offset="1" stop-color="#697277"/></linearGradient>
  <radialGradient id="sc-shade"><stop stop-color="#13201a" stop-opacity=".5"/><stop offset="1" stop-color="#13201a" stop-opacity="0"/></radialGradient></defs>
  <ellipse cx="${cx + 14 * u}" cy="${bottom}" rx="${235 * u}" ry="${26 * u}" fill="url(#sc-shade)"/>
  <ellipse data-part="shade-left" cy="${bottom + 2}" rx="${pan}" ry="${17 * u}" fill="url(#sc-shade)" opacity=".5"/><ellipse data-part="shade-right" cy="${bottom + 2}" rx="${pan}" ry="${17 * u}" fill="url(#sc-shade)" opacity=".5"/>
  <path d="M${cx - 150 * u} ${bottom}q0 ${-26 * u} ${40 * u} ${-30 * u}h${220 * u}q${40 * u} ${4 * u} ${40 * u} ${30 * u}Z" fill="url(#sc-x)"/>
  <path d="M${cx - 84 * u} ${bottom - 30 * u}q${60 * u} ${-10 * u} ${66 * u} ${-52 * u}h${36 * u}q${6 * u} ${42 * u} ${66 * u} ${52 * u}Z" fill="url(#sc-x)"/>
  <rect x="${cx - 11 * u}" y="${top}" width="${22 * u}" height="${bottom - top - 78 * u}" fill="url(#sc-x)"/>
  ${[0.32, 0.64].map((part) => `<rect x="${cx - 19 * u}" y="${top + (bottom - top) * part}" width="${38 * u}" height="${12 * u}" rx="${6 * u}" fill="url(#sc-x)"/>`).join("")}
  <path d="M${cx - 62 * u} ${top + 84 * u}A${105 * u} ${105 * u} 0 0 0 ${cx + 62 * u} ${top + 84 * u}" fill="none" stroke="#4b3512" stroke-width="${3 * u}"/>
  ${[-30, -20, -10, 0, 10, 20, 30].map((at) => `<path d="M0 ${98 * u}V${110 * u}" transform="translate(${cx} ${top}) rotate(${at})" stroke="#4b3512" stroke-width="${at ? 2 * u : 4 * u}"/>`).join("")}
  <g data-part="beam"><path d="M${-arm} ${-5 * u}C${-arm * 0.6} ${-8 * u} ${-arm * 0.3} ${-26 * u} 0 ${-26 * u}S${arm * 0.6} ${-8 * u} ${arm} ${-5 * u}V${6 * u}C${arm * 0.6} ${8 * u} ${arm * 0.3} ${17 * u} 0 ${17 * u}S${-arm * 0.6} ${8 * u} ${-arm} ${6 * u}Z" fill="url(#sc-y)"/>
  <path d="M${-4 * u} 0L0 ${96 * u}L${4 * u} 0Z" fill="#b3362b"/><circle cx="${-arm}" r="${12 * u}" fill="url(#sc-ball)"/><circle cx="${arm}" r="${12 * u}" fill="url(#sc-ball)"/></g>
  <circle cx="${cx}" cy="${top}" r="${27 * u}" fill="url(#sc-ball)"/><path d="M${cx - 9 * u} ${top - 25 * u}L${cx} ${top - 66 * u}L${cx + 9 * u} ${top - 25 * u}Z" fill="url(#sc-x)"/><circle cx="${cx}" cy="${top - 68 * u}" r="${9 * u}" fill="url(#sc-ball)"/>
  ${hanging(shape, "left", -1, `<image href="${cutOut(id, true)}" x="${-item / 2}" y="${chain - item * 0.93}" width="${item}" height="${item}" preserveAspectRatio="xMidYMax meet"/>`, text)}
  ${hanging(shape, "right", 1, '<g data-part="coins"></g>', text)}`;
  return [svg, shape];
}

/** The more they pay for each silver of yours, the higher the coins. */
function coins({ pan: w, chain }: Shape, count: number): string {
  const wide = w * 0.29;
  const high = w * 0.088;
  const flat = wide * 0.13;
  const piles = [[-0.62, -0.02, 0.17], [-0.2, 0.03, 0.27], [0.24, 0.03, 0.25], [0.64, -0.02, 0.15], [0.02, -0.07, 0.16]];
  const wobble = random(9);
  let out = "";
  for (const at of [4, 0, 3, 1, 2]) {
    const [px, py, share] = piles[at];
    for (let i = 0; i < Math.max(1, Math.round(count * share)); i += 1) {
      const x = px * w * 0.82 + (wobble() - 0.5) * w * 0.035;
      const y = chain + py * w - i * high;
      out += `<path d="M${x - wide / 2} ${y - high}V${y}A${wide / 2} ${flat} 0 0 0 ${x + wide / 2} ${y}V${y - high}Z" fill="url(#sc-coin)"/><path d="M${x - wide / 2} ${y}A${wide / 2} ${flat} 0 0 0 ${x + wide / 2} ${y}" fill="none" stroke="#545d62"/><ellipse cx="${x}" cy="${y - high}" rx="${wide / 2}" ry="${flat}" fill="#dfe5e8" stroke="#8b9499" stroke-width=".8"/>`;
    }
  }
  return out;
}

export function Scales({ id, cost, brings }: { id: string; cost: number; brings: number }) {
  const [frame, { width, height }] = useBox<HTMLDivElement>();
  const svg = useRef<SVGSVGElement>(null);
  const shape = useRef<Shape | null>(null);
  const swing = useRef({ at: 0, speed: 0, to: 0, running: 0 });
  const part = (name: string) => svg.current?.querySelector<SVGElement>(`[data-part="${name}"]`);

  const pose = () => {
    if (!shape.current) return;
    const { cx, top, arm } = shape.current;
    const { at, speed } = swing.current;
    const turn = (at * Math.PI) / 180;
    const [dx, dy] = [Math.cos(turn) * arm, Math.sin(turn) * arm];
    const lean = clamp(-7, 7, speed * 2.6);
    part("beam")?.setAttribute("transform", `translate(${cx} ${top}) rotate(${at})`);
    part("left")?.setAttribute("transform", `translate(${cx - dx} ${top - dy}) rotate(${lean})`);
    part("right")?.setAttribute("transform", `translate(${cx + dx} ${top + dy}) rotate(${lean})`);
    part("shade-left")?.setAttribute("cx", String(cx - dx));
    part("shade-right")?.setAttribute("cx", String(cx + dx));
  };

  useEffect(() => {
    if (!svg.current || !width || !height) return;
    const [drawing, next] = draw(width, height, width < 560, id);
    svg.current.innerHTML = drawing;
    shape.current = next;
    pose();
  }, [width, height, id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!shape.current) return;
    const left = part("left-text");
    const right = part("right-text");
    if (left) left.textContent = silver(cost);
    if (right) right.textContent = silver(brings);
    const count = String(clamp(4, 42, Math.round((brings / Math.max(1, cost)) * 13)));
    const pile = part("coins");
    if (pile && pile.dataset.count !== count) {
      pile.dataset.count = count;
      pile.innerHTML = coins(shape.current, Number(count));
    }
    const state = swing.current;
    state.to = clamp(-16, 16, Math.atan(((brings - cost) / Math.max(1, cost)) * 1.15) * 16);
    if (calm()) {
      state.at = state.to;
      state.speed = 0;
      pose();
      return;
    }
    if (state.running) return;
    const step = () => {
      state.speed = (state.speed + (state.to - state.at) * 0.018) * 0.93;
      state.at += state.speed;
      const resting = Math.abs(state.speed) < 0.002 && Math.abs(state.to - state.at) < 0.01;
      pose();
      state.running = resting ? 0 : requestAnimationFrame(step);
    };
    state.running = requestAnimationFrame(step);
  }, [cost, brings, width, height, id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => cancelAnimationFrame(swing.current.running), []);

  return (
    <div className="sc-frame" ref={frame}>
      <svg ref={svg} width={width} height={height} role="img" aria-label={`Scales: ${silver(cost)} silver for the item, ${silver(brings)} from the Black Market after tax`} />
    </div>
  );
}
