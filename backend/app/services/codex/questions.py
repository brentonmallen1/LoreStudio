"""
Exact questions the writer can ask the graph (Connections › Ask the graph).

No model and no embeddings: each question is a query over the edges `sync.py` and
`presence.py` already build, so the answer is the same every time and works in Writer
mode. Only settled edges count, by the rule the context assembler walks: a model's
unanswered proposal is a question for the author, not a fact about the story.

Being in a scene means the point of view or taking part (`WITNESSING_ROLES`). A name in
the prose is a weaker signal, labelled "named" where it is shown, and it never puts two
people in a room together.
"""

from __future__ import annotations

from collections import Counter
from dataclasses import dataclass, field

from sqlalchemy.orm import Session

from ...models.codex import CodexEdge, CodexNode, settled_edges
from ...models.structure import StructureNode
from ..structure_order import order_of
from .presence import WITNESSING_ROLES


@dataclass(frozen=True)
class Question:
    """One fixed question: what it asks, and which kinds of thing fill its blanks."""

    id: str
    label: str
    params: tuple[str, ...]
    help: str


QUESTIONS: tuple[Question, ...] = (
    Question(
        "scenes-with",
        "Scenes a character is in",
        ("character",),
        "Every scene they are the point of view of, take part in, or are named in.",
    ),
    Question(
        "together",
        "Scenes two characters share",
        ("character", "character"),
        "Scenes where both are there: the point of view or taking part, not only named.",
    ),
    Question(
        "shares-scenes",
        "Who shares scenes with a character",
        ("character",),
        "Everyone who is there in a scene with them, most shared scenes first.",
    ),
    Question(
        "set-in",
        "Scenes set in a place",
        ("location",),
        "Scenes you set there, from each scene's setting.",
    ),
    Question(
        "thread-quiet",
        "Where a thread goes quiet",
        ("thread",),
        "The longest run of scenes, in reading order, between two scenes that advance the thread.",
    ),
)

BY_ID = {q.id: q for q in QUESTIONS}

ROLE_PHRASES = {"pov": "point of view", "participant": "takes part", "mentioned": "named only"}
SETTING_PHRASES = {"primary": "set here", "mentioned": "mentioned", "flashback": "in a flashback"}
#: Whose word about presence counts when two edges disagree: lower wins.
SOURCE_RANK = {"author": 0, "override": 0, "llm": 1, "derived": 2}


@dataclass
class Row:
    """One thing in an answer, with what links it back to its page."""

    kind: str
    ref_id: str
    label: str
    detail: str = ""
    #: Where it sits: a scene's chapter.
    context: str = ""


@dataclass
class Answer:
    question: str
    title: str
    summary: str
    rows: list[Row] = field(default_factory=list)
    #: False when the graph has never been built, so the page can say so rather than "none".
    synced: bool = True


class UnknownQuestion(ValueError):
    pass


class _Graph:
    """The settled edges and nodes of one story, loaded once per question."""

    def __init__(self, story_id: str, db: Session) -> None:
        self.nodes = {n.id: n for n in db.query(CodexNode).filter(CodexNode.story_id == story_id)}
        self.by_ref = {(n.kind, n.ref_id): n for n in self.nodes.values()}
        self.edges = db.query(CodexEdge).filter(CodexEdge.story_id == story_id, settled_edges()).all()
        structure = db.query(StructureNode).filter(StructureNode.story_id == story_id).all()
        parents = {n.parent_id for n in structure}
        by_id = {n.id: n for n in structure}
        order = order_of(structure)
        #: Scenes (leaves) in reading order, by row id.
        self.scenes = sorted((n.id for n in structure if n.id not in parents), key=lambda i: order.get(i, 0))
        self.position = {ref: i for i, ref in enumerate(self.scenes)}
        self.chapter = {n.id: by_id[n.parent_id].title for n in structure if n.parent_id and n.parent_id in by_id}

    def node(self, kind: str, ref_id: str) -> CodexNode | None:
        return self.by_ref.get((kind, ref_id))

    def presence(self, character: CodexNode) -> dict[str, str]:
        """Scene ref -> role for one character. The author's answer beats a confirmed
        proposal, which beats a derivation; "absent" is an answer, and drops the scene."""
        best: dict[str, tuple[int, str]] = {}
        for e in self.edges:
            if e.kind != "present_in" or e.src_id != character.id or e.dst_id not in self.nodes:
                continue
            rank = SOURCE_RANK.get(e.source, len(SOURCE_RANK))
            scene = self.nodes[e.dst_id].ref_id
            if scene not in best or rank < best[scene][0]:
                best[scene] = (rank, (e.props or {}).get("role") or "mentioned")
        return {scene: role for scene, (_, role) in best.items() if role != "absent"}

    def scene_row(self, ref_id: str, detail: str = "") -> Row:
        node = self.node("scene", ref_id)
        return Row("scene", ref_id, node.label if node else "Untitled", detail, self.chapter.get(ref_id, ""))

    def in_order(self, refs) -> list[str]:
        return sorted(refs, key=lambda r: self.position.get(r, len(self.position)))


def _count(n: int, one: str, many: str | None = None) -> str:
    return f"{n} {one if n == 1 else (many or one + 's')}"


def _scenes_with(g: _Graph, character: CodexNode) -> Answer:
    roles = g.presence(character)
    rows = [g.scene_row(ref, ROLE_PHRASES.get(roles[ref], roles[ref])) for ref in g.in_order(roles)]
    there = sum(1 for r in roles.values() if r in WITNESSING_ROLES)
    named = len(roles) - there
    if not roles:
        summary = "Not in any scene yet."
    elif not there:
        summary = f"Named in {_count(named, 'scene')}, but never there."
    else:
        summary = f"There in {_count(there, 'scene')}" + (f", named in {named} more." if named else ".")
    return Answer("scenes-with", f"Scenes {character.label} is in", summary, rows)


def _together(g: _Graph, a: CodexNode, b: CodexNode) -> Answer:
    ra = {s: r for s, r in g.presence(a).items() if r in WITNESSING_ROLES}
    rb = {s: r for s, r in g.presence(b).items() if r in WITNESSING_ROLES}
    shared = g.in_order(set(ra) & set(rb))
    rows = [
        g.scene_row(ref, " · ".join(f"{c.label}'s point of view" for c, r in ((a, ra), (b, rb)) if r[ref] == "pov"))
        for ref in shared
    ]
    summary = f"Together in {_count(len(shared), 'scene')}." if shared else "They are never in a scene together."
    return Answer("together", f"Scenes {a.label} and {b.label} share", summary, rows)


def _shares_scenes(g: _Graph, character: CodexNode) -> Answer:
    mine = {s for s, r in g.presence(character).items() if r in WITNESSING_ROLES}
    shared: Counter[str] = Counter()
    for other in (n for n in g.nodes.values() if n.kind == "character" and n.id != character.id):
        both = mine & {s for s, r in g.presence(other).items() if r in WITNESSING_ROLES}
        if both:
            shared[other.id] = len(both)
    ranked = sorted(shared, key=lambda i: (-shared[i], g.nodes[i].label))
    rows = [
        Row("character", g.nodes[i].ref_id, g.nodes[i].label, _count(shared[i], "scene") + " together") for i in ranked
    ]
    summary = (
        f"{_count(len(rows), 'person', 'people')} share a scene with them."
        if rows
        else "Nobody shares a scene with them."
    )
    return Answer("shares-scenes", f"Who shares scenes with {character.label}", summary, rows)


def _set_in(g: _Graph, place: CodexNode) -> Answer:
    roles = {
        g.nodes[e.src_id].ref_id: (e.props or {}).get("role") or "primary"
        for e in g.edges
        if e.kind == "at" and e.dst_id == place.id and e.src_id in g.nodes
    }
    rows = [g.scene_row(ref, SETTING_PHRASES.get(roles[ref], roles[ref])) for ref in g.in_order(roles)]
    summary = (
        f"{_count(len(rows), 'scene')}." if rows else "No scene is set here yet: a scene's setting says where it is."
    )
    return Answer("set-in", f"Scenes set in {place.label}", summary, rows)


def _thread_quiet(g: _Graph, thread: CodexNode) -> Answer:
    title = f"Where {thread.label} goes quiet"
    advanced = {
        g.nodes[e.src_id].ref_id
        for e in g.edges
        if e.kind == "advances" and e.dst_id == thread.id and e.src_id in g.nodes
    }
    hits = sorted(g.position[r] for r in advanced if r in g.position)
    if len(hits) < 2:
        where = "one scene" if hits else "no scene"
        return Answer("thread-quiet", title, f"It advances in {where}, so there is no gap to measure.")
    gaps = [(b - a - 1, a, b) for a, b in zip(hits, hits[1:], strict=False)]
    length, start, end = max(gaps, key=lambda gap: (gap[0], -gap[1]))
    if length == 0:
        return Answer("thread-quiet", title, f"It advances in {_count(len(hits), 'scene')} in a row, never quiet.")
    before, after = g.scene_row(g.scenes[start]).label, g.scene_row(g.scenes[end]).label
    rows = [g.scene_row(ref, "quiet") for ref in g.scenes[start + 1 : end]]
    summary = (
        f"Quiet for {_count(length, 'scene')}, between “{before}” and “{after}”. "
        f"It advances in {_count(len(hits), 'scene')} in all."
    )
    return Answer("thread-quiet", title, summary, rows)


def ask(story_id: str, db: Session, question: str, refs: list[str]) -> Answer:
    """Answer one question. `refs` are the row ids that fill its blanks, in order."""
    spec = BY_ID.get(question)
    if spec is None:
        raise UnknownQuestion(f"Unknown question: {question}")
    if len(refs) != len(spec.params):
        raise UnknownQuestion(f"{spec.label} needs {len(spec.params)} answer(s)")
    g = _Graph(story_id, db)
    if not g.nodes:
        return Answer(question, spec.label, "Connections has not been built yet.", synced=False)
    nodes = [g.node(kind, ref) for kind, ref in zip(spec.params, refs, strict=True)]
    if any(n is None for n in nodes):
        return Answer(question, spec.label, "That is not in Connections yet: rebuild the graph to include it.")
    found: list[CodexNode] = [n for n in nodes if n is not None]
    if question == "scenes-with":
        return _scenes_with(g, found[0])
    if question == "together":
        return _together(g, found[0], found[1])
    if question == "shares-scenes":
        return _shares_scenes(g, found[0])
    if question == "set-in":
        return _set_in(g, found[0])
    return _thread_quiet(g, found[0])
