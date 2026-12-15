from sqlalchemy import create_engine, text

from app.services.db_backup import backup_status, create_backup, list_backups


def test_backup_writes_file_and_prunes(tmp_path):
    engine = create_engine(f"sqlite:///{tmp_path / 'live.db'}")
    with engine.begin() as conn:
        conn.execute(text("CREATE TABLE t (x INTEGER)"))
        conn.execute(text("INSERT INTO t VALUES (1)"))
    out = tmp_path / "backups"
    paths = [create_backup(engine, out, keep=2) for _ in range(3)]
    assert all(p is not None for p in paths)
    remaining = list_backups(out)
    assert len(remaining) == 2
    status = backup_status(out)
    assert status["count"] == 2 and status["latest"]["filename"] == remaining[0]["filename"]
    copy = create_engine(f"sqlite:///{out / remaining[0]['filename']}")
    with copy.connect() as conn:
        assert conn.execute(text("SELECT x FROM t")).scalar() == 1


def test_backup_skips_in_memory():
    assert create_backup(create_engine("sqlite:///:memory:")) is None


def _live(tmp_path):
    engine = create_engine(f"sqlite:///{tmp_path / 'live.db'}")
    with engine.begin() as conn:
        conn.execute(text("CREATE TABLE t (x INTEGER)"))
    return engine


def test_each_backup_is_also_copied_to_a_second_place(tmp_path, monkeypatch):
    from app.config import settings

    second = tmp_path / "elsewhere"
    monkeypatch.setattr(settings, "backups_copy_path", str(second))
    engine = _live(tmp_path)

    for _ in range(3):
        create_backup(engine, tmp_path / "backups", keep=2)

    assert [b["filename"] for b in list_backups(second)] == [b["filename"] for b in list_backups(tmp_path / "backups")]
    assert len(list_backups(second)) == 2
    status = backup_status(tmp_path / "backups")
    assert status["copy_path"] == str(second) and status["copy_count"] == 2


def test_a_second_place_that_cannot_be_written_does_not_stop_the_backup(tmp_path, monkeypatch):
    from app.config import settings

    blocked = tmp_path / "a-file-not-a-folder"
    blocked.write_text("in the way")
    monkeypatch.setattr(settings, "backups_copy_path", str(blocked))

    path = create_backup(_live(tmp_path), tmp_path / "backups", keep=2)

    assert path is not None and path.exists()


def test_no_second_place_unless_one_is_set(tmp_path):
    status = backup_status(tmp_path / "backups")
    assert status["copy_path"] is None and status["copy_count"] == 0
