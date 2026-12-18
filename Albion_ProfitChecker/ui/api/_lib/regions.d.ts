// Types of regions.js for the site's TypeScript.
export type RegionId = "eu" | "us" | "asia";

export interface RegionInfo {
  readonly id: RegionId;
  readonly name: string;
  readonly short: string;
  readonly flag: string;
  readonly color: number;
  readonly aodp: string;
  readonly gameinfo: string;
  readonly resetHour: number;
  readonly offered: boolean;
}

export declare const REGIONS: readonly RegionInfo[];
export declare const REGION_IDS: readonly RegionId[];
export declare const OFFERED_IDS: readonly RegionId[];
export declare function isRegionId(value: unknown): value is RegionId;
export declare function regionById(id: string): RegionInfo | undefined;
export declare function aodpBase(id: RegionId): string;
