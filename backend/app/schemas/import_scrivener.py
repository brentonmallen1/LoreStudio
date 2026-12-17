"""What the wizard shows of a Scrivener project before it is made: where the binder goes."""

from pydantic import BaseModel

from .import_novelcrafter import LeftOut


class ScrivenerPreview(BaseModel):
    #: Text documents in a Characters folder: each becomes a character.
    characters: list[str]
    #: Text documents in a Places (or Locations, Settings) folder: each becomes a place.
    places: list[str]
    #: Text documents in the Research folder: each becomes a Compendium entry.
    research: list[str]
    #: Text documents anywhere else outside the Draft: they wait in Discoveries › Imported.
    waiting: list[str]
    #: In the project, with no place in LoreStudio: kept in the original file.
    left_out: list[LeftOut]
