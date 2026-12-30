export type Island = {
  /** a trip through these cities to `end`: returns the order they are visited in */
  route(cities: number[], end: number): number[];
  /** every road these trades use */
  links(pairs: Array<[number, number]>): void;
  /** moves the picture by so many pixels, away from what lies over it, and closer */
  shift(offset: [number, number], zoom?: number): void;
  stop(): void;
};
/** `onFrame` gets where each city stands on the canvas, in pixels. */
export function island(canvas: HTMLCanvasElement, options: { onFrame?: (places: Array<[number, number]>) => void }): Island;
