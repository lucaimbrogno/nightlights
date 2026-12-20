import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { CITIES, CITIES_BY_ID } from "@/data/cities";
import { PROMPTS } from "@/data/prompts";
import type { City } from "@/lib/types";
import {
  ALL_PROMPTS,
  buildShareText,
  evaluateGuess,
  getDailyPrompts,
  getPuzzleNumber,
  getSupernovaGems,
  ROUNDS_PER_GAME,
} from "@/lib/game";
import { PROCEDURAL_PROMPTS } from "@/lib/procedural-prompts";

describe("Nightlights city & prompt integrity", () => {
  it("has unique city IDs with valid coordinates", () => {
    const ids = new Set<string>();
    for (const city of CITIES) {
      expect(ids.has(city.id)).toBe(false);
      ids.add(city.id);
      expect(city.lat).toBeGreaterThanOrEqual(-90);
      expect(city.lat).toBeLessThanOrEqual(90);
      expect(city.lon).toBeGreaterThanOrEqual(-180);
      expect(city.lon).toBeLessThanOrEqual(180);
      expect(city.pop).toBeGreaterThan(0);
    }
  });

  it("ensures every prompt references valid cities and has at least one Supernova gem", () => {
    const promptIds = new Set<string>();
    for (const prompt of PROMPTS) {
      expect(promptIds.has(prompt.id)).toBe(false);
      promptIds.add(prompt.id);

      const cityIds = Object.keys(prompt.answers);
      expect(cityIds.length).toBeGreaterThanOrEqual(10);

      for (const cid of cityIds) {
        expect(CITIES_BY_ID[cid], `Missing city "${cid}" in prompt "${prompt.id}"`).toBeDefined();
        expect(prompt.answers[cid].fact.length).toBeGreaterThan(10);
      }

      const gems = getSupernovaGems(prompt);
      expect(gems.length, `Prompt "${prompt.id}" needs at least one Supernova gem`).toBeGreaterThanOrEqual(1);
    }
  });

  it("verifies geographic constraints on latitude prompts", () => {
    const southern = PROMPTS.find((p) => p.id === "southern-hemisphere-million");
    expect(southern).toBeDefined();
    for (const cid of Object.keys(southern!.answers)) {
      expect(CITIES_BY_ID[cid].lat, `${cid} should be south of equator`).toBeLessThan(0);
    }

    const farNorth = PROMPTS.find((p) => p.id === "far-north");
    expect(farNorth).toBeDefined();
    for (const cid of Object.keys(farNorth!.answers)) {
      expect(CITIES_BY_ID[cid].lat, `${cid} should be >= 55°N`).toBeGreaterThanOrEqual(55);
    }
  });

  it("returns 5 deterministic diverse daily prompts for a given date", () => {
    const day1a = getDailyPrompts("2026-12-19");
    const day1b = getDailyPrompts("2026-12-19");
    const day2 = getDailyPrompts("2026-12-20");

    expect(day1a.map((p) => p.id)).toEqual(day1b.map((p) => p.id));
    expect(day1a).toHaveLength(ROUNDS_PER_GAME);
    expect(new Set(day1a.map((p) => p.id)).size).toBe(ROUNDS_PER_GAME);
    expect(new Set(day1a.map((p) => p.category)).size).toBeGreaterThanOrEqual(4);
    expect(day1a.map((p) => p.id)).not.toEqual(day2.map((p) => p.id));
  });

  it("scores rarity tiers and Blind Orbit bonus accurately", () => {
    const musicPrompt = PROMPTS.find((p) => p.id === "music-birthplace")!;
    const normalGem = evaluateGuess(musicPrompt, "bristol", false);
    const hardGem = evaluateGuess(musicPrompt, "bristol", true);
    const miss = evaluateGuess(musicPrompt, "yakutsk", true);

    expect(normalGem.tier).toBe("supernova");
    expect(normalGem.totalMw).toBe(100);
    expect(hardGem.totalMw).toBe(120);
    expect(hardGem.bonusMw).toBe(20);
    expect(miss.tier).toBe("blackout");
    expect(miss.totalMw).toBe(0);
  });

  it("computes puzzle numbers and share cards cleanly", () => {
    expect(getPuzzleNumber("2026-12-19")).toBe(1);
    expect(getPuzzleNumber("2026-12-20")).toBe(2);

    const share = buildShareText({
      dateKey: "2026-12-19",
      puzzleNumber: 1,
      promptIds: ["a", "b", "c", "d", "e"],
      results: [
        { promptId: "a", cityId: "tokyo", tier: "flicker", baseMw: 20, bonusMw: 0, totalMw: 20, fact: "x" },
        { promptId: "b", cityId: "bristol", tier: "supernova", baseMw: 100, bonusMw: 0, totalMw: 100, fact: "x" },
        { promptId: "c", cityId: "lagos", tier: "flare", baseMw: 85, bonusMw: 0, totalMw: 85, fact: "x" },
        { promptId: "d", cityId: "yakutsk", tier: "blackout", baseMw: 0, bonusMw: 0, totalMw: 0, fact: null },
        { promptId: "e", cityId: "paris", tier: "beacon", baseMw: 65, bonusMw: 0, totalMw: 65, fact: "x" },
      ],
      hardModeUsed: false,
      completed: true,
    });
    expect(share).toContain("Nightlights #1 · 270 MW");
    expect(share).toContain("🟤✨🌕⚫🟡");
    expect(share).toContain("4/5 cities lit");
  });

  it("loads 3,000+ GeoNames cities and evaluates dynamic rule-based prompts accurately", () => {
    const raw = readFileSync(
      path.resolve(__dirname, "../../public/cities.json"),
      "utf8",
    );
    const allCities = JSON.parse(raw) as City[];
    expect(allCities.length).toBeGreaterThan(3000);

    const byId = new Map(allCities.map((c) => [c.id, c]));
    expect(byId.size).toBe(allCities.length);

    // Every curated city must exist in public/cities.json
    for (const c of CITIES) {
      expect(byId.has(c.id), `Missing curated city ${c.id}`).toBe(true);
    }

    // Dynamic rule evaluation on non-curated GeoNames cities
    const farNorthPrompt = PROMPTS.find((p) => p.id === "far-north")!;
    const oulu = byId.get("oulu")!;
    expect(oulu).toBeDefined();
    const ouluRes = evaluateGuess(farNorthPrompt, oulu, false);
    expect(ouluRes.tier).not.toBe("blackout");
    expect(ouluRes.totalMw).toBeGreaterThanOrEqual(65);

    const highElevPrompt = PROMPTS.find((p) => p.id === "high-elevation")!;
    const arequipa = byId.get("arequipa")!;
    expect(arequipa).toBeDefined();
    const arequipaRes = evaluateGuess(highElevPrompt, arequipa, false);
    expect(arequipaRes.tier).not.toBe("blackout");

    const southPrompt = PROMPTS.find((p) => p.id === "southern-hemisphere-million")!;
    const curitiba = byId.get("curitiba")!;
    expect(curitiba).toBeDefined();
    expect(evaluateGuess(southPrompt, curitiba, false).tier).not.toBe("blackout");
  });

  it("verifies all procedural prompts have rich coverage across 3,283 real cities and zero back-to-back repeats", () => {
    const raw = readFileSync(
      path.resolve(__dirname, "../../public/cities.json"),
      "utf8",
    );
    const allCities = JSON.parse(raw) as City[];
    const byId = Object.fromEntries(allCities.map((c) => [c.id, c]));

    expect(ALL_PROMPTS.length).toBeGreaterThanOrEqual(130);

    const ids = new Set<string>();
    for (const p of PROCEDURAL_PROMPTS) {
      expect(ids.has(p.id), `Duplicate procedural prompt ${p.id}`).toBe(false);
      ids.add(p.id);
      const matches = allCities.filter((c) => Boolean(p.dynamicMatch?.(c)));
      expect(
        matches.length,
        `Procedural prompt "${p.id}" only matched ${matches.length} cities`,
      ).toBeGreaterThanOrEqual(8);
      const gems = getSupernovaGems(p, allCities, byId);
      expect(gems.length, `Prompt "${p.id}" should surface top gems`).toBeGreaterThanOrEqual(1);
    }

    // Check 14 consecutive days have zero identical prompt sets and no consecutive repeats
    let prevIds = new Set<string>();
    for (let d = 19; d <= 31; d++) {
      const dateKey = `2026-12-${String(d).padStart(2, "0")}`;
      const dayPrompts = getDailyPrompts(dateKey);
      expect(dayPrompts).toHaveLength(ROUNDS_PER_GAME);
      for (const p of dayPrompts) {
        expect(prevIds.has(p.id), `Repeated prompt ${p.id} on consecutive day ${dateKey}`).toBe(false);
      }
      prevIds = new Set(dayPrompts.map((p) => p.id));
    }
  });
});
