"""scripts/check-spelling.py: British spelling in text people read fails, and only there."""

import importlib.util
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]
_spec = importlib.util.spec_from_file_location("check_spelling", ROOT / "scripts/check-spelling.py")
assert _spec and _spec.loader
spelling = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(spelling)


@pytest.fixture
def problems(tmp_path: Path):
    """What the check says about a repo holding one file."""

    def _problems(path: str, text: str) -> list[str]:
        file = tmp_path / path
        file.parent.mkdir(parents=True, exist_ok=True)
        file.write_text(text, encoding="utf-8")
        return spelling.check(tmp_path)

    return _problems


GUIDE = "frontend/src/guides/planning.md"
COMPONENT = "frontend/src/components/Card.tsx"
MODULE = "frontend/src/lib/card.ts"
ROUTER = "backend/app/routers/cards.py"


# What fails, with its file and line ---------------------------------------------------------


@pytest.mark.parametrize(
    ("path", "text", "line", "word", "use"),
    [
        (GUIDE, "# Plan\n\nPick a colour.\n", 3, "colour", "color"),
        (GUIDE, "Type `/centred` for a line.\n", 1, "centred", "centered"),
        ("website/pages/index.html", "<p>\n<!--shot a | The colours of a scene--></p>", 2, "colours", "colors"),
        ("website/home.js", 'x.textContent = "Organise it";', 1, "Organise", "organize"),
        ("unraid/a.xml", '<Config\n Description="Plan and organise."/>', 2, "organise", "organize"),
        # A component: text between tags (one lower-case word too), an attribute, a template.
        (COMPONENT, "const A = () => (\n  <p>\n    Don't {n} analysed\n  </p>\n);", 3, "analysed", "analyzed"),
        (COMPONENT, "const A = () => <b>colour</b>;", 1, "colour", "color"),
        (COMPONENT, 'const A = () => <i aria-label="grey" />;', 1, "grey", "gray"),
        (COMPONENT, "const a = `one\n${f({ b: `x` })} scenes cancelled`;", 2, "cancelled", "canceled"),
        (COMPONENT, "const a = b ? <A /> : <B>{c}</B>;\nconst d = 'My favourite';", 2, "favourite", "favorite"),
        (MODULE, 'const a = { label: "cancelled" };', 1, "cancelled", "canceled"),
        (MODULE, 'const a = s.replace(/"/g, "");\nconst b = "The centre";', 2, "centre", "center"),
        # An API error, a prompt over several lines, and the docstring FastAPI publishes.
        (ROUTER, 'raise HTTPException(404, "No such colour")', 1, "colour", "color"),
        (ROUTER, 'raise HTTPException(409, f"{name} was cancelled")', 1, "cancelled", "canceled"),
        (ROUTER, 'P = """Read it.\nA colour.\nSummarise\nthe colour."""', 3, "Summarise", "summarize"),
        (ROUTER, '@router.get("/a")\ndef a():\n    """Each colour."""', 3, "colour", "color"),
        (ROUTER, 'class A(BaseModel):\n    """Each colour."""', 2, "colour", "color"),
    ],
)
def test_a_british_word_people_read_is_named_with_its_file_and_line(problems, path, text, line, word, use):
    assert f'{path}:{line}: "{word}", use "{use}"' in problems(path, text)


def test_each_word_of_a_long_string_gets_its_own_line(problems):
    found = problems(ROUTER, 'P = """Read.\nA colour.\n\nthe colour."""')
    assert [p.split(" ")[0] for p in found] == [f"{ROUTER}:2:", f"{ROUTER}:4:"]


# What is left alone -------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("path", "text"),
    [
        # Stored values, routes and keys.
        (ROUTER, 'STATUS = "cancelled"'),
        (ROUTER, '@router.post("/scenes/{id}/analyse")\ndef analyse_scene(): ...'),
        (MODULE, 'if (job.status === "cancelled") post(`/scenes/${id}/analyse?colour=${c}`);'),
        # Code names and imports.
        (ROUTER, "from .colours import colour\n\nfavourite = colour(centre=1)"),
        (COMPONENT, 'import { colour } from "./ColourPicker";\nconst A = () => <Colour centre={colour} />;'),
        (COMPONENT, "const ok = a < b && colour > c;\nconst f = q<Colour>(colour);"),
        # Comments, unpublished docstrings, a table's docstring, regular expressions.
        (ROUTER, '"""The colour module."""\n# A colour\ndef a():\n    """Its colour."""'),
        (ROUTER, 'class A(Base):\n    """Each colour."""'),
        (COMPONENT, "// a colour\n/* the colour */\nconst A = () => <p>{/* its colour */}</p>;"),
        (MODULE, "const a = /the colour (of)/;"),
        (GUIDE, "<!-- a colour note -->\n[Look](/settings/colours)"),
        # Tests, and files nobody reads.
        ("frontend/src/lib/card.test.ts", 'it("has a colour", () => {});'),
        ("CLAUDE.md", "A colour."),
        # Words American English has too.
        (GUIDE, "Dialogue moves towards an organism; the analyses advise, exercise and surprise four hours."),
    ],
)
def test_names_values_and_comments_are_left_alone(problems, path, text):
    assert problems(path, text) == []


def test_a_word_is_allowed_only_where_it_says(problems, monkeypatch):
    allowed = spelling.Allowed("colour grey", "backend/app/services/seed", "the sample novel's prose")
    monkeypatch.setattr(spelling, "ALLOWED", (allowed,))
    prose = 'P = "<p>The Colour of the sea, and its centre.</p>"'
    assert problems("backend/app/services/seed_takes.py", prose) == [
        'backend/app/services/seed_takes.py:1: "centre", use "center"'
    ]
    assert f'{ROUTER}:1: "Colour", use "color"' in problems(ROUTER, prose)


def test_every_allowance_has_a_reason():
    assert spelling.ALLOWED
    assert all(a.words and a.where and a.reason for a in spelling.ALLOWED)


def test_the_repo_passes():
    assert spelling.check(ROOT) == []


# The words ----------------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("british", "american"),
    [
        ("colourful", "colorful"),
        ("neighbourhoods", "neighborhoods"),
        ("unrecognised", "unrecognized"),
        ("organisations", "organizations"),
        ("analysing", "analyzing"),
        ("travellers", "travelers"),
        ("unlabelled", "unlabeled"),
        ("centred", "centered"),
        ("judgements", "judgments"),
        ("storeys", "stories"),
        ("misspelt", "misspelled"),
        ("practised", "practiced"),
        ("fulfils", "fulfills"),
        ("theatres", "theaters"),
    ],
)
def test_suggests_the_american_form(british, american):
    match = spelling.BRITISH.fullmatch(british)
    assert match and spelling.american(match) == american
