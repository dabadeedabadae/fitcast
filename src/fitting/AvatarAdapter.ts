import type * as THREE from 'three';

export const AVATAR_CONVENTIONS = {
  units: 'meters',
  up: '+y',
  forward: '+z',
  origin: 'feet_center_on_floor',
  neutralPose: 'standing_arms_down',
} as const;

export interface AvatarParamSpec {
  name: string;
  min: number;
  max: number;
  default: number;
  label: string;
}

export interface AvatarLandmark {
  name: AvatarLandmarkName;
  position: [number, number, number];
}

export type AvatarLandmarkName =
  | 'head_top'
  | 'neck_base'
  | 'shoulder_left'
  | 'shoulder_right'
  | 'armpit_left'
  | 'armpit_right'
  | 'chest_center'
  | 'waist_center'
  | 'hip_center'
  | 'crotch'
  | 'wrist_left'
  | 'wrist_right'
  | 'knee_left'
  | 'knee_right'
  | 'floor_center';

export type AvatarRegionName = 'head' | 'neck' | 'torso' | 'arm_left' | 'arm_right' | 'leg_left' | 'leg_right' | 'foot_left' | 'foot_right';

export interface AvatarSurfaceRegion {
  name: AvatarRegionName;
  triangleStart: number;
  triangleCount: number;
}

export interface AvatarSurface {
  positions: Float32Array;
  normals: Float32Array;
  indices: Uint32Array;
  regions: AvatarSurfaceRegion[];
}

export interface AvatarChangeEvent {
  adapterId: string;
  changedParams: string[];
  surfaceVersion: number;
}

export interface AvatarAdapter {
  readonly id: string;
  readonly version: string;
  readonly kind: 'test' | 'production';
  readonly conventions: typeof AVATAR_CONVENTIONS;

  getParamSpec(): AvatarParamSpec[];
  getParams(): Record<string, number>;
  setParams(partial: Record<string, number>): void;

  getSurfaceVersion(): number;
  getSurface(): AvatarSurface;
  getLandmarks(): AvatarLandmark[];
  getLandmark(name: AvatarLandmarkName): AvatarLandmark;

  getBones(): null | { names: string[] };

  onChange(cb: (e: AvatarChangeEvent) => void): () => void;

  createDisplayObject?(): THREE.Object3D;

  dispose(): void;
}
