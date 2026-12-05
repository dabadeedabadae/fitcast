export const ASSET_ID = 'imported-male-lowpoly';
export const ASSET_VERSION = 'imported-1';
export const TOPOLOGY_VERSION = 'imported-topo-1';

export interface Landmarks {
  height: number;
  crotch: number;
  hip: number;
  waist: number;
  chest: number;
  armpit: number;
  shoulder_level: number;
  neck_base: number;
}
export interface BodyAsset {
  id: string;
  version: string;
  topologyVersion: string;
  base: Float32Array;
  index: Uint32Array;
  landmarks: Landmarks;
  axis: { y: number; cz: number; halfX: number }[];
  armBand: { low: number; high: number };
  legAxis?: { y: number; cx: number; cz: number }[];
}
