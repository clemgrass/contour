"""Genera Figtree recortada y las métricas de su fuente de respaldo.

Spec: docs/specs/2026-11-29-base-interfaz.md. Uso (ver README, "Fuente"):

    uv run --no-project --with 'fonttools[woff]==4.69.1' python -I \
        scripts/font/build.py <Figtree[wght].ttf> <LiberationSans-Regular.ttf> \
        <Roboto[wdth,wght].ttf>

Escribe src/ui/fonts/figtree.woff2 y src/ui/styles/font-fallback.css. Con las
mismas fuentes y la misma versión de fonttools, el resultado es idéntico.
"""

import sys
from pathlib import Path

import fontTools
from fontTools.subset import Options, Subsetter
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

FONTTOOLS_VERSION = "4.69.1"
ROOT = Path(__file__).resolve().parents[2]
CHARS = ROOT / "scripts/font/chars.txt"
OUT_FONT = ROOT / "src/ui/fonts/figtree.woff2"
OUT_CSS = ROOT / "src/ui/styles/font-fallback.css"

# Texto de muestra para el ancho medio: el titular y la bajada en los dos
# idiomas. Pesa cada letra según lo que de verdad se lee en la página.
SAMPLE = (
    "Quita el fondo de tus fotos. Gratis y sin cuentas. Tus fotos nunca "
    "salen de tu equipo. Remove the background from your photos. Free, no "
    "account. Your photos never leave your device."
)

# Fuentes de respaldo: nombre de la familia y nombres locales que la cubren.
# Liberation Sans tiene las mismas métricas que Arial (Windows y Mac); Roboto
# es la de Android, el sistema del celular de referencia.
FALLBACKS = [
    ("Figtree Fallback Arial", ["Arial", "Liberation Sans"]),
    ("Figtree Fallback Roboto", ["Roboto"]),
]


def read_chars() -> list[str]:
    text = CHARS.read_text("utf-8").replace("\n", "")
    return sorted(set(text))


def average_width(font: TTFont, text: str) -> float:
    """Ancho medio de `text` en unidades de em."""
    cmap = font.getBestCmap()
    hmtx = font["hmtx"]
    upm = font["head"].unitsPerEm
    widths = [hmtx[cmap[ord(char)]][0] / upm for char in text]
    return sum(widths) / len(widths)


def percent(value: float) -> str:
    # Sin ceros sobrantes, como lo deja Prettier.
    return f"{value * 100:.2f}".rstrip("0").rstrip(".") + "%"


def fallback_css(figtree: TTFont, fallbacks: list[TTFont]) -> str:
    upm = figtree["head"].unitsPerEm
    os2 = figtree["OS/2"]
    ascent = os2.sTypoAscender / upm
    descent = -os2.sTypoDescender / upm
    line_gap = os2.sTypoLineGap / upm
    target = average_width(figtree, SAMPLE)
    blocks = [
        "/* Generado por scripts/font/build.py con fonttools "
        f"{FONTTOOLS_VERSION}. No se edita a mano: ver README, \"Fuente\". */"
    ]
    for (family, local_names), font in zip(FALLBACKS, fallbacks):
        size = target / average_width(font, SAMPLE)
        # Comillas simples, como lo deja Prettier.
        sources = ", ".join(f"local('{name}')" for name in local_names)
        blocks.append(
            "\n".join(
                [
                    "@font-face {",
                    f"  font-family: '{family}';",
                    f"  src: {sources};",
                    f"  size-adjust: {percent(size)};",
                    f"  ascent-override: {percent(ascent / size)};",
                    f"  descent-override: {percent(descent / size)};",
                    f"  line-gap-override: {percent(line_gap / size)};",
                    "}",
                ]
            )
        )
    return "\n\n".join(blocks) + "\n"


def subset(figtree: TTFont, chars: list[str]) -> None:
    options = Options()
    options.flavor = "woff2"
    # Con el hinting de Figtree (gasp y prep): sin él, Chrome en Linux y
    # Android separa letras como "t" y "f" en tamaños chicos.
    options.hinting = True
    options.layout_features = [
        "kern", "tnum", "liga", "calt", "ccmp", "locl", "mark", "mkmk", "rvrn",
    ]
    subsetter = Subsetter(options)
    subsetter.populate(unicodes=[ord(char) for char in chars])
    subsetter.subset(figtree)
    figtree.flavor = "woff2"


def main(argv: list[str]) -> int:
    if fontTools.version != FONTTOOLS_VERSION:
        print(f"Se esperaba fonttools {FONTTOOLS_VERSION} y está {fontTools.version}")
        return 1
    if len(argv) != 3:
        print(__doc__)
        return 1
    figtree_path, *fallback_paths = argv
    chars = read_chars()

    # Sin recalcular la fecha de `head`: así el woff2 sale igual cada vez.
    figtree = TTFont(figtree_path, recalcTimestamp=False)
    cmap = figtree.getBestCmap()
    missing = [char for char in chars if ord(char) not in cmap]
    if missing:
        print(f"Figtree no tiene: {' '.join(missing)}. Quítalos de {CHARS.name}.")
        return 1

    # Pesos 400 a 700, con 400 como valor por defecto (spec visual).
    figtree = instancer.instantiateVariableFont(figtree, {"wght": (400, 400, 700)})
    fallbacks = [TTFont(path) for path in fallback_paths]
    OUT_CSS.parent.mkdir(parents=True, exist_ok=True)
    OUT_CSS.write_text(fallback_css(figtree, fallbacks), "utf-8")

    subset(figtree, chars)
    OUT_FONT.parent.mkdir(parents=True, exist_ok=True)
    figtree.save(OUT_FONT)
    print(f"✓ {OUT_FONT.relative_to(ROOT)} ({OUT_FONT.stat().st_size} bytes)")
    print(f"✓ {OUT_CSS.relative_to(ROOT)}")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
