from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, Field, field_validator

from ..services.story_format import StoryFormat

#: How the writer likes to work (doc 29 D1); "" is a story made before New Story asked.
WorkingStyle = Literal["plan", "discover", "both", ""]


class StoryGoal(BaseModel):
    id: str
    text: str
    completed: bool = False


class StoryCreate(BaseModel):
    title: str
    description: str = ""
    intent: str = ""
    structure_template_id: str = "freeform"
    story_format: StoryFormat = "prose"
    working_style: WorkingStyle = ""
    #: Lay out the template's first outline (services/structure_scaffold.py).
    scaffold: bool = True


class TitlePage(BaseModel):
    """A script's title page beyond its title and byline (doc 25, P3). Blank lines are left off."""

    credit: str = "Written by"
    based_on: str = ""
    #: The contact block, bottom left: name, address, phone, email, one per line.
    contact: str = ""
    #: Bottom right: the draft ("Second draft") and its date, as the author writes them.
    draft: str = ""
    date: str = ""


class StoryUpdate(BaseModel):
    title: str | None = None
    description: str | None = None
    intent: str | None = None
    structure_template_id: str | None = None
    story_format: StoryFormat | None = None
    genre: str | None = None
    tone: str | None = None
    themes: list[str] | None = None
    central_conflict: str | None = None
    target_audience: str | None = None
    intended_length: str | None = None
    beat_sheet_id: str | None = None
    narrative_intent: str | None = None
    premise: str | None = None
    logline: str | None = None
    author_name: str | None = None
    title_page: TitlePage | None = None
    discovery_enabled: bool | None = None
    discovery_auto_analyze: bool | None = None
    discovery_element_types: list[str] | None = None
    discovery_min_confidence: float | None = None
    narrative_perspective: str | None = None
    pov_character_id: str | None = None
    paragraph_summary: str | None = None
    synopsis: str | None = None
    planning_method: str | None = None
    working_style: WorkingStyle | None = None
    #: The writer's word target and when they mean to reach it; null clears either.
    word_target: int | None = Field(default=None, ge=1, le=10_000_000)
    deadline: str | None = Field(default=None, pattern=r"^\d{4}-\d{2}-\d{2}$")

    @field_validator("deadline")
    @classmethod
    def _real_day(cls, v: str | None) -> str | None:
        if v is not None:
            date.fromisoformat(v)  # 2027-02-30 is refused, not stored
        return v


class StoryOut(BaseModel):
    id: str
    user_id: str
    title: str
    description: str
    intent: str
    structure_template_id: str
    story_format: str = "prose"
    genre: str
    tone: str
    themes: list[str]
    central_conflict: str
    target_audience: str
    intended_length: str
    beat_sheet_id: str | None
    narrative_intent: str
    premise: str
    logline: str
    author_name: str = ""
    title_page: TitlePage = TitlePage()
    #: The novel a script adapts (doc 25, P10).
    adapted_from_id: str | None = None
    goals: list[StoryGoal]
    discovery_enabled: bool
    discovery_auto_analyze: bool
    discovery_element_types: list[str]
    discovery_min_confidence: float
    narrative_perspective: str
    pov_character_id: str | None
    paragraph_summary: str
    synopsis: str
    planning_method: str
    working_style: str = ""
    word_target: int | None = None
    deadline: str | None = None
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class StoryCreated(StoryOut):
    """A new story, and the node its first outline opens at (None when nothing was laid out)."""

    start_node_id: str | None = None


class RecentScene(BaseModel):
    id: str
    title: str
    word_count: int
    status: str
    level_type: str
    updated_at: datetime


class RecentActivity(BaseModel):
    event_type: str
    description: str
    created_at: datetime
    category: str = ""


class RecentInterview(BaseModel):
    id: str
    character_id: str
    character_name: str
    title: str
    updated_at: datetime


class DistributionEntry(BaseModel):
    id: str
    title: str
    level_type: str
    word_count: int
    scene_count: int
    pct: float  # % of total word count


class StoryOverview(BaseModel):
    word_count: int
    word_count_target: dict | None
    #: A script's length in printed pages (doc 25, P5); None for prose.
    page_count: int | None = None
    scene_count: int
    scenes_by_status: dict[str, int]
    character_count: int
    thread_counts: dict[str, int]
    recent_scenes: list[RecentScene]
    recent_activity: list[RecentActivity]
    recent_interviews: list[RecentInterview]
    distribution: list[DistributionEntry]
    #: The Overview's vitals (doc 12 P6): goals met of set, the next one, and the threads
    #: still open by name, so the numbers can say which.
    goals_done: int = 0
    goals_total: int = 0
    next_goal: str = ""
    open_threads: list[str] = []
    #: The last lines of the scene edited last (doc 14 Overview): the "where you left off"
    #: card shows the writer their own words to pick up from.
    resume_excerpt: list[str] = []


class StoryGoalCreate(BaseModel):
    text: str


class StoryGoalUpdate(BaseModel):
    text: str | None = None
    completed: bool | None = None
