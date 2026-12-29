// Types of dailyFill.js for the site's TypeScript.

/** The daily files: id -> city -> cheapest sell order (no buy orders), and when they were made (minutes since 1970). */
export type DailyPrices = {
  at: number;
  prices: Map<string, Record<string, number>>;
  /** the Black Market: [bought a day, average price] */
  sales?: Map<string, [number, number]>;
};

type CityRows = { generatedAt?: string; items?: Array<{ itemId?: string; prices?: Record<string, number> }> };
type ArtefactRows = { generatedAt?: string; items?: Array<{ itemId?: string; city?: string; price?: number }> };
type SalesRows = { items?: Array<[string, number, number]> };

export declare function isDailyAt(at: number): boolean;
export declare function dailyFromFiles(results: CityRows, materials: CityRows, artefacts: ArtefactRows, blackMarket?: SalesRows): DailyPrices;
export declare function withSales<T extends { locations: string[]; volume: object }>(snap: T, daily: DailyPrices | null | undefined): T;
export declare function fillSnapshot<T extends { locations: string[]; prices: object; volume: object }>(
  snap: T,
  daily: DailyPrices | null,
  options: { maxAgeH: number; now: number; live?: boolean }
): T;
