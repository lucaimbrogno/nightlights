export type RarityTier =
  | "flicker"
  | "lantern"
  | "beacon"
  | "flare"
  | "supernova"
  | "blackout";

export type PromptCategory =
  | "music"
  | "culture"
  | "food"
  | "sports"
  | "history"
  | "geography"
  | "unesco"
  | "orbit"
  | "aviation"
  | "wordplay";

export interface City {
  id: string;
  name: string;
  country: string;
  region:
    | "North America"
    | "South America"
    | "Europe"
    | "Africa"
    | "Asia"
    | "Oceania";
  lat: number;
  lon: number;
  /** Approximate population in thousands */
  pop: number;
  /** Elevation in meters above sea level */
  elev?: number;
  /** Standard UTC offset in hours (Jan) */
  utc?: number;
  /** Primary ISO-639 language code */
  lang?: string;
  /** Whether the city is a national capital (GeoNames PPLC) */
  isCapital?: boolean;
  /** Nearest UNESCO World Heritage site name within 25km */
  unesco?: string;
  /** Primary 3-letter IATA airport code within 35km */
  iata?: string;
  /** Progressive zoom visibility tier: 1 (global) .. 4 (close zoom) */
  zoomTier?: 1 | 2 | 3 | 4;
}

export interface PromptAnswer {
  tier: Exclude<RarityTier, "blackout">;
  fact: string;
}

export interface GamePrompt {
  id: string;
  category: PromptCategory;
  prompt: string;
  hint?: string;
  /** Curated per-city answers (optional for procedural prompts) */
  answers: Record<string, PromptAnswer>;
  /** Procedural matcher for real-data prompts across all 3,200+ cities */
  dynamicMatch?: (city: City) => PromptAnswer | null;
  source?: "curated" | "procedural";
}

export interface TierMeta {
  id: RarityTier;
  label: string;
  shortLabel: string;
  mw: number;
  emoji: string;
  description: string;
  glowRadius: number;
  color: string;
}

export interface RoundResult {
  promptId: string;
  cityId: string;
  tier: RarityTier;
  baseMw: number;
  bonusMw: number;
  totalMw: number;
  fact: string | null;
}

export interface DailyRunState {
  dateKey: string; // YYYY-MM-DD
  puzzleNumber: number;
  promptIds: string[];
  results: RoundResult[];
  hardModeUsed: boolean;
  completed: boolean;
}

export interface PlayerStats {
  gamesPlayed: number;
  currentStreak: number;
  bestStreak: number;
  bestMw: number;
  totalMw: number;
  supernovasFound: number;
  lastCompletedDate: string | null;
}

export interface PlayerSettings {
  hardMode: boolean;
  soundEnabled: boolean;
  showBorders: boolean;
}

export interface LitCity {
  cityId: string;
  tier: RarityTier;
  litAt: number;
  roundIndex: number;
}
