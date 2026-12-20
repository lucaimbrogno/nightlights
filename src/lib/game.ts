import { CITIES, CITIES_BY_ID } from "@/data/cities";
import { PROMPTS, PROMPTS_BY_ID } from "@/data/prompts";
import {
  PROCEDURAL_PROMPTS,
  PROCEDURAL_PROMPTS_BY_ID,
} from "@/lib/procedural-prompts";
import type {
  City,
  DailyRunState,
  GamePrompt,
  PromptAnswer,
  PromptCategory,
  RarityTier,
  RoundResult,
  TierMeta,
} from "@/lib/types";

export const ROUNDS_PER_GAME = 5;
export const MAX_BASE_MW = 500;
export const HARD_MODE_BONUS_RATE = 0.2;

/** Launch date for Nightlights #1 */
const EPOCH_YEAR = 2026;
const EPOCH_MONTH = 12; // 1-indexed (December)
const EPOCH_DAY = 19;

export const ALL_PROMPTS: GamePrompt[] = [...PROMPTS, ...PROCEDURAL_PROMPTS];
export const ALL_PROMPTS_BY_ID: Record<string, GamePrompt> = {
  ...PROMPTS_BY_ID,
  ...PROCEDURAL_PROMPTS_BY_ID,
};

export const TIERS: Record<RarityTier, TierMeta> = {
  blackout: {
    id: "blackout",
    label: "Blackout",
    shortLabel: "Miss",
    mw: 0,
    emoji: "⚫",
    description: "Doesn't match today's clue — the grid stays dark.",
    glowRadius: 0,
    color: "#ef4444",
  },
  flicker: {
    id: "flicker",
    label: "Flicker",
    shortLabel: "Common",
    mw: 20,
    emoji: "🟤",
    description: "First city that comes to mind. A soft spark.",
    glowRadius: 18,
    color: "#fb923c",
  },
  lantern: {
    id: "lantern",
    label: "Lantern",
    shortLabel: "Uncommon",
    mw: 40,
    emoji: "🟠",
    description: "Solid pull — a warm neighborhood glow.",
    glowRadius: 27,
    color: "#f59e0b",
  },
  beacon: {
    id: "beacon",
    label: "Beacon",
    shortLabel: "Rare",
    mw: 65,
    emoji: "🟡",
    description: "Uncommon pick — visible right from low orbit.",
    glowRadius: 38,
    color: "#facc15",
  },
  flare: {
    id: "flare",
    label: "Solar Flare",
    shortLabel: "Elusive",
    mw: 85,
    emoji: "🌕",
    description: "Deep-cut answer — lights up the whole region.",
    glowRadius: 50,
    color: "#fde047",
  },
  supernova: {
    id: "supernova",
    label: "Supernova",
    shortLabel: "Gem",
    mw: 100,
    emoji: "✨",
    description: "The hidden gem! Blazing brilliance from space.",
    glowRadius: 68,
    color: "#fef9c3",
  },
};

export const CATEGORY_LABELS: Record<PromptCategory, string> = {
  music: "Music",
  culture: "Culture",
  food: "Food & Drink",
  sports: "Sports",
  history: "History",
  geography: "Geography",
  unesco: "UNESCO Heritage",
  orbit: "Orbital Geometry",
  aviation: "Aviation",
  wordplay: "City Wordplay",
};

const SPANISH_COUNTRIES = new Set([
  "Spain",
  "Mexico",
  "Argentina",
  "Colombia",
  "Peru",
  "Chile",
  "Venezuela",
  "Ecuador",
  "Guatemala",
  "Cuba",
  "Bolivia",
  "Dominican Republic",
  "Honduras",
  "Paraguay",
  "El Salvador",
  "Nicaragua",
  "Costa Rica",
  "Panama",
  "Uruguay",
  "Puerto Rico",
  "Equatorial Guinea",
]);

const ISLAND_COUNTRIES = new Set([
  "Japan",
  "United Kingdom",
  "Ireland",
  "Iceland",
  "New Zealand",
  "Cuba",
  "Jamaica",
  "Dominican Republic",
  "Haiti",
  "Puerto Rico",
  "Bahamas",
  "Trinidad and Tobago",
  "Barbados",
  "Philippines",
  "Indonesia",
  "Taiwan",
  "Sri Lanka",
  "Madagascar",
  "Cyprus",
  "Malta",
  "Singapore",
  "Maldives",
  "Fiji",
  "Papua New Guinea",
  "Greenland",
  "Cabo Verde",
  "Mauritius",
  "Seychelles",
  "Bahrain",
  "Comoros",
  "Timor-Leste",
  "Solomon Islands",
  "Vanuatu",
  "Samoa",
  "Tonga",
]);

function formatPop(popK: number): string {
  if (popK >= 1000) return `${(popK / 1000).toFixed(1)}M`;
  return `${Math.round(popK)}K`;
}

function tierFromObscurity(
  popK: number,
  isCapital: boolean | undefined,
): Exclude<RarityTier, "blackout"> {
  if (isCapital && popK >= 1500) return "lantern";
  if (popK >= 3500) return "lantern";
  if (popK >= 1200) return "beacon";
  if (popK >= 350) return "flare";
  return "supernova";
}

function evaluateCuratedFallbackRule(promptId: string, city: City): PromptAnswer | null {
  switch (promptId) {
    case "southern-hemisphere-million":
      if (city.lat < 0 && city.pop >= 1000) {
        return {
          tier: tierFromObscurity(city.pop, city.isCapital),
          fact: `${city.name}, ${city.country} sits at ${Math.abs(city.lat).toFixed(1)}°S with a population around ${formatPop(city.pop)}.`,
        };
      }
      return null;

    case "high-elevation":
      if ((city.elev ?? 0) >= 1000) {
        return {
          tier: tierFromObscurity(city.pop, city.isCapital),
          fact: `${city.name}, ${city.country} rises ${city.elev?.toLocaleString()}m above sea level.`,
        };
      }
      return null;

    case "far-north":
      if (city.lat >= 55) {
        return {
          tier: tierFromObscurity(city.pop, city.isCapital),
          fact: `${city.name}, ${city.country} lies far north at ${city.lat.toFixed(1)}°N latitude.`,
        };
      }
      return null;

    case "one-word-starts-with-m":
      if (/^M[^\s-]+$/i.test(city.name.trim())) {
        return {
          tier: tierFromObscurity(city.pop, city.isCapital),
          fact: `${city.name} (${city.country}, pop. ~${formatPop(city.pop)}) is a single-word M city.`,
        };
      }
      return null;

    case "african-megacities":
      if (city.region === "Africa" && city.pop >= 1000) {
        return {
          tier: tierFromObscurity(city.pop, city.isCapital),
          fact: `${city.name}, ${city.country} is a major African city of roughly ${formatPop(city.pop)} people.`,
        };
      }
      return null;

    case "asian-giants":
      if (city.region === "Asia" && city.pop >= 5000) {
        return {
          tier: city.pop >= 12000 ? "lantern" : city.pop >= 7500 ? "beacon" : "flare",
          fact: `${city.name}, ${city.country} anchors one of Asia's largest urban regions (~${formatPop(city.pop)}).`,
        };
      }
      return null;

    case "not-the-capital":
      if (city.isCapital === false && city.pop >= 300) {
        return {
          tier: tierFromObscurity(city.pop, false),
          fact: `${city.name} (~${formatPop(city.pop)}) is a major city in ${city.country}, not its capital.`,
        };
      }
      return null;

    case "spanish-speaking":
      if (SPANISH_COUNTRIES.has(city.country)) {
        return {
          tier: tierFromObscurity(city.pop, city.isCapital),
          fact: `${city.name} is a Spanish-speaking city in ${city.country} (pop. ~${formatPop(city.pop)}).`,
        };
      }
      return null;

    case "island-cities":
      if (ISLAND_COUNTRIES.has(city.country)) {
        return {
          tier: tierFromObscurity(city.pop, city.isCapital),
          fact: `${city.name} sits in the island nation of ${city.country}.`,
        };
      }
      return null;

    default:
      return null;
  }
}

export function getLocalDateKey(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function getPuzzleNumber(dateKey: string): number {
  const [y, m, d] = dateKey.split("-").map(Number);
  const currentUtc = Date.UTC(y, m - 1, d);
  const epochUtc = Date.UTC(EPOCH_YEAR, EPOCH_MONTH - 1, EPOCH_DAY);
  const diffDays = Math.floor((currentUtc - epochUtc) / 86_400_000);
  return Math.max(1, diffDays + 1);
}

/** Deterministic PRNG (Mulberry32) */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function deterministicShuffle<T>(items: T[], seedKey: string): T[] {
  const rng = mulberry32(hashString(seedKey));
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function getNonRepeatingCycleDeck<T extends { id: string }>(
  items: T[],
  cycle: number,
  namespace: string,
): T[] {
  const deck = deterministicShuffle(items, `${namespace}:cycle:${cycle}`);
  if (cycle === 0 || deck.length <= 2) return deck;
  const prevDeck = deterministicShuffle(items, `${namespace}:cycle:${cycle - 1}`);
  const prevTail = new Set(prevDeck.slice(-2).map((x) => x.id));
  // Ensure the start of the new cycle never repeats the end of the previous cycle
  let shift = 0;
  while (
    shift < deck.length &&
    (prevTail.has(deck[shift].id) ||
      (deck.length > 3 && prevTail.has(deck[(shift + 1) % deck.length].id)))
  ) {
    shift++;
  }
  return shift === 0 ? deck : [...deck.slice(shift), ...deck.slice(0, shift)];
}

function pickOneFromDeck<T extends { id: string }>(
  items: T[],
  index: number,
  namespace: string,
): T | undefined {
  if (items.length === 0) return undefined;
  const cycle = Math.floor(index / items.length);
  const pos = index % items.length;
  const deck = getNonRepeatingCycleDeck(items, cycle, namespace);
  return deck[pos];
}

const CURATED_CULTURE_DECK = PROMPTS.filter((p) => p.category !== "geography");
const CURATED_GEO_DECK = PROMPTS.filter((p) => p.category === "geography");
const PROC_UNESCO_CULTURE_DECK = PROCEDURAL_PROMPTS.filter(
  (p) => p.category === "unesco" || p.category === "culture",
);
const PROC_GEO_DECK = PROCEDURAL_PROMPTS.filter((p) => p.category === "geography");
const PROC_ORBIT_DECK = PROCEDURAL_PROMPTS.filter((p) => p.category === "orbit");
const PROC_AVIATION_DECK = PROCEDURAL_PROMPTS.filter((p) => p.category === "aviation");
const PROC_WORDPLAY_DECK = PROCEDURAL_PROMPTS.filter((p) => p.category === "wordplay");

/**
 * Picks 5 varied daily prompts across 5 distinct decks so every single day
 * delivers 4–5 distinct categories with zero back-to-back repeats across cycles:
 *   1. Curated Music / Food / Sports / History / Culture
 *   2. UNESCO World Heritage & Global Languages (real data)
 *   3. Orbital Geometry & Timezones (real data)
 *   4. Aviation IATA Codes & World Geography (curated + real data)
 *   5. City Wordplay & Region-Letter Challenges (real data)
 */
export function getDailyPrompts(dateKey: string): GamePrompt[] {
  const dayIndex = getPuzzleNumber(dateKey) - 1;

  const slot1 = pickOneFromDeck(CURATED_CULTURE_DECK, dayIndex, "slot-culture");
  const slot2 = pickOneFromDeck(PROC_UNESCO_CULTURE_DECK, dayIndex, "slot-unesco");
  const slot3 = pickOneFromDeck(PROC_ORBIT_DECK, dayIndex, "slot-orbit");
  const slot4Pool = [...PROC_AVIATION_DECK, ...CURATED_GEO_DECK, ...PROC_GEO_DECK];
  const slot4 = pickOneFromDeck(slot4Pool, dayIndex, "slot-geo-aviation");
  const slot5 = pickOneFromDeck(PROC_WORDPLAY_DECK, dayIndex, "slot-wordplay");

  return [slot1, slot2, slot3, slot4, slot5].filter(
    (p): p is GamePrompt => Boolean(p),
  );
}

export function getPracticePrompts(excludeIds: string[] = []): GamePrompt[] {
  const excluded = new Set(excludeIds);
  const curatedPool = PROMPTS.filter((p) => !excluded.has(p.id));
  const procPool = PROCEDURAL_PROMPTS.filter((p) => !excluded.has(p.id));

  const shuffle = <T,>(arr: T[]): T[] => {
    const copy = [...arr];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  };

  const curatedPick = shuffle(curatedPool.length >= 2 ? curatedPool : PROMPTS).slice(0, 2);
  const procShuffled = shuffle(procPool.length >= 3 ? procPool : PROCEDURAL_PROMPTS);
  const procPick: GamePrompt[] = [];
  const cats = new Set<PromptCategory>(curatedPick.map((p) => p.category));
  for (const p of procShuffled) {
    if (procPick.length >= 3) break;
    if (p.category === "wordplay" && procPick.some((x) => x.category === "wordplay")) continue;
    if (cats.has(p.category) && procShuffled.length > 20) continue;
    procPick.push(p);
    cats.add(p.category);
  }
  return [curatedPick[0], procPick[0], curatedPick[1], procPick[1], procPick[2]].filter(
    (p): p is GamePrompt => Boolean(p),
  );
}

export function evaluateGuess(
  prompt: GamePrompt,
  cityOrId: string | City,
  hardMode: boolean,
): RoundResult {
  const cityId = typeof cityOrId === "string" ? cityOrId : cityOrId.id;
  const cityObj = typeof cityOrId === "string" ? CITIES_BY_ID[cityOrId] : cityOrId;

  const curatedAnswer = prompt.answers[cityId];
  const answer =
    curatedAnswer ??
    (cityObj && prompt.dynamicMatch ? prompt.dynamicMatch(cityObj) : null) ??
    (cityObj ? evaluateCuratedFallbackRule(prompt.id, cityObj) : null);

  if (!answer) {
    return {
      promptId: prompt.id,
      cityId,
      tier: "blackout",
      baseMw: 0,
      bonusMw: 0,
      totalMw: 0,
      fact: null,
    };
  }
  const baseMw = TIERS[answer.tier].mw;
  const bonusMw = hardMode ? Math.round(baseMw * HARD_MODE_BONUS_RATE) : 0;
  return {
    promptId: prompt.id,
    cityId,
    tier: answer.tier,
    baseMw,
    bonusMw,
    totalMw: baseMw + bonusMw,
    fact: answer.fact,
  };
}

export function getSupernovaGems(
  prompt: GamePrompt,
  citiesList: City[] = CITIES,
  citiesById: Record<string, City> = CITIES_BY_ID,
): { cityId: string; name: string; country: string; fact: string }[] {
  const curatedGems = Object.entries(prompt.answers)
    .filter(([, ans]) => ans.tier === "supernova")
    .map(([cityId, ans]) => {
      const city = citiesById[cityId] ?? CITIES_BY_ID[cityId];
      return {
        cityId,
        name: city?.name ?? cityId,
        country: city?.country ?? "",
        fact: ans.fact,
      };
    });

  if (curatedGems.length > 0 || !prompt.dynamicMatch) {
    return curatedGems;
  }

  const matches: { city: City; ans: PromptAnswer }[] = [];
  for (const city of citiesList) {
    const ans = prompt.dynamicMatch(city);
    if (ans && (ans.tier === "supernova" || ans.tier === "flare")) {
      matches.push({ city, ans });
    }
  }
  // Prefer supernova gems, then flare, choosing recognizable yet rare gems
  matches.sort((a, b) => {
    const aGem = a.ans.tier === "supernova" ? 0 : 1;
    const bGem = b.ans.tier === "supernova" ? 0 : 1;
    if (aGem !== bGem) return aGem - bGem;
    return b.city.pop - a.city.pop;
  });

  return matches.slice(0, 3).map(({ city, ans }) => ({
    cityId: city.id,
    name: city.name,
    country: city.country,
    fact: ans.fact,
  }));
}

export function getTopAnswersPreview(
  prompt: GamePrompt,
  limit = 6,
  citiesList: City[] = CITIES,
  citiesById: Record<string, City> = CITIES_BY_ID,
): { cityId: string; name: string; country: string; tier: Exclude<RarityTier, "blackout">; fact: string }[] {
  const tierRank: Record<Exclude<RarityTier, "blackout">, number> = {
    supernova: 5,
    flare: 4,
    beacon: 3,
    lantern: 2,
    flicker: 1,
  };

  const curatedEntries = Object.entries(prompt.answers);
  if (curatedEntries.length > 0) {
    return curatedEntries
      .sort((a, b) => tierRank[b[1].tier] - tierRank[a[1].tier])
      .slice(0, limit)
      .map(([cityId, ans]) => {
        const city = citiesById[cityId] ?? CITIES_BY_ID[cityId];
        return {
          cityId,
          name: city?.name ?? cityId,
          country: city?.country ?? "",
          tier: ans.tier,
          fact: ans.fact,
        };
      });
  }

  if (!prompt.dynamicMatch) return [];
  const matches: { city: City; ans: PromptAnswer }[] = [];
  for (const city of citiesList) {
    const ans = prompt.dynamicMatch(city);
    if (ans) matches.push({ city, ans });
  }
  matches.sort((a, b) => {
    const diff = tierRank[b.ans.tier] - tierRank[a.ans.tier];
    if (diff !== 0) return diff;
    return b.city.pop - a.city.pop;
  });
  return matches.slice(0, limit).map(({ city, ans }) => ({
    cityId: city.id,
    name: city.name,
    country: city.country,
    tier: ans.tier,
    fact: ans.fact,
  }));
}

export function getPlanetRank(totalBaseMw: number): {
  title: string;
  subtitle: string;
} {
  if (totalBaseMw >= 430) {
    return { title: "Solar Crown", subtitle: "Earth is blazing bright from deep space." };
  }
  if (totalBaseMw >= 330) {
    return { title: "Golden Orbit", subtitle: "Brilliant deep-cut instincts across the globe." };
  }
  if (totalBaseMw >= 220) {
    return { title: "City Grid", subtitle: "A bright constellation of cities lit up." };
  }
  if (totalBaseMw >= 100) {
    return { title: "Twilight Spark", subtitle: "The skyline is waking up." };
  }
  return { title: "Deep Blackout", subtitle: "Tomorrow's sky is waiting for your sparks." };
}

export function buildShareText(run: DailyRunState, isPractice = false): string {
  const totalMw = run.results.reduce((sum, r) => sum + r.totalMw, 0);
  const litCount = run.results.filter((r) => r.tier !== "blackout").length;
  const emojis = run.results.map((r) => TIERS[r.tier].emoji).join("");
  const hardBadge = run.hardModeUsed ? " · Blind Orbit" : "";
  const header = isPractice
    ? `Nightlights Practice · ${totalMw} MW${hardBadge}`
    : `Nightlights #${run.puzzleNumber} · ${totalMw} MW${hardBadge}`;
  return `${header}\n${emojis}\n${litCount}/${ROUNDS_PER_GAME} cities lit from orbit`;
}

export function getPromptsFromIds(ids: string[]): GamePrompt[] {
  return ids
    .map((id) => ALL_PROMPTS_BY_ID[id])
    .filter((p): p is GamePrompt => Boolean(p));
}
