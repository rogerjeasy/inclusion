#!/usr/bin/env python3
"""Generate every Inclusion icon asset (web, iOS, Android, stores, social) from one geometry.

The Threshold mark: a door opens, light spills out, someone steps in.

Usage:   python3 scripts/brand/generate_icons.py
Needs:   Google Chrome (headless renderer; override the path with $CHROME) and Pillow.

The SVG sources in brand/svg are written by this script too. Edit the geometry here,
never the generated files, then re-run.
"""

from __future__ import annotations

import json
import os
import subprocess
import tempfile
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[2]
BRAND = ROOT / "brand"
WEB_PUBLIC = ROOT / "apps/web/public"
CONSOLE_PUBLIC = ROOT / "apps/console/public"
IOS_ASSETS = ROOT / "apps/ios/App/Resources/Assets.xcassets"
ANDROID_RES = ROOT / "apps/android/app/src/main/res"
CHROME = os.environ.get("CHROME", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome")

# --------------------------------------------------------------------------- palette
NIGHT_SPRUCE = "#0B2B25"  # ground, top-left
DEEP_SPRUCE = "#1F5F4F"  # ground, bottom-right
DAWN_LIGHT = "#FFE4BC"  # light through the door
AMBER = "#F2A65A"  # light at the floor
HALO = "#FFC98A"  # glow around the door
LEAF_DARK = "#0F3A31"
LEAF_LIGHT = "#2A7461"
FIGURE = "#0A221D"

# --------------------------------------------------------------------------- geometry (100-unit grid)
DEFS = f"""
  <linearGradient id="bg" x1="0" y1="0" x2=".7" y2="1">
    <stop offset="0" stop-color="{NIGHT_SPRUCE}"/><stop offset="1" stop-color="{DEEP_SPRUCE}"/>
  </linearGradient>
  <linearGradient id="door" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#FFFFFF"/><stop offset=".55" stop-color="{DAWN_LIGHT}"/><stop offset="1" stop-color="{AMBER}"/>
  </linearGradient>
  <linearGradient id="floor" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#FFD9A6" stop-opacity=".75"/><stop offset="1" stop-color="#FFD9A6" stop-opacity="0"/>
  </linearGradient>
  <linearGradient id="leaf" x1="0" y1="0" x2="1" y2="0">
    <stop offset="0" stop-color="{LEAF_DARK}"/><stop offset="1" stop-color="{LEAF_LIGHT}"/>
  </linearGradient>
  <linearGradient id="sheen" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#FFFFFF" stop-opacity=".18"/><stop offset=".45" stop-color="#FFFFFF" stop-opacity="0"/>
  </linearGradient>
  <linearGradient id="monoFloor" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="currentColor" stop-opacity=".55"/><stop offset="1" stop-color="currentColor" stop-opacity="0"/>
  </linearGradient>
  <filter id="soft" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="3.5"/></filter>
"""

DOOR = "M34 80 V37 A16 16 0 0 1 66 37 V80 Z"
DOOR_HALO = "M33 80 V37 A17 17 0 0 1 67 37 V80 Z"
LEAF = "M34 80 L34 37 Q34 27 43 22.6 L43 76 Z"
FLOOR = "M34 80 H66 L90 100 H10 Z"
SHADOW = "M51.5 80 L59 80 L68 100 L46 100 Z"
HEAD = (55.2, 55.5, 4.3)
BODY = "M49.6 80 C49.6 68 51.6 61.6 55.2 61.6 C58.8 61.6 60.8 68 60.8 80 Z"

LAYER_LIGHT = f"""
  <path d="{DOOR_HALO}" fill="{HALO}" opacity=".55" filter="url(#soft)"/>
  <path d="{FLOOR}" fill="url(#floor)"/>
  <path d="{DOOR}" fill="url(#door)"/>"""
LAYER_LEAF = f"""
  <path d="{LEAF}" fill="url(#leaf)"/>"""
LAYER_FIGURE = f"""
  <path d="{SHADOW}" fill="{FIGURE}" opacity=".35"/>
  <circle cx="{HEAD[0]}" cy="{HEAD[1]}" r="{HEAD[2]}" fill="{FIGURE}"/>
  <path d="{BODY}" fill="{FIGURE}"/>"""
ART = LAYER_LIGHT + LAYER_LEAF + LAYER_FIGURE
GROUND = '<rect width="100" height="100" fill="url(#bg)"/>'

# One-colour mark: the door is solid, the open leaf is translucent, the person is cut out.
MONO_ART = f"""
  <mask id="cut" maskUnits="userSpaceOnUse" x="0" y="0" width="100" height="100">
    <rect width="100" height="100" fill="#FFFFFF"/>
    <path d="{LEAF}" fill="#000000"/>
    <circle cx="{HEAD[0]}" cy="{HEAD[1]}" r="{HEAD[2] + 0.8}" fill="#000000"/>
    <path d="M48.8 80 C48.8 67.4 51 60.8 55.2 60.8 C59.4 60.8 61.6 67.4 61.6 80 Z" fill="#000000"/>
  </mask>
  <path d="{DOOR}" fill="currentColor" mask="url(#cut)"/>
  <path d="{LEAF}" fill="currentColor" opacity=".38"/>
  <path d="M34 80 H66 L84 95 H16 Z" fill="url(#monoFloor)"/>"""

# Simplified mark for 16–48 px: bigger door and figure, no blur, no floor.
SMALL_ART = f"""
  <path d="M25 86 V42 A25 25 0 0 1 75 42 V86 Z" fill="url(#door)"/>
  <path d="M24.3 86 L24.3 42 Q24.3 27 38 19.4 L38 83 Z" fill="url(#leaf)"/>
  <circle cx="59" cy="57" r="6.6" fill="{FIGURE}"/>
  <path d="M50.5 86 C50.5 73 53.6 66.4 59 66.4 C64.4 66.4 67.5 73 67.5 86 Z" fill="{FIGURE}"/>"""


def svg(body: str, view: int = 100, color: str | None = None) -> str:
    style = f' color="{color}"' if color else ""
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {view} {view}"{style}>'
        f"<defs>{DEFS}</defs>{body}\n</svg>\n"
    )


def rounded(body: str) -> str:
    return (
        '<clipPath id="sq"><rect width="100" height="100" rx="22.5"/></clipPath>'
        f'<g clip-path="url(#sq)">{GROUND}{body}<rect width="100" height="100" fill="url(#sheen)"/></g>'
        '<rect x=".4" y=".4" width="99.2" height="99.2" rx="22.2" fill="none" '
        'stroke="#FFFFFF" stroke-opacity=".14" stroke-width=".8"/>'
    )


def scaled(body: str, scale: float, canvas: float = 100) -> str:
    c = canvas / 2
    return f'<g transform="translate({c} {c}) scale({scale}) translate(-50 -50)">{body}</g>'


# Android adaptive icon: 108 dp canvas, 72 dp visible, 66 dp safe zone.
# Scale 0.72 maps the 100-unit iOS composition onto exactly the 72 dp visible area.
ADAPTIVE_SCALE = 0.72

SOURCES: dict[str, str] = {
    # Masters
    "inclusion-icon.svg": svg(GROUND + ART),  # full-bleed square; stores and iOS apply their own mask
    "inclusion-icon-rounded.svg": svg(rounded(ART)),  # pre-rounded, for web, README and slides
    "inclusion-icon-small.svg": svg(rounded(SMALL_ART)),  # favicon and anything under 48 px
    "inclusion-icon-dark.svg": svg(ART),  # transparent ground, for the iOS dark appearance
    "inclusion-icon-mono-black.svg": svg(MONO_ART, color="#000000"),
    "inclusion-icon-mono-white.svg": svg(MONO_ART, color="#FFFFFF"),
    "inclusion-icon-maskable.svg": svg(GROUND + scaled(ART, 0.8)),  # PWA maskable: art in the 80% safe zone
    # Android adaptive layers (108-unit canvas)
    "android-adaptive-background.svg": svg('<rect width="108" height="108" fill="url(#bg)"/>', 108),
    "android-adaptive-foreground.svg": svg(scaled(ART, ADAPTIVE_SCALE, 108), 108),
    "android-adaptive-monochrome.svg": svg(scaled(MONO_ART, ADAPTIVE_SCALE, 108), 108, "#FFFFFF"),
    # Icon Composer layers (iOS 26 Liquid Glass), back to front
    "icon-composer/0-background.svg": svg(GROUND),
    "icon-composer/1-light.svg": svg(LAYER_LIGHT),
    "icon-composer/2-door-leaf.svg": svg(LAYER_LEAF),
    "icon-composer/3-figure.svg": svg(LAYER_FIGURE),
}


# --------------------------------------------------------------------------- rendering
def chrome_screenshot(html: str, width: int, height: int, out: Path) -> None:
    out.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp:
        page = Path(tmp) / "page.html"
        page.write_text(html, encoding="utf-8")
        subprocess.run(
            [
                CHROME,
                "--headless=new",
                "--disable-gpu",
                "--hide-scrollbars",
                "--force-device-scale-factor=1",
                "--default-background-color=00000000",
                "--virtual-time-budget=3000",
                f"--window-size={width},{height}",
                f"--screenshot={out}",
                page.as_uri(),
            ],
            check=True,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
    with Image.open(out) as im:
        if im.size != (width, height):
            raise RuntimeError(f"{out}: expected {width}x{height}, got {im.size}")


def render(source: str, size: int, out: Path, opaque: bool = False) -> Path:
    src = (BRAND / "svg" / source).as_uri()
    html = (
        "<!doctype html><html><head><style>html,body{margin:0;background:transparent}"
        f"img{{display:block;width:{size}px;height:{size}px}}</style></head>"
        f'<body><img src="{src}"></body></html>'
    )
    chrome_screenshot(html, size, size, out)
    if opaque:  # stores and iOS reject alpha in the primary icon
        with Image.open(out) as im:
            im.convert("RGB").save(out, optimize=True)
    return out


def banner(width: int, height: int, out: Path, icon_px: int, title_px: int, tag_px: int) -> None:
    icon = (BRAND / "svg" / "inclusion-icon-rounded.svg").as_uri()
    html = f"""<!doctype html><html><head>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,600&family=Atkinson+Hyperlegible+Next:wght@500&display=block">
<style>
html,body{{margin:0;width:{width}px;height:{height}px;overflow:hidden}}
body{{display:flex;align-items:center;justify-content:center;gap:{int(icon_px * 0.28)}px;
  background:radial-gradient(60% 90% at 30% 50%, rgba(242,166,90,.16), transparent 70%),
  linear-gradient(135deg,{NIGHT_SPRUCE},{DEEP_SPRUCE});color:#FFFFFF}}
img{{width:{icon_px}px;height:{icon_px}px;filter:drop-shadow(0 {icon_px // 12}px {icon_px // 6}px rgba(0,20,15,.55))}}
h1{{margin:0;font:700 {title_px}px/1 Fraunces,Georgia,serif;letter-spacing:-.03em}}
p{{margin:{int(tag_px * 0.7)}px 0 0;font:500 {tag_px}px/1.35 'Atkinson Hyperlegible Next','Helvetica Neue',sans-serif;color:{DAWN_LIGHT};max-width:{int(width * 0.48)}px}}
</style></head><body><img src="{icon}"><div><h1>Inclusion</h1>
<p>The cloud reads the trials.<br>Your phone reads you.</p></div></body></html>"""
    chrome_screenshot(html, width, height, out)
    with Image.open(out) as im:
        im.convert("RGB").save(out, optimize=True)


def tinted_from_dark(dark: Path, out: Path) -> None:
    """iOS tinted appearance: grayscale artwork on black; the system applies the tint."""
    with Image.open(dark) as im:
        black = Image.new("RGBA", im.size, (0, 0, 0, 255))
        Image.alpha_composite(black, im.convert("RGBA")).convert("L").convert("RGB").save(out, optimize=True)


def write_json(path: Path, data: object) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, indent=2) + "\n", encoding="utf-8")


# --------------------------------------------------------------------------- targets
def build_sources() -> None:
    for name, content in SOURCES.items():
        path = BRAND / "svg" / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(content, encoding="utf-8")


def build_brand_pngs() -> None:
    png = BRAND / "png"
    for size in (64, 128, 256, 512, 1024):
        render("inclusion-icon-rounded.svg", size, png / f"inclusion-icon-rounded-{size}.png")
        render("inclusion-icon.svg", size, png / f"inclusion-icon-square-{size}.png", opaque=True)
    for size in (16, 24, 32, 48):
        render("inclusion-icon-small.svg", size, png / f"inclusion-icon-small-{size}.png")
    render("inclusion-icon-dark.svg", 1024, png / "inclusion-icon-dark-1024.png")
    tinted_from_dark(png / "inclusion-icon-dark-1024.png", png / "inclusion-icon-tinted-1024.png")
    for color in ("black", "white"):
        render(f"inclusion-icon-mono-{color}.svg", 1024, png / f"inclusion-icon-mono-{color}-1024.png")
    for layer in sorted((BRAND / "svg" / "icon-composer").glob("*.svg")):
        render(f"icon-composer/{layer.name}", 1024, BRAND / "png/icon-composer" / f"{layer.stem}.png")


def build_social() -> None:
    banner(1200, 630, BRAND / "social/og-image-1200x630.png", icon_px=260, title_px=96, tag_px=34)
    banner(1024, 500, BRAND / "store/google-play-feature-graphic-1024x500.png", icon_px=210, title_px=78, tag_px=28)
    render("inclusion-icon.svg", 512, BRAND / "store/google-play-icon-512.png", opaque=True)
    render("inclusion-icon.svg", 1024, BRAND / "store/app-store-icon-1024.png", opaque=True)


def build_web() -> None:
    for public in (WEB_PUBLIC, CONSOLE_PUBLIC):
        public.mkdir(parents=True, exist_ok=True)
        (public / "icon.svg").write_text(SOURCES["inclusion-icon-small.svg"], encoding="utf-8")
        frames = [Image.open(BRAND / f"png/inclusion-icon-small-{s}.png") for s in (16, 32, 48)]
        frames[-1].save(public / "favicon.ico", sizes=[(16, 16), (32, 32), (48, 48)], append_images=frames[:-1])
    render("inclusion-icon.svg", 180, WEB_PUBLIC / "apple-touch-icon.png", opaque=True)
    for size in (192, 512):
        render("inclusion-icon-rounded.svg", size, WEB_PUBLIC / f"icon-{size}.png")
        render("inclusion-icon-maskable.svg", size, WEB_PUBLIC / f"icon-maskable-{size}.png", opaque=True)
    (WEB_PUBLIC / "og-image.png").write_bytes((BRAND / "social/og-image-1200x630.png").read_bytes())
    # The web manifest is generated by vite-plugin-pwa; its icon list lives in apps/web/vite.config.ts.


def build_ios() -> None:
    iconset = IOS_ASSETS / "AppIcon.appiconset"
    render("inclusion-icon.svg", 1024, iconset / "AppIcon-1024.png", opaque=True)
    render("inclusion-icon-dark.svg", 1024, iconset / "AppIcon-1024-dark.png")
    tinted_from_dark(iconset / "AppIcon-1024-dark.png", iconset / "AppIcon-1024-tinted.png")
    write_json(IOS_ASSETS / "Contents.json", {"info": {"author": "xcode", "version": 1}})
    base = {"idiom": "universal", "platform": "ios", "size": "1024x1024"}
    write_json(
        iconset / "Contents.json",
        {
            "images": [
                {**base, "filename": "AppIcon-1024.png"},
                {
                    **base,
                    "filename": "AppIcon-1024-dark.png",
                    "appearances": [{"appearance": "luminosity", "value": "dark"}],
                },
                {
                    **base,
                    "filename": "AppIcon-1024-tinted.png",
                    "appearances": [{"appearance": "luminosity", "value": "tinted"}],
                },
            ],
            "info": {"author": "xcode", "version": 1},
        },
    )


ANDROID_DENSITIES = {"mdpi": 1.0, "hdpi": 1.5, "xhdpi": 2.0, "xxhdpi": 3.0, "xxxhdpi": 4.0}


def build_android() -> None:
    for density, factor in ANDROID_DENSITIES.items():
        folder = ANDROID_RES / f"mipmap-{density}"
        layer_px = round(108 * factor)
        render("android-adaptive-background.svg", layer_px, folder / "ic_launcher_background.png", opaque=True)
        render("android-adaptive-foreground.svg", layer_px, folder / "ic_launcher_foreground.png")
        render("android-adaptive-monochrome.svg", layer_px, folder / "ic_launcher_monochrome.png")
        # Legacy 48 dp launcher icons, kept in brand/ only: minSdk 28 always uses the adaptive icon.
        legacy_px = round(48 * factor)
        legacy = BRAND / "android-legacy" / f"mipmap-{density}"
        render("inclusion-icon-rounded.svg", legacy_px, legacy / "ic_launcher.png")
        round_icon = render("inclusion-icon.svg", legacy_px, legacy / "ic_launcher_round.png")
        with Image.open(round_icon) as im:
            mask = Image.new("L", (legacy_px * 4, legacy_px * 4), 0)
            ImageDraw.Draw(mask).ellipse((0, 0, legacy_px * 4 - 1, legacy_px * 4 - 1), fill=255)
            im = im.convert("RGBA")
            im.putalpha(mask.resize((legacy_px, legacy_px), Image.LANCZOS))
            im.save(round_icon, optimize=True)

    adaptive = (
        '<?xml version="1.0" encoding="utf-8"?>\n'
        '<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">\n'
        '    <background android:drawable="@mipmap/ic_launcher_background" />\n'
        '    <foreground android:drawable="@mipmap/ic_launcher_foreground" />\n'
        '    <monochrome android:drawable="@mipmap/ic_launcher_monochrome" />\n'
        "</adaptive-icon>\n"
    )
    anydpi = ANDROID_RES / "mipmap-anydpi"
    anydpi.mkdir(parents=True, exist_ok=True)
    for name in ("ic_launcher.xml", "ic_launcher_round.xml"):
        (anydpi / name).write_text(adaptive, encoding="utf-8")


def main() -> None:
    build_sources()
    build_brand_pngs()
    build_social()
    build_web()
    build_ios()
    build_android()
    print("Generated every Inclusion icon asset.")


if __name__ == "__main__":
    main()
