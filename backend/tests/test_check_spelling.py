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
        # A division after `!` or `++` is not the start of a regular expression.
        (COMPONENT, "const A = () => <p>{secs! / 60} the colour</p>;", 1, "colour", "color"),
        (MODULE, 'const a = n++ / 2, b = "the colour", c = d / 3;', 1, "colour", "color"),
        # One word that is not a plain capitalized one, or sits in an expression.
        (COMPONENT, 'const A = () => <p>{on ? "Analyse?" : "x"}</p>;', 1, "Analyse", "analyze"),
        (COMPONENT, 'const a = ["Colour-coded", "b"];', 1, "Colour", "color"),
        (COMPONENT, 'const a = ["Cancelled/stopped"];', 1, "Cancelled", "canceled"),
        (COMPONENT, 'const A = () => <F label={on ? "colour" : "y"} />;', 1, "colour", "color"),
        (COMPONENT, 'const A = () => <F label={on ? "y" : "colour"} />;', 1, "colour", "color"),
        (ROUTER, 'a = F(label="colour")', 1, "colour", "color"),
        (ROUTER, 'a = {"title": "b" if c else "grey"}', 1, "grey", "gray"),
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


@pytest.mark.parametrize(
    ("text", "line"),
    [
        ('P = """Discoloured,\nthen a colour."""', 2),  # part of a longer word comes first
        ('P = f"""{colour} and\na colour."""', 2),  # so does a name in the f-string
        ('colour = """Its\ncolour."""', 2),  # and one before the string
        ('P = """Its\\ncolour\nand."""', 1),  # an escape touches the word
    ],
)
def test_a_python_word_is_found_on_its_own_line(problems, text, line):
    assert f'{ROUTER}:{line}: "colour", use "color"' in problems(ROUTER, text)


def test_each_word_of_a_long_string_gets_its_own_line(problems):
    found = problems(ROUTER, 'P = """Read.\nA colour.\n\nthe colour."""')
    assert [p.split(" ")[0] for p in found] == [f"{ROUTER}:2:", f"{ROUTER}:4:"]


def test_a_file_that_does_not_parse_is_named(problems):
    (found,) = problems(ROUTER, "a = 1\ndef b(:\n")
    assert found.startswith(f"{ROUTER}:2: Python ")


# What is left alone -------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("path", "text"),
    [
        # Stored values, routes and keys.
        (ROUTER, 'STATUS = "cancelled"'),
        (ROUTER, '@router.post("/scenes/{id}/analyse")\ndef analyse_scene(): ...'),
        (MODULE, 'if (job.status === "cancelled") post(`/scenes/${id}/analyse?colour=${c}`);'),
        (MODULE, 'const align = title === "THE END" ? "centre" : "left";'),
        # Regular expressions, also after a "not".
        (MODULE, 'const a = !/"colour/.test(b) && c !== /the colour/;'),
        # Code names and imports.
        (ROUTER, "from .colours import colour\n\nfavourite = colour(centre=1)"),
        (COMPONENT, 'import { colour } from "./ColourPicker";\nconst A = () => <Colour centre={colour} />;'),
        (COMPONENT, "const ok = a < b && colour > c;\nconst f = q<Colour>(colour);"),
        (MODULE, 'const a = ["ColourPicker", "COLOUR_MODES", "Colour.tsx", "Colour_a"];'),
        (MODULE, 'const a = { label: b, kind: "cancelled" };'),
        (MODULE, 'const a = { label: b === "analyse" ? "Checks" : "Asks" };'),
        (ROUTER, 'a = F(label="Stopped" if b == "cancelled" else "Done", kind="analyse")'),
        # A generic function type is not a tag, so the comment after it is still a comment.
        (COMPONENT, "type P = { render: <T>(item: T) => string };\n// its colour\nconst a = 1;"),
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


def test_an_allowance_can_name_part_of_a_file(problems, monkeypatch):
    allowed = spelling.Allowed("colour", "backend/app/services/seed.py::seed_demo_story", "the sample novel's prose")
    monkeypatch.setattr(spelling, "ALLOWED", (allowed,))
    text = 'TABLE = [\n    "A colour",\n]\n\n\ndef seed_demo_story():\n    return "A colour"\n'
    path = "backend/app/services/seed.py"
    assert problems(path, text) == [f'{path}:2: "colour", use "color"']


def test_an_allowance_holds_past_a_line_of_prose_at_the_margin(problems):
    text = 'def seed_demo_story():\n    return """A scene.\nEleanor: the colour\nNote = the colour."""\n'
    assert problems("backend/app/services/seed.py", text) == []


def test_the_sample_prose_allowance_leaves_out_the_tables_people_see(problems):
    path = "backend/app/services/seed.py"
    assert problems(path, 'BEAT_SHEETS = [{"description": "A colour."}]') == [f'{path}:1: "colour", use "color"']


def test_a_folder_or_a_finder_file_beside_the_pages_is_passed_over(tmp_path):
    (tmp_path / "unraid/old").mkdir(parents=True)
    (tmp_path / "unraid/.DS_Store").write_bytes(b"\x00\xff")
    assert spelling.check(tmp_path) == []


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
        ("italicise", "italicize"),
        ("organisational", "organizational"),
        ("counsellor", "counselor"),
        ("jewellers", "jewelers"),
        ("marvelled", "marveled"),
        ("spoilt", "spoiled"),
        ("mouldings", "moldings"),
        ("ploughed", "plowed"),
        ("cosiness", "coziness"),
        ("greyer", "grayer"),
        ("centrepiece", "centerpiece"),
        ("epicentre", "epicenter"),
        ("enquiries", "inquiries"),
        ("patronising", "patronizing"),
        ("idolised", "idolized"),
        ("energise", "energize"),
        ("parameterised", "parameterized"),
        ("colourised", "colorized"),
        ("sombrely", "somberly"),
        ("manoeuvring", "maneuvering"),
        ("skilfully", "skillfully"),
        ("storeyed", "storied"),
        ("novelisation", "novelization"),
        ("marginalised", "marginalized"),
        ("satirises", "satirizes"),
        ("mythologise", "mythologize"),
        ("villainised", "villainized"),
        ("monetise", "monetize"),
        ("theatregoers", "theatergoers"),
        ("lacklustre", "lackluster"),
        ("centreline", "centerline"),
        ("defenceless", "defenseless"),
        ("distils", "distills"),
        ("instil", "instill"),
        ("enthrals", "enthralls"),
        ("cosiest", "coziest"),
        ("chequered", "checkered"),
        ("pyjama", "pajama"),
        ("pyjamas", "pajamas"),
        ("manoeuvrable", "maneuverable"),
    ],
)
def test_suggests_the_american_form(british, american):
    match = spelling.BRITISH.fullmatch(british)
    assert match and spelling.american(match) == american


@pytest.mark.parametrize(
    "word",
    [
        "programmed",
        "programming",
        "greyhound",
        "spelter",
        "mum",
        "analogue",
        "distilled",
        "novelist",
        "dreamt",
        "leapt",
        "likeable",
        "sizeable",
        "initially",
    ],
)
def test_leaves_american_words_alone(word):
    assert not spelling.BRITISH.fullmatch(word)
