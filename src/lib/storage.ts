import type { DailyRunState, PlayerSettings, PlayerStats } from "@/lib/types";

const DAILY_PREFIX = "nightlights:daily:";
const STATS_KEY = "nightlights:stats:v1";
const SETTINGS_KEY = "nightlights:settings:v1";

export const DEFAULT_STATS: PlayerStats = {
  gamesPlayed: 0,
  currentStreak: 0,
  bestStreak: 0,
  bestMw: 0,
  totalMw: 0,
  supernovasFound: 0,
  lastCompletedDate: null,
};

export const DEFAULT_SETTINGS: PlayerSettings = {
  hardMode: false,
  soundEnabled: true,
  showBorders: true,
};

function safeRead<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return { ...fallback, ...JSON.parse(raw) };
  } catch {
    return fallback;
  }
}

export function loadDailyRun(dateKey: string): DailyRunState | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(`${DAILY_PREFIX}${dateKey}`);
    if (!raw) return null;
    return JSON.parse(raw) as DailyRunState;
  } catch {
    return null;
  }
}

export function saveDailyRun(run: DailyRunState): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(`${DAILY_PREFIX}${run.dateKey}`, JSON.stringify(run));
  } catch {
    // Ignore quota errors
  }
}

export function loadStats(): PlayerStats {
  return safeRead(STATS_KEY, DEFAULT_STATS);
}

export function saveStats(stats: PlayerStats): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STATS_KEY, JSON.stringify(stats));
  } catch {
    // Ignore
  }
}

function getPreviousDateKey(dateKey: string): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d - 1));
  const py = dt.getUTCFullYear();
  const pm = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const pd = String(dt.getUTCDate()).padStart(2, "0");
  return `${py}-${pm}-${pd}`;
}

export function recordCompletedDaily(run: DailyRunState): PlayerStats {
  const stats = loadStats();
  if (stats.lastCompletedDate === run.dateKey) {
    return stats;
  }

  const runMw = run.results.reduce((s, r) => s + r.totalMw, 0);
  const supernovas = run.results.filter((r) => r.tier === "supernova").length;
  const yesterday = getPreviousDateKey(run.dateKey);
  const nextStreak =
    stats.lastCompletedDate === yesterday ? stats.currentStreak + 1 : 1;

  const updated: PlayerStats = {
    gamesPlayed: stats.gamesPlayed + 1,
    currentStreak: nextStreak,
    bestStreak: Math.max(stats.bestStreak, nextStreak),
    bestMw: Math.max(stats.bestMw, runMw),
    totalMw: stats.totalMw + runMw,
    supernovasFound: stats.supernovasFound + supernovas,
    lastCompletedDate: run.dateKey,
  };

  saveStats(updated);
  return updated;
}

export function loadSettings(): PlayerSettings {
  return safeRead(SETTINGS_KEY, DEFAULT_SETTINGS);
}

export function saveSettings(settings: PlayerSettings): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Ignore
  }
}
