"use client";

import { useEffect, useRef, useState } from "react";
import { geoDistance, geoGraticule10, geoInterpolate, geoOrthographic, geoPath } from "d3-geo";
import { feature, mesh } from "topojson-client";
import type { GeometryCollection, Topology } from "topojson-specification";
import { TIERS } from "@/lib/game";
import type { City, LitCity } from "@/lib/types";

interface NightGlobeProps {
  mode: "intro" | "playing" | "revealed" | "summary";
  cities: City[];
  citiesById: Record<string, City>;
  selectedCityId: string | null;
  litCities: LitCity[];
  focusCityId: string | null;
  showBorders: boolean;
  hardMode: boolean;
  onSelectCity: (city: City) => void;
  zoomTrigger?: { delta: number; seq: number } | null;
  resetTrigger?: number;
}

interface Star {
  x: number;
  y: number;
  r: number;
  phase: number;
  speed: number;
  tint: string;
}

interface ClusterSpark {
  dLon: number;
  dLat: number;
  size: number;
  alpha: number;
}

const MAX_ZOOM = 10.0;
const MIN_ZOOM = 0.95;

const SPARK_CACHE = new Map<string, ClusterSpark[]>();

/** Lazily generate deterministic satellite micro-lights around a lit city */
function getCitySparks(city: City): ClusterSpark[] {
  const cached = SPARK_CACHE.get(city.id);
  if (cached) return cached;

  let seed = 0;
  for (let i = 0; i < city.id.length; i++) {
    seed = (seed * 31 + city.id.charCodeAt(i)) >>> 0;
  }
  const nextRand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const count = Math.min(22, Math.max(7, Math.round(Math.log10(city.pop + 10) * 5)));
  const sparks: ClusterSpark[] = [];
  for (let i = 0; i < count; i++) {
    const angle = nextRand() * Math.PI * 2;
    const dist = (0.35 + nextRand() * 1.9) * (0.6 + Math.min(1.4, city.pop / 12000));
    sparks.push({
      dLon: Math.cos(angle) * dist * 1.15,
      dLat: Math.sin(angle) * dist * 0.78,
      size: 0.7 + nextRand() * 1.4,
      alpha: 0.35 + nextRand() * 0.55,
    });
  }
  SPARK_CACHE.set(city.id, sparks);
  return sparks;
}

const AMBIENT_INTRO_CITIES: LitCity[] = [
  { cityId: "tokyo", tier: "supernova", litAt: 0, roundIndex: 0 },
  { cityId: "paris", tier: "beacon", litAt: 0, roundIndex: 1 },
  { cityId: "new-york", tier: "flare", litAt: 0, roundIndex: 2 },
  { cityId: "rio-de-janeiro", tier: "beacon", litAt: 0, roundIndex: 3 },
  { cityId: "cairo", tier: "lantern", litAt: 0, roundIndex: 4 },
  { cityId: "sydney", tier: "flare", litAt: 0, roundIndex: 5 },
  { cityId: "reykjavik", tier: "supernova", litAt: 0, roundIndex: 6 },
  { cityId: "lagos", tier: "beacon", litAt: 0, roundIndex: 7 },
];

function buildStars(count: number): Star[] {
  const tints = ["#e2e8f0", "#bae6fd", "#fef08a", "#c7d2fe", "#ffffff"];
  const stars: Star[] = [];
  let s = 42917;
  const rand = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
  for (let i = 0; i < count; i++) {
    stars.push({
      x: rand(),
      y: rand(),
      r: 0.5 + rand() * 1.45,
      phase: rand() * Math.PI * 2,
      speed: 0.6 + rand() * 1.8,
      tint: tints[Math.floor(rand() * tints.length)],
    });
  }
  return stars;
}

const STARS = buildStars(220);

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function shortestLonDelta(from: number, to: number): number {
  let diff = ((to - from + 540) % 360) - 180;
  if (diff < -180) diff += 360;
  return diff;
}

/** Smooth 0..1 visibility factor for each city's zoomTier as the camera zooms in */
function cityZoomOpacity(zoomTier: number | undefined, zoom: number): number {
  const t = zoomTier ?? 1;
  if (t <= 1) return 1;
  if (t === 2) return clamp((zoom - 1.35) / 0.45, 0, 1);
  if (t === 3) return clamp((zoom - 2.0) / 0.6, 0, 1);
  return clamp((zoom - 3.0) / 0.85, 0, 1);
}

export function NightGlobe({
  mode,
  cities,
  citiesById,
  selectedCityId,
  litCities,
  focusCityId,
  showBorders,
  hardMode,
  onSelectCity,
  zoomTrigger,
  resetTrigger,
}: NightGlobeProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const [hoveredCity, setHoveredCity] = useState<{
    city: City;
    x: number;
    y: number;
  } | null>(null);
  const [worldLoaded, setWorldLoaded] = useState(false);

  const worldRef = useRef<{
    land: ReturnType<typeof feature> | null;
    borders: ReturnType<typeof mesh> | null;
  }>({ land: null, borders: null });

  const cameraRef = useRef({
    lon: -18,
    lat: 22,
    zoom: 1.0,
    targetZoom: 1.0,
    velLon: 0,
    velLat: 0,
    flyTo: null as { lon: number; lat: number; zoom?: number } | null,
  });

  const propsRef = useRef({
    mode,
    cities,
    citiesById,
    selectedCityId,
    litCities,
    showBorders,
    hardMode,
    onSelectCity,
  });
  propsRef.current = {
    mode,
    cities,
    citiesById,
    selectedCityId,
    litCities,
    showBorders,
    hardMode,
    onSelectCity,
  };

  const dragRef = useRef({
    active: false,
    pointerId: -1,
    startX: 0,
    startY: 0,
    lastX: 0,
    lastY: 0,
    moved: false,
    pointers: new Map<number, { x: number; y: number }>(),
    pinchStartDist: 0,
    pinchStartZoom: 1,
  });

  // Load 50m world atlas topology once
  useEffect(() => {
    let cancelled = false;
    fetch("/world-50m.json")
      .then((r) => r.json())
      .then((topo: Topology) => {
        if (cancelled) return;
        const objects = topo.objects as Record<string, GeometryCollection>;
        const landGeo = objects.land
          ? feature(topo, objects.land)
          : feature(topo, objects.countries);
        const bordersGeo = objects.countries
          ? mesh(topo, objects.countries, (a, b) => a !== b)
          : null;
        worldRef.current = { land: landGeo, borders: bordersGeo };
        setWorldLoaded(true);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  // Fly camera to focused city on reveal or summary click
  useEffect(() => {
    if (!focusCityId) return;
    const city = propsRef.current.citiesById[focusCityId];
    if (!city) return;
    cameraRef.current.velLon = 0;
    cameraRef.current.velLat = 0;
    cameraRef.current.flyTo = {
      lon: city.lon,
      lat: clamp(city.lat, -68, 68),
      zoom:
        mode === "revealed"
          ? clamp(Math.max(cameraRef.current.zoom, 1.65), 1.65, 3.6)
          : 1.15,
    };
  }, [focusCityId, mode]);

  // Zoom +/- button triggers
  useEffect(() => {
    if (!zoomTrigger) return;
    cameraRef.current.flyTo = null;
    cameraRef.current.targetZoom = clamp(
      cameraRef.current.targetZoom * (zoomTrigger.delta > 0 ? 1.45 : 0.69),
      MIN_ZOOM,
      MAX_ZOOM,
    );
  }, [zoomTrigger]);

  // Reset view button
  useEffect(() => {
    if (!resetTrigger) return;
    cameraRef.current.flyTo = null;
    cameraRef.current.targetZoom = 1.0;
  }, [resetTrigger]);

  // Main 60fps Canvas render loop
  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const graticule = geoGraticule10();
    let rafId = 0;
    let width = container.clientWidth;
    let height = container.clientHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      width = container.clientWidth;
      height = container.clientHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
    };
    resize();

    const ro = new ResizeObserver(resize);
    ro.observe(container);

    const getGlobeLayout = () => {
      const minDim = Math.min(width, height);
      const isMobile = width < 640;
      const baseRadius = minDim * (isMobile ? 0.43 : 0.4);
      const cx = width * 0.5;
      const cy = height * (isMobile ? 0.49 : 0.51);
      return { cx, cy, radius: baseRadius * cameraRef.current.zoom };
    };

    const drawFrame = (now: number) => {
      const cam = cameraRef.current;
      const {
        mode: curMode,
        cities: curCities,
        citiesById: curById,
        selectedCityId: selId,
        litCities: curLit,
        showBorders: bordersOn,
        hardMode: isHard,
      } = propsRef.current;

      // Update camera physics
      if (cam.flyTo) {
        const dLon = shortestLonDelta(cam.lon, cam.flyTo.lon);
        const dLat = cam.flyTo.lat - cam.lat;
        cam.lon = ((cam.lon + dLon * 0.1 + 540) % 360) - 180;
        cam.lat = clamp(cam.lat + dLat * 0.1, -78, 78);
        if (cam.flyTo.zoom !== undefined) {
          cam.targetZoom = cam.flyTo.zoom;
        }
        if (Math.abs(dLon) < 0.15 && Math.abs(dLat) < 0.15) {
          cam.flyTo = null;
        }
      } else if (!dragRef.current.active) {
        if (curMode === "intro") {
          cam.lon = ((cam.lon + 0.08 + 540) % 360) - 180;
        } else if (curMode === "summary") {
          cam.lon = ((cam.lon + 0.055 + 540) % 360) - 180;
        } else if (Math.abs(cam.velLon) > 0.005 || Math.abs(cam.velLat) > 0.005) {
          cam.lon = ((cam.lon + cam.velLon + 540) % 360) - 180;
          cam.lat = clamp(cam.lat + cam.velLat, -78, 78);
          cam.velLon *= 0.91;
          cam.velLat *= 0.91;
        }
      }

      cam.zoom += (cam.targetZoom - cam.zoom) * 0.14;

      const { cx, cy, radius } = getGlobeLayout();

      const projection = geoOrthographic()
        .scale(radius)
        .translate([cx, cy])
        .rotate([-cam.lon, -cam.lat, 0])
        .clipAngle(90);

      const path = geoPath(projection, ctx);

      ctx.save();
      ctx.scale(dpr, dpr);

      // 1. Deep space gradient background
      const bgGrad = ctx.createRadialGradient(
        cx,
        cy * 0.92,
        radius * 0.25,
        cx,
        cy,
        Math.max(width, height) * 0.85,
      );
      bgGrad.addColorStop(0, "#0b1530");
      bgGrad.addColorStop(0.55, "#050916");
      bgGrad.addColorStop(1, "#02040a");
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, width, height);

      // 2. Twinkling starfield with subtle orbital parallax
      const parallaxX = (cam.lon / 360) * 60;
      const parallaxY = (cam.lat / 180) * 40;
      for (const star of STARS) {
        const sx = ((star.x * width - parallaxX) % width + width) % width;
        const sy = ((star.y * height + parallaxY) % height + height) % height;
        const twinkle =
          0.35 + 0.65 * (0.5 + 0.5 * Math.sin(now * 0.0012 * star.speed + star.phase));
        ctx.globalAlpha = twinkle * 0.72;
        ctx.fillStyle = star.tint;
        ctx.beginPath();
        ctx.arc(sx, sy, star.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      // 3. Outer atmospheric halo
      const haloGrad = ctx.createRadialGradient(
        cx,
        cy,
        radius * 0.92,
        cx,
        cy,
        radius * 1.24,
      );
      haloGrad.addColorStop(0, "rgba(56, 189, 248, 0.28)");
      haloGrad.addColorStop(0.35, "rgba(59, 130, 246, 0.14)");
      haloGrad.addColorStop(0.7, "rgba(99, 102, 241, 0.04)");
      haloGrad.addColorStop(1, "rgba(2, 6, 23, 0)");
      ctx.fillStyle = haloGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, radius * 1.24, 0, Math.PI * 2);
      ctx.fill();

      // 4. Ocean sphere base
      const oceanGrad = ctx.createRadialGradient(
        cx - radius * 0.28,
        cy - radius * 0.28,
        radius * 0.08,
        cx,
        cy,
        radius,
      );
      oceanGrad.addColorStop(0, "#102145");
      oceanGrad.addColorStop(0.55, "#071024");
      oceanGrad.addColorStop(1, "#030712");
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.fillStyle = oceanGrad;
      ctx.fill();

      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.clip();

      // 5. Subtle orbital graticule
      ctx.beginPath();
      path(graticule);
      ctx.strokeStyle = "rgba(148, 163, 184, 0.055)";
      ctx.lineWidth = 0.7;
      ctx.stroke();

      // 6. Dark continents & coastlines
      if (worldRef.current.land) {
        ctx.beginPath();
        path(worldRef.current.land);
        ctx.fillStyle = "#132140";
        ctx.fill();
        ctx.strokeStyle = "rgba(96, 165, 250, 0.36)";
        ctx.lineWidth = Math.max(0.75, 1.05 / Math.sqrt(cam.zoom));
        ctx.stroke();
      }

      if (worldRef.current.borders && bordersOn && !isHard) {
        ctx.beginPath();
        path(worldRef.current.borders);
        ctx.strokeStyle = "rgba(147, 197, 253, 0.2)";
        ctx.lineWidth = Math.max(0.45, 0.7 / Math.sqrt(cam.zoom));
        ctx.stroke();
      }

      // 7. Lit cities + great-circle golden arcs
      const activeLit = curMode === "intro" ? AMBIENT_INTRO_CITIES : curLit;
      const litMap = new Map<string, LitCity>();
      for (const l of activeLit) {
        litMap.set(l.cityId, l);
      }

      const successfulLit = activeLit.filter((l) => l.tier !== "blackout");
      if (successfulLit.length >= 2) {
        for (let i = 0; i < successfulLit.length - 1; i++) {
          const a = curById[successfulLit[i].cityId];
          const b = curById[successfulLit[i + 1].cityId];
          if (!a || !b) continue;
          const interp = geoInterpolate([a.lon, a.lat], [b.lon, b.lat]);
          const coords: [number, number][] = [];
          const steps = 36;
          for (let s = 0; s <= steps; s++) {
            coords.push(interp(s / steps));
          }
          ctx.beginPath();
          path({ type: "LineString", coordinates: coords });
          ctx.strokeStyle =
            curMode === "intro"
              ? "rgba(251, 191, 36, 0.16)"
              : "rgba(253, 224, 71, 0.34)";
          ctx.lineWidth = curMode === "intro" ? 1 : 1.4;
          ctx.setLineDash([4, 5]);
          ctx.stroke();
          ctx.setLineDash([]);
        }
      }

      const centerCoord: [number, number] = [cam.lon, cam.lat];

      // 8. Dormant city nodes (progressive zoom-level reveal!)
      if (curMode !== "intro") {
        const baseNodeR = clamp(1.65 + (cam.zoom - 1) * 0.25, 1.65, 3.0);
        for (const city of curCities) {
          if (litMap.has(city.id)) continue;
          const isSelected = city.id === selId;
          const zAlpha = isSelected ? 1 : cityZoomOpacity(city.zoomTier, cam.zoom);
          if (zAlpha <= 0.02) continue;

          const angularDist = geoDistance(centerCoord, [city.lon, city.lat]);
          if (angularDist > Math.PI / 2 - 0.02) continue;
          const pt = projection([city.lon, city.lat]);
          if (!pt) continue;
          // Viewport cull for speed at high zoom
          if (pt[0] < -20 || pt[0] > width + 20 || pt[1] < -20 || pt[1] > height + 20) {
            continue;
          }

          const edgeFade = clamp((Math.PI / 2 - angularDist) * 3.2, 0.15, 1);

          if (isSelected) {
            const pulse = 0.5 + 0.5 * Math.sin(now * 0.006);
            ctx.beginPath();
            ctx.arc(pt[0], pt[1], 11 + pulse * 4, 0, Math.PI * 2);
            ctx.strokeStyle = `rgba(253, 224, 71, ${0.4 + pulse * 0.45})`;
            ctx.lineWidth = 1.6;
            ctx.stroke();

            const selGrad = ctx.createRadialGradient(pt[0], pt[1], 0, pt[0], pt[1], 16);
            selGrad.addColorStop(0, "rgba(254, 240, 138, 0.95)");
            selGrad.addColorStop(0.4, "rgba(250, 204, 21, 0.45)");
            selGrad.addColorStop(1, "rgba(250, 204, 21, 0)");
            ctx.fillStyle = selGrad;
            ctx.beginPath();
            ctx.arc(pt[0], pt[1], 16, 0, Math.PI * 2);
            ctx.fill();

            ctx.fillStyle = "#fef9c3";
            ctx.beginPath();
            ctx.arc(pt[0], pt[1], 3.8, 0, Math.PI * 2);
            ctx.fill();
          } else {
            const tierScale = city.zoomTier === 1 ? 1.05 : city.zoomTier === 2 ? 0.92 : 0.78;
            ctx.fillStyle = `rgba(147, 197, 253, ${0.44 * edgeFade * zAlpha})`;
            ctx.beginPath();
            ctx.arc(pt[0], pt[1], baseNodeR * tierScale, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }

      // 9. Golden illuminated city blooms
      for (const lit of activeLit) {
        const city = curById[lit.cityId];
        if (!city) continue;
        const angularDist = geoDistance(centerCoord, [city.lon, city.lat]);
        if (angularDist > Math.PI / 2 - 0.01) continue;
        const pt = projection([city.lon, city.lat]);
        if (!pt) continue;

        const tierMeta = TIERS[lit.tier];
        const ageMs = lit.litAt > 0 ? Math.max(0, now - lit.litAt) : 5000;
        const igniteScale = Math.min(1, ageMs / 420);
        const zoomFactor = 0.72 + 0.32 * Math.sqrt(cam.zoom);

        if (lit.tier === "blackout") {
          const fade = Math.max(0.25, 1 - ageMs / 1800);
          ctx.fillStyle = `rgba(239, 68, 68, ${fade * 0.85})`;
          ctx.beginPath();
          ctx.arc(pt[0], pt[1], 4.2, 0, Math.PI * 2);
          ctx.fill();
          if (ageMs < 900) {
            const p = ageMs / 900;
            ctx.strokeStyle = `rgba(239, 68, 68, ${(1 - p) * 0.7})`;
            ctx.lineWidth = 1.6;
            ctx.beginPath();
            ctx.arc(pt[0], pt[1], 6 + p * 26, 0, Math.PI * 2);
            ctx.stroke();
          }
          continue;
        }

        const glowR = tierMeta.glowRadius * zoomFactor * (0.4 + 0.6 * igniteScale);
        const shimmer = 0.92 + 0.08 * Math.sin(now * 0.0025 + lit.roundIndex * 1.7);

        ctx.save();
        ctx.globalCompositeOperation = "lighter";

        const bloom = ctx.createRadialGradient(
          pt[0],
          pt[1],
          0,
          pt[0],
          pt[1],
          glowR * shimmer,
        );
        if (lit.tier === "supernova") {
          bloom.addColorStop(0, "rgba(255, 253, 230, 0.98)");
          bloom.addColorStop(0.22, "rgba(254, 240, 138, 0.85)");
          bloom.addColorStop(0.5, "rgba(251, 191, 36, 0.42)");
          bloom.addColorStop(0.8, "rgba(245, 158, 11, 0.14)");
          bloom.addColorStop(1, "rgba(245, 158, 11, 0)");
        } else {
          bloom.addColorStop(0, "rgba(254, 249, 195, 0.92)");
          bloom.addColorStop(0.25, "rgba(251, 191, 36, 0.65)");
          bloom.addColorStop(0.58, "rgba(234, 88, 12, 0.22)");
          bloom.addColorStop(1, "rgba(234, 88, 12, 0)");
        }
        ctx.fillStyle = bloom;
        ctx.beginPath();
        ctx.arc(pt[0], pt[1], glowR * shimmer, 0, Math.PI * 2);
        ctx.fill();

        const sparks = getCitySparks(city);
        const spreadMult =
          lit.tier === "supernova"
            ? 1.85
            : lit.tier === "flare"
              ? 1.45
              : lit.tier === "beacon"
                ? 1.15
                : 0.85;
        for (const sp of sparks) {
          const spt = projection([
            city.lon + sp.dLon * spreadMult,
            city.lat + sp.dLat * spreadMult,
          ]);
          if (!spt) continue;
          ctx.fillStyle = `rgba(253, 224, 71, ${sp.alpha * igniteScale * 0.85})`;
          ctx.beginPath();
          ctx.arc(spt[0], spt[1], sp.size * (0.7 + 0.22 * Math.sqrt(cam.zoom)), 0, Math.PI * 2);
          ctx.fill();
        }

        ctx.fillStyle = "#fffbeb";
        ctx.beginPath();
        ctx.arc(pt[0], pt[1], lit.tier === "supernova" ? 4.4 : 3.2, 0, Math.PI * 2);
        ctx.fill();

        ctx.restore();

        if (ageMs < 1300) {
          const p = ageMs / 1300;
          const easeOut = 1 - Math.pow(1 - p, 3);
          ctx.strokeStyle = `rgba(254, 240, 138, ${(1 - p) * 0.85})`;
          ctx.lineWidth = lit.tier === "supernova" ? 2.4 : 1.7;
          ctx.beginPath();
          ctx.arc(pt[0], pt[1], 6 + easeOut * glowR * 1.45, 0, Math.PI * 2);
          ctx.stroke();
        }

        if (lit.tier === "supernova" && curMode !== "intro") {
          const p = (now * 0.00055) % 1;
          ctx.strokeStyle = `rgba(254, 249, 195, ${(1 - p) * 0.5})`;
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.arc(pt[0], pt[1], 8 + p * 34, 0, Math.PI * 2);
          ctx.stroke();
        }

        if (curMode !== "intro") {
          ctx.font = "600 11px ui-sans-serif, system-ui, -apple-system, sans-serif";
          ctx.textAlign = "center";
          ctx.fillStyle = "rgba(254, 249, 195, 0.92)";
          ctx.shadowColor = "rgba(2, 6, 23, 0.95)";
          ctx.shadowBlur = 6;
          ctx.fillText(city.name, pt[0], pt[1] - 11);
          ctx.shadowBlur = 0;
        }
      }

      // 10. Subtle spherical rim shading & inner blue atmosphere
      const innerRim = ctx.createRadialGradient(cx, cy, radius * 0.78, cx, cy, radius);
      innerRim.addColorStop(0, "rgba(0,0,0,0)");
      innerRim.addColorStop(0.75, "rgba(14, 165, 233, 0.08)");
      innerRim.addColorStop(1, "rgba(56, 189, 248, 0.34)");
      ctx.fillStyle = innerRim;
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();

      ctx.strokeStyle = "rgba(125, 211, 252, 0.25)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.stroke();

      ctx.restore();

      rafId = requestAnimationFrame(drawFrame);
    };

    rafId = requestAnimationFrame(drawFrame);

    // Pick closest currently-visible city to canvas (x, y)
    const findCityAt = (x: number, y: number, maxPixelDist: number): City | null => {
      const cam = cameraRef.current;
      const { cx, cy, radius } = getGlobeLayout();
      if (Math.hypot(x - cx, y - cy) > radius + 12) return null;

      const projection = geoOrthographic()
        .scale(radius)
        .translate([cx, cy])
        .rotate([-cam.lon, -cam.lat, 0])
        .clipAngle(90);

      const centerCoord: [number, number] = [cam.lon, cam.lat];
      let best: City | null = null;
      let bestDist = maxPixelDist;

      for (const city of propsRef.current.cities) {
        if (cityZoomOpacity(city.zoomTier, cam.zoom) < 0.25) continue;
        if (geoDistance(centerCoord, [city.lon, city.lat]) > Math.PI / 2 - 0.02) {
          continue;
        }
        const pt = projection([city.lon, city.lat]);
        if (!pt) continue;
        const d = Math.hypot(pt[0] - x, pt[1] - y);
        if (d < bestDist) {
          bestDist = d;
          best = city;
        }
      }
      return best;
    };

    const onPointerDown = (e: PointerEvent) => {
      if (propsRef.current.mode === "intro") return;
      canvas.setPointerCapture(e.pointerId);
      const rect = canvas.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;

      dragRef.current.pointers.set(e.pointerId, { x, y });
      cameraRef.current.flyTo = null;
      cameraRef.current.velLon = 0;
      cameraRef.current.velLat = 0;

      if (dragRef.current.pointers.size === 2) {
        const pts = Array.from(dragRef.current.pointers.values());
        dragRef.current.pinchStartDist = Math.hypot(
          pts[0].x - pts[1].x,
          pts[0].y - pts[1].y,
        );
        dragRef.current.pinchStartZoom = cameraRef.current.targetZoom;
        dragRef.current.moved = true;
      } else if (dragRef.current.pointers.size === 1) {
        dragRef.current.active = true;
        dragRef.current.pointerId = e.pointerId;
        dragRef.current.startX = x;
        dragRef.current.startY = y;
        dragRef.current.lastX = x;
        dragRef.current.lastY = y;
        dragRef.current.moved = false;
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;

      if (dragRef.current.pointers.has(e.pointerId)) {
        dragRef.current.pointers.set(e.pointerId, { x, y });
      }

      if (dragRef.current.pointers.size === 2) {
        const pts = Array.from(dragRef.current.pointers.values());
        const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        if (dragRef.current.pinchStartDist > 0) {
          const factor = dist / dragRef.current.pinchStartDist;
          cameraRef.current.targetZoom = clamp(
            dragRef.current.pinchStartZoom * factor,
            MIN_ZOOM,
            MAX_ZOOM,
          );
        }
        return;
      }

      if (dragRef.current.active && dragRef.current.pointerId === e.pointerId) {
        const dx = x - dragRef.current.lastX;
        const dy = y - dragRef.current.lastY;
        dragRef.current.lastX = x;
        dragRef.current.lastY = y;

        if (Math.hypot(x - dragRef.current.startX, y - dragRef.current.startY) > 6) {
          dragRef.current.moved = true;
        }

        const sensitivity = 0.28 / Math.pow(cameraRef.current.zoom, 0.9);
        cameraRef.current.lon = ((cameraRef.current.lon - dx * sensitivity + 540) % 360) - 180;
        cameraRef.current.lat = clamp(cameraRef.current.lat + dy * sensitivity, -78, 78);
        cameraRef.current.velLon = -dx * sensitivity * 0.65;
        cameraRef.current.velLat = dy * sensitivity * 0.65;
        setHoveredCity(null);
        return;
      }

      if (e.pointerType === "mouse" && propsRef.current.mode === "playing") {
        const hit = findCityAt(x, y, 16);
        if (hit) {
          setHoveredCity({ city: hit, x, y });
          canvas.style.cursor = "pointer";
        } else {
          setHoveredCity(null);
          canvas.style.cursor = "grab";
        }
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;

      dragRef.current.pointers.delete(e.pointerId);

      if (dragRef.current.active && dragRef.current.pointerId === e.pointerId) {
        const wasTap = !dragRef.current.moved;
        dragRef.current.active = false;
        dragRef.current.pointerId = -1;

        if (wasTap && propsRef.current.mode === "playing") {
          const hit = findCityAt(x, y, e.pointerType === "touch" ? 32 : 20);
          if (hit) {
            propsRef.current.onSelectCity(hit);
          }
        }
      }
    };

    const onWheel = (e: WheelEvent) => {
      if (propsRef.current.mode === "intro") return;
      e.preventDefault();
      cameraRef.current.flyTo = null;
      const factor = e.deltaY < 0 ? 1.15 : 0.87;
      cameraRef.current.targetZoom = clamp(
        cameraRef.current.targetZoom * factor,
        MIN_ZOOM,
        MAX_ZOOM,
      );
    };

    canvas.addEventListener("pointerdown", onPointerDown);
    canvas.addEventListener("pointermove", onPointerMove);
    canvas.addEventListener("pointerup", onPointerUp);
    canvas.addEventListener("pointercancel", onPointerUp);
    canvas.addEventListener("wheel", onWheel, { passive: false });

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      canvas.removeEventListener("pointerdown", onPointerDown);
      canvas.removeEventListener("pointermove", onPointerMove);
      canvas.removeEventListener("pointerup", onPointerUp);
      canvas.removeEventListener("pointercancel", onPointerUp);
      canvas.removeEventListener("wheel", onWheel);
    };
  }, []);

  return (
    <div
      ref={containerRef}
      className="relative h-full w-full select-none overflow-hidden touch-none"
    >
      <canvas
        ref={canvasRef}
        className="block h-full w-full"
        aria-label="Interactive 3D Earth at night"
      />

      {!worldLoaded && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <span className="rounded-full border border-sky-400/20 bg-slate-950/70 px-3.5 py-1.5 text-xs tracking-wider text-sky-200/70 backdrop-blur-md">
            Loading orbital map…
          </span>
        </div>
      )}

      {hoveredCity && mode === "playing" && !hardMode && (
        <div
          className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-full rounded-full border border-amber-300/25 bg-slate-950/88 px-2.5 py-1 text-xs font-medium text-amber-100 shadow-lg backdrop-blur-md"
          style={{
            left: hoveredCity.x,
            top: Math.max(24, hoveredCity.y - 12),
          }}
        >
          {hoveredCity.city.name}
          <span className="ml-1.5 text-slate-400">{hoveredCity.city.country}</span>
        </div>
      )}
    </div>
  );
}
