"""The analysis an "Ask about this" conversation is about, as the client sends it with each question."""

from typing import Any

from pydantic import BaseModel


class AnalysisReport(BaseModel):
    feature: str
    #: What the author opened it as: "Continuity Check", "What exists here: The Lighthouse".
    heading: str = ""
    #: The stored result, in whatever shape its analysis has.
    data: Any = None
