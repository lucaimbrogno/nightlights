"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Award,
  BarChart3,
  Check,
  Compass,
  Copy,
  Eye,
  EyeOff,
  HelpCircle,
  Minus,
  Plus,
  RotateCcw,
  Settings2,
  Shuffle,
  Sparkles,
  Volume2,
  VolumeX,
  X,
  Zap,
} from "lucide-react";
import { CITIES, CITIES_BY_ID } from "@/data/cities";
import { NightGlobe } from "@/components/NightGlobe";
import {
  buildShareText,
  CATEGORY_LABELS,
  evaluateGuess,
  getDailyPrompts,
  getLocalDateKey,
  getPlanetRank,
  getPracticePrompts,
  getPromptsFromIds,
  getPuzzleNumber,
  getSupernovaGems,
  getTopAnswersPreview,
  MAX_BASE_MW,
  ROUNDS_PER_GAME,
  TIERS,
} from "@/lib/game";
import { playPinTick, playTierSound } from "@/lib/sound";
import {
  DEFAULT_SETTINGS,
  DEFAULT_STATS,
  loadDailyRun,
  loadSettings,
  loadStats,
  recordCompletedDaily,
  saveDailyRun,
  saveSettings,
} from "@/lib/storage";
import type {
  City,
  DailyRunState,
  GamePrompt,
  LitCity,
  PlayerSettings,
  PlayerStats,
  RoundResult,
} from "@/lib/types";

type ScreenPhase = "intro" | "playing" | "revealed" | "summary";

function getTimeUntilMidnight(): string {
  const now = new Date();
  const next = new Date(now);
  next.setHours(24, 0, 0, 0);
  const diff = Math.max(0, next.getTime() - now.getTime());
  const h = Math.floor(diff / 3_600_000);
  const m = Math.floor((diff % 3_600_000) / 60_000);
  const s = Math.floor((diff % 60_000) / 1000);
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export function NightlightsGame() {
  const [mounted, setMounted] = useState(false);
  const [cities, setCities] = useState<City[]>(CITIES);
  const citiesById = useMemo<Record<string, City>>(
    () => ({ ...CITIES_BY_ID, ...Object.fromEntries(cities.map((c) => [c.id, c])) }),
    [cities],
  );
  const [dateKey, setDateKey] = useState(() => getLocalDateKey());
  const puzzleNumber = useMemo(() => getPuzzleNumber(dateKey), [dateKey]);

  const [phase, setPhase] = useState<ScreenPhase>("intro");
  const [isPractice, setIsPractice] = useState(false);
  const [prompts, setPrompts] = useState<GamePrompt[]>(() =>
    getDailyPrompts(getLocalDateKey()),
  );
  const [results, setResults] = useState<RoundResult[]>([]);
  const [litCities, setLitCities] = useState<LitCity[]>([]);
  const [selectedCityId, setSelectedCityId] = useState<string | null>(null);
  const [focusCityId, setFocusCityId] = useState<string | null>(null);
  const [runHardMode, setRunHardMode] = useState(false);

  const [settings, setSettings] = useState<PlayerSettings>(DEFAULT_SETTINGS);
  const [stats, setStats] = useState<PlayerStats>(DEFAULT_STATS);
  const [savedDaily, setSavedDaily] = useState<DailyRunState | null>(null);

  const [modal, setModal] = useState<"help" | "stats" | "settings" | null>(null);
  const [admiringEarth, setAdmiringEarth] = useState(false);
  const [expandedRound, setExpandedRound] = useState<number | null>(null);
  const [copied, setCopied] = useState(false);
  const [countdown, setCountdown] = useState("");
  const [zoomTrigger, setZoomTrigger] = useState<{ delta: number; seq: number } | null>(null);
  const [resetTrigger, setResetTrigger] = useState(0);

  // Hydrate browser storage + register service worker
  useEffect(() => {
    const today = getLocalDateKey();
    setDateKey(today);
    const loadedSettings = loadSettings();
    const loadedStats = loadStats();
    const loadedDaily = loadDailyRun(today);

    setSettings(loadedSettings);
    setStats(loadedStats);
    setSavedDaily(loadedDaily);
    setPrompts(getDailyPrompts(today));
    setMounted(true);

    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }

    fetch("/cities.json")
      .then((r) => (r.ok ? r.json() : null))
      .then((data: City[] | null) => {
        if (Array.isArray(data) && data.length > 0) {
          setCities(data);
        }
      })
      .catch(() => {});
  }, []);

  // Countdown ticker on summary screen
  useEffect(() => {
    if (phase !== "summary") return;
    setCountdown(getTimeUntilMidnight());
    const id = window.setInterval(() => {
      setCountdown(getTimeUntilMidnight());
    }, 1000);
    return () => window.clearInterval(id);
  }, [phase]);

  const currentRoundIndex = results.length;
  const currentPrompt = prompts[Math.min(currentRoundIndex, prompts.length - 1)];
  const lastResult = results[results.length - 1] ?? null;
  const lastPrompt =
    lastResult && prompts[results.length - 1] ? prompts[results.length - 1] : null;
  const totalMw = useMemo(
    () => results.reduce((sum, r) => sum + r.totalMw, 0),
    [results],
  );
  const totalBaseMw = useMemo(
    () => results.reduce((sum, r) => sum + r.baseMw, 0),
    [results],
  );
  const selectedCity = selectedCityId ? citiesById[selectedCityId] : null;

  const updateSettings = useCallback((patch: Partial<PlayerSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      saveSettings(next);
      return next;
    });
  }, []);

  const startDaily = useCallback(() => {
    const today = getLocalDateKey();
    setDateKey(today);
    const existing = loadDailyRun(today);
    setIsPractice(false);
    setAdmiringEarth(false);
    setExpandedRound(null);
    setSelectedCityId(null);

    if (existing) {
      const dailyPrompts = getPromptsFromIds(existing.promptIds);
      const resolvedPrompts =
        dailyPrompts.length === ROUNDS_PER_GAME
          ? dailyPrompts
          : getDailyPrompts(today);
      setPrompts(resolvedPrompts);
      setResults(existing.results);
      setRunHardMode(existing.hardModeUsed);
      setLitCities(
        existing.results.map((r, i) => ({
          cityId: r.cityId,
          tier: r.tier,
          litAt: 0,
          roundIndex: i,
        })),
      );
      setPhase(existing.completed ? "summary" : "playing");
      if (existing.results.length > 0) {
        setFocusCityId(existing.results[existing.results.length - 1].cityId);
      }
      return;
    }

    const dailyPrompts = getDailyPrompts(today);
    setPrompts(dailyPrompts);
    setResults([]);
    setLitCities([]);
    setFocusCityId(null);
    setRunHardMode(settings.hardMode);
    setPhase("playing");
  }, [settings.hardMode]);

  const startPractice = useCallback(() => {
    const todayIds = getDailyPrompts(dateKey).map((p) => p.id);
    const practicePrompts = getPracticePrompts(todayIds);
    setIsPractice(true);
    setPrompts(practicePrompts);
    setResults([]);
    setLitCities([]);
    setSelectedCityId(null);
    setFocusCityId(null);
    setAdmiringEarth(false);
    setExpandedRound(null);
    setRunHardMode(settings.hardMode);
    setPhase("playing");
  }, [dateKey, settings.hardMode]);

  const handleSelectCity = useCallback(
    (city: City) => {
      if (phase !== "playing") return;
      setSelectedCityId(city.id);
      playPinTick(settings.soundEnabled);
    },
    [phase, settings.soundEnabled],
  );

  const handleLockIn = useCallback(() => {
    if (phase !== "playing" || !selectedCityId || !currentPrompt) return;

    const pickedCity = citiesById[selectedCityId] ?? selectedCityId;
    const result = evaluateGuess(currentPrompt, pickedCity, runHardMode);
    const nextResults = [...results, result];
    const now = performance.now();

    setResults(nextResults);
    setLitCities((prev) => [
      ...prev,
      {
        cityId: selectedCityId,
        tier: result.tier,
        litAt: now,
        roundIndex: prev.length,
      },
    ]);
    setFocusCityId(selectedCityId);
    setSelectedCityId(null);
    setPhase("revealed");
    playTierSound(result.tier, settings.soundEnabled);

    if (!isPractice) {
      const completed = nextResults.length >= ROUNDS_PER_GAME;
      const runState: DailyRunState = {
        dateKey,
        puzzleNumber,
        promptIds: prompts.map((p) => p.id),
        results: nextResults,
        hardModeUsed: runHardMode,
        completed,
      };
      saveDailyRun(runState);
      setSavedDaily(runState);
      if (completed) {
        const updatedStats = recordCompletedDaily(runState);
        setStats(updatedStats);
      }
    }
  }, [
    phase,
    selectedCityId,
    currentPrompt,
    citiesById,
    runHardMode,
    results,
    settings.soundEnabled,
    isPractice,
    dateKey,
    puzzleNumber,
    prompts,
  ]);

  const handleNextRound = useCallback(() => {
    if (results.length >= ROUNDS_PER_GAME) {
      setPhase("summary");
      setFocusCityId(null);
      setResetTrigger((n) => n + 1);
    } else {
      setPhase("playing");
      setSelectedCityId(null);
    }
  }, [results.length]);

  const handleShare = useCallback(async () => {
    const runObj: DailyRunState = {
      dateKey,
      puzzleNumber,
      promptIds: prompts.map((p) => p.id),
      results,
      hardModeUsed: runHardMode,
      completed: true,
    };
    const text = buildShareText(runObj, isPractice);
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      // Clipboard blocked
    }
  }, [dateKey, puzzleNumber, prompts, results, runHardMode, isPractice]);

  const rank = getPlanetRank(totalBaseMw);

  const dailyCtaLabel = useMemo(() => {
    if (!mounted || !savedDaily) return `Play Daily #${puzzleNumber}`;
    if (savedDaily.completed) return `View Today's Orbit (#${puzzleNumber})`;
    return `Resume Daily #${puzzleNumber} (${savedDaily.results.length}/${ROUNDS_PER_GAME})`;
  }, [mounted, savedDaily, puzzleNumber]);

  return (
    <div className="relative h-[100dvh] w-full overflow-hidden bg-[#02040a] text-slate-100">
      {/* Full-bleed interactive 3D Earth */}
      <NightGlobe
        mode={phase}
        cities={cities}
        citiesById={citiesById}
        selectedCityId={selectedCityId}
        litCities={litCities}
        focusCityId={focusCityId}
        showBorders={settings.showBorders}
        hardMode={phase === "intro" ? settings.hardMode : runHardMode}
        onSelectCity={handleSelectCity}
        zoomTrigger={zoomTrigger}
        resetTrigger={resetTrigger}
      />

      {/* Top minimal HUD */}
      <header className="pointer-events-none fixed inset-x-0 top-0 z-20 flex items-center justify-between px-4 py-3 sm:px-6 sm:py-4">
        <button
          type="button"
          onClick={() => {
            setPhase("intro");
            setAdmiringEarth(false);
          }}
          className="pointer-events-auto flex items-center gap-2 rounded-full border border-white/10 bg-slate-950/65 px-3.5 py-1.5 backdrop-blur-md transition hover:border-amber-300/35"
        >
          <span className="h-2 w-2 rounded-full bg-amber-300 shadow-[0_0_10px_#fde047]" />
          <span className="text-xs font-semibold tracking-[0.22em] text-amber-50">
            NIGHTLIGHTS
          </span>
          {phase !== "intro" && (
            <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-medium tracking-normal text-sky-200">
              {isPractice ? "Practice" : `#${puzzleNumber}`}
            </span>
          )}
        </button>

        {/* Center live power gauge during play */}
        {phase !== "intro" && (
          <div className="pointer-events-auto hidden items-center gap-3 rounded-full border border-amber-300/20 bg-slate-950/70 px-4 py-1.5 backdrop-blur-md sm:flex">
            <div className="flex items-center gap-1.5 text-amber-200">
              <Zap className="h-3.5 w-3.5 text-amber-300" />
              <span className="text-sm font-semibold tabular-nums">
                {totalMw} <span className="text-xs font-normal text-amber-200/70">MW</span>
              </span>
            </div>
            <div className="h-3 w-px bg-white/10" />
            <div className="flex items-center gap-1.5">
              {Array.from({ length: ROUNDS_PER_GAME }).map((_, idx) => {
                const r = results[idx];
                const isCurrent = idx === currentRoundIndex && phase === "playing";
                return (
                  <span
                    key={idx}
                    className={`h-2.5 w-2.5 rounded-full transition-all ${
                      r
                        ? r.tier === "blackout"
                          ? "bg-red-500/80"
                          : "shadow-[0_0_8px_#fde047]"
                        : isCurrent
                          ? "scale-125 bg-sky-300 ring-2 ring-sky-300/35"
                          : "bg-slate-700"
                    }`}
                    style={
                      r && r.tier !== "blackout"
                        ? { backgroundColor: TIERS[r.tier].color }
                        : undefined
                    }
                  />
                );
              })}
            </div>
          </div>
        )}

        {/* Right utility buttons */}
        <div className="pointer-events-auto flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => updateSettings({ soundEnabled: !settings.soundEnabled })}
            aria-label={settings.soundEnabled ? "Mute sounds" : "Enable sounds"}
            className="flex h-9 w-9 items-center justify-center rounded-full border border-white/10 bg-slate-950/65 text-slate-300 backdrop-blur-md transition hover:border-white/25 hover:text-white"
          >
            {settings.soundEnabled ? (
              <Volume2 className="h-4 w-4" />
            ) : (
              <VolumeX className="h-4 w-4 text-slate-500" />
            )}
          </button>
          <button
            type="button"
            onClick={() => setModal("help")}
            aria-label="How to play"
            className="flex h-9 w-9 items-center justify-center rounded-full border border-white/10 bg-slate-950/65 text-slate-300 backdrop-blur-md transition hover:border-white/25 hover:text-white"
          >
            <HelpCircle className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setModal("stats")}
            aria-label="Stats"
            className="flex h-9 w-9 items-center justify-center rounded-full border border-white/10 bg-slate-950/65 text-slate-300 backdrop-blur-md transition hover:border-white/25 hover:text-white"
          >
            <BarChart3 className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setModal("settings")}
            aria-label="Settings"
            className="flex h-9 w-9 items-center justify-center rounded-full border border-white/10 bg-slate-950/65 text-slate-300 backdrop-blur-md transition hover:border-white/25 hover:text-white"
          >
            <Settings2 className="h-4 w-4" />
          </button>
        </div>
      </header>

      {/* INTRO OVERLAY */}
      {phase === "intro" && (
        <main className="pointer-events-none fixed inset-0 z-10 flex items-center justify-center p-4">
          <div className="pointer-events-auto w-full max-w-md rounded-3xl border border-white/14 bg-slate-950/65 p-7 text-center shadow-[0_24px_80px_rgba(0,0,0,0.75)] backdrop-blur-md sm:p-8">
            <div className="mx-auto mb-4 inline-flex items-center gap-2 rounded-full border border-amber-300/25 bg-amber-400/10 px-3 py-1 text-[11px] font-medium tracking-[0.18em] text-amber-200 uppercase">
              <Sparkles className="h-3.5 w-3.5" />
              Daily Orbital Game · #{puzzleNumber}
            </div>

            <h1 className="bg-gradient-to-b from-amber-50 via-amber-100 to-amber-300/80 bg-clip-text text-3xl font-bold tracking-[0.15em] text-transparent sm:text-4xl">
              NIGHTLIGHTS
            </h1>

            <p className="mx-auto mt-3 max-w-sm text-sm leading-relaxed text-slate-300">
              Earth starts in a blackout. Answer five daily prompts by pinning
              cities on the dark globe—rarer picks burn brighter from space.
            </p>

            {/* Rarity mini scale */}
            <div className="mt-5 flex items-center justify-center gap-2 text-[11px] text-slate-400">
              <span className="flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-orange-400" />
                20 MW
              </span>
              <span className="text-slate-600">→</span>
              <span className="flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-amber-400" />
                40
              </span>
              <span className="text-slate-600">→</span>
              <span className="flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-yellow-400" />
                65
              </span>
              <span className="text-slate-600">→</span>
              <span className="flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-yellow-300" />
                85
              </span>
              <span className="text-slate-600">→</span>
              <span className="flex items-center gap-1 font-medium text-amber-100">
                <span className="h-2.5 w-2.5 rounded-full bg-amber-100 shadow-[0_0_8px_#fef08a]" />
                100 MW Gem
              </span>
            </div>

            <div className="mt-6 flex flex-col gap-2.5">
              <button
                type="button"
                onClick={startDaily}
                className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-amber-300 via-yellow-300 to-amber-400 px-5 py-3.5 text-sm font-bold text-slate-950 shadow-[0_0_32px_rgba(251,191,36,0.35)] transition hover:brightness-110 active:scale-[0.99]"
              >
                <Zap className="h-4 w-4 fill-slate-950" />
                {dailyCtaLabel}
              </button>

              <button
                type="button"
                onClick={startPractice}
                className="flex w-full items-center justify-center gap-2 rounded-2xl border border-white/12 bg-white/5 px-5 py-3 text-sm font-medium text-slate-200 transition hover:bg-white/10"
              >
                <Shuffle className="h-4 w-4 text-sky-300" />
                Play Practice Round
              </button>
            </div>

            {/* Optional Blind Orbit toggle right on start screen */}
            <button
              type="button"
              onClick={() => updateSettings({ hardMode: !settings.hardMode })}
              className={`mt-4 inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs transition ${
                settings.hardMode
                  ? "border-amber-300/45 bg-amber-400/15 text-amber-200"
                  : "border-white/10 bg-white/5 text-slate-400 hover:text-slate-200"
              }`}
            >
              {settings.hardMode ? (
                <EyeOff className="h-3.5 w-3.5" />
              ) : (
                <Eye className="h-3.5 w-3.5" />
              )}
              Blind Orbit {settings.hardMode ? "ON (+20% MW)" : "OFF"}
            </button>
          </div>
        </main>
      )}

      {/* ACTIVE PROMPT CARD (PLAYING) */}
      {phase === "playing" && currentPrompt && (
        <div className="pointer-events-none fixed inset-x-0 top-14 z-10 flex justify-center px-3 sm:top-16">
          <div className="pointer-events-auto w-full max-w-xl rounded-2xl border border-white/12 bg-slate-950/75 px-4 py-3 shadow-xl backdrop-blur-xl sm:px-5 sm:py-3.5">
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <div className="flex items-center gap-2">
                <span className="rounded-full border border-sky-400/25 bg-sky-400/10 px-2.5 py-0.5 font-medium tracking-wide text-sky-200 uppercase">
                  {CATEGORY_LABELS[currentPrompt.category]}
                </span>
                {runHardMode && (
                  <span className="rounded-full border border-amber-300/30 bg-amber-300/10 px-2 py-0.5 font-medium text-amber-200">
                    Blind Orbit +20%
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2 text-slate-400">
                <span className="font-semibold text-amber-200 sm:hidden">
                  {totalMw} MW
                </span>
                <span className="tabular-nums">
                  Prompt {currentRoundIndex + 1} / {ROUNDS_PER_GAME}
                </span>
              </div>
            </div>

            <p className="mt-1.5 text-base font-semibold leading-snug text-white sm:text-lg">
              {currentPrompt.prompt}
            </p>
            {currentPrompt.hint && (
              <p className="mt-0.5 text-xs text-slate-400">{currentPrompt.hint}</p>
            )}
          </div>
        </div>
      )}

      {/* ZOOM CONTROLS (Playing, Revealed, or Admiring Earth) */}
      {phase !== "intro" && (phase !== "summary" || admiringEarth) && (
        <div className="fixed right-3 bottom-28 z-20 flex flex-col gap-1.5 sm:right-5 sm:bottom-10">
          <button
            type="button"
            onClick={() => setZoomTrigger((z) => ({ delta: 1, seq: (z?.seq ?? 0) + 1 }))}
            aria-label="Zoom in"
            className="flex h-10 w-10 items-center justify-center rounded-full border border-white/12 bg-slate-950/75 text-slate-200 backdrop-blur-md transition hover:border-amber-300/40 hover:text-amber-200"
          >
            <Plus className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setZoomTrigger((z) => ({ delta: -1, seq: (z?.seq ?? 0) + 1 }))}
            aria-label="Zoom out"
            className="flex h-10 w-10 items-center justify-center rounded-full border border-white/12 bg-slate-950/75 text-slate-200 backdrop-blur-md transition hover:border-amber-300/40 hover:text-amber-200"
          >
            <Minus className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setResetTrigger((n) => n + 1)}
            aria-label="Reset zoom"
            className="flex h-10 w-10 items-center justify-center rounded-full border border-white/12 bg-slate-950/75 text-slate-200 backdrop-blur-md transition hover:border-amber-300/40 hover:text-amber-200"
          >
            <Compass className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* BOTTOM ACTION DOCK — PLAYING */}
      {phase === "playing" && (
        <div className="pointer-events-none fixed inset-x-0 bottom-0 z-20 flex justify-center p-4 pb-5">
          <div className="pointer-events-auto flex w-full max-w-md items-center justify-between gap-3 rounded-2xl border border-white/12 bg-slate-950/82 px-4 py-3 shadow-2xl backdrop-blur-xl">
            {selectedCity ? (
              <>
                <div className="min-w-0">
                  <div className="text-[11px] font-medium tracking-wider text-amber-300/80 uppercase">
                    Target Locked
                  </div>
                  <div className="truncate text-sm font-semibold text-white">
                    {runHardMode
                      ? `${selectedCity.lat.toFixed(1)}°, ${selectedCity.lon.toFixed(1)}°`
                      : selectedCity.name}
                  </div>
                  {!runHardMode && (
                    <div className="truncate text-xs text-slate-400">
                      {selectedCity.country}
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={handleLockIn}
                  className="shrink-0 flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-300 to-yellow-400 px-5 py-2.5 text-sm font-bold text-slate-950 shadow-[0_0_24px_rgba(251,191,36,0.4)] transition hover:brightness-110 active:scale-[0.98]"
                >
                  <Zap className="h-4 w-4 fill-slate-950" />
                  Illuminate
                </button>
              </>
            ) : (
              <div className="flex w-full items-center justify-center gap-2 py-1 text-center text-xs text-slate-300 sm:text-sm">
                <span className="h-2 w-2 animate-pulse rounded-full bg-sky-300" />
                Spin Earth · Zoom in to reveal more cities · Tap a dot
              </div>
            )}
          </div>
        </div>
      )}

      {/* REVEAL VERDICT CARD */}
      {phase === "revealed" && lastResult && lastPrompt && (
        <div className="pointer-events-none fixed inset-x-0 bottom-0 z-20 flex justify-center p-4 pb-5">
          <div className="pointer-events-auto w-full max-w-lg rounded-3xl border border-white/15 bg-slate-950/88 p-5 shadow-[0_24px_70px_rgba(0,0,0,0.85)] backdrop-blur-xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <span
                    className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-bold tracking-wide uppercase"
                    style={{
                      backgroundColor: `${TIERS[lastResult.tier].color}22`,
                      color: TIERS[lastResult.tier].color,
                      border: `1px solid ${TIERS[lastResult.tier].color}55`,
                    }}
                  >
                    <span>{TIERS[lastResult.tier].emoji}</span>
                    {TIERS[lastResult.tier].label}
                    <span className="font-normal opacity-80">
                      · {TIERS[lastResult.tier].shortLabel}
                    </span>
                  </span>
                </div>

                <h2 className="mt-2 text-lg font-bold text-white">
                  {citiesById[lastResult.cityId]?.name},{" "}
                  <span className="font-normal text-slate-400">
                    {citiesById[lastResult.cityId]?.country}
                  </span>
                </h2>
              </div>

              <div className="text-right">
                <div
                  className="text-2xl font-bold tabular-nums"
                  style={{ color: TIERS[lastResult.tier].color }}
                >
                  +{lastResult.totalMw}
                  <span className="ml-1 text-xs font-medium opacity-80">MW</span>
                </div>
                {lastResult.bonusMw > 0 && (
                  <div className="text-[11px] text-amber-200/75">
                    incl. +{lastResult.bonusMw} Blind Orbit
                  </div>
                )}
              </div>
            </div>

            {lastResult.fact ? (
              <p className="mt-2 text-sm leading-relaxed text-slate-200">
                {lastResult.fact}
              </p>
            ) : (
              <div className="mt-2 space-y-1.5 text-sm text-slate-300">
                <p>That city didn&apos;t match this prompt, so the grid stayed dark.</p>
                <p className="text-xs text-amber-200/85">
                  Hidden gem{getSupernovaGems(lastPrompt, cities, citiesById).length > 1 ? "s" : ""}:{" "}
                  {getSupernovaGems(lastPrompt, cities, citiesById)
                    .map((g) => `${g.name} (${g.country})`)
                    .join(" · ")}
                </p>
              </div>
            )}

            <button
              type="button"
              onClick={handleNextRound}
              className="mt-4 flex w-full items-center justify-center gap-2 rounded-2xl bg-white px-5 py-3 text-sm font-bold text-slate-950 transition hover:bg-amber-100 active:scale-[0.99]"
            >
              {results.length >= ROUNDS_PER_GAME
                ? "View Orbital Summary"
                : `Next Prompt (${results.length + 1}/${ROUNDS_PER_GAME})`}
            </button>
          </div>
        </div>
      )}

      {/* SUMMARY SCREEN */}
      {phase === "summary" && admiringEarth && (
        <div className="pointer-events-none fixed inset-x-0 bottom-5 z-20 flex justify-center px-4">
          <button
            type="button"
            onClick={() => setAdmiringEarth(false)}
            className="pointer-events-auto flex items-center gap-2 rounded-full border border-amber-300/35 bg-slate-950/85 px-5 py-2.5 text-sm font-semibold text-amber-100 shadow-xl backdrop-blur-xl transition hover:bg-slate-900"
          >
            <Award className="h-4 w-4 text-amber-300" />
            Show Results Card ({totalMw} MW)
          </button>
        </div>
      )}

      {phase === "summary" && !admiringEarth && (
        <div className="pointer-events-none fixed inset-0 z-20 flex items-end justify-center p-3 sm:items-center sm:p-6">
          <div className="pointer-events-auto max-h-[86dvh] w-full max-w-lg overflow-y-auto rounded-3xl border border-white/14 bg-slate-950/85 p-5 shadow-[0_24px_90px_rgba(0,0,0,0.85)] backdrop-blur-xl sm:p-6">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-[11px] font-semibold tracking-[0.2em] text-amber-300/90 uppercase">
                  {isPractice ? "Practice Orbit Complete" : `Nightlights #${puzzleNumber}`}
                </div>
                <h2 className="mt-1 text-2xl font-bold text-white">{rank.title}</h2>
                <p className="text-xs text-slate-400">{rank.subtitle}</p>
              </div>
              <button
                type="button"
                onClick={() => setAdmiringEarth(true)}
                className="flex items-center gap-1.5 rounded-full border border-white/12 bg-white/5 px-3 py-1.5 text-xs font-medium text-sky-200 transition hover:bg-white/10"
              >
                <Eye className="h-3.5 w-3.5" />
                View Globe
              </button>
            </div>

            {/* Power score bar */}
            <div className="mt-4 rounded-2xl border border-amber-300/20 bg-amber-400/5 p-4">
              <div className="flex items-baseline justify-between">
                <div className="flex items-baseline gap-1.5">
                  <span className="text-4xl font-bold tabular-nums text-amber-200">
                    {totalMw}
                  </span>
                  <span className="text-sm font-medium text-amber-200/70">
                    / {runHardMode ? Math.round(MAX_BASE_MW * 1.2) : MAX_BASE_MW} MW
                  </span>
                </div>
                <div className="text-lg tracking-widest">
                  {results.map((r) => TIERS[r.tier].emoji).join("")}
                </div>
              </div>
              <div className="mt-2.5 h-2 overflow-hidden rounded-full bg-slate-800">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-orange-400 via-amber-300 to-yellow-100 shadow-[0_0_16px_#fde047] transition-all duration-700"
                  style={{
                    width: `${Math.min(100, Math.round((totalBaseMw / MAX_BASE_MW) * 100))}%`,
                  }}
                />
              </div>
              {!isPractice && (
                <div className="mt-3 flex items-center justify-between text-xs text-slate-400">
                  <span>
                    Streak:{" "}
                    <strong className="text-white">{stats.currentStreak}d</strong> ·
                    Best: <strong className="text-white">{stats.bestMw} MW</strong>
                  </span>
                  <span>Next orbit in {countdown || "—"}</span>
                </div>
              )}
            </div>

            {/* Round breakdown */}
            <div className="mt-4 space-y-2">
              {results.map((r, i) => {
                const prompt = prompts[i];
                const city = citiesById[r.cityId];
                const tierMeta = TIERS[r.tier];
                const isOpen = expandedRound === i;
                const topGems = prompt ? getTopAnswersPreview(prompt, 5, cities, citiesById) : [];

                return (
                  <div
                    key={r.promptId + i}
                    className="rounded-2xl border border-white/10 bg-white/[0.03] transition hover:border-white/20"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setExpandedRound(isOpen ? null : i);
                        setFocusCityId(r.cityId);
                      }}
                      className="flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left"
                    >
                      <div className="min-w-0">
                        <div className="truncate text-xs text-slate-400">
                          {i + 1}. {prompt?.prompt}
                        </div>
                        <div className="mt-0.5 flex items-center gap-2 text-sm font-semibold text-white">
                          <span>{tierMeta.emoji}</span>
                          <span className="truncate">
                            {city?.name}, {city?.country}
                          </span>
                        </div>
                      </div>
                      <div className="shrink-0 text-right">
                        <div
                          className="text-sm font-bold tabular-nums"
                          style={{ color: tierMeta.color }}
                        >
                          +{r.totalMw} MW
                        </div>
                        <div className="text-[10px] text-slate-400">
                          {tierMeta.label}
                        </div>
                      </div>
                    </button>

                    {isOpen && prompt && (
                      <div className="border-t border-white/10 px-3.5 py-2.5 text-xs text-slate-300">
                        {r.fact && <p className="mb-2 text-slate-200">{r.fact}</p>}
                        <div className="text-[10px] font-semibold tracking-wider text-amber-300/80 uppercase">
                          Brightest picks for this prompt
                        </div>
                        <div className="mt-1.5 flex flex-wrap gap-1.5">
                          {topGems.map((g) => (
                            <span
                              key={g.cityId}
                              className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-slate-900/90 px-2.5 py-0.5 text-[11px]"
                            >
                              <span>{TIERS[g.tier].emoji}</span>
                              <span className="text-white">{g.name}</span>
                              <span className="text-amber-300/80">
                                {TIERS[g.tier].mw}
                              </span>
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Action buttons */}
            <div className="mt-5 grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={handleShare}
                className="flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-amber-300 to-yellow-400 px-4 py-3 text-sm font-bold text-slate-950 shadow-[0_0_24px_rgba(251,191,36,0.3)] transition hover:brightness-110"
              >
                {copied ? (
                  <>
                    <Check className="h-4 w-4" />
                    Copied!
                  </>
                ) : (
                  <>
                    <Copy className="h-4 w-4" />
                    Share Result
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={startPractice}
                className="flex items-center justify-center gap-2 rounded-2xl border border-white/12 bg-white/5 px-4 py-3 text-sm font-semibold text-white transition hover:bg-white/10"
              >
                <RotateCcw className="h-4 w-4 text-sky-300" />
                Practice Run
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODALS: HOW TO PLAY / STATS / SETTINGS */}
      {modal && (
        <div
          className="fixed inset-0 z-30 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
          onClick={() => setModal(null)}
        >
          <div
            className="w-full max-w-md rounded-3xl border border-white/14 bg-slate-950/95 p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-white">
                {modal === "help" && "How to Play Nightlights"}
                {modal === "stats" && "Your Orbital Logbook"}
                {modal === "settings" && "Orbit Settings"}
              </h3>
              <button
                type="button"
                onClick={() => setModal(null)}
                aria-label="Close"
                className="flex h-8 w-8 items-center justify-center rounded-full bg-white/5 text-slate-400 hover:bg-white/10 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {modal === "help" && (
              <div className="mt-4 space-y-3 text-sm text-slate-300">
                <p>
                  Every day brings <strong>5 fresh prompts</strong> across music,
                  culture, food, sports, history, and geography—the same for
                  everyone.
                </p>
                <p>
                  Spin the dark 3D Earth, zoom in, and tap any dormant blue dot to
                  lock onto a city. Hit <strong>Illuminate</strong> to switch it on.
                </p>
                <p>
                  The less obvious your correct city is, the brighter its golden
                  glow burns from space:
                </p>
                <div className="space-y-1.5 rounded-2xl border border-white/10 bg-white/[0.03] p-3 text-xs">
                  {(
                    ["flicker", "lantern", "beacon", "flare", "supernova"] as const
                  ).map((t) => (
                    <div key={t} className="flex items-center justify-between">
                      <span className="flex items-center gap-2 font-medium text-white">
                        <span>{TIERS[t].emoji}</span>
                        {TIERS[t].label}
                        <span className="font-normal text-slate-400">
                          ({TIERS[t].shortLabel})
                        </span>
                      </span>
                      <span
                        className="font-bold tabular-nums"
                        style={{ color: TIERS[t].color }}
                      >
                        {TIERS[t].mw} MW
                      </span>
                    </div>
                  ))}
                </div>
                <p className="text-xs text-slate-400">
                  Every prompt hides at least one <strong>Supernova gem</strong>{" "}
                  worth 100 MW. Miss a prompt and the grid stays dark (0 MW).
                </p>
              </div>
            )}

            {modal === "stats" && (
              <div className="mt-4 space-y-4">
                <div className="grid grid-cols-2 gap-2.5">
                  <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-3.5 text-center">
                    <div className="text-2xl font-bold text-white tabular-nums">
                      {stats.gamesPlayed}
                    </div>
                    <div className="text-xs text-slate-400">Daily Orbits</div>
                  </div>
                  <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-3.5 text-center">
                    <div className="text-2xl font-bold text-amber-300 tabular-nums">
                      {stats.currentStreak}
                    </div>
                    <div className="text-xs text-slate-400">
                      Current Streak (Best {stats.bestStreak})
                    </div>
                  </div>
                  <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-3.5 text-center">
                    <div className="text-2xl font-bold text-amber-200 tabular-nums">
                      {stats.bestMw} MW
                    </div>
                    <div className="text-xs text-slate-400">Brightest Orbit</div>
                  </div>
                  <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-3.5 text-center">
                    <div className="text-2xl font-bold text-yellow-100 tabular-nums">
                      {stats.supernovasFound}
                    </div>
                    <div className="text-xs text-slate-400">Supernovas Found</div>
                  </div>
                </div>
                <p className="text-center text-xs text-slate-500">
                  Saved locally in your browser. No account required.
                </p>
              </div>
            )}

            {modal === "settings" && (
              <div className="mt-4 space-y-3">
                <label className="flex cursor-pointer items-center justify-between gap-3 rounded-2xl border border-white/10 bg-white/[0.03] p-3.5">
                  <div>
                    <div className="text-sm font-semibold text-white">
                      Blind Orbit (Hard Mode)
                    </div>
                    <div className="text-xs text-slate-400">
                      Hides city names and borders for +20% MW on new games.
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.hardMode}
                    onChange={(e) =>
                      updateSettings({ hardMode: e.target.checked })
                    }
                    className="h-5 w-5 accent-amber-400"
                  />
                </label>

                <label className="flex cursor-pointer items-center justify-between gap-3 rounded-2xl border border-white/10 bg-white/[0.03] p-3.5">
                  <div>
                    <div className="text-sm font-semibold text-white">
                      Country Borders
                    </div>
                    <div className="text-xs text-slate-400">
                      Show subtle border lines on the dark continents.
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.showBorders}
                    onChange={(e) =>
                      updateSettings({ showBorders: e.target.checked })
                    }
                    className="h-5 w-5 accent-amber-400"
                  />
                </label>

                <label className="flex cursor-pointer items-center justify-between gap-3 rounded-2xl border border-white/10 bg-white/[0.03] p-3.5">
                  <div>
                    <div className="text-sm font-semibold text-white">
                      Orbital Sound Effects
                    </div>
                    <div className="text-xs text-slate-400">
                      Subtle chimes when cities light up.
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.soundEnabled}
                    onChange={(e) =>
                      updateSettings({ soundEnabled: e.target.checked })
                    }
                    className="h-5 w-5 accent-amber-400"
                  />
                </label>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
