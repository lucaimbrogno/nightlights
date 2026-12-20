#!/usr/bin/env python3
"""
Build the Nightlights world city catalog (~3,300 real cities) from free open datasets:
  1. GeoNames cities15000.zip + countryInfo.txt (CC-BY 4.0) — coords, pop, elevation, capitals, languages, timezones
  2. UNESCO World Heritage Centre API (whc001) — 1,270+ official UNESCO sites matched to nearby cities
  3. OpenFlights airports.dat — 3-letter IATA airport codes matched to nearby cities
Merged with Nightlights' curated cities in src/data/cities.ts.

Output: public/cities.json
"""

import csv
import io
import json
import math
import os
import re
import unicodedata
import urllib.request
import zipfile
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parent.parent
OUT_PATH = ROOT / "public" / "cities.json"
CURATED_TS = ROOT / "src" / "data" / "cities.ts"

COUNTRY_INFO_URL = "https://download.geonames.org/export/dump/countryInfo.txt"
CITIES_ZIP_URL = "https://download.geonames.org/export/dump/cities15000.zip"
UNESCO_EXPORT_URL = "https://data.unesco.org/api/explore/v2.1/catalog/datasets/whc001/exports/json"
OPENFLIGHTS_URL = "https://raw.githubusercontent.com/jpatokal/openflights/master/data/airports.dat"

CONTINENT_MAP = {
    "NA": "North America",
    "SA": "South America",
    "EU": "Europe",
    "AF": "Africa",
    "AS": "Asia",
    "OC": "Oceania",
    "AN": "Oceania",
}

COUNTRY_OVERRIDES = {
    "US": "United States",
    "GB": "United Kingdom",
    "KR": "South Korea",
    "KP": "North Korea",
    "CD": "DR Congo",
    "CG": "Republic of the Congo",
    "CI": "Côte d'Ivoire",
    "CZ": "Czechia",
    "AE": "United Arab Emirates",
    "TW": "Taiwan",
    "HK": "China",
    "MO": "China",
    "RU": "Russia",
    "VN": "Vietnam",
    "IR": "Iran",
    "SY": "Syria",
    "TZ": "Tanzania",
    "BO": "Bolivia",
    "VE": "Venezuela",
    "LA": "Laos",
    "MD": "Moldova",
    "MK": "North Macedonia",
    "PS": "Palestine",
    "TR": "Turkey",
}

JAN_1 = datetime(2026, 1, 15, 12, 0, 0)


def fetch_bytes(url: str) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": "NightlightsCityBuilder/1.0"})
    with urllib.request.urlopen(req, timeout=45) as r:
        return r.read()


def haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    r = 6371.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(a))


def slugify(text: str) -> str:
    norm = unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode("ascii")
    slug = re.sub(r"[^a-z0-9]+", "-", norm.lower()).strip("-")
    return slug or "city"


def tz_to_utc_offset(tz_name: str, fallback_lon: float) -> float:
    if tz_name:
        try:
            offset = ZoneInfo(tz_name).utcoffset(JAN_1)
            if offset is not None:
                return round(offset.total_seconds() / 3600.0 * 2) / 2
        except Exception:
            pass
    return float(round(fallback_lon / 15.0))


def parse_curated_cities() -> list[dict]:
    src = CURATED_TS.read_text(encoding="utf-8")
    pattern = re.compile(
        r'\{\s*id:\s*"([^"]+)",\s*name:\s*"([^"]+)",\s*country:\s*"([^"]+)",\s*region:\s*"([^"]+)",\s*lat:\s*(-?[\d.]+),\s*lon:\s*(-?[\d.]+),\s*pop:\s*(\d+)\s*\}'
    )
    out = []
    for m in pattern.finditer(src):
        out.append({
            "id": m.group(1),
            "name": m.group(2),
            "country": m.group(3),
            "region": m.group(4),
            "lat": float(m.group(5)),
            "lon": float(m.group(6)),
            "pop": int(m.group(7)),
            "curated": True,
        })
    return out


def load_unesco_sites() -> list[dict]:
    print("Downloading UNESCO World Heritage sites...")
    try:
        raw = json.loads(fetch_bytes(UNESCO_EXPORT_URL))
    except Exception as e:
        print(f"Warning: could not fetch UNESCO data ({e}), continuing without it.")
        return []
    sites = []
    for row in raw:
        coords = row.get("geo_point_2d")
        if not isinstance(coords, dict):
            continue
        lat = coords.get("lat")
        lon = coords.get("lon")
        name = (row.get("name_en") or "").strip()
        if lat is None or lon is None or not name:
            continue
        sites.append({
            "name": name,
            "lat": float(lat),
            "lon": float(lon),
            "cat": (row.get("category") or "Cultural").strip(),
        })
    print(f"Loaded {len(sites):,} UNESCO World Heritage sites.")
    return sites


def load_airports() -> list[dict]:
    print("Downloading OpenFlights airports...")
    try:
        raw = fetch_bytes(OPENFLIGHTS_URL).decode("utf-8", errors="replace")
    except Exception as e:
        print(f"Warning: could not fetch OpenFlights ({e}), continuing without it.")
        return []
    airports = []
    reader = csv.reader(io.StringIO(raw))
    for row in reader:
        if len(row) < 8:
            continue
        iata = row[4].strip()
        if len(iata) != 3 or not iata.isalpha() or iata == "\\N":
            continue
        name = row[1].strip()
        city_name = row[2].strip().lower()
        try:
            lat = float(row[6])
            lon = float(row[7])
        except ValueError:
            continue
        is_intl = "international" in name.lower()
        airports.append({
            "iata": iata.upper(),
            "name": name,
            "city": city_name,
            "lat": lat,
            "lon": lon,
            "intl": is_intl,
        })
    print(f"Loaded {len(airports):,} IATA airports.")
    return airports


def main() -> None:
    curated = parse_curated_cities()
    print(f"Parsed {len(curated)} curated cities from src/data/cities.ts")

    print("Downloading GeoNames countryInfo.txt...")
    ci_raw = fetch_bytes(COUNTRY_INFO_URL).decode("utf-8")
    countries: dict[str, dict] = {}
    for line in ci_raw.splitlines():
        if not line or line.startswith("#"):
            continue
        parts = line.split("\t")
        if len(parts) < 9:
            continue
        iso = parts[0].strip()
        name = COUNTRY_OVERRIDES.get(iso, parts[4].strip())
        continent = CONTINENT_MAP.get(parts[8].strip(), "Asia")
        langs_raw = parts[15].strip() if len(parts) > 15 else ""
        primary_lang = langs_raw.split(",")[0].split("-")[0].lower() if langs_raw else ""
        countries[iso] = {"name": name, "region": continent, "lang": primary_lang}

    print("Downloading GeoNames cities15000.zip...")
    zb = fetch_bytes(CITIES_ZIP_URL)
    geo_rows: list[dict] = []
    with zipfile.ZipFile(io.BytesIO(zb)) as zf:
        with zf.open("cities15000.txt") as f:
            for raw_line in f:
                parts = raw_line.decode("utf-8").split("\t")
                if len(parts) < 18:
                    continue
                if parts[6] != "P":
                    continue
                feature_code = parts[7]
                if feature_code in ("PPLX", "PPLQ", "PPLW"):
                    continue
                cc = parts[8].strip()
                cinfo = countries.get(cc)
                if not cinfo:
                    continue
                pop = int(parts[14] or 0)
                is_capital = feature_code == "PPLC"
                if not is_capital and pop < 150000:
                    continue
                name = parts[1].strip()
                lat = float(parts[4])
                lon = float(parts[5])
                elev_str = parts[15].strip() or parts[16].strip()
                try:
                    elev = int(round(float(elev_str)))
                except ValueError:
                    elev = 0
                if elev < -500 or elev > 6000:
                    elev = 0

                region = cinfo["region"]
                if cc == "RU":
                    region = "Europe" if lon < 60 else "Asia"
                elif cc == "TR":
                    region = "Europe" if lon < 29.5 else "Asia"

                tz_name = parts[17].strip()
                utc = tz_to_utc_offset(tz_name, lon)

                geo_rows.append({
                    "geonameId": parts[0],
                    "name": name,
                    "asciiName": parts[2].strip(),
                    "country": cinfo["name"],
                    "cc": cc,
                    "lang": cinfo["lang"],
                    "region": region,
                    "lat": round(lat, 2),
                    "lon": round(lon, 2),
                    "pop": max(1, round(pop / 1000)),
                    "elev": elev,
                    "utc": utc,
                    "isCapital": is_capital,
                })

    print(f"Loaded {len(geo_rows):,} candidate GeoNames cities.")

    final_cities: list[dict] = []
    used_ids: set[str] = set()

    for c in curated:
        best_geo = None
        best_dist = 45.0
        for g in geo_rows:
            if abs(g["lat"] - c["lat"]) > 0.6 or abs(g["lon"] - c["lon"]) > 0.8:
                continue
            d = haversine_km(c["lat"], c["lon"], g["lat"], g["lon"])
            if d < best_dist:
                best_dist = d
                best_geo = g

        # Resolve language for small curated cities if no GeoNames match
        fallback_lang = ""
        if best_geo:
            fallback_lang = best_geo["lang"]
        else:
            for cinfo in countries.values():
                if cinfo["name"] == c["country"]:
                    fallback_lang = cinfo["lang"]
                    break

        entry = {
            "id": c["id"],
            "name": c["name"],
            "country": c["country"],
            "region": c["region"],
            "lat": round(c["lat"], 2),
            "lon": round(c["lon"], 2),
            "pop": c["pop"],
            "elev": best_geo["elev"] if best_geo else 0,
            "utc": best_geo["utc"] if best_geo else float(round(c["lon"] / 15.0)),
            "lang": fallback_lang,
            "isCapital": best_geo["isCapital"] if best_geo else False,
            "curated": True,
        }
        elev_fixes = {
            "lhasa": 3656,
            "cusco": 3399,
            "thimphu": 2334,
            "oaxaca": 1555,
            "innsbruck": 574,
            "lillehammer": 240,
            "yellowknife": 206,
            "nuuk": 5,
            "ushuaia": 23,
            "monaco": 30,
            "cannes": 12,
            "oxford": 70,
            "bruges": 5,
            "coimbra": 43,
            "tromso": 10,
        }
        if entry["id"] in elev_fixes and entry["elev"] == 0:
            entry["elev"] = elev_fixes[entry["id"]]

        cap_overrides = {
            "thimphu": True,
            "nuuk": True,
            "monaco": True,
            "reykjavik": True,
            "wellington": True,
            "ottawa": True,
            "washington-dc": True,
            "brasilia": True,
            "nicosia": True,
            "bratislava": True,
            "windhoek": True,
            "sarajevo": True,
            "san-jose-cr": True,
            "san-juan": True,
        }
        if entry["id"] in cap_overrides:
            entry["isCapital"] = cap_overrides[entry["id"]]

        # Bilingual / regional language tweaks
        if entry["id"] == "montreal":
            entry["lang"] = "fr"
        elif entry["id"] in ("geneva", "brussels"):
            entry["lang"] = "fr"
        elif entry["id"] == "zurich":
            entry["lang"] = "de"

        final_cities.append(entry)
        used_ids.add(entry["id"])

    geo_rows.sort(key=lambda g: (0 if g["isCapital"] else 1, -g["pop"]))

    grid: dict[tuple[int, int], list[dict]] = {}

    def add_to_grid(item: dict) -> None:
        gx, gy = int(math.floor(item["lon"])), int(math.floor(item["lat"]))
        grid.setdefault((gx, gy), []).append(item)

    for fc in final_cities:
        add_to_grid(fc)

    def has_nearby(lat: float, lon: float, radius_km: float) -> bool:
        gx, gy = int(math.floor(lon)), int(math.floor(lat))
        for dx in (-1, 0, 1):
            for dy in (-1, 0, 1):
                for other in grid.get((gx + dx, gy + dy), ()):
                    if haversine_km(lat, lon, other["lat"], other["lon"]) < radius_km:
                        return True
        return False

    for g in geo_rows:
        dedup_km = 8.0 if g["isCapital"] else 14.0
        if has_nearby(g["lat"], g["lon"], dedup_km):
            continue

        base_id = slugify(g["asciiName"] or g["name"])
        cid = base_id
        if cid in used_ids:
            cid = f"{base_id}-{g['cc'].lower()}"
        if cid in used_ids:
            cid = f"{cid}-{g['geonameId']}"

        used_ids.add(cid)
        entry = {
            "id": cid,
            "name": g["name"],
            "country": g["country"],
            "region": g["region"],
            "lat": g["lat"],
            "lon": g["lon"],
            "pop": g["pop"],
            "elev": g["elev"],
            "utc": g["utc"],
            "lang": g["lang"],
            "isCapital": g["isCapital"],
        }
        final_cities.append(entry)
        add_to_grid(entry)

    # Match UNESCO World Heritage sites within 25km of each city
    unesco_sites = load_unesco_sites()
    if unesco_sites:
        u_grid: dict[tuple[int, int], list[dict]] = {}
        for s in unesco_sites:
            u_grid.setdefault((int(math.floor(s["lon"])), int(math.floor(s["lat"]))), []).append(s)
        matched_u = 0
        for c in final_cities:
            gx, gy = int(math.floor(c["lon"])), int(math.floor(c["lat"]))
            best_s = None
            best_d = 26.0
            for dx in (-1, 0, 1):
                for dy in (-1, 0, 1):
                    for s in u_grid.get((gx + dx, gy + dy), ()):
                        d = haversine_km(c["lat"], c["lon"], s["lat"], s["lon"])
                        if d < best_d:
                            best_d = d
                            best_s = s
            if best_s:
                c["unesco"] = best_s["name"][:70]
                matched_u += 1
        print(f"Matched UNESCO World Heritage sites to {matched_u:,} cities.")

    # Match primary IATA airport code within 35km
    airports = load_airports()
    if airports:
        a_grid: dict[tuple[int, int], list[dict]] = {}
        for a in airports:
            a_grid.setdefault((int(math.floor(a["lon"])), int(math.floor(a["lat"]))), []).append(a)
        matched_a = 0
        for c in final_cities:
            gx, gy = int(math.floor(c["lon"])), int(math.floor(c["lat"]))
            best_a = None
            best_score = -1.0
            cname = c["name"].lower()
            for dx in (-1, 0, 1):
                for dy in (-1, 0, 1):
                    for a in a_grid.get((gx + dx, gy + dy), ()):
                        d = haversine_km(c["lat"], c["lon"], a["lat"], a["lon"])
                        if d > 38.0:
                            continue
                        score = (40.0 - d) + (35.0 if a["intl"] else 0.0) + (25.0 if a["city"] == cname else 0.0)
                        if score > best_score:
                            best_score = score
                            best_a = a
            if best_a:
                c["iata"] = best_a["iata"]
                matched_a += 1
        print(f"Matched IATA airport codes to {matched_a:,} cities.")

    # Assign progressive zoom visibility tier (1..4)
    tier_counts = {1: 0, 2: 0, 3: 0, 4: 0}
    for c in final_cities:
        if c.get("curated") or c["isCapital"] or c["pop"] >= 2800:
            c["zoomTier"] = 1
        elif c["pop"] >= 850:
            c["zoomTier"] = 2
        elif c["pop"] >= 350:
            c["zoomTier"] = 3
        else:
            c["zoomTier"] = 4
        tier_counts[c["zoomTier"]] += 1
        c.pop("curated", None)

    final_cities.sort(key=lambda c: (c["zoomTier"], -c["pop"]))

    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    with open(OUT_PATH, "w", encoding="utf-8") as f:
        json.dump(final_cities, f, ensure_ascii=False, separators=(",", ":"))

    size_kb = os.path.getsize(OUT_PATH) / 1024
    print(f"Wrote {OUT_PATH.relative_to(ROOT)}: {len(final_cities):,} cities ({size_kb:.1f} KB)")
    print("Zoom tiers:", tier_counts)


if __name__ == "__main__":
    main()
