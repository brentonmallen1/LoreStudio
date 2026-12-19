from pydantic import BaseModel


class WritingDayOut(BaseModel):
    day: str
    words: int


class WritingOut(BaseModel):
    """The story's writing goals and history (services/writing_days.py)."""

    #: The writer's local date the figures are for.
    today: str
    #: Net words today in this story, and across all the writer's stories (the daily goal's).
    today_words: int
    today_everywhere: int
    #: The last thirty days, oldest first; a day with no writing is 0.
    days: list[WritingDayOut]
    current: int
    word_target: int | None
    deadline: str | None
    words_left: int | None
    #: Days to the deadline, today included; 0 or less once it has passed.
    days_left: int | None
    per_day: int | None
    per_day_rule: str
