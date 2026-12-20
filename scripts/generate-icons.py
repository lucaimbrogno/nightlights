#!/usr/bin/env python3
"""Generate crisp SVG and PNG PWA icons for Nightlights."""

import math
import struct
import zlib
from pathlib import Path

PUBLIC = Path(__file__).resolve().parent.parent / "public"
PUBLIC.mkdir(parents=True, exist_ok=True)

SVG = """<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">
  <defs>
    <radialGradient id="space" cx="50%" cy="45%" r="65%">
      <stop offset="0%" stop-color="#0e1b3c"/>
      <stop offset="100%" stop-color="#040711"/>
    </radialGradient>
    <radialGradient id="globe" cx="38%" cy="35%" r="65%">
      <stop offset="0%" stop-color="#172554"/>
      <stop offset="70%" stop-color="#0a1026"/>
      <stop offset="100%" stop-color="#040712"/>
    </radialGradient>
    <radialGradient id="glow" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#fef08a" stop-opacity="1"/>
      <stop offset="40%" stop-color="#f59e0b" stop-opacity="0.7"/>
      <stop offset="100%" stop-color="#f59e0b" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="128" height="128" rx="28" fill="url(#space)"/>
  <circle cx="64" cy="64" r="44" fill="none" stroke="#38bdf8" stroke-opacity="0.35" stroke-width="5"/>
  <circle cx="64" cy="64" r="41" fill="url(#globe)"/>
  <circle cx="48" cy="52" r="14" fill="url(#glow)"/>
  <circle cx="76" cy="58" r="18" fill="url(#glow)"/>
  <circle cx="60" cy="78" r="11" fill="url(#glow)"/>
  <circle cx="48" cy="52" r="3" fill="#fef9c3"/>
  <circle cx="76" cy="58" r="3.8" fill="#fef9c3"/>
  <circle cx="60" cy="78" r="2.4" fill="#fef9c3"/>
</svg>
"""


def write_png(path: Path, width: int, height: int, rgba_rows: list[bytes]) -> None:
    def chunk(tag: bytes, data: bytes) -> bytes:
        crc = zlib.crc32(tag + data) & 0xFFFFFFFF
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", crc)

    raw = b"".join(b"\x00" + row for row in rgba_rows)
    ihdr = struct.pack(">IIBBBBB", width, height, 8, 6, 0, 0, 0)
    png = b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", zlib.compress(raw, 9)) + chunk(b"IEND", b"")
    path.write_bytes(png)


def render_icon(size: int) -> list[bytes]:
    lights = [
        (48.0, 52.0, 14.0, 1.0),
        (76.0, 58.0, 18.0, 1.15),
        (60.0, 78.0, 11.0, 0.85),
        (82.0, 44.0, 8.0, 0.65),
    ]
    rows: list[bytes] = []
    scale = 128.0 / size
    for py in range(size):
        row = bytearray(size * 4)
        v = (py + 0.5) * scale
        for px in range(size):
            u = (px + 0.5) * scale
            dx = u - 64.0
            dy = v - 64.0
            dist = math.hypot(dx, dy)

            # Deep space background
            bg_t = min(1.0, dist / 90.0)
            r = 14.0 * (1 - bg_t) + 4.0 * bg_t
            g = 27.0 * (1 - bg_t) + 7.0 * bg_t
            b = 60.0 * (1 - bg_t) + 17.0 * bg_t

            # Outer atmosphere halo
            if 39.0 <= dist <= 54.0:
                halo = math.exp(-((dist - 42.5) ** 2) / 18.0) * 0.55
                r += 56.0 * halo
                g += 189.0 * halo
                b += 248.0 * halo

            # Dark 3D Earth sphere
            if dist <= 41.0:
                gx = (u - 48.0) / 55.0
                gy = (v - 45.0) / 55.0
                gt = min(1.0, math.hypot(gx, gy))
                r = 23.0 * (1 - gt) + 5.0 * gt
                g = 37.0 * (1 - gt) + 9.0 * gt
                b = 84.0 * (1 - gt) + 22.0 * gt

                # Rim sheen
                rim = max(0.0, (dist - 34.0) / 7.0) ** 2
                r += 45.0 * rim
                g += 140.0 * rim
                b += 225.0 * rim

                # Golden city light clusters
                for lx, ly, rad, strength in lights:
                    ld = math.hypot(u - lx, v - ly)
                    if ld < rad:
                        k = (1.0 - ld / rad) ** 2.2 * strength
                        core = math.exp(-(ld ** 2) / 7.5)
                        r += 245.0 * k + 255.0 * core
                        g += 165.0 * k + 245.0 * core
                        b += 35.0 * k + 185.0 * core

            idx = px * 4
            row[idx] = max(0, min(255, int(round(r))))
            row[idx + 1] = max(0, min(255, int(round(g))))
            row[idx + 2] = max(0, min(255, int(round(b))))
            row[idx + 3] = 255
        rows.append(bytes(row))
    return rows


def main() -> None:
    (PUBLIC / "icon.svg").write_text(SVG, encoding="utf-8")
    for fname, sz in [
        ("icon-192.png", 192),
        ("icon-512.png", 512),
        ("icon-maskable-512.png", 512),
        ("apple-touch-icon.png", 180),
    ]:
        write_png(PUBLIC / fname, sz, sz, render_icon(sz))
        print(f"Generated {fname} ({sz}x{sz})")


if __name__ == "__main__":
    main()
