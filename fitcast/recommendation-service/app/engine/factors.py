from itertools import combinations

from app.models.schemas import ColorName as C, EventType as E, FitTag, Pattern, Precipitation, Sleeve, WardrobeItem
from .catalog import BOTTOM, DARK, GARMENTS, LIGHT, LIGHT_TONE, NEUTRAL, OUTER, SHOES, TOP

STYLE_POINTS = 12.0
HUE = {C.RED: 0, C.BROWN: 25, C.ORANGE: 30, C.YELLOW: 60, C.GREEN: 120, C.BLUE: 220, C.PURPLE: 280, C.PINK: 330}
EVENING_EVENTS = {E.PARTY, E.THEATER, E.DATE, E.FORMAL, E.WEDDING_GUEST}
EVENING_HOUR = 18


def _hue_gap(a: C, b: C) -> float:
    d = abs(HUE[a] - HUE[b]) % 360
    return min(d, 360 - d)


def harmony(worn: list[WardrobeItem]):
    chromatic = list(dict.fromkeys(i.dominantColor for i in worn if i.dominantColor in HUE))
    if len(chromatic) < 2:
        return None
    gaps = [_hue_gap(a, b) for a, b in combinations(chromatic, 2)]
    if all(g <= 45 for g in gaps):
        return 3.0, "neighbouring colors"
    if len(chromatic) == 2 and 150 <= gaps[0] <= 210:
        return 3.0, "complementary colors"
    if any(60 <= g <= 135 for g in gaps):
        return -4.0, "colors that fight"
    return None


def coherence(clothes: list[WardrobeItem]):
    levels = [GARMENTS[i.type].formality for i in clothes]
    if max(levels) - min(levels) >= 3:
        return -5.0, "sporty and dressy pieces mixed"
    return None


def contrast(worn: list[WardrobeItem]):
    tops = [i for i in worn if GARMENTS[i.type].slot == TOP]
    bottoms = [i for i in worn if GARMENTS[i.type].slot == BOTTOM]
    if not tops or not bottoms:
        return None
    a, b = tops[0].dominantColor, bottoms[0].dominantColor
    if a == b and a not in NEUTRAL:
        return -3.0, f"{a.value} head to toe"
    if (a in LIGHT_TONE and b in DARK) or (a in DARK and b in LIGHT_TONE):
        return 2.0, "light and dark balance"
    return None


def evening(clothes: list[WardrobeItem], event: E, hour: int | None):
    if hour is None or hour < EVENING_HOUR or event not in EVENING_EVENTS:
        return None
    dark = sum(1 for i in clothes if i.dominantColor in DARK)
    if dark * 2 > len(clothes):
        return 3.0, "dark for the evening"
    if dark == 0:
        return -2.0, "light for an evening out"
    return None


def freshness(worn: list[WardrobeItem], recent: frozenset):
    n = sum(1 for i in worn if i.id in recent and GARMENTS[i.type].slot != SHOES)
    if not n:
        return None
    return -min(6.0, 3.0 * n), "worn this week"


WET = {Precipitation.RAIN, Precipitation.SNOW, Precipitation.MIXED}
DRESSY = 3
COLD_SLEEVE, HOT_SLEEVE = 12.0, 25.0


def patterns(clothes: list[WardrobeItem]):
    if sum(1 for i in clothes if i.pattern == Pattern.PATTERN) >= 2:
        return -5.0, "two patterns compete"
    return None


def fit(worn: list[WardrobeItem], formality: int):
    loose = sum(1 for i in worn if i.fitTag == FitTag.LOOSE)
    if not loose:
        return None
    per_item = 6.0 if formality >= DRESSY else 3.0
    return -min(9.0, per_item * loose), "a loose piece" if loose == 1 else f"{loose} loose pieces"


def fit_score(worn: list[WardrobeItem], formality: int) -> float:
    loose = 40.0 if formality >= DRESSY else 70.0
    return round(sum(100.0 if i.fitTag == FitTag.GOOD else loose for i in worn) / len(worn), 1)


def rain(worn: list[WardrobeItem], precipitation: Precipitation | None):
    if precipitation not in WET:
        return None
    if any(GARMENTS[i.type].slot == SHOES and i.dominantColor in LIGHT for i in worn):
        return -5.0, "light shoes in the " + ("snow" if precipitation == Precipitation.SNOW else "rain")
    return None


def sleeve(clothes: list[WardrobeItem], t: float | None):
    if t is None or any(GARMENTS[i.type].slot == OUTER for i in clothes):
        return None
    if not any(GARMENTS[i.type].slot == TOP and i.sleeve == Sleeve.SHORT for i in clothes):
        return None
    if t < COLD_SLEEVE:
        return -5.0, "short sleeves without a layer in the cold"
    if t >= HOT_SLEEVE:
        return 2.0, "short sleeves for the heat"
    return None


def style(worn: list[WardrobeItem], clothes: list[WardrobeItem], event: E, hour: int | None,
          recent: frozenset, t: float | None = None, precipitation: Precipitation | None = None,
          formality: int = 0) -> list[tuple[str, float, str]]:
    found = (("harmony", harmony(worn)), ("coherence", coherence(clothes)), ("contrast", contrast(worn)),
             ("evening", evening(clothes, event, hour)), ("freshness", freshness(worn, recent)),
             ("patterns", patterns(clothes)), ("fit", fit(worn, formality)), ("rain", rain(worn, precipitation)),
             ("sleeve", sleeve(clothes, t)))
    return [(key, value[0], value[1]) for key, value in found if value is not None]
