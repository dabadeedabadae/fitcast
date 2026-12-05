from itertools import combinations, product
from uuid import UUID

from app.models.schemas import (
    ColorName, FitTag, GarmentType, OutfitRecommendation, Pattern, Precipitation, PurchaseSuggestion,
    RecommendationRequest, RecommendationResponse, RecommendationStatus, ScoreBreakdown, Sleeve, Taste, WardrobeItem,
)
from dataclasses import dataclass

from app.models.schemas import EventType, Factor, TasteModelInfo
from .catalog import BOTTOM, BRIGHT, EVENTS, GARMENTS, LIGHT, NEUTRAL, ONE_PIECE, OUTER, SHOES, TOP, EventRules
from .factors import STYLE_POINTS, fit_score, style
from .learn import TasteModel, train


@dataclass(frozen=True)
class Extra:
    event: EventType | None = None
    hour: int | None = None
    wind: float | None = None
    recent: frozenset = frozenset()
    model: TasteModel | None = None


NO_EXTRA = Extra()


def feels_like(t: float, wind: float | None) -> float:
    if wind is None or t >= 15 or wind < 20:
        return t
    return t - (4 if wind >= 35 else 2)

G = GarmentType
WEIGHTS = {"occasion": 0.40, "weather": 0.35, "color": 0.25}
PER_SLOT = 8
WARM_OUTER = {G.JACKET, G.COAT}
TASTE_POINTS = 10.0
MIN_GAIN = 3.0
TOO_WARM_FOR_HEAT = {G.SWEATER, G.HOODIE, G.CARDIGAN, G.COAT, G.JACKET}
WET = {Precipitation.RAIN, Precipitation.SNOW, Precipitation.MIXED}
PRECIP_TEXT = {Precipitation.RAIN: "rain", Precipitation.SNOW: "snow", Precipitation.MIXED: "rain and snow"}


def clamp(v: float) -> float:
    return max(0.0, min(100.0, v))


def target_warmth(t: float) -> int:
    for limit, warmth in ((25, 1), (20, 2), (15, 3), (10, 4), (5, 5), (0, 6)):
        if t >= limit:
            return warmth
    return 7


def hard_reject(item: WardrobeItem, rules: EventRules, t: float, p: Precipitation) -> bool:
    info = GARMENTS[item.type]
    if item.type in rules.forbidden:
        return True
    if info.slot != SHOES and item.dominantColor in rules.forbidden_colors:
        return True
    if t >= 25 and item.type in TOO_WARM_FOR_HEAT:
        return True
    if t >= 20 and item.type == G.COAT:
        return True
    if t < 10 and item.type == G.SHORTS:
        return True
    if p in WET and info.slot == SHOES and item.dominantColor in LIGHT:
        return True
    return False


def item_occasion(item: WardrobeItem, rules: EventRules) -> float:
    info = GARMENTS[item.type]
    score = 80.0 if info.slot == SHOES else 100 - 25 * abs(info.formality - rules.formality)
    if rules.palette is not None and item.dominantColor not in rules.palette:
        score -= 20
    return clamp(score)


def outfit_occasion(worn: list[WardrobeItem], rules: EventRules) -> float:
    base = sum(item_occasion(i, rules) for i in worn) / len(worn)
    if not rules.preferred:
        return clamp(base)
    present = len({i.type for i in worn} & rules.preferred)
    return clamp(0.8 * base + 20 * min(1.0, present / min(len(rules.preferred), 3)))


def color_score(colors: list, rules: EventRules) -> tuple[float, str]:
    distinct = list(dict.fromkeys(colors))
    chromatic = [c for c in distinct if c not in NEUTRAL]
    score = {0: 100, 1: 100, 2: 85, 3: 60}.get(len(chromatic), 35)
    if len(distinct) > 3:
        score -= 5 * (len(distinct) - 3)
    bright = [c for c in distinct if c in BRIGHT]
    pairs = len(list(combinations(bright, 2)))
    score -= pairs * (15 if rules.bright_ok else 30)
    if not bright:
        phrase = "calm neutral colors" if all(c in NEUTRAL for c in distinct) else "calm colors"
    elif len(bright) == 1:
        phrase = f"neutral base with a {bright[0].value} accent"
    else:
        phrase = "bold color mix" if rules.bright_ok else "two bright colors compete"
    return clamp(score), phrase


def weather_score(clothes: list[WardrobeItem], layers: tuple, t: float, p: Precipitation) -> float:
    warmth = sum(GARMENTS[i.type].warmth for i in clothes)
    diff = abs(warmth - target_warmth(t))
    score = 100 - 25 * max(0, diff - 1)
    if p in WET and not any(o.type in WARM_OUTER for o in layers):
        score -= 20
    if p == Precipitation.SNOW and any(i.type in (G.SKIRT, G.DRESS) for i in clothes):
        score -= 15
    if t < 3 and not any(o.type == G.COAT for o in layers):
        score -= 10
    return clamp(score)


def describe(item: WardrobeItem) -> str:
    patterned = "patterned " if item.pattern == Pattern.PATTERN else ""
    return f"{patterned}{item.dominantColor.value} {GARMENTS[item.type].noun}"


def explanation(rules: EventRules, t: float, p: Precipitation, base: tuple, layers: tuple, shoes, color_phrase: str,
                cold: bool) -> str:
    conditions = f"{round(t):+d} °C" + (f", {PRECIP_TEXT[p]}" if p in PRECIP_TEXT else "")
    if layers:
        under = [*reversed(layers[:-1]), *base]
        inner = ", ".join(describe(i) for i in under[:-1]) + (" and " if len(under) > 1 else "") + describe(under[-1])
        clothes = f"{describe(layers[-1])} over a {inner}"
    elif len(base) == 2:
        clothes = f"{describe(base[0])} with {describe(base[1])}"
    else:
        clothes = describe(base[0])
    if shoes is not None:
        clothes += f", {shoes.dominantColor.value} shoes"
    notes = [color_phrase]
    warm = any(o.type in WARM_OUTER for o in layers)
    if cold and warm:
        notes.append("a warm layer for the cold")
    elif p in WET and warm:
        notes.append("a layer against the " + ("snow" if p == Precipitation.SNOW else "rain"))
    return f"{rules.label}, {conditions}: {clothes}; " + ", ".join(notes) + "."


def layer_options(outers: list[WardrobeItem], cold: bool) -> list[tuple]:
    warm = [o for o in outers if o.type in WARM_OUTER]
    stacked = [(u, w) for u in outers for w in warm
               if (u.type == G.CARDIGAN) or (u.type == G.BLAZER and w.type == G.COAT)]
    if cold:
        return [(w,) for w in warm] + stacked
    return [(), *((o,) for o in outers), *stacked]


def taste_points(worn: list[WardrobeItem], taste: Taste | None) -> float | None:
    if taste is None or not (taste.types or taste.colors):
        return None
    per_item = [(taste.types.get(i.type, 0.0) + taste.colors.get(i.dominantColor, 0.0)) / 2 for i in worn]
    return round(TASTE_POINTS * sum(per_item) / len(per_item), 1)


def evaluate(base: tuple, layers: tuple, shoes, rules: EventRules, t: float, p: Precipitation, taste: Taste | None,
             extra: Extra = NO_EXTRA):
    clothes = [*base, *layers]
    worn = [*clothes, *([shoes] if shoes else [])]
    occasion = outfit_occasion(worn, rules)
    felt = feels_like(t, extra.wind)
    weather = weather_score(clothes, layers, felt, p)
    factors = (style(worn, clothes, extra.event, extra.hour, extra.recent, t, p, rules.formality)
               if extra.event is not None else [])
    if felt < t and not layers:
        weather = clamp(weather - 8)
        factors.append(("wind", 0.0, "windy: a layer would help"))
    elif felt < t:
        factors.append(("wind", 0.0, "a layer against the wind"))
    colors = [i.dominantColor for i in worn] + [i.secondaryColor for i in worn if i.secondaryColor is not None]
    color, phrase = color_score(colors, rules)
    patterned = [i for i in clothes if i.pattern == Pattern.PATTERN]
    if rules.formality >= 4:
        occasion = clamp(occasion - 8 * len(patterned))
    tops = [i for i in base if GARMENTS[i.type].slot == TOP]
    if not layers and any(i.sleeve == Sleeve.LONG for i in tops) and t >= 25:
        weather = clamp(weather - 10)
    tp = taste_points(worn, taste)
    if extra.model is not None:
        learned = TASTE_POINTS * (2 * extra.model.probability(worn) - 1)
        tp = round(learned if tp is None else (learned + tp) / 2, 1)
    sp = max(-STYLE_POINTS, min(STYLE_POINTS, sum(points for _, points, _ in factors)))
    total = (WEIGHTS["occasion"] * occasion + WEIGHTS["weather"] * weather + WEIGHTS["color"] * color + (tp or 0)
             + sp)
    return round(clamp(total), 1), occasion, weather, color, phrase, tp, worn, factors


SHOP_TYPES = {slot: [g for g, info in GARMENTS.items() if info.slot == slot] for slot in (TOP, BOTTOM, OUTER, SHOES)}


def _virtual(type_: GarmentType, color: ColorName) -> WardrobeItem:
    return WardrobeItem(id=UUID(int=0), type=type_, dominantColor=color, fitTag=FitTag.GOOD)


def suggest_purchase(base: tuple, layers: tuple, shoes, score: float, owned: set, rules: EventRules, t: float,
                     p: Precipitation, taste: Taste | None, cold: bool,
                     avoid: set | frozenset = frozenset(), extra: Extra = NO_EXTRA) -> PurchaseSuggestion | None:
    best = None

    def disliked(item) -> bool:
        return taste is not None and (taste.types.get(item.type, 0) < 0 or taste.colors.get(item.dominantColor, 0) < 0)

    def consider(new_base, new_layers, new_shoes, item, replaces, why):
        nonlocal best
        if hard_reject(item, rules, t, p) or disliked(item) or item.type in avoid:
            return
        if cold and not any(o.type in WARM_OUTER for o in new_layers):
            return
        total = evaluate(new_base, new_layers, new_shoes, rules, t, p, taste, extra)[0]
        gain = round(total - score, 1)
        if gain >= MIN_GAIN and (best is None or gain > best[0]):
            best = (gain, total, item, replaces, why)

    colors = list(ColorName)
    for k, worn in enumerate(base):
        for g in SHOP_TYPES.get(GARMENTS[worn.type].slot, []):
            for c in colors:
                if (g, c) in owned:
                    continue
                item = _virtual(g, c)
                consider(base[:k] + (item,) + base[k + 1:], layers, shoes, item, worn, "instead of your")
    for k, worn in enumerate(layers):
        for g in SHOP_TYPES[OUTER]:
            for c in colors:
                if (g, c) in owned:
                    continue
                item = _virtual(g, c)
                new_layers = layers[:k] + (item,) + layers[k + 1:]
                if len(new_layers) == 2 and new_layers not in layer_options(list(new_layers), cold):
                    continue
                consider(base, new_layers, shoes, item, worn, "instead of your")
    if shoes is not None:
        for c in colors:
            if (G.SHOES, c) not in owned:
                item = _virtual(G.SHOES, c)
                consider(base, layers, item, item, shoes, "instead of your")
    else:
        pairs = [(evaluate(base, layers, _virtual(G.SHOES, c), rules, t, p, taste, extra)[0], c) for c in colors
                 if not hard_reject(_virtual(G.SHOES, c), rules, t, p)]
        if pairs:
            total, c = max(pairs, key=lambda x: x[0])
            if best is None:
                best = (max(0.0, round(total - score, 1)), total, _virtual(G.SHOES, c), None, "to complete the outfit")
    if not layers:
        for g in sorted(WARM_OUTER):
            for c in colors:
                if (g, c) not in owned:
                    item = _virtual(g, c)
                    consider(base, (item,), shoes, item, None, "on top")
    if best is None:
        return None
    gain, total, item, replaces, why = best
    noun = GARMENTS[item.type].noun
    what = f"{item.dominantColor.value} {noun}"
    what = what.capitalize() if noun.endswith("s") else f"A {what}"
    if gain <= 0:
        reason = f"{what} would complete this outfit."
    elif replaces is not None:
        reason = f"{what} {why} {describe(replaces)} lifts this outfit from {score:.0f} to {total:.0f}."
    else:
        reason = f"{what} {why} lifts this outfit from {score:.0f} to {total:.0f}."
    return PurchaseSuggestion(type=item.type, dominantColor=item.dominantColor,
                              replaces=replaces.id if replaces is not None else None, score=total, gain=gain,
                              reason=reason)


def recommend(request: RecommendationRequest) -> RecommendationResponse:
    rules = EVENTS[request.eventType]
    t, p = request.weather.temperatureC, request.weather.precipitation
    warnings: list[str] = []

    good = [i for i in request.wardrobe if i.fitTag != FitTag.TIGHT]
    if len(good) < len(request.wardrobe):
        n = len(request.wardrobe) - len(good)
        warnings.append(f"{n} item(s) tagged as too tight were not used.")
    avoid = set(request.avoidTypes)
    usable = [i for i in good if not hard_reject(i, rules, t, p) and i.type not in avoid]
    by_slot: dict[str, list[WardrobeItem]] = {}
    for item in usable:
        by_slot.setdefault(GARMENTS[item.type].slot, []).append(item)
    for items in by_slot.values():
        items.sort(key=lambda i: (-item_occasion(i, rules), str(i.id)))
        del items[PER_SLOT:]

    bases: list[tuple] = [(a, b) for a, b in product(by_slot.get(TOP, []), by_slot.get(BOTTOM, []))]
    bases += [(d,) for d in by_slot.get(ONE_PIECE, [])]
    if not bases:
        warnings.append(f"No complete outfit for \"{rules.label}\" at {round(t):+d} °C: it needs a suitable top and "
                        "bottom, or a dress.")
        return RecommendationResponse(status=RecommendationStatus.NO_VALID_OUTFITS, outfits=[], warnings=warnings)

    cold = t < 5
    layers_list = layer_options(by_slot.get(OUTER, []), cold)
    if not layers_list:
        warnings.append(f"It is {round(t):+d} °C: add a jacket or a coat to your wardrobe to get outfits for this "
                        "weather.")
        return RecommendationResponse(status=RecommendationStatus.NO_VALID_OUTFITS, outfits=[], warnings=warnings)

    shoes_options: list = by_slot.get(SHOES, [])
    if not shoes_options and p in WET:
        light = [i for i in good if GARMENTS[i.type].slot == SHOES and i.type not in avoid
                 and not hard_reject(i, rules, t, Precipitation.NONE)]
        light.sort(key=lambda i: (-item_occasion(i, rules), str(i.id)))
        shoes_options = light[:PER_SLOT]
        if shoes_options:
            warnings.append("Your shoes are light for wet weather; a darker pair would suit it better.")
    if not shoes_options:
        warnings.append("Add shoes to your wardrobe to get complete outfits.")
        shoes_options = [None]

    by_id = {i.id: i for i in request.wardrobe}
    model = train([([by_id[i] for i in h.items], h.liked) for h in request.history
                   if all(i in by_id for i in h.items)])
    extra = Extra(event=request.eventType, hour=request.hour, wind=request.weather.windKph,
                  recent=frozenset(request.recentItems), model=model)
    model_info = None
    if model is not None:
        prefers, avoids = model.top()
        model_info = TasteModelInfo(examples=model.examples, likes=model.likes, prefers=prefers, avoids=avoids)

    excluded = {frozenset(ids) for ids in request.exclude}
    scored = []
    for base, layers, shoes in product(bases, layers_list, shoes_options):
        total, occasion, weather, color, phrase, tp, worn, factors = evaluate(base, layers, shoes, rules, t, p,
                                                                              request.taste, extra)
        if frozenset(i.id for i in worn) in excluded:
            continue
        scored.append((total, occasion, weather, color, phrase, base, layers, shoes, worn, tp, factors))
    scored.sort(key=lambda s: (-s[0], [str(i.id) for i in s[8]]))

    pool = [(s, frozenset(i.id for i in s[8])) for s in scored]
    picked: list = []
    picked_ids: list[frozenset] = []
    while pool and len(picked) < request.limit:
        best_k, best_value = 0, None
        for k, (s, ids) in enumerate(pool):
            if best_value is not None and s[0] <= best_value:
                break
            value = s[0] - 6 * max((len(ids & q) for q in picked_ids), default=0)
            if best_value is None or value > best_value:
                best_k, best_value = k, value
        best, best_ids = pool.pop(best_k)
        picked.append(best)
        picked_ids.append(best_ids)
        pool = [(s, ids) for s, ids in pool if ids != best_ids]
    picked.sort(key=lambda s: -s[0])

    owned = {(i.type, i.dominantColor) for i in request.wardrobe}
    outfits = [
        OutfitRecommendation(
            items=[i.id for i in worn], score=total,
            breakdown=ScoreBreakdown(
                occasion=round(occ, 1), weather=round(wea, 1), color=round(col, 1),
                fit=fit_score(worn, rules.formality), taste=tp,
                style=max(-STYLE_POINTS, min(STYLE_POINTS, sum(x[1] for x in factors))) if factors else None,
                factors=[Factor(key=k, points=pts, note=note) for k, pts, note in factors]),
            explanation=explanation(rules, t, p, base, layers, shoes, phrase, cold),
            suggestion=suggest_purchase(base, layers, shoes, total, owned, rules, t, p, request.taste, cold, avoid,
                                        extra)
            if request.suggest else None,
        )
        for total, occ, wea, col, phrase, base, layers, shoes, worn, tp, factors in picked
    ]
    return RecommendationResponse(status=RecommendationStatus.OK, outfits=outfits, warnings=warnings,
                                  tasteModel=model_info)
