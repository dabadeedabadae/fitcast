export type Provenance = 'default' | 'estimated' | 'user_measured' | 'user_adjusted';
export interface Landmark {
  name: string;
  x: number;
  y: number;
  source: Provenance;
  score?: number;
  status: 'ok' | 'uncertain' | 'unknown';
}
