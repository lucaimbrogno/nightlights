import type { City, GamePrompt, PromptAnswer, RarityTier } from "@/lib/types";

function formatPop(popK: number): string {
  if (popK >= 1000) return `${(popK / 1000).toFixed(1)}M`;
  return `${Math.round(popK)}K`;
}

export function tierFromObscurity(
  popK: number,
  isCapital: boolean | undefined,
): Exclude<RarityTier, "blackout"> {
  if (isCapital && popK >= 2500) return "flicker";
  if (popK >= 6000) return "flicker";
  if (isCapital && popK >= 900) return "lantern";
  if (popK >= 2200) return "lantern";
  if (popK >= 900) return "beacon";
  if (popK >= 340) return "flare";
  return "supernova";
}

function tierForMillionPlus(c: City): Exclude<RarityTier, "blackout"> {
  if (c.pop >= 7000) return "flicker";
  if (c.pop >= 3500) return "lantern";
  if (c.pop >= 2000) return "beacon";
  if (c.pop >= 1350) return "flare";
  return "supernova";
}

function makeProcedural(
  id: string,
  category: GamePrompt["category"],
  prompt: string,
  hint: string,
  predicate: (c: City) => boolean,
  factFn: (c: City) => string,
  tierFn?: (c: City) => Exclude<RarityTier, "blackout">,
): GamePrompt {
  return {
    id,
    category,
    prompt,
    hint,
    answers: {},
    source: "procedural",
    dynamicMatch: (city: City): PromptAnswer | null => {
      if (!predicate(city)) return null;
      return {
        tier: tierFn ? tierFn(city) : tierFromObscurity(city.pop, city.isCapital),
        fact: factFn(city),
      };
    },
  };
}

function buildAllProceduralPrompts(): GamePrompt[] {
  const out: GamePrompt[] = [];

  // 1. UNESCO WORLD HERITAGE PROMPTS (434 real matched cities!)
  const unescoRegions: City["region"][] = [
    "Europe",
    "Asia",
    "Africa",
    "South America",
    "North America",
  ];
  for (const reg of unescoRegions) {
    out.push(
      makeProcedural(
        `proc-unesco-${reg.toLowerCase().replace(/\s+/g, "-")}`,
        "unesco",
        `Light up a city in ${reg} home to a UNESCO World Heritage site`,
        "Historic quarters, temples, monuments, or landmarks within 25 km.",
        (c) => c.region === reg && Boolean(c.unesco),
        (c) => `${c.name}, ${c.country} — UNESCO site: ${c.unesco}.`,
      ),
    );
  }
  out.push(
    makeProcedural(
      "proc-unesco-non-capital",
      "unesco",
      "Light up a non-capital city with a UNESCO World Heritage site",
      "Skip the national capitals — look for historic regional gems.",
      (c) => !c.isCapital && Boolean(c.unesco),
      (c) => `${c.name}, ${c.country} — UNESCO site: ${c.unesco}.`,
    ),
    makeProcedural(
      "proc-unesco-capital",
      "unesco",
      "Light up a national capital with a UNESCO World Heritage site",
      "From Rome and Quito to Kathmandu and Rabat.",
      (c) => Boolean(c.isCapital && c.unesco),
      (c) => `${c.name} (${c.country}) — UNESCO site: ${c.unesco}.`,
    ),
    makeProcedural(
      "proc-unesco-high-alt",
      "unesco",
      "Light up a city above 1,000 meters with a UNESCO World Heritage site",
      "High-altitude heritage cities across the Andes, Africa, and Asia.",
      (c) => (c.elev ?? 0) >= 1000 && Boolean(c.unesco),
      (c) =>
        `${c.name} sits at ${c.elev?.toLocaleString()}m — UNESCO site: ${c.unesco}.`,
    ),
  );

  // 2. 3D GLOBE ALIGNMENTS (Mind-bending latitude & longitude strips!)
  const lonStrips: { id: string; label: string; lon: number; hint: string }[] = [
    { id: "nyc", label: "New York (within 6° of 74°W)", lon: -74, hint: "Trace straight north and south down the 74th meridian." },
    { id: "london", label: "London (within 6° of the Prime Meridian)", lon: 0, hint: "Follow 0° longitude through Europe and West Africa." },
    { id: "tokyo", label: "Tokyo (within 6° of 140°E)", lon: 140, hint: "Follow 140°E from Japan down to Australia." },
    { id: "cairo", label: "Cairo (within 6° of 31°E)", lon: 31, hint: "Runs from St. Petersburg and Kyiv down through Africa." },
    { id: "la", label: "Los Angeles (within 6° of 118°W)", lon: -118, hint: "Follow the western Americas longitude line." },
    { id: "rome", label: "Rome (within 6° of 12.5°E)", lon: 12.5, hint: "Runs from Scandinavia through Central Europe into Africa." },
    { id: "singapore", label: "Singapore (within 6° of 104°E)", lon: 104, hint: "Slices vertically through East and Southeast Asia." },
  ];
  for (const s of lonStrips) {
    out.push(
      makeProcedural(
        `proc-lon-${s.id}`,
        "orbit",
        `Light up a city on the same longitude strip as ${s.label}`,
        s.hint,
        (c) => Math.abs(c.lon - s.lon) <= 6,
        (c) =>
          `${c.name}, ${c.country} sits at ${Math.abs(c.lon).toFixed(1)}°${c.lon >= 0 ? "E" : "W"} longitude.`,
      ),
    );
  }

  const latBelts: { id: string; label: string; min: number; max: number; hint: string }[] = [
    { id: "rome", label: "Rome (between 40°N and 44°N)", min: 40, max: 44, hint: "Surprisingly includes New York, Chicago, Toronto, and Sapporo!" },
    { id: "cairo", label: "Cairo (between 28°N and 32°N)", min: 28, max: 32, hint: "Connects North Africa, Texas, Shanghai, and northern India." },
    { id: "sydney", label: "Sydney (between 32°S and 36°S)", min: -36, max: -32, hint: "Circles the Southern Hemisphere through Cape Town and Buenos Aires." },
    { id: "london", label: "London (between 50°N and 53°N)", min: 50, max: 53, hint: "Follow the northern band across Europe, Canada, and Central Asia." },
    { id: "miami", label: "Miami (between 24°N and 28°N)", min: 24, max: 28, hint: "Stretches from Florida through Dubai, Taipei, and northern India." },
    { id: "tokyo", label: "Tokyo (between 34°N and 38°N)", min: 34, max: 38, hint: "Connects Japan, Korea, Athens, Lisbon, and Los Angeles." },
  ];
  for (const b of latBelts) {
    out.push(
      makeProcedural(
        `proc-lat-${b.id}`,
        "orbit",
        `Light up a city in the same latitude belt as ${b.label}`,
        b.hint,
        (c) => c.lat >= b.min && c.lat <= b.max,
        (c) =>
          `${c.name}, ${c.country} sits at ${Math.abs(c.lat).toFixed(1)}°${c.lat >= 0 ? "N" : "S"} latitude.`,
      ),
    );
  }

  out.push(
    makeProcedural(
      "proc-equator-band",
      "orbit",
      "Light up a city within 5° of the Equator",
      "Right along Earth's midline across South America, Africa, and Southeast Asia.",
      (c) => Math.abs(c.lat) <= 5,
      (c) =>
        `${c.name}, ${c.country} sits just ${Math.abs(c.lat).toFixed(1)}° from the Equator.`,
    ),
    makeProcedural(
      "proc-west-of-london-europe",
      "orbit",
      "Light up a city in Europe located WEST of London (longitude < 0°)",
      "More of Europe sits west of Greenwich than most people realize.",
      (c) => c.region === "Europe" && c.lon < -0.15,
      (c) =>
        `${c.name}, ${c.country} lies west of Greenwich at ${Math.abs(c.lon).toFixed(1)}°W.`,
    ),
    makeProcedural(
      "proc-deep-south",
      "orbit",
      "Light up a city south of the 30th parallel (deep Southern Hemisphere)",
      "Think southern South America, South Africa, Australia, and New Zealand.",
      (c) => c.lat <= -30,
      (c) => `${c.name}, ${c.country} sits far south at ${Math.abs(c.lat).toFixed(1)}°S.`,
    ),
    makeProcedural(
      "proc-subarctic",
      "orbit",
      "Light up a city north of the 60th parallel",
      "Land of midnight sun — Scandinavia, Iceland, Alaska, Canada, Russia.",
      (c) => c.lat >= 60,
      (c) => `${c.name}, ${c.country} sits way up at ${c.lat.toFixed(1)}°N.`,
    ),
    makeProcedural(
      "proc-tropics-africa",
      "orbit",
      "Light up a city in the Tropics in Africa (between 23.5°S and 23.5°N)",
      "Between the Tropics of Cancer and Capricorn.",
      (c) => c.region === "Africa" && Math.abs(c.lat) <= 23.5,
      (c) =>
        `${c.name}, ${c.country} sits in the African Tropics at ${Math.abs(c.lat).toFixed(1)}°${c.lat >= 0 ? "N" : "S"}.`,
    ),
    makeProcedural(
      "proc-tropics-asia",
      "orbit",
      "Light up a city in the Tropics in Asia (between 23.5°S and 23.5°N)",
      "South and Southeast Asia — from Mumbai to Jakarta and Manila.",
      (c) => c.region === "Asia" && Math.abs(c.lat) <= 23.5,
      (c) =>
        `${c.name}, ${c.country} sits in tropical Asia at ${Math.abs(c.lat).toFixed(1)}°${c.lat >= 0 ? "N" : "S"}.`,
    ),
    makeProcedural(
      "proc-tropics-americas",
      "orbit",
      "Light up a city in the Tropics in the Americas (between 23.5°S and 23.5°N)",
      "Mexico, the Caribbean, Central America, and northern South America.",
      (c) =>
        (c.region === "North America" || c.region === "South America") &&
        Math.abs(c.lat) <= 23.5,
      (c) =>
        `${c.name}, ${c.country} sits in the tropical Americas at ${Math.abs(c.lat).toFixed(1)}°${c.lat >= 0 ? "N" : "S"}.`,
    ),
  );

  // 3. ORBITAL TIMEZONES ("Midnight Somewhere")
  const tzZones: { utc: number; label: string; hint: string }[] = [
    { utc: 0, label: "UTC+0 (standard time in London, Lisbon & Accra)", hint: "From Iceland and Britain down to West Africa." },
    { utc: 1, label: "UTC+1 (standard time in Paris, Rome & Lagos)", hint: "Central Europe all the way down into West-Central Africa." },
    { utc: 2, label: "UTC+2 (standard time in Cairo, Athens & Johannesburg)", hint: "Eastern Europe straight down to South Africa." },
    { utc: 3, label: "UTC+3 (standard time in Istanbul, Nairobi & Riyadh)", hint: "From Moscow and Turkey down through East Africa." },
    { utc: 8, label: "UTC+8 (standard time in Singapore, Perth & Taipei)", hint: "China, Southeast Asia, and Western Australia share this clock." },
    { utc: 9, label: "UTC+9 (standard time in Tokyo & Seoul)", hint: "Japan, Korea, and eastern Indonesia." },
    { utc: -5, label: "UTC-5 (standard time in New York, Toronto & Lima)", hint: "Eastern North America straight down to Colombia and Peru!" },
    { utc: -3, label: "UTC-3 (standard time in Rio & Buenos Aires)", hint: "Eastern South America and Greenland." },
    { utc: -8, label: "UTC-8 (standard time in Los Angeles & Vancouver)", hint: "The Pacific coast of North America." },
  ];
  for (const tz of tzZones) {
    out.push(
      makeProcedural(
        `proc-tz-${tz.utc >= 0 ? `p${tz.utc}` : `m${Math.abs(tz.utc)}`}`,
        "orbit",
        `Light up a city in ${tz.label}`,
        tz.hint,
        (c) => c.utc === tz.utc,
        (c) =>
          `${c.name}, ${c.country} runs on UTC${tz.utc >= 0 ? `+${tz.utc}` : tz.utc} standard time.`,
      ),
    );
  }

  // 4. AVIATION / IATA AIRPORT CODES (2,356 matched airports!)
  out.push(
    makeProcedural(
      "proc-iata-exact-3",
      "aviation",
      "Light up a city whose 3-letter airport code matches its first 3 letters",
      "Think BOS (Boston), MAD (Madrid), BER (Berlin), SYD (Sydney), BOG (Bogotá)...",
      (c) => {
        if (!c.iata) return false;
        const clean = c.name
          .normalize("NFKD")
          .replace(/[\u0300-\u036f]/g, "")
          .replace(/[^a-zA-Z]/g, "")
          .toUpperCase();
        return clean.length >= 3 && clean.slice(0, 3) === c.iata;
      },
      (c) => `${c.name}, ${c.country} — Airport code ${c.iata}!`,
    ),
    makeProcedural(
      "proc-iata-starts-y",
      "aviation",
      "Light up a city whose 3-letter airport code starts with the letter Y",
      "Almost all Canadian airports start with Y — plus a few surprises abroad!",
      (c) => Boolean(c.iata && c.iata.startsWith("Y")),
      (c) => `${c.name}, ${c.country} — Airport code ${c.iata}.`,
    ),
  );
  for (const letter of ["A", "B", "C", "D", "G", "H", "K", "L", "M", "N", "P", "R", "S", "T"]) {
    out.push(
      makeProcedural(
        `proc-iata-letter-${letter.toLowerCase()}`,
        "aviation",
        `Light up a city with an airport whose 3-letter code starts with ${letter}`,
        `Think of major international hubs starting with ${letter}...`,
        (c) => Boolean(c.iata && c.iata.startsWith(letter)),
        (c) => `${c.name}, ${c.country} — Airport code ${c.iata}.`,
      ),
    );
  }

  // 5. ELEVATION & MOUNTAIN PROMPTS
  const elevCombos: { id: string; reg?: City["region"]; minElev: number; label: string; hint: string }[] = [
    { id: "sa-1500", reg: "South America", minElev: 1500, label: "a city in South America above 1,500 meters", hint: "High Andean cities from Colombia to Bolivia." },
    { id: "af-1200", reg: "Africa", minElev: 1200, label: "a city in Africa above 1,200 meters", hint: "East African Rift plateaus and Southern African highveld." },
    { id: "na-1000", reg: "North America", minElev: 1000, label: "a city in North America above 1,000 meters", hint: "Rockies, Sierra Madre, and Central American highlands." },
    { id: "as-1000", reg: "Asia", minElev: 1000, label: "a city in Asia above 1,000 meters", hint: "Iranian plateau, Himalayas, Yunnan, and Central Asia." },
    { id: "eu-600", reg: "Europe", minElev: 600, label: "a city in Europe sitting above 600 meters", hint: "Alpine valleys, Spanish meseta, and Balkan highlands." },
    { id: "world-2000", minElev: 2000, label: "a city anywhere on Earth above 2,000 meters", hint: "Serious altitude — over 6,500 feet above sea level." },
  ];
  for (const e of elevCombos) {
    out.push(
      makeProcedural(
        `proc-elev-${e.id}`,
        "geography",
        `Light up ${e.label}`,
        e.hint,
        (c) => (!e.reg || c.region === e.reg) && (c.elev ?? 0) >= e.minElev,
        (c) =>
          `${c.name}, ${c.country} sits at ${c.elev?.toLocaleString()}m (${Math.round((c.elev ?? 0) * 3.281).toLocaleString()} ft) elevation.`,
      ),
    );
  }
  out.push(
    makeProcedural(
      "proc-elev-capital-1000",
      "geography",
      "Light up a national capital sitting above 1,000 meters elevation",
      "From Mexico City and Nairobi to Quito, Windhoek, and Thimphu.",
      (c) => Boolean(c.isCapital) && (c.elev ?? 0) >= 1000,
      (c) =>
        `${c.name} (${c.country}) is a highland capital at ${c.elev?.toLocaleString()}m.`,
    ),
  );

  // 6. LANGUAGES & CULTURAL REGIONS
  out.push(
    makeProcedural(
      "proc-lang-fr-non-eu",
      "culture",
      "Light up a French-speaking city outside Europe",
      "Quebec, West & Central Africa, North Africa, and Indian Ocean islands.",
      (c) => c.region !== "Europe" && c.lang === "fr",
      (c) => `${c.name}, ${c.country} — a Francophone city outside Europe (pop. ~${formatPop(c.pop)}).`,
    ),
    makeProcedural(
      "proc-lang-pt",
      "culture",
      "Light up a city in a Portuguese-speaking country",
      "Portugal, Brazil, Angola, Mozambique, Cabo Verde, and Timor-Leste.",
      (c) => c.lang === "pt",
      (c) => `${c.name}, ${c.country} — part of the Portuguese-speaking world (pop. ~${formatPop(c.pop)}).`,
    ),
    makeProcedural(
      "proc-lang-ar-million",
      "culture",
      "Light up an Arabic-speaking city with over 1 million people",
      "Across North Africa and the Middle East.",
      (c) => c.lang === "ar" && c.pop >= 1000,
      (c) => `${c.name}, ${c.country} — major Arabic-speaking city (~${formatPop(c.pop)}).`,
      tierForMillionPlus,
    ),
    makeProcedural(
      "proc-lang-de",
      "culture",
      "Light up a city in a German-speaking region",
      "Germany, Austria, Switzerland, and Liechtenstein.",
      (c) => c.lang === "de",
      (c) => `${c.name}, ${c.country} — German-speaking city (pop. ~${formatPop(c.pop)}).`,
    ),
    makeProcedural(
      "proc-lang-es-high",
      "culture",
      "Light up a Spanish-speaking city above 1,000 meters elevation",
      "Highland hubs across Mexico, Central America, and the Andes.",
      (c) => c.lang === "es" && (c.elev ?? 0) >= 1000,
      (c) =>
        `${c.name}, ${c.country} sits at ${c.elev?.toLocaleString()}m in the Spanish-speaking world.`,
    ),
    makeProcedural(
      "proc-lang-en-non-us-uk",
      "culture",
      "Light up an English-speaking city outside the US and UK",
      "Canada, Ireland, Australia, New Zealand, Singapore, South Africa, Nigeria, Jamaica...",
      (c) =>
        c.lang === "en" &&
        c.country !== "United States" &&
        c.country !== "United Kingdom",
      (c) => `${c.name}, ${c.country} (pop. ~${formatPop(c.pop)}).`,
    ),
    makeProcedural(
      "proc-lang-it",
      "culture",
      "Light up a city in Italy",
      "Skip Rome and Milan to score a Supernova gem!",
      (c) => c.country === "Italy",
      (c) => `${c.name}, Italy (pop. ~${formatPop(c.pop)}).`,
    ),
    makeProcedural(
      "proc-japan-non-tokyo",
      "geography",
      "Light up a city in Japan (other than Tokyo)",
      "Zoom into Japan's islands to find lesser-known gems.",
      (c) => c.country === "Japan" && c.id !== "tokyo",
      (c) => `${c.name}, Japan (pop. ~${formatPop(c.pop)}).`,
    ),
  );

  // 7. CAPITALS & URBAN SCALE
  out.push(
    makeProcedural(
      "proc-cap-south",
      "geography",
      "Light up a national capital in the Southern Hemisphere",
      "South of the Equator — from Canberra and Wellington to Quito and Kigali.",
      (c) => Boolean(c.isCapital) && c.lat < 0,
      (c) => `${c.name} is the capital of ${c.country} (${Math.abs(c.lat).toFixed(1)}°S).`,
    ),
    makeProcedural(
      "proc-cap-africa",
      "geography",
      "Light up a national capital in Africa",
      "Over 50 sovereign capitals across the continent.",
      (c) => Boolean(c.isCapital) && c.region === "Africa",
      (c) => `${c.name} is the capital of ${c.country} (pop. ~${formatPop(c.pop)}).`,
    ),
    makeProcedural(
      "proc-cap-eu-under-1m",
      "geography",
      "Light up a national capital in Europe with under 1 million people",
      "Cozy European capitals like Reykjavík, Tallinn, Ljubljana, Bern, or Valletta.",
      (c) => Boolean(c.isCapital) && c.region === "Europe" && c.pop < 1000,
      (c) => `${c.name} is the capital of ${c.country} (pop. ~${formatPop(c.pop)}).`,
    ),
    makeProcedural(
      "proc-cap-asia",
      "geography",
      "Light up a national capital in Asia",
      "Rarer capitals like Thimphu, Vientiane, Muscat, or Ulaanbaatar shine brightest.",
      (c) => Boolean(c.isCapital) && c.region === "Asia",
      (c) => `${c.name} is the capital of ${c.country} (pop. ~${formatPop(c.pop)}).`,
    ),
  );

  for (const reg of ["Europe", "Asia", "North America", "South America", "Africa"] as City["region"][]) {
    out.push(
      makeProcedural(
        `proc-noncap-1m-${reg.toLowerCase().replace(/\s+/g, "-")}`,
        "geography",
        `Light up a non-capital city in ${reg} with over 1 million people`,
        `Big regional powerhouses in ${reg} that aren't national capitals.`,
        (c) => !c.isCapital && c.region === reg && c.pop >= 1000,
        (c) => `${c.name}, ${c.country} (~${formatPop(c.pop)}) — a major non-capital city.`,
        tierForMillionPlus,
      ),
    );
  }

  // 8. WORDPLAY & LETTER × REGION PROMPTS (~100 crisp verified prompts!)
  out.push(
    makeProcedural(
      "proc-word-san-saint",
      "wordplay",
      "Light up a city whose name starts with 'San', 'Santa', or 'Saint' (or 'St.')",
      "From San Francisco and Santiago to Saint Petersburg and Santa Cruz.",
      (c) => /^(San|Santa|Saint|St\.|São)\s/i.test(c.name),
      (c) => `${c.name}, ${c.country} (pop. ~${formatPop(c.pop)}).`,
    ),
    makeProcedural(
      "proc-word-ends-o",
      "wordplay",
      "Light up a city whose name ends with the letter O",
      "Tokyo, Toronto, Cairo, Oslo, Porto, Quito, Palermo, Maputo...",
      (c) => /o$/i.test(c.name.trim()),
      (c) => `${c.name}, ${c.country} ends in O (pop. ~${formatPop(c.pop)}).`,
    ),
    makeProcedural(
      "proc-word-4-letters",
      "wordplay",
      "Light up a city whose name is exactly 4 letters long",
      "Think Rome, Lima, Oslo, Baku, Lyon, Nice, Cork, Oulu, Agra...",
      (c) => {
        const lettersOnly = c.name.trim();
        return /^[A-Za-zÀ-ÿ]{4}$/.test(lettersOnly);
      },
      (c) => `${c.name} (${c.country}) is a crisp 4-letter city!`,
    ),
    makeProcedural(
      "proc-word-double-letter",
      "wordplay",
      "Light up a city whose name contains a double letter (like 'll', 'ss', 'tt')",
      "Dallas, Brussels, Sapporo, Ottawa, Tallinn, Marrakech, Wellington...",
      (c) => /([a-z])\1/i.test(c.name),
      (c) => `${c.name}, ${c.country} has a double letter in its name!`,
    ),
    makeProcedural(
      "proc-word-multiword",
      "wordplay",
      "Light up a city whose name has two or more words",
      "New York, Rio de Janeiro, Cape Town, Ho Chi Minh City, La Paz...",
      (c) => c.name.trim().includes(" "),
      (c) => `${c.name}, ${c.country} (pop. ~${formatPop(c.pop)}).`,
    ),
  );

  // Region × Starting Letter matrix (every combo verified >= 10 real cities)
  const regionLetters: { region: City["region"]; letters: string[] }[] = [
    { region: "Europe", letters: ["A", "B", "C", "D", "E", "G", "H", "K", "L", "M", "N", "O", "P", "R", "S", "T", "V"] },
    { region: "Asia", letters: ["A", "B", "C", "D", "G", "H", "J", "K", "L", "M", "N", "P", "R", "S", "T", "W", "Y"] },
    { region: "North America", letters: ["A", "B", "C", "G", "H", "L", "M", "O", "P", "R", "S", "T"] },
    { region: "South America", letters: ["A", "B", "C", "G", "L", "M", "P", "R", "S", "T", "V"] },
    { region: "Africa", letters: ["A", "B", "C", "D", "G", "K", "L", "M", "N", "O", "P", "S", "T"] },
  ];

  for (const { region, letters } of regionLetters) {
    for (const letter of letters) {
      out.push(
        makeProcedural(
          `proc-letter-${region.toLowerCase().replace(/\s+/g, "-")}-${letter.toLowerCase()}`,
          "wordplay",
          `Light up a city in ${region} starting with the letter ${letter}`,
          `Rarer ${letter}-cities in ${region} score bigger.`,
          (c) =>
            c.region === region &&
            c.name
              .normalize("NFKD")
              .replace(/[\u0300-\u036f]/g, "")
              .toUpperCase()
              .startsWith(letter),
          (c) => `${c.name}, ${c.country} (pop. ~${formatPop(c.pop)}).`,
        ),
      );
    }
  }

  return out;
}

export const PROCEDURAL_PROMPTS: GamePrompt[] = buildAllProceduralPrompts();
export const PROCEDURAL_PROMPTS_BY_ID: Record<string, GamePrompt> =
  Object.fromEntries(PROCEDURAL_PROMPTS.map((p) => [p.id, p]));
