export interface FeedbackRow {
  userId: string; verdict: 'LIKE' | 'DISLIKE'; eventType: string; temperatureC: number; precipitation: string;
  score: number | null; itemIds: string[]; createdAt: Date;
}
export interface Split { key: string; likes: number; dislikes: number }
export interface RecommendationStats {
  generatedAt: string;
  totals: {
    swipes: number; likes: number; dislikes: number; users: number;
    usersWithModel: number;
    savedOutfits: number; savedFromRecommendations: number;
  };
  weekly: (Split & { weekStart: string })[];
  byOccasion: Split[];
  byTemperature: Split[];
  byPrecipitation: Split[];
  byScore: Split[];
  unscored: number;
  byGarmentType: Split[];
  savedByGarmentType: SavedSplit[];
}
export interface SavedSplit { key: string; fromRecommendation: number; manual: number }
export interface SavedRow { fromRecommendation: boolean; itemTypes: string[] }

export const MODEL_MIN = 8;
export const WEEKS = 12;
export const TEMPERATURE_BANDS = [
  { key: 'below 0 °C', max: 0 }, { key: '0–10 °C', max: 10 }, { key: '10–20 °C', max: 20 }, { key: '20 °C and up', max: Infinity },
];
export const PRECIPITATION = ['NONE', 'RAIN', 'SNOW', 'MIXED'];
export const SCORE_BANDS = [
  { key: 'under 60', max: 60 }, { key: '60–70', max: 70 }, { key: '70–80', max: 80 }, { key: '80–90', max: 90 }, { key: '90 and up', max: Infinity },
];

export function weekStart(d: Date): string {
  const day = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  day.setUTCDate(day.getUTCDate() - ((day.getUTCDay() + 6) % 7));
  return day.toISOString().slice(0, 10);
}

class Counter {
  private readonly map = new Map<string, Split>();
  constructor(keys: string[] = []) { for (const k of keys) this.map.set(k, { key: k, likes: 0, dislikes: 0 }); }
  add(key: string, verdict: FeedbackRow['verdict']) {
    const s = this.map.get(key) ?? { key, likes: 0, dislikes: 0 };
    if (verdict === 'LIKE') s.likes++; else s.dislikes++;
    this.map.set(key, s);
  }
  list(sorted = false): Split[] {
    const all = [...this.map.values()];
    return sorted ? all.sort((a, b) => b.likes + b.dislikes - (a.likes + a.dislikes) || a.key.localeCompare(b.key)) : all;
  }
}

export function recommendationStats(
  rows: FeedbackRow[], itemTypes: Map<string, string>,
  saved: SavedRow[], now = new Date(),
): RecommendationStats {
  const occasion = new Counter();
  const temperature = new Counter(TEMPERATURE_BANDS.map((b) => b.key));
  const precipitation = new Counter(PRECIPITATION);
  const score = new Counter(SCORE_BANDS.map((b) => b.key));
  const garment = new Counter();
  const weeks: string[] = [];
  for (let i = WEEKS - 1; i >= 0; i--) weeks.push(weekStart(new Date(now.getTime() - i * 7 * 86400_000)));
  const weekly = new Counter(weeks);
  const perUser = new Map<string, { likes: number; dislikes: number }>();
  let likes = 0; let unscored = 0;

  for (const r of rows) {
    if (r.verdict === 'LIKE') likes++;
    occasion.add(r.eventType, r.verdict);
    temperature.add((TEMPERATURE_BANDS.find((b) => r.temperatureC < b.max) ?? TEMPERATURE_BANDS[TEMPERATURE_BANDS.length - 1]).key, r.verdict);
    precipitation.add(r.precipitation, r.verdict);
    if (r.score === null || !Number.isFinite(r.score)) unscored++;
    else score.add(SCORE_BANDS.find((b) => r.score! < b.max)!.key, r.verdict);
    const week = weekStart(r.createdAt);
    if (week >= weeks[0]) weekly.add(week, r.verdict);
    for (const t of new Set(r.itemIds.map((id) => itemTypes.get(id)).filter((t): t is string => !!t))) garment.add(t, r.verdict);
    const u = perUser.get(r.userId) ?? { likes: 0, dislikes: 0 };
    if (r.verdict === 'LIKE') u.likes++; else u.dislikes++;
    perUser.set(r.userId, u);
  }

  return {
    generatedAt: now.toISOString(),
    totals: {
      swipes: rows.length, likes, dislikes: rows.length - likes, users: perUser.size,
      usersWithModel: [...perUser.values()].filter((u) => u.likes + u.dislikes >= MODEL_MIN && u.likes > 0 && u.dislikes > 0).length,
      savedOutfits: saved.length, savedFromRecommendations: saved.filter((s) => s.fromRecommendation).length,
    },
    weekly: weekly.list().map((s) => ({ ...s, weekStart: s.key })),
    byOccasion: occasion.list(true),
    byTemperature: temperature.list(),
    byPrecipitation: precipitation.list(),
    byScore: score.list(),
    unscored,
    byGarmentType: garment.list(true),
    savedByGarmentType: savedTypes(saved),
  };
}

function savedTypes(saved: SavedRow[]): SavedSplit[] {
  const map = new Map<string, SavedSplit>();
  for (const o of saved) {
    for (const t of new Set(o.itemTypes)) {
      const row = map.get(t) ?? { key: t, fromRecommendation: 0, manual: 0 };
      if (o.fromRecommendation) row.fromRecommendation++; else row.manual++;
      map.set(t, row);
    }
  }
  return [...map.values()].sort((a, b) => b.fromRecommendation + b.manual - (a.fromRecommendation + a.manual) || a.key.localeCompare(b.key));
}
