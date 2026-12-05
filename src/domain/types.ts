export type GarmentCategory = 'tshirt' | 'pants' | 'skirt' | 'other';

export const GARMENT_CATEGORIES: readonly GarmentCategory[] = ['tshirt', 'pants', 'skirt', 'other'];

export type Provenance = 'default' | 'estimated' | 'user_measured' | 'user_adjusted';

export interface Sourced<T> {
  value: T;
  source: Provenance;
  score?: number;
  note?: string;
}

export function sourced<T>(value: T, source: Provenance, extra: { score?: number; note?: string } = {}): Sourced<T> {
  const out: Sourced<T> = { value, source };
  if (extra.score !== undefined) out.score = extra.score;
  if (extra.note !== undefined) out.note = extra.note;
  return out;
}

export interface CategorySuggestion {
  category: GarmentCategory;
  score: number;
  providerId: string;
  providerVersion: string;
}

export interface CategoryState {
  suggestions: CategorySuggestion[];
  confirmed: GarmentCategory | null;
  manual: boolean;
}

export interface PhotoRef {
  id: string;
  side: 'front' | 'back' | 'unknown';
  original: { width: number; height: number; mimeType: string; byteLength: number; fileName?: string };
  normalized: null | {
    width: number;
    height: number;
    toOriginal: [number, number, number, number, number, number, number, number, number];
  };
}

export interface MaskRef {
  id: string;
  photoId: string;
  width: number;
  height: number;
  source: Provenance;
  confirmed: boolean;
  providerId?: string;
  providerVersion?: string;
}

export type TShirtLandmarkName =
  | 'shoulder_left'
  | 'shoulder_right'
  | 'armpit_left'
  | 'armpit_right'
  | 'cuff_left_top'
  | 'cuff_left_bottom'
  | 'cuff_right_top'
  | 'cuff_right_bottom'
  | 'neck_left'
  | 'neck_right'
  | 'neck_front_bottom'
  | 'hem_left'
  | 'hem_right';

export interface Landmark {
  name: string;
  x: number;
  y: number;
  source: Provenance;
  score?: number;
  status: 'ok' | 'uncertain' | 'unknown';
}

export type ScaleSource =
  | { kind: 'none' }
  | { kind: 'user_measured'; lengthCm?: number; flatWidthCm?: number }
  | { kind: 'reference_object'; note: string; pxPerCm: number };

export type GarmentParams = Record<string, Sourced<number>>;

export interface TextureRef {
  id: string;
  kind: 'uv_raw' | 'uv_color_corrected' | 'uv_pixelated' | 'checker';
  width: number;
  height: number;
  coveredIslands: string[];
  conditionalIslands: string[];
  processingVersion: number;
}

export type StageStatus = 'idle' | 'running' | 'success' | 'error' | 'cancelled';

export interface StageResult<T> {
  status: StageStatus;
  inputVersion: string;
  value: T | null;
  error?: string;
}

export interface AvatarCompatibility {
  avatarId: string;
  avatarVersion: string;
  avatarKind: 'test' | 'production';
  fit: 'unknown' | 'ok' | 'out_of_range' | 'incompatible';
}

export interface GarmentRecord {
  schemaVersion: number;
  id: string;
  createdAt: string;
  updatedAt: string;

  category: CategoryState;

  template: null | { templateId: string; templateVersion: string; topologyVersion: string };

  photos: PhotoRef[];
  masks: MaskRef[];
  landmarks: Landmark[];

  params: GarmentParams;
  scale: ScaleSource;

  textures: TextureRef[];

  tags: string[];
  baseColor: Sourced<string> | null;

  processingVersion: number;
  avatar: AvatarCompatibility | null;
  fit?: FitRecord | null;
}

export interface FitRecord {
  bodyId: string;
  bodyVersion: string;
  bodyPreset: string | null;
  anchor: 'chest' | 'shoulder';
  scale: number;
  offset: [number, number, number];
  fitToBody: boolean;
  fitAdjust: { name: string; from: number; to: number; reason: string }[];
  rings: { ring: string; status: 'tight' | 'ok' | 'loose' | 'free'; clearance: number | null }[];
  status: 'ok' | 'tight' | 'intersects';
  pushedVertices: number;
  checksPassed: boolean;
}

export function createEmptyGarmentRecord(id: string, now: Date = new Date()): GarmentRecord {
  const iso = now.toISOString();
  return {
    schemaVersion: 1,
    id,
    createdAt: iso,
    updatedAt: iso,
    category: { suggestions: [], confirmed: null, manual: false },
    template: null,
    photos: [],
    masks: [],
    landmarks: [],
    params: {},
    scale: { kind: 'none' },
    textures: [],
    tags: [],
    baseColor: null,
    processingVersion: 0,
    avatar: null,
  };
}
