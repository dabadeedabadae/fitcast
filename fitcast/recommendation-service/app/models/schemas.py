from enum import Enum
from typing import Annotated
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator


class ContractModel(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)


class GarmentType(str, Enum):
    TSHIRT = "TSHIRT"
    SHIRT = "SHIRT"
    JACKET = "JACKET"
    COAT = "COAT"
    SWEATER = "SWEATER"
    HOODIE = "HOODIE"
    CARDIGAN = "CARDIGAN"
    BLAZER = "BLAZER"
    PANTS = "PANTS"
    JEANS = "JEANS"
    SHORTS = "SHORTS"
    SKIRT = "SKIRT"
    DRESS = "DRESS"
    SHOES = "SHOES"
    ACCESSORY = "ACCESSORY"


class FitTag(str, Enum):
    GOOD = "GOOD"
    TIGHT = "TIGHT"
    LOOSE = "LOOSE"


class EventType(str, Enum):
    CASUAL = "CASUAL"
    GYM = "GYM"
    BUSINESS = "BUSINESS"
    FORMAL = "FORMAL"
    OUTDOOR = "OUTDOOR"
    DATE = "DATE"
    WEDDING_GUEST = "WEDDING_GUEST"
    INTERVIEW = "INTERVIEW"
    PARTY = "PARTY"
    THEATER = "THEATER"
    TRAVEL = "TRAVEL"
    STUDY = "STUDY"
    FAMILY_WALK = "FAMILY_WALK"


class ColorName(str, Enum):
    BLACK = "black"
    WHITE = "white"
    GRAY = "gray"
    BEIGE = "beige"
    BROWN = "brown"
    RED = "red"
    ORANGE = "orange"
    YELLOW = "yellow"
    GREEN = "green"
    BLUE = "blue"
    NAVY = "navy"
    PURPLE = "purple"
    PINK = "pink"


class Precipitation(str, Enum):
    NONE = "NONE"
    RAIN = "RAIN"
    SNOW = "SNOW"
    MIXED = "MIXED"


class Pattern(str, Enum):
    SOLID = "solid"
    PATTERN = "pattern"


class Sleeve(str, Enum):
    SHORT = "short"
    LONG = "long"


class WardrobeItem(ContractModel):
    id: UUID
    type: GarmentType
    dominantColor: ColorName
    fitTag: FitTag
    pattern: Pattern | None = None
    secondaryColor: ColorName | None = None
    sleeve: Sleeve | None = None

    @field_validator("dominantColor", "secondaryColor", mode="before")
    @classmethod
    def normalize_color(cls, value):
        if isinstance(value, str):
            normalized = value.strip().lower()
            return "gray" if normalized == "grey" else normalized
        return value


class Weather(ContractModel):
    temperatureC: Annotated[float, Field(strict=True, ge=-90, le=60)]
    precipitation: Precipitation
    windKph: Annotated[float, Field(ge=0, le=300)] | None = None


TasteWeight = Annotated[float, Field(ge=-1, le=1)]


class Taste(ContractModel):
    types: dict[GarmentType, TasteWeight] = Field(default_factory=dict)
    colors: dict[ColorName, TasteWeight] = Field(default_factory=dict)


class JudgedOutfit(ContractModel):
    items: list[UUID] = Field(min_length=1, max_length=8)
    liked: bool


class RecommendationRequest(ContractModel):
    wardrobe: list[WardrobeItem] = Field(max_length=200)
    weather: Weather
    eventType: EventType
    limit: Annotated[int, Field(strict=True, ge=1, le=10)] = 5
    taste: Taste | None = None
    exclude: list[list[UUID]] = Field(default_factory=list, max_length=500)
    suggest: bool = False
    avoidTypes: list[GarmentType] = Field(default_factory=list, max_length=15)
    hour: Annotated[int, Field(strict=True, ge=0, le=23)] | None = None
    history: list[JudgedOutfit] = Field(default_factory=list, max_length=500)
    recentItems: list[UUID] = Field(default_factory=list, max_length=200)

    @model_validator(mode="after")
    def unique_item_ids(self):
        ids = [item.id for item in self.wardrobe]
        if len(ids) != len(set(ids)):
            raise ValueError("wardrobe item IDs must be unique")
        return self


Score = Annotated[float, Field(ge=0, le=100)]


class Factor(ContractModel):
    key: str
    points: float
    note: str = Field(min_length=1)


class ScoreBreakdown(ContractModel):
    weather: Score
    occasion: Score
    color: Score
    fit: Score | None = None
    taste: Annotated[float, Field(ge=-10, le=10)] | None = None
    style: Annotated[float, Field(ge=-12, le=12)] | None = None
    factors: list[Factor] = Field(default_factory=list)


class PurchaseSuggestion(ContractModel):
    type: GarmentType
    dominantColor: ColorName
    replaces: UUID | None = None
    score: Score
    gain: Annotated[float, Field(ge=0, le=100)]
    reason: str = Field(min_length=1)


class OutfitRecommendation(ContractModel):
    items: list[UUID] = Field(min_length=1)
    score: Score
    breakdown: ScoreBreakdown
    explanation: str = Field(min_length=1)
    suggestion: PurchaseSuggestion | None = None

    @field_validator("items")
    @classmethod
    def unique_items(cls, items):
        if len(items) != len(set(items)):
            raise ValueError("outfit item IDs must be unique")
        return items


class RecommendationStatus(str, Enum):
    OK = "OK"
    NO_VALID_OUTFITS = "NO_VALID_OUTFITS"


class TasteModelInfo(ContractModel):
    examples: int
    likes: int
    prefers: list[str] = Field(default_factory=list)
    avoids: list[str] = Field(default_factory=list)


class RecommendationResponse(ContractModel):
    status: RecommendationStatus
    outfits: list[OutfitRecommendation] = Field(max_length=10)
    warnings: list[str] = Field(default_factory=list)
    tasteModel: TasteModelInfo | None = None

    @model_validator(mode="after")
    def consistent_status(self):
        if (self.status == RecommendationStatus.OK) != bool(self.outfits):
            raise ValueError("OK requires outfits; NO_VALID_OUTFITS requires an empty list")
        return self
