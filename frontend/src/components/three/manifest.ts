import manifest from "./levels.manifest.json";
import type { LevelId, OrganId } from "@/types/opas";

export type Quality = "hd" | "lite";
type Vec3 = [number, number, number];

export interface AnatomyLevel {
  id: LevelId;
  label: string;
  urls: Record<Quality, string>;
  triangles: Record<Quality, number>;
  nodes: { name: string; compartment: OrganId | null; min: Vec3; max: Vec3 }[];
}

export const MODEL_CREDIT: string = manifest.credit;
export const LEVELS = manifest.levels as unknown as AnatomyLevel[];

/** The one layer that contains an organ. */
export function organLevel(organ: OrganId): LevelId | undefined {
  return LEVELS.find((l) => l.nodes.some((n) => n.compartment === organ))?.id;
}

/** Box around every part of an organ, in metres. */
export function organBounds(organ: OrganId): { min: Vec3; max: Vec3 } | undefined {
  const parts = LEVELS.flatMap((l) => l.nodes).filter((n) => n.compartment === organ);
  if (parts.length === 0) return undefined;
  const pick = (key: "min" | "max", f: (...v: number[]) => number) =>
    [0, 1, 2].map((i) => f(...parts.map((p) => p[key][i]))) as Vec3;
  return { min: pick("min", Math.min), max: pick("max", Math.max) };
}
