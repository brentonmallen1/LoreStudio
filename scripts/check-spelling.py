#!/usr/bin/env python3
"""American spelling: everything a person reads says "color", not "colour".

It reads what people read: the README and docs, the guides, the website, the text in the
frontend, and the string literals in the backend (API errors, prompts and labels are all
strings there). Comments, names, imports, tests and the two design documents are left alone,
and so are docstrings, except the ones FastAPI publishes at /docs.

A stored value ("cancelled", "/analyse") is told from prose by its form: one token with no
spaces that is not a capitalized word. Text between JSX tags, or given to a property people see
(`label`), is prose whatever its form. What the form can't settle goes in ALLOWED, with a reason.

Usage:
    python3 scripts/check-spelling.py
"""

from __future__ import annotations

import ast
import re
import sys
from collections.abc import Iterator
from functools import cache
from pathlib import Path
from typing import NamedTuple

ROOT = Path(__file__).resolve().parent.parent

# ── What is read ───────────────────────────────
PAGES = (
    "README.md", "CONTRIBUTING.md", "docs/**/*.md", "shared/README.md", "unraid/*.md", "unraid/*.xml",
    "desktop/README.md", "desktop/splash/*.html", "frontend/index.html", "frontend/public/*.webmanifest",
    "frontend/src/guides/*.md", "website/layout.html", "website/pages/*.html",
)  # fmt: skip
SCRIPTS = ("frontend/src/**/*.ts", "frontend/src/**/*.tsx", "website/*.js", "desktop/src-tauri/src/*.rs")
PYTHON = ("backend/app/**/*.py", "desktop/backend/*.py")
#: Tests, and the helpers only tests use.
TESTS = re.compile(r"\.test\.tsx?$|^frontend/src/test/")


class Allowed(NamedTuple):
    words: str  # as they are written, lower case
    where: str  # the start of a path, or of `path::name` for one top-level function or value in it
    reason: str


SAMPLE_PROSE = """behaviour colour grey harbour judgement labelled neighbourliness neighbours practised
    practising programmes recognised recognises romanticised rumour storeys"""
#: seed.py also holds the structures and beat sheets, whose words are the interface's.
SAMPLES = (
    "seed_", "seed.py::seed_demo_story", "seed.py::seed_scifi_demo_story", "seed.py::seed_flash_fiction_demo",
    "seed.py::seed_short_story_demo", "seed.py::seed_first_person_demo", "seed.py::SIXTY_MINUTES",
)  # fmt: skip
ALLOWED: tuple[Allowed, ...] = (
    *(
        Allowed(SAMPLE_PROSE, f"backend/app/services/{where}", "the sample stories are written in British English")
        for where in SAMPLES
    ),
    Allowed("colour grey", "website/home.js", "scenes quoted from the sample novel"),
    Allowed("harbour", "frontend/src/components/typing/PracticeSandbox.tsx", "a line of the sample novel"),
)

# ── The words ──────────────────────────────────
# Left out because American English has them too: dialogue, catalogue, towards, glamour, burnt,
# mum, analogue, dreamt, leapt, likeable, sizeable, "programmed", and "analyses", also the plural
# of analysis.

OUR = """arbour ardour armour behaviour candour clamour colour demeanour enamour endeavour favour
    fervour flavour harbour honour humour labour neighbour odour parlour rancour rigour rumour
    saviour savour splendour succour tumour valour vapour vigour"""
ISE = """agon alphabet anonym antagon apolog author brutal capital categor central character
    civil colon conceptual contextual critic crystall custom decentral demon digit dramat econom
    emphas empath energ epitom equal external familiar fantas fictional final formal general
    global harmon homogen human hypnot hypothes ideal idol immortal individual industrial
    initial internal italic item jeopard legal local marginal material maxim mechan memor mesmer
    minim mobil modern monet monopol moral mytholog national natural neutral normal novel optim
    organ ostrac parallel parameter patron penal personal philosoph plagiar polar popular
    priorit public random rational real recogn regular revolution ritual romantic sanit satir
    scandal scrutin sensational serial social special stabil standard steril stigmat strateg
    styl subsid summar symbol sympath synchron synthes tantal terror theor token traumat trivial
    util vandal vapor verbal victim villain visual vocal"""
YSE = "analys catalys paralys"
DOUBLED_L = """bevell cancell channell chisell counsell diall duell equall fuell funnell grovell
    initiall jewell labell levell libell marshall marvell modell panell pencill pummell quarrell
    refuell revell rivall shovell shrivell signall snivell spirall swivell totall towell travell
    tunnell unravell"""
#: centre → center, with -s, -d, -ing and -ly.
RE = "calib cent centimet epicent fib kilomet lit lust manoeuv meag met millimet sab somb spect theat"
RE_ENDINGS = {"re": "er", "res": "ers", "red": "ered", "ring": "ering", "rely": "erly"}
#: Words that change their own way. An ending is kept only where the American word takes the same one.
OTHER = {
    "acknowledgement": "acknowledgment", "aeroplane": "airplane", "ageing": "aging",
    "aluminium": "aluminum", "amongst": "among", "artefact": "artifact", "centreline": "centerline",
    "centrepiece": "centerpiece", "cheque": "check", "chequered": "checkered", "cosier": "cozier",
    "cosiest": "coziest", "cosily": "cozily", "cosiness": "coziness", "cosy": "cozy",
    "defence": "defense", "defenceless": "defenseless", "distil": "distill", "draught": "draft",
    "encyclopaedia": "encyclopedia", "enquire": "inquire", "enquired": "inquired",
    "enquiries": "inquiries", "enquiring": "inquiring", "enquiry": "inquiry", "enrol": "enroll",
    "enrolment": "enrollment", "enthral": "enthrall", "focussed": "focused",
    "focussing": "focusing", "fulfil": "fulfill", "fulfilment": "fulfillment", "grey": "gray",
    "greyscale": "grayscale", "instalment": "installment", "instil": "instill",
    "jewellery": "jewelry", "judgement": "judgment", "judgemental": "judgmental", "kerb": "curb",
    "lacklustre": "lackluster", "learnt": "learned", "licence": "license",
    "manoeuvrable": "maneuverable", "marvellous": "marvelous", "maths": "math",
    "misspelt": "misspelled", "mould": "mold", "moustache": "mustache", "offence": "offense",
    "orientated": "oriented", "per cent": "percent", "plough": "plow", "practise": "practice",
    "practised": "practiced", "practising": "practicing", "pretence": "pretense",
    "programme": "program", "pyjama": "pajama", "sceptic": "skeptic", "sceptical": "skeptical",
    "scepticism": "skepticism", "skilful": "skillful", "smoulder": "smolder",
    "specialities": "specialties", "speciality": "specialty", "spelt": "spelled",
    "spoilt": "spoiled", "storey": "story", "storeyed": "storied", "storeys": "stories",
    "theatregoer": "theatergoer", "tyre": "tire", "whilst": "while", "wilful": "willful",
    "woollen": "woolen",
}  # fmt: skip


def one_of(words: str) -> str:
    return f"(?:{'|'.join(words.split())})"


ISE_ENDING = r"(?:e[sdr]?|ers|ing|ations?|ational(?:ly)?|able)"
BRITISH = re.compile(
    r"\b(?:un|re|de|dis|mis|pre|over|multi)?(?:"
    rf"(?P<our>{one_of(OUR)}[a-z]*)"
    rf"|(?P<ise>{one_of(ISE)}is{ISE_ENDING})"
    rf"|(?P<yse>{one_of(YSE)}(?:e[dr]?|ers|ing|able))"
    rf"|(?P<ll>{one_of(DOUBLED_L)}(?:ed|ers?|ings?|ors?))"
    rf"|(?P<re>{one_of(RE)}(?P<re_end>re|res|red|ring|rely))"
    rf"|(?P<other>{'|'.join(sorted(OTHER, key=len, reverse=True))})(?:s|(?<!lt)(?:ed|ings?|er|est|ish|ness|ly|y))?)\b",
    re.IGNORECASE,
)


def american(match: re.Match[str]) -> str:
    """The word to use instead, in lower case."""
    word = match[0].lower()
    if match["our"]:
        word = word.replace("our", "or", 1)  # and on: "colourise" changes twice
    if match["our"] or match["ise"]:
        return re.sub(rf"is(?={ISE_ENDING}$)", "iz", word)
    if match["yse"]:
        return word.replace("lys", "lyz")
    if match["ll"]:
        return re.sub(r"ll(?=(?:ed|ers?|ings?|ors?)$)", "l", word)
    if match["re"]:
        return word.removesuffix(match["re_end"].lower()).replace("oeuv", "euv") + RE_ENDINGS[match["re_end"].lower()]
    other = match["other"].lower()
    return word.replace(other, OTHER[other])


# ── Finding the text ───────────────────────────
NAMES_TEXT = r"(?:\w*label|title|placeholder|alt|hint|description)"
#: What comes before the value of a property people see: its name, and perhaps `{on ? "a" :`.
SHOWN = re.compile(
    rf"\b{NAMES_TEXT}[\"']?\s*(?::|=(?!=))\s*\{{?\s*(?:(?:(?!=>)[^{{}};,])*(?:\?|:|\|\||&&)\s*)?$", re.IGNORECASE
)
VALUE = re.compile(r"[\w./:#?&=@%${}\0+*-]*")
#: One token that reads as text: "Cancelled", "Colour-coded", "Analyse?". Not "ColourPicker" or "Colour.tsx".
ONE_WORD = re.compile(r"[A-Z][a-z]+(?:[-/][A-Za-z][a-z]*)*(?:\.|[:?&+=*%\0].*)?")


def is_value(text: str) -> bool:
    """Whether the form alone says this is a key, a path or a stored value."""
    return bool(VALUE.fullmatch(text)) and not ONE_WORD.fullmatch(text)


class Hit(NamedTuple):
    line: int
    word: str
    use: str


def hits_in(source: str, start: int, text: str) -> Iterator[Hit]:
    """The British words in a piece of `source` that begins at `start` and keeps its length."""
    for match in BRITISH.finditer(text):
        yield Hit(source.count("\n", 0, start + match.start()) + 1, match[0], american(match))


#: In a page: comments (but not a website picture's alt text), blocks of code, addresses, and the
#: attributes that hold names. Inline code is read: the guides write what to type in it.
NOT_PROSE = re.compile(
    r"<!--(?!shot ).*?-->|^ *```.*?^ *```|<(script|style)\b.*?</\1>|\]\([^)\s]*\)|https?://\S+"
    r"|\b(?:class|id|for|href|src|srcset|style|data-[\w-]+)=\"[^\"]*\"",
    re.DOTALL | re.MULTILINE,
)


def read_page(source: str) -> Iterator[Hit]:
    """A markdown, HTML, XML or manifest page, with what isn't prose blanked."""
    yield from hits_in(source, 0, NOT_PROSE.sub(lambda m: re.sub(r"[^\n]", " ", m[0]), source))


ROUTE = {"get", "post", "put", "patch", "delete"}
#: The bases a request or response model has here. Plain `Base` is a database table.
MODEL = re.compile(r"(?:Model|.Base|Out|Patch|Request|Response|Create|Created|Update)$")


def published(node: ast.AST) -> bool:
    """Whether FastAPI shows this node's docstring at /docs: a route, or a request or response model."""
    if isinstance(node, ast.ClassDef):
        return any(isinstance(base, ast.Name) and MODEL.search(base.id) for base in node.bases)
    calls = [d.func for d in getattr(node, "decorator_list", []) if isinstance(d, ast.Call)]
    return any(isinstance(f, ast.Attribute) and f.attr in ROUTE for f in calls)


def shown_strings(node: ast.AST) -> Iterator[ast.expr]:
    """The values of `label=...` and `{"label": ...}` in this node, both sides of a condition."""
    pairs: list[tuple[str | None, ast.expr]] = []
    if isinstance(node, ast.Call):
        pairs = [(k.arg, k.value) for k in node.keywords]
    elif isinstance(node, ast.Dict):
        pairs = [(str(k.value), v) for k, v in zip(node.keys, node.values) if isinstance(k, ast.Constant)]
    for name, value in pairs:
        if re.fullmatch(NAMES_TEXT, name or "", re.IGNORECASE):
            yield from (value.body, value.orelse) if isinstance(value, ast.IfExp) else (value,)


def read_python(source: str) -> Iterator[Hit]:
    """Every string literal but the docstrings nobody is shown."""
    skip: set[int] = set()
    shown: set[int] = set()
    for node in ast.walk(ast.parse(source)):  # a parent always comes before its strings
        shown.update(id(value) for value in shown_strings(node))
        body = getattr(node, "body", None)
        for n, statement in enumerate(body if isinstance(body, list) else []):
            if isinstance(statement, ast.Expr) and not (n == 0 and published(node)):
                skip.add(id(statement.value))
        if isinstance(node, ast.JoinedStr):
            skip.update(id(v) for v in node.values)
            text = "".join(str(v.value) if isinstance(v, ast.Constant) else "\0" for v in node.values)
            not_a_name = r"(?![^{}\n]*\}(?!\}))"  # "{colour}" in an f-string is a name
        elif isinstance(node, ast.Constant) and isinstance(node.value, str) and id(node) not in skip:
            text, not_a_name = node.value, ""
        else:
            continue
        matches = list(BRITISH.finditer(text))
        if not matches or (is_value(text) and id(node) not in shown):
            continue
        # A literal holds escapes and can run over several lines, so find each word again in the source.
        literal = ast.get_source_segment(source, node) or ""
        seen: dict[str, int] = {}
        for match in matches:
            word = match[0]
            nth = seen[word] = seen.get(word, -1) + 1
            at = list(re.finditer(rf"(?:(?<!\w)|(?<=\\[nrt])){word}(?!\w){not_a_name}", literal))
            before = at[nth].start() if nth < len(at) else 0
            yield Hit(node.lineno + literal.count("\n", 0, before), word, american(match))


#: After one of these a `/` starts a regular expression and a `<` starts a tag; after any other
#: word, or a closing bracket, they divide and compare.
BEFORE_VALUE = {"return", "typeof", "case", "in", "of", "else", "default", "do", "void", "await", "yield"}
SKIPPED = re.compile(r"\s+|//[^\n]*|/\*.*?\*/", re.DOTALL)
QUOTED = re.compile(r"\"(?:\\.|[^\"\\])*\"|'(?:\\.|[^'\\\n])*'", re.DOTALL)
TAG_QUOTED = re.compile(r"\"[^\"]*\"|'[^']*'")
REGEX = re.compile(r"/(?:\\.|\[(?:\\.|[^\]\\\n])*\]|[^/\\\[\n])+/\w*")
WORD = re.compile(r"[\w$]+")
#: Not the type parameters of a function: `<T,>`, `<T extends A>`, `<T>(item: T) =>`.
TAG = re.compile(r"<(?=[A-Za-z>])(?!\w+(?:,| extends\b|>\([^)]*\)\s*=>))")
TEMPLATE_TEXT = re.compile(r"(?:\\.|\$(?!\{)|[^`\\$])+", re.DOTALL)
JSX_TEXT = re.compile(r"[^<{]+")


def script_texts(source: str, jsx: bool) -> Iterator[tuple[int, str, bool]]:
    """Each string, template and run of JSX text: where it starts, what it says, whether it is shown.

    The standard library has no TypeScript parser. This one only knows where text begins and
    ends: a stack says whether we are in code, a template, a tag or between tags.
    """
    stack = ["code"]
    templates: list[tuple[int, str]] = []
    after_value = False
    i = 0

    def literal(start: int, text: str) -> tuple[int, str, bool]:
        text = re.sub(r"\\.", "\0\0", text, flags=re.DOTALL)
        return start, text, bool(SHOWN.search(source, max(0, start - 200), start - 1))  # up to its quote

    while i < len(source):
        mode, char = stack[-1], source[i]
        if mode == "template":
            if char == "`":
                start, text = templates.pop()
                yield literal(start, text)
                stack.pop()
                after_value = True
                i += 1
            elif source.startswith("${", i):
                stack.append("code")
                after_value = False
                i += 2
            elif found := TEMPLATE_TEXT.match(source, i):
                start, text = templates[-1]
                templates[-1] = (start, text + "\0" * (i - start - len(text)) + found[0])
                i = found.end()
            continue
        if mode == "between tags" and char not in "<{":
            found = JSX_TEXT.match(source, i)
            assert found
            yield i, found[0], True
            i = found.end()
            continue
        if mode == "between tags" and char == "<":
            closing = source.startswith("</", i)
            stack.append("closing tag" if closing else "tag")
            i += 2 if closing else 1
            continue
        if found := SKIPPED.match(source, i):
            i = found.end()
        elif found := (TAG_QUOTED if "tag" in mode else QUOTED).match(source, i):
            yield literal(i + 1, found[0][1:-1])
            after_value = True
            i = found.end()
        elif char == "`":
            stack.append("template")
            templates.append((i + 1, ""))
            i += 1
        elif char == "{":
            stack.append("code")
            after_value = False
            i += 1
        elif char == "}":
            if len(stack) > 1:
                stack.pop()
            after_value = False
            i += 1
        elif mode == "tag" and source.startswith("/>", i):
            stack.pop()
            after_value = True
            i += 2
        elif mode == "tag" and char == ">":
            stack[-1] = "between tags"
            i += 1
        elif mode == "closing tag" and char == ">":
            del stack[-2:]
            after_value = True
            i += 1
        elif mode == "code" and not after_value and (found := REGEX.match(source, i)):
            after_value = True
            i = found.end()
        elif mode == "code" and jsx and not after_value and TAG.match(source, i):
            stack.append("tag")
            i += 1
        elif found := WORD.match(source, i):
            after_value = found[0] not in BEFORE_VALUE
            i = found.end()
        elif source.startswith(("++", "--"), i):
            i += 2
        elif after_value and char == "!" and source[i + 1 : i + 2] != "=" and not source[i - 1].isspace():
            i += 1  # `secs! / 60`: still a value
        else:
            after_value = char in ")]."  # a "." because of `closest?.<HTMLElement>(`
            i += 1


def read_script(source: str, jsx: bool = False) -> Iterator[Hit]:
    """The strings, templates and JSX text of a TypeScript, JavaScript or Rust file."""
    for start, text, shown in script_texts(source, jsx):
        if shown or not is_value(text):
            yield from hits_in(source, start, text)


# ── The check ──────────────────────────────────
@cache
def top_level(source: str) -> list[tuple[range, str]]:
    """The lines of each top-level function, class and value of a Python file, with its name."""
    lines = source.splitlines()
    return [
        (range(n.lineno, (n.end_lineno or n.lineno) + 1), getattr(n, "name", "") or lines[n.lineno - 1])
        for n in ast.parse(source).body
    ]


def is_allowed(word: str, rel: str, line: int, source: str) -> bool:
    """Whether ALLOWED names this word, in this file or in the function or value the line is in."""
    names = [name for lines, name in top_level(source) if line in lines] if rel.endswith(".py") else []
    place = f"{rel}::{''.join(names)}"
    return any(word.lower() in a.words.split() and place.startswith(a.where) for a in ALLOWED)


def check(root: Path) -> list[str]:
    """Every British word people would read under `root`, as `file:line: word, use word`."""
    problems: list[str] = []
    for patterns, read in ((PAGES, read_page), (SCRIPTS, read_script), (PYTHON, read_python)):
        for path in sorted({p for pattern in patterns for p in root.glob(pattern)}):
            rel = path.relative_to(root).as_posix()
            if TESTS.search(rel):
                continue
            source = path.read_text(encoding="utf-8")
            try:
                hits = list(read_script(source, jsx=True) if path.suffix == ".tsx" else read(source))
            except SyntaxError as e:
                python = f"{sys.version_info.major}.{sys.version_info.minor}"
                problems.append(f"{rel}:{e.lineno}: Python {python} can't read this file: {e.msg}")
                continue
            for line, word, use in hits:
                if not is_allowed(word, rel, line, source):
                    problems.append(f'{rel}:{line}: "{word}", use "{use}"')
    return problems


def main() -> int:
    problems = check(ROOT)
    if problems:
        print("British spelling in text people read:\n")
        for problem in problems:
            print(f"  ✗ {problem}")
        print(
            f"\n{len(problems)} problem(s). Use the American word. A stored value or a proper name goes in "
            "ALLOWED in scripts/check-spelling.py, with its reason."
        )
        return 1
    print("American spelling: no British words in the text people read, and every exception has its reason.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
