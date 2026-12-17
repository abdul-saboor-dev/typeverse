#!/usr/bin/env python3
"""Generate Typeverse social and icon artwork from the self-hosted fonts.

Requires Pillow and fontTools. The composition deliberately keeps every
motif in the corners so the wordmark and tagline sit in a clear safe zone.
"""

from __future__ import annotations

import math
import random
import tempfile
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont
from fontTools.ttLib import TTFont

ROOT = Path(__file__).resolve().parents[1]
PUBLIC = ROOT / "public"
SCALE = 4

INK = (7, 9, 24, 255)
PLUM = (43, 18, 35, 255)
NAVY = (8, 18, 52, 255)
CREAM = (255, 248, 235, 255)
MUTED = (205, 211, 232, 255)
CORAL = (255, 74, 57, 255)
CORAL_DEEP = (190, 35, 48, 255)
CORAL_LIGHT = (255, 196, 174, 255)
BLUE = (70, 105, 255, 255)
BLUE_LIGHT = (159, 180, 255, 255)
TEAL = (47, 184, 166, 255)


def font_path(source: Path, directory: Path) -> Path:
    font = TTFont(source)
    font.flavor = None
    target = directory / f"{source.stem}.ttf"
    font.save(target)
    return target


def scaled_box(box: tuple[float, float, float, float]) -> tuple[int, int, int, int]:
    return tuple(round(value * SCALE) for value in box)  # type: ignore[return-value]


def points(values: list[tuple[float, float]]) -> list[tuple[int, int]]:
    return [(round(x * SCALE), round(y * SCALE)) for x, y in values]


def smooth_closed(control: list[tuple[float, float]], samples: int = 14) -> list[tuple[float, float]]:
    """Catmull-Rom closed spline through asymmetric control points."""
    result: list[tuple[float, float]] = []
    count = len(control)
    for index in range(count):
        p0 = control[(index - 1) % count]
        p1 = control[index]
        p2 = control[(index + 1) % count]
        p3 = control[(index + 2) % count]
        for step in range(samples):
            t = step / samples
            t2 = t * t
            t3 = t2 * t
            result.append(
                (
                    0.5
                    * (
                        2 * p1[0]
                        + (-p0[0] + p2[0]) * t
                        + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2
                        + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3
                    ),
                    0.5
                    * (
                        2 * p1[1]
                        + (-p0[1] + p2[1]) * t
                        + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2
                        + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3
                    ),
                )
            )
    return result


def bezier(
    start: tuple[float, float],
    control_a: tuple[float, float],
    control_b: tuple[float, float],
    end: tuple[float, float],
    samples: int = 48,
) -> list[tuple[float, float]]:
    result = []
    for step in range(samples + 1):
        t = step / samples
        u = 1 - t
        result.append(
            (
                u**3 * start[0] + 3 * u * u * t * control_a[0] + 3 * u * t * t * control_b[0] + t**3 * end[0],
                u**3 * start[1] + 3 * u * u * t * control_a[1] + 3 * u * t * t * control_b[1] + t**3 * end[1],
            )
        )
    return result


def draw_background(width: int, height: int, split: bool = True) -> Image.Image:
    image = Image.new("RGBA", (width * SCALE, height * SCALE), INK)
    # Corner colour fields only. Nothing decorative crosses the text zone.
    glow = Image.new("RGBA", image.size, (0, 0, 0, 0))
    glow_draw = ImageDraw.Draw(glow)
    if split:
        glow_draw.ellipse(scaled_box((-260, -230, 470, 360)), fill=(*PLUM[:3], 205))
        glow_draw.ellipse(scaled_box((760, -250, 1430, 390)), fill=(*NAVY[:3], 225))
        glow_draw.ellipse(scaled_box((820, 390, 1370, 820)), fill=(16, 38, 92, 120))
        glow_draw.ellipse(scaled_box((-240, 400, 350, 820)), fill=(54, 18, 38, 110))
    else:
        glow_draw.ellipse(scaled_box((-180, -170, 330, 300)), fill=(*PLUM[:3], 220))
        glow_draw.ellipse(scaled_box((220, -190, 700, 330)), fill=(*NAVY[:3], 235))
    glow = glow.filter(ImageFilter.GaussianBlur(72 * SCALE))
    image.alpha_composite(glow)

    # A restrained vignette gives the flat fields depth without texture noise.
    vignette = Image.new("L", image.size, 0)
    vignette_draw = ImageDraw.Draw(vignette)
    vignette_draw.ellipse(
        scaled_box((-width * 0.22, -height * 0.38, width * 1.22, height * 1.38)),
        fill=255,
    )
    vignette = vignette.filter(ImageFilter.GaussianBlur(90 * SCALE))
    dark = Image.new("RGBA", image.size, (0, 0, 0, 255))
    image = Image.composite(image, dark, vignette)
    return image


def draw_stars(
    image: Image.Image,
    width: int,
    height: int,
    safe: tuple[float, float, float, float],
    count: int,
    seed: int,
) -> None:
    draw = ImageDraw.Draw(image, "RGBA")
    rng = random.Random(seed)
    placed = 0
    attempts = 0
    while placed < count and attempts < count * 30:
        attempts += 1
        x = rng.uniform(28, width - 28)
        y = rng.uniform(24, height - 24)
        if safe[0] <= x <= safe[2] and safe[1] <= y <= safe[3]:
            continue
        radius = rng.choice((0.8, 1.0, 1.2, 1.6, 2.0))
        alpha = rng.randint(70, 190)
        draw.ellipse(
            scaled_box((x - radius, y - radius, x + radius, y + radius)),
            fill=(235, 240, 255, alpha),
        )
        placed += 1

    # Two quiet four-point stars, both outside the safe zone.
    for cx, cy, size in ((width - 82, 76, 15), (84, height - 72, 11)):
        draw.polygon(
            points(
                [
                    (cx, cy - size),
                    (cx + size * 0.22, cy - size * 0.22),
                    (cx + size, cy),
                    (cx + size * 0.22, cy + size * 0.22),
                    (cx, cy + size),
                    (cx - size * 0.22, cy + size * 0.22),
                    (cx - size, cy),
                    (cx - size * 0.22, cy - size * 0.22),
                ]
            ),
            fill=(255, 244, 214, 220),
        )


def draw_rose(
    image: Image.Image,
    cx: float,
    cy: float,
    radius: float,
    rotation: float = -8,
) -> None:
    """Asymmetric layered rose. Offset partial arcs avoid a target motif."""
    layer = Image.new("RGBA", image.size, (0, 0, 0, 0))
    draw = ImageDraw.Draw(layer, "RGBA")

    def transform(local: list[tuple[float, float]]) -> list[tuple[float, float]]:
        angle = math.radians(rotation)
        cos_a, sin_a = math.cos(angle), math.sin(angle)
        return [
            (cx + (x * cos_a - y * sin_a) * radius, cy + (x * sin_a + y * cos_a) * radius)
            for x, y in local
        ]

    outer = [
        (-0.92, -0.18), (-0.72, -0.72), (-0.18, -0.92), (0.34, -1.02),
        (0.82, -0.68), (1.04, -0.08), (0.78, 0.48), (0.88, 0.82),
        (0.28, 0.96), (-0.28, 0.82), (-0.76, 0.92), (-1.02, 0.38),
    ]
    middle = [
        (-0.68, -0.28), (-0.42, -0.72), (0.16, -0.78), (0.62, -0.48),
        (0.76, 0.08), (0.48, 0.58), (-0.08, 0.72), (-0.58, 0.48),
    ]
    inner = [
        (-0.38, -0.28), (-0.05, -0.52), (0.38, -0.34), (0.48, 0.12),
        (0.18, 0.42), (-0.28, 0.34), (-0.48, 0.02),
    ]
    draw.polygon(points(transform(smooth_closed(outer))), fill=CORAL_DEEP)
    draw.polygon(points(transform(smooth_closed([(x + 0.04, y - 0.05) for x, y in outer]))), fill=CORAL)
    draw.polygon(points(transform(smooth_closed(middle))), fill=(244, 55, 43, 255))
    draw.polygon(points(transform(smooth_closed(inner))), fill=(255, 91, 66, 255))

    # Two broken, offset petal arcs and a small comma centre.
    for box, start, end, width in (
        ((-0.58, -0.48, 0.42, 0.42), 205, 438, 0.055),
        ((-0.24, -0.34, 0.46, 0.30), 18, 252, 0.05),
        ((-0.34, -0.12, 0.20, 0.38), 118, 330, 0.045),
    ):
        local_box = (
            cx + box[0] * radius,
            cy + box[1] * radius,
            cx + box[2] * radius,
            cy + box[3] * radius,
        )
        draw.arc(
            scaled_box(local_box),
            start=start + rotation,
            end=end + rotation,
            fill=(*CORAL_LIGHT[:3], 235),
            width=max(2, round(width * radius * SCALE)),
        )
    draw.ellipse(
        scaled_box((cx - radius * 0.09, cy - radius * 0.07, cx + radius * 0.08, cy + radius * 0.08)),
        fill=CORAL_LIGHT,
    )
    image.alpha_composite(layer)


def draw_leaf(
    image: Image.Image,
    start: tuple[float, float],
    tip: tuple[float, float],
    width: float,
    colour: tuple[int, int, int, int],
    bend: float = 0.22,
) -> None:
    draw = ImageDraw.Draw(image, "RGBA")
    dx, dy = tip[0] - start[0], tip[1] - start[1]
    length = math.hypot(dx, dy)
    nx, ny = -dy / length, dx / length
    mid = ((start[0] + tip[0]) / 2, (start[1] + tip[1]) / 2)
    upper = bezier(
        start,
        (start[0] + dx * 0.28 + nx * width, start[1] + dy * 0.28 + ny * width),
        (mid[0] + dx * bend + nx * width * 0.72, mid[1] + dy * bend + ny * width * 0.72),
        tip,
    )
    lower = bezier(
        tip,
        (mid[0] + dx * bend - nx * width * 0.58, mid[1] + dy * bend - ny * width * 0.58),
        (start[0] + dx * 0.25 - nx * width * 0.68, start[1] + dy * 0.25 - ny * width * 0.68),
        start,
    )
    draw.polygon(points(upper + lower), fill=colour)
    vein = bezier(
        (start[0] + dx * 0.06, start[1] + dy * 0.06),
        (mid[0] - dx * 0.08 + nx * width * 0.10, mid[1] - dy * 0.08 + ny * width * 0.10),
        (mid[0] + dx * 0.18 - nx * width * 0.04, mid[1] + dy * 0.18 - ny * width * 0.04),
        (tip[0] - dx * 0.05, tip[1] - dy * 0.05),
    )
    draw.line(points(vein), fill=(220, 232, 255, 190), width=max(2, round(2.2 * SCALE)))


def draw_planet(image: Image.Image, cx: float, cy: float, radius: float) -> None:
    """Ringed planet with the ring contained around the planet itself."""
    ring_layer = Image.new("RGBA", image.size, (0, 0, 0, 0))
    ring_draw = ImageDraw.Draw(ring_layer, "RGBA")
    ring_box = (cx - radius * 1.72, cy - radius * 0.48, cx + radius * 1.72, cy + radius * 0.48)
    ring_draw.ellipse(scaled_box(ring_box), outline=(*BLUE_LIGHT[:3], 225), width=round(5 * SCALE))
    ring_layer = ring_layer.rotate(11, resample=Image.Resampling.BICUBIC, center=(cx * SCALE, cy * SCALE))
    image.alpha_composite(ring_layer)

    planet = Image.new("RGBA", image.size, (0, 0, 0, 0))
    draw = ImageDraw.Draw(planet, "RGBA")
    bands = [
        (-1.00, (255, 112, 82, 255)),
        (-0.62, (255, 82, 66, 255)),
        (-0.28, (238, 58, 58, 255)),
        (0.05, (255, 126, 91, 255)),
        (0.38, (226, 48, 55, 255)),
        (0.68, (255, 91, 71, 255)),
        (1.00, (255, 91, 71, 255)),
    ]
    for index in range(len(bands) - 1):
        y0 = cy + bands[index][0] * radius
        y1 = cy + bands[index + 1][0] * radius
        draw.rectangle(scaled_box((cx - radius, y0, cx + radius, y1 + 1)), fill=bands[index][1])
    # Soft terminator on the lower right, clipped with the planet below.
    shade = Image.new("RGBA", image.size, (0, 0, 0, 0))
    shade_draw = ImageDraw.Draw(shade, "RGBA")
    shade_draw.ellipse(
        scaled_box((cx - radius * 0.15, cy - radius * 1.05, cx + radius * 1.45, cy + radius * 1.25)),
        fill=(72, 18, 52, 105),
    )
    shade = shade.filter(ImageFilter.GaussianBlur(18 * SCALE))
    planet.alpha_composite(shade)
    draw = ImageDraw.Draw(planet, "RGBA")
    draw.ellipse(
        scaled_box((cx - radius * 0.48, cy - radius * 0.62, cx - radius * 0.08, cy - radius * 0.24)),
        fill=(255, 224, 202, 150),
    )
    mask = Image.new("L", image.size, 0)
    mask_draw = ImageDraw.Draw(mask)
    mask_draw.ellipse(scaled_box((cx - radius, cy - radius, cx + radius, cy + radius)), fill=255)
    image.paste(planet, (0, 0), mask)

    # Front half of the same contained ring.
    front = Image.new("RGBA", image.size, (0, 0, 0, 0))
    front_draw = ImageDraw.Draw(front, "RGBA")
    front_draw.arc(
        scaled_box(ring_box),
        start=8,
        end=172,
        fill=(213, 225, 255, 245),
        width=round(5 * SCALE),
    )
    front = front.rotate(11, resample=Image.Resampling.BICUBIC, center=(cx * SCALE, cy * SCALE))
    image.alpha_composite(front)


def draw_moon(image: Image.Image, cx: float, cy: float, radius: float) -> None:
    draw = ImageDraw.Draw(image, "RGBA")
    draw.ellipse(scaled_box((cx - radius, cy - radius, cx + radius, cy + radius)), fill=(232, 238, 255, 255))
    draw.ellipse(
        scaled_box((cx - radius * 0.25, cy - radius * 1.08, cx + radius * 1.45, cy + radius * 0.92)),
        fill=(10, 18, 45, 255),
    )


def text_width(draw: ImageDraw.ImageDraw, text: str, font: ImageFont.FreeTypeFont, tracking: float) -> float:
    return sum(draw.textlength(char, font=font) for char in text) + tracking * SCALE * max(0, len(text) - 1)


def draw_tracked_text(
    image: Image.Image,
    centre_x: float,
    y: float,
    text: str,
    font: ImageFont.FreeTypeFont,
    fill: tuple[int, int, int, int],
    tracking: float = 0,
) -> tuple[float, float, float, float]:
    draw = ImageDraw.Draw(image, "RGBA")
    width = text_width(draw, text, font, tracking)
    x = centre_x * SCALE - width / 2
    top = y * SCALE
    for char in text:
        draw.text((x, top), char, font=font, fill=fill)
        x += draw.textlength(char, font=font) + tracking * SCALE
    bbox = draw.textbbox((0, 0), text, font=font)
    return (
        (centre_x * SCALE - width / 2) / SCALE,
        (top + bbox[1]) / SCALE,
        (centre_x * SCALE + width / 2) / SCALE,
        (top + bbox[3]) / SCALE,
    )


def make_og(playfair: Path, plex: Path) -> Image.Image:
    """Two rows, one per world: Bloom roses over a plum stage,
    Cosmic planets over a blue-black void. The wordmark sits
    whole inside both rows; nothing clips the text."""
    width, height = 1200, 630
    row = height // 2
    image = Image.new("RGBA", (width * SCALE, height * SCALE), (23, 10, 14, 255))
    draw = ImageDraw.Draw(image, "RGBA")
    draw.rectangle(scaled_box((0, row, width, height)), fill=(3, 6, 18, 255))

    # Corner colour fields per row, blurred so no hard seam
    # crosses the lettering.
    glow = Image.new("RGBA", image.size, (0, 0, 0, 0))
    glow_draw = ImageDraw.Draw(glow)
    glow_draw.ellipse(scaled_box((-260, -190, 480, 330)), fill=(64, 22, 42, 205))
    glow_draw.ellipse(scaled_box((780, -120, 1440, 300)), fill=(52, 16, 34, 170))
    glow_draw.ellipse(scaled_box((-240, 360, 420, 820)), fill=(16, 28, 84, 190))
    glow_draw.ellipse(scaled_box((760, 330, 1440, 760)), fill=(20, 42, 110, 200))
    glow = glow.filter(ImageFilter.GaussianBlur(64 * SCALE))
    image.alpha_composite(glow)

    # Cosmic row stars, kept out of the wordmark zone.
    draw = ImageDraw.Draw(image, "RGBA")
    rng = random.Random(44)
    placed = 0
    while placed < 110:
        x = rng.uniform(24, width - 24)
        y = rng.uniform(row + 18, height - 18)
        if 170 <= x <= 1030 and row + 52 <= y <= height - 52:
            continue
        radius = rng.choice((0.8, 1.0, 1.3, 1.7, 2.1))
        draw.ellipse(
            scaled_box((x - radius, y - radius, x + radius, y + radius)),
            fill=(235, 240, 255, rng.randint(80, 200)),
        )
        placed += 1

    # Bloom row: a weaving vine behind the letters, roses and
    # leaves over them at the edges.
    vine = bezier((30, 252), (360, 148), (780, 288), (1170, 118))
    draw.line(points(vine), fill=(*BLUE[:3], 215), width=round(5 * SCALE))
    vine_low = bezier((80, 72), (430, 196), (820, 88), (1130, 224))
    draw.line(points(vine_low), fill=(48, 82, 220, 130), width=round(3 * SCALE))

    # Cosmic row: one wide orbit ellipse behind the letters.
    orbit = Image.new("RGBA", image.size, (0, 0, 0, 0))
    orbit_draw = ImageDraw.Draw(orbit, "RGBA")
    orbit_draw.ellipse(
        scaled_box((90, row + 62, 1110, height - 58)),
        outline=(*BLUE_LIGHT[:3], 150), width=round(3 * SCALE),
    )
    orbit = orbit.rotate(6, resample=Image.Resampling.BICUBIC,
                         center=(600 * SCALE, (row + row // 2) * SCALE))
    image.alpha_composite(orbit)

    title_font = ImageFont.truetype(str(playfair), round(168 * SCALE))
    bloom_box = draw_tracked_text(image, 600, 56, "Typeverse", title_font, CREAM, tracking=1)
    cosmic_box = draw_tracked_text(
        image, 600, row + 56, "Typeverse", title_font, (247, 243, 255, 255), tracking=1,
    )

    draw_leaf(image, (202, 232), (306, 196), 20, BLUE, 0.10)
    draw_leaf(image, (880, 84), (992, 132), 22, TEAL, -0.06)
    draw_leaf(image, (120, 120), (226, 82), 20, (48, 82, 220, 255), 0.08)
    draw_rose(image, 152, 108, 56, -10)
    draw_rose(image, 1052, 214, 44, 16)
    draw_rose(image, 262, 248, 32, 22)
    draw_rose(image, 936, 66, 28, -18)

    draw_planet(image, 126, row + 162, 44)
    draw_planet(image, 1046, row + 232, 30)
    draw_moon(image, 1078, row + 74, 28)
    draw = ImageDraw.Draw(image, "RGBA")
    draw.ellipse(scaled_box((228, row + 238, 242, row + 252)), fill=CORAL_LIGHT)
    draw.ellipse(scaled_box((958, row + 52, 968, row + 62)), fill=BLUE_LIGHT)

    # Quiet world labels in the clear corners.
    label_font = ImageFont.truetype(str(plex), round(17 * SCALE))
    draw_tracked_text(image, 92, 30, "BLOOM", label_font, (255, 183, 166, 255), tracking=3)
    draw_tracked_text(image, 104, height - 48, "COSMIC", label_font, BLUE_LIGHT, tracking=3)

    # Guard the design contract: both wordmarks whole, in-row.
    for box, top in ((bloom_box, 0), (cosmic_box, row)):
        assert 120 < box[0] and box[2] < 1080, box
        assert top + 24 < box[1] and box[3] < top + row - 18, box
    return image.resize((width, height), Image.Resampling.LANCZOS)


def make_icon(playfair: Path, maskable: bool = False) -> Image.Image:
    size = 512
    image = draw_background(size, size, split=False)
    draw_stars(image, size, size, (150, 92, 362, 430), 34, 17)

    content = Image.new("RGBA", image.size, (0, 0, 0, 0))
    draw_rose(content, 96, 104, 54, -10)
    draw_leaf(content, (58, 420), (166, 382), 25, BLUE, 0.08)
    draw_planet(content, 416, 108, 43)
    draw_moon(content, 430, 414, 27)

    font = ImageFont.truetype(str(playfair), round(318 * SCALE))
    draw_tracked_text(content, 256, 104, "T", font, CREAM)

    if maskable:
        # Keep every meaningful mark inside the central maskable safe area.
        inset = round(size * SCALE * 0.11)
        reduced = content.resize(
            (size * SCALE - inset * 2, size * SCALE - inset * 2),
            Image.Resampling.LANCZOS,
        )
        image.alpha_composite(reduced, (inset, inset))
    else:
        image.alpha_composite(content)
    return image.resize((size, size), Image.Resampling.LANCZOS)


def save_png(image: Image.Image, path: Path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    image.convert("RGB").save(path, optimize=True)


def main() -> None:
    with tempfile.TemporaryDirectory() as temporary:
        directory = Path(temporary)
        playfair = font_path(PUBLIC / "fonts" / "playfair-500.woff2", directory)
        plex = font_path(PUBLIC / "fonts" / "plex-mono-500.woff2", directory)

        og = make_og(playfair, plex)
        save_png(og, PUBLIC / "og-image.png")

        icon = make_icon(playfair)
        maskable = make_icon(playfair, maskable=True)
        save_png(icon, PUBLIC / "icons" / "icon-512.png")
        save_png(maskable, PUBLIC / "icons" / "icon-maskable-512.png")
        for name, size in (
            ("icon-192.png", 192),
            ("apple-touch-icon.png", 180),
            ("favicon-32.png", 32),
            ("favicon-16.png", 16),
        ):
            save_png(icon.resize((size, size), Image.Resampling.LANCZOS), PUBLIC / "icons" / name)
        icon.convert("RGB").save(
            PUBLIC / "favicon.ico",
            sizes=[(16, 16), (32, 32), (48, 48)],
        )


if __name__ == "__main__":
    main()
