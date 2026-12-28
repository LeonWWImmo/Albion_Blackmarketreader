import type { RegionId } from "@shared/region/regions";

export type IslandsPlayer = { id: string; token: () => string };
export type IslandsHandle = {
  /** Who is signed in, or null; call it once it is known and whenever it changes. */
  setUser(user: IslandsPlayer | null): Promise<void>;
  close(): void;
};
export function openIslands(root: HTMLElement, bar: HTMLElement, region: RegionId, pickRegion: (region: RegionId) => void): IslandsHandle;
