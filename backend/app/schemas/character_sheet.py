"""The printed character sheet's choices: which parts go on it, and its paper."""

from typing import Literal, get_args

#: The parts an author turns on and off, in the order they print.
SheetPart = Literal[
    "key_facts",
    "looks",
    "background",
    "wants",
    "relationships",
    "arc",
    "hides",
    "identity",
    "own_words",
    "planning",
]
SHEET_PARTS: tuple[SheetPart, ...] = get_args(SheetPart)

PaperSize = Literal["letter", "a4"]
