"""Migrations: the chain builds the same schema as the models, and startup adopts old databases."""

from alembic.autogenerate import compare_metadata
from alembic.runtime.migration import MigrationContext
from sqlalchemy import create_engine, inspect, text
from sqlalchemy.pool import StaticPool

import app.models  # noqa: F401
from app.database import Base
from app.services.db_migrate import run_migrations


def _engine(tmp_path, name):
    return create_engine(
        f"sqlite:///{tmp_path / name}", connect_args={"check_same_thread": False}, poolclass=StaticPool
    )


def _head(engine) -> str:
    with engine.connect() as conn:
        return conn.execute(text("SELECT version_num FROM alembic_version")).scalar()


def test_fresh_database_runs_chain_and_matches_models(tmp_path):
    engine = _engine(tmp_path, "fresh.db")
    assert run_migrations(engine) == "fresh"
    assert set(inspect(engine).get_table_names()) >= set(Base.metadata.tables)
    with engine.connect() as conn:
        diff = compare_metadata(MigrationContext.configure(conn), Base.metadata)
    assert diff == [], f"models drifted from migrations; add a revision: {diff}"
    assert run_migrations(engine) == "current"


def test_create_all_database_is_adopted(tmp_path):
    engine = _engine(tmp_path, "legacy.db")
    Base.metadata.create_all(engine)
    assert run_migrations(engine) == "adopted"
    assert _head(engine) is not None
    assert run_migrations(engine) == "current"


def test_old_chain_stamp_is_adopted(tmp_path):
    engine = _engine(tmp_path, "oldchain.db")
    Base.metadata.create_all(engine)
    with engine.begin() as conn:
        conn.execute(text("CREATE TABLE alembic_version (version_num VARCHAR(32) NOT NULL)"))
        conn.execute(text("INSERT INTO alembic_version VALUES ('17168dc53585')"))
    assert run_migrations(engine) == "adopted"
    assert _head(engine) != "17168dc53585"


def _insert(conn, table_name: str, **values):
    """Insert a row at whatever schema revision the connection is on, filling
    NOT NULL columns that have no default with type-appropriate placeholders."""
    import sqlalchemy as sa

    md = sa.MetaData()
    table = sa.Table(table_name, md, autoload_with=conn)
    row = dict(values)
    for col in table.columns:
        if col.name in row or col.nullable or col.server_default is not None or col.primary_key:
            continue
        t = col.type
        if isinstance(t, sa.Boolean):
            row[col.name] = False
        elif isinstance(t, (sa.Integer, sa.Float)):
            row[col.name] = 0
        elif isinstance(t, sa.DateTime):
            row[col.name] = __import__("datetime").datetime.now()
        elif isinstance(t, sa.JSON):
            row[col.name] = {}
        else:
            row[col.name] = ""
    conn.execute(table.insert().values(**row))


def test_0002_copies_purpose_and_notes_out_of_metadata(tmp_path):
    from alembic.config import Config

    from alembic import command
    from app.services.db_migrate import BACKEND_DIR

    engine = _engine(tmp_path, "upgrade.db")
    with engine.connect() as conn:
        cfg = Config(str(BACKEND_DIR / "alembic.ini"))
        cfg.set_main_option("script_location", str(BACKEND_DIR / "alembic"))
        cfg.attributes["connection"] = conn
        command.upgrade(cfg, "0001_baseline")
        _insert(conn, "users", id="u", username="u", password_hash="x", display_name="U", is_admin=True, settings={})
        _insert(conn, "stories", id="s", user_id="u", title="T")
        _insert(
            conn,
            "structure_nodes",
            id="n",
            story_id="s",
            title="Lamp",
            level=0,
            level_type="scene",
            position=0,
            metadata={"purpose": "setup", "inline_notes": [{"id": "n1", "note": "keep"}], "mice_opens": "q"},
        )
        conn.commit()
        command.upgrade(cfg, "head")
        row = conn.execute(text("SELECT purpose, metadata FROM structure_nodes WHERE id='n'")).one()
        # 0023: the margin note is a row now, under its own id (the prose's mark names it).
        note = conn.execute(text("SELECT id, kind, content, node_id, story_id FROM notes")).one()
    assert row[0] == "setup"
    assert "purpose" not in row[1] and "mice_opens" in row[1]
    assert tuple(note) == ("n1", "note", "keep", "n", "s")


def _migration_0016():
    import importlib.util

    from app.services.db_migrate import BACKEND_DIR

    path = BACKEND_DIR / "alembic" / "versions" / "0016_planning_fields.py"
    spec = importlib.util.spec_from_file_location("m0016", path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def test_0016_splits_a_labelled_summary_and_keeps_free_text_whole():
    m = _migration_0016()
    assert m.split_gmc("Goal: find James. Motivation: grief. Conflict: the keeper lies. Epiphany: let go.") == {
        "goal": "Find James.",
        "motivation": "Grief.",
        "conflict": "The keeper lies.",
        "epiphany": "Let go.",
    }
    # A label mid-sentence is not a structure.
    assert m.split_gmc("She wants peace; the conflict: her father.") is None

    fields = {"mission_statement": "To know her father.", "motivation": "", "arc_notes": "Opens up."}
    updates = m.place_summary("Goal: keep the light. Motivation: guilt. Conflict: the stranger.", fields)
    assert updates["motivation"] == "Guilt."
    assert updates["conflict"] == "The stranger."
    assert "mission_statement" not in updates  # already written; the different goal goes to arc notes
    assert updates["arc_notes"] == "Opens up.\n\nFrom the Snowflake summary:\nGoal: Keep the light."
    assert m.place_summary("  ", fields) == {}


def test_0016_moves_snowflake_text_into_the_shared_fields(tmp_path):
    from alembic.config import Config

    from alembic import command
    from app.services.db_migrate import BACKEND_DIR

    engine = _engine(tmp_path, "planning.db")
    with engine.connect() as conn:
        cfg = Config(str(BACKEND_DIR / "alembic.ini"))
        cfg.set_main_option("script_location", str(BACKEND_DIR / "alembic"))
        cfg.attributes["connection"] = conn
        command.upgrade(cfg, "0015_character_flaws_quirks_speech")
        _insert(conn, "users", id="u", username="u", password_hash="x", display_name="U", is_admin=True, settings={})
        _insert(conn, "stories", id="a", user_id="u", title="A", snowflake_sentence="One line.", logline="")
        _insert(
            conn,
            "stories",
            id="b",
            user_id="u",
            title="B",
            logline="Kept.",
            snowflake_sentence="Different.",
            snowflake_paragraph="Five sentences.",
            snowflake_synopsis="A page.",
        )
        _insert(
            conn,
            "characters",
            id="c",
            story_id="b",
            name="Eleanor",
            snowflake_summary="Just prose about her.",
            snowflake_synopsis="I came back.",
        )
        conn.commit()
        command.upgrade(cfg, "head")
        stories = dict(conn.execute(text("SELECT id, logline FROM stories")).all())
        b = conn.execute(text("SELECT paragraph_summary, synopsis FROM stories WHERE id='b'")).one()
        # 0023 turned the old story note into an idea
        note = conn.execute(text("SELECT story_id, content FROM notes WHERE kind = 'idea'")).one()
        c = conn.execute(text("SELECT arc_notes, arc_in_own_words, conflict FROM characters")).one()
    assert stories == {"a": "One line.", "b": "Kept."}
    assert tuple(b) == ("Five sentences.", "A page.")
    assert note[0] == "b" and "Different." in note[1]
    assert c[0] == "From the Snowflake summary:\nJust prose about her."
    assert c[1] == "I came back."
    assert c[2] == ""


def test_0024_turns_unsorted_ideas_into_notes(tmp_path):
    from alembic.config import Config

    from alembic import command
    from app.services.db_migrate import BACKEND_DIR

    engine = _engine(tmp_path, "ideas.db")
    with engine.connect() as conn:
        cfg = Config(str(BACKEND_DIR / "alembic.ini"))
        cfg.set_main_option("script_location", str(BACKEND_DIR / "alembic"))
        cfg.attributes["connection"] = conn
        command.upgrade(cfg, "0023_notes")
        _insert(conn, "users", id="u", username="u", password_hash="x", display_name="U", is_admin=True, settings={})
        pieces = [
            {"id": "f1", "text": "A keeper who stayed.", "created_at": "2026-09-01T09:00:00", "filed": None},
            {"id": "f2", "text": "Calder", "created_at": "2026-09-01", "filed": {"kind": "character"}},
            {"id": "f3", "text": "  ", "filed": None},
        ]
        _insert(conn, "stories", id="s", user_id="u", title="T", idea_fragments=pieces)
        conn.commit()
        command.upgrade(cfg, "head")
        ideas = conn.execute(text("SELECT id, kind, content, story_id FROM notes")).all()
        cols = [r[1] for r in conn.execute(text("PRAGMA table_info(stories)"))]
    assert [tuple(r) for r in ideas] == [("f1", "idea", "A keeper who stayed.", "s")]
    assert "freewrite" in cols and "idea_fragments" not in cols


def test_0031_gives_an_existing_series_an_empty_plan(tmp_path):
    from alembic.config import Config

    from alembic import command
    from app.services.db_migrate import BACKEND_DIR

    engine = _engine(tmp_path, "series.db")
    with engine.connect() as conn:
        cfg = Config(str(BACKEND_DIR / "alembic.ini"))
        cfg.set_main_option("script_location", str(BACKEND_DIR / "alembic"))
        cfg.attributes["connection"] = conn
        command.upgrade(cfg, "0030_series_scene_links")
        _insert(conn, "users", id="u", username="u", password_hash="x", display_name="U", is_admin=True, settings={})
        _insert(conn, "stories", id="s", user_id="u", title="T")
        _insert(conn, "series", id="ser", user_id="u", name="Keepers")
        _insert(conn, "series_stories", id="b", series_id="ser", story_id="s", position=0)
        conn.commit()
        command.upgrade(cfg, "head")
        series = conn.execute(text("SELECT arc, axes FROM series")).one()
        book = conn.execute(text("SELECT role, slots, arc_beats FROM series_stories")).one()
    assert tuple(series) == ("[]", "[]")
    assert tuple(book) == ("", "{}", "[]")


def test_0048_folds_beat_boards_and_storyboard_notes_into_one_tray(tmp_path):
    from alembic.config import Config

    from alembic import command
    from app.services.db_migrate import BACKEND_DIR

    engine = _engine(tmp_path, "tray.db")
    with engine.connect() as conn:
        cfg = Config(str(BACKEND_DIR / "alembic.ini"))
        cfg.set_main_option("script_location", str(BACKEND_DIR / "alembic"))
        cfg.attributes["connection"] = conn
        command.upgrade(cfg, "0047_working_style")
        _insert(conn, "users", id="u", username="u", password_hash="x", display_name="U", is_admin=True, settings={})
        _insert(conn, "stories", id="s", user_id="u", title="T")
        _insert(conn, "structure_nodes", id="scene", story_id="s", title="The Gap", level=0, position=0)
        _insert(conn, "outlines", id="b1", story_id="s", name="Act one", position=0)
        _insert(conn, "outlines", id="b2", story_id="s", name="Loose", position=1)
        rows = [
            dict(id="top", outline_id="b1", position=0, text="The storm", beat_type="plot"),
            dict(
                id="kid",
                outline_id="b1",
                parent_id="top",
                level=1,
                position=0,
                text="A boat comes",
                notes="In the rain",
            ),
            dict(id="made", outline_id="b1", position=1, text="The Gap", notes="Keep it short", scene_id="scene"),
            dict(id="lost", outline_id="b1", position=2, text="Cut scene", scene_id="gone"),
            dict(id="blank", outline_id="b2", position=0, text=" "),
            dict(id="loose", outline_id="b2", position=1, text="Margaret knew"),
        ]
        for row in rows:
            _insert(conn, "outline_items", **{"level": 0, "collapsed": False, "notes": "", **row})
        nodes = [{"id": "n1", "data": {"label": "Calder lies"}}, {"id": "n2", "data": {"label": "Note"}}]
        _insert(conn, "diagrams", id="d", story_id="s", title="Storyboard", diagram_type="storyboard", nodes=nodes)
        conn.commit()
        command.upgrade(cfg, "head")
        boards = conn.execute(text("SELECT id, name FROM outlines")).all()
        ideas = conn.execute(
            text("SELECT text, notes, parent_id, beat_type, scene_id FROM outline_items ORDER BY position")
        ).all()
        notes = conn.execute(text("SELECT node_id, kind, content FROM notes")).all()
        storyboards = conn.execute(text("SELECT count(*) FROM diagrams")).scalar()
    assert [tuple(b) for b in boards] == [("b1", "Not placed yet")]
    assert [tuple(i) for i in ideas] == [
        ("Act one: The storm", "", None, None, None),
        ("Act one: A boat comes", "Under “The storm”\n\nIn the rain", None, None, None),
        ("Act one: Cut scene", "", None, None, None),
        ("Loose: Margaret knew", "", None, None, None),
        ("Calder lies", "From the Storyboard", None, None, None),
    ]
    # Already a scene: out of the tray, its notes kept on that scene.
    assert [tuple(n) for n in notes] == [("scene", "note", "Keep it short")]
    assert storyboards == 0


def test_a_database_from_a_newer_lorestudio_is_refused_untouched(tmp_path):
    """Stamping a newer schema back to this version's head would make the newer version replay
    its own migrations on the next start. Refuse, and change nothing."""
    import pytest

    from app.services.db_migrate import NewerDatabaseError

    engine = _engine(tmp_path, "newer.db")
    run_migrations(engine)
    with engine.begin() as conn:
        conn.execute(text("UPDATE alembic_version SET version_num = '9999_from_the_future'"))
    with pytest.raises(NewerDatabaseError, match="newer LoreStudio"):
        run_migrations(engine)
    assert _head(engine) == "9999_from_the_future"


def test_an_upgrade_keeps_a_copy_of_the_database_as_it_was(tmp_path, monkeypatch):
    """Before migrations change anything, the database goes to the backups folder whole, under
    a name the rotating backups never prune."""
    from alembic import command
    from app.services import db_backup
    from app.services.db_migrate import _alembic_config

    backups = tmp_path / "backups"
    monkeypatch.setattr(db_backup.settings, "backups_path", str(backups))
    engine = _engine(tmp_path, "older.db")
    with engine.connect() as conn:
        command.upgrade(_alembic_config(conn), "0036_app_settings")
        conn.commit()
        conn.execute(
            text("INSERT INTO app_settings (key, value, updated_at) VALUES ('marker', '\"kept\"', CURRENT_TIMESTAMP)")
        )
        conn.commit()

    assert run_migrations(engine) == "upgraded"
    (copy,) = backups.glob("before-upgrade-*-0036_app_settings.db")
    old = create_engine(f"sqlite:///{copy}")
    with old.connect() as conn:
        assert conn.execute(text("SELECT version_num FROM alembic_version")).scalar() == "0036_app_settings"
        assert conn.execute(text("SELECT value FROM app_settings WHERE key = 'marker'")).scalar() == '"kept"'
    old.dispose()
    assert db_backup.list_backups(backups) == []  # not one of the rotating backups


def test_0051_forgets_the_vectors_made_without_a_task_prefix(tmp_path):
    from alembic.config import Config

    from alembic import command
    from app.services.db_migrate import BACKEND_DIR

    # Given passages embedded by a nomic model and by another one
    engine = _engine(tmp_path, "prefixes.db")
    with engine.connect() as conn:
        cfg = Config(str(BACKEND_DIR / "alembic.ini"))
        cfg.set_main_option("script_location", str(BACKEND_DIR / "alembic"))
        cfg.attributes["connection"] = conn
        command.upgrade(cfg, "0050_writing_goals")
        _insert(conn, "users", id="u", username="u", password_hash="x", display_name="U", is_admin=True, settings={})
        _insert(conn, "stories", id="s", user_id="u", title="T")
        _insert(conn, "codex_nodes", id="n", story_id="s", kind="scene", label="The Gap")
        for i, model in enumerate(["nomic-embed-text", "nomic-ai/Nomic-Embed-Text-v1.5", "mxbai-embed-large"]):
            _insert(
                conn,
                "codex_chunks",
                id=f"c{i}",
                story_id="s",
                node_id="n",
                chunk_index=i,
                text="The lamp",
                embedding=b"1234",
                embed_model=model,
                dim=1,
            )
        conn.commit()

        # When the database is upgraded
        command.upgrade(cfg, "head")
        rows = conn.execute(text("SELECT id, text, embedding, dim FROM codex_chunks ORDER BY id")).all()

    # Then only the nomic vectors are gone, and every passage is still there
    assert [tuple(r) for r in rows] == [
        ("c0", "The lamp", None, 0),
        ("c1", "The lamp", None, 0),
        ("c2", "The lamp", b"1234", 1),
    ]


def test_0052_spells_the_stage_plays_description_the_american_way_only_as_shipped(tmp_path):
    from alembic.config import Config

    from alembic import command
    from app.services.db_migrate import BACKEND_DIR
    from app.services.seed import STRUCTURE_TEMPLATES

    # Given the description as it shipped, and one somebody changed
    shipped = (
        "Acts of scenes for the theatre, each scene opening on its marker (SCENE 1); a one-act play keeps one act."
    )
    engine = _engine(tmp_path, "theater.db")
    with engine.connect() as conn:
        cfg = Config(str(BACKEND_DIR / "alembic.ini"))
        cfg.set_main_option("script_location", str(BACKEND_DIR / "alembic"))
        cfg.attributes["connection"] = conn
        command.upgrade(cfg, "0051_embed_task_prefixes")
        for id_, description in (("stage-play", shipped), ("mine", "For the theatre.")):
            _insert(conn, "story_structure_templates", id=id_, name="Stage Play", description=description, levels=[])
        conn.commit()

        # When the database is upgraded
        command.upgrade(cfg, "head")
        rows = dict(conn.execute(text("SELECT id, description FROM story_structure_templates")).all())

    # Then the shipped one reads as a new database's does, and the changed one is left alone
    now = next(t["description"] for t in STRUCTURE_TEMPLATES if t["id"] == "stage-play")
    assert rows == {"stage-play": now, "mine": "For the theatre."}
