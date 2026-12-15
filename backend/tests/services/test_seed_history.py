"""The sample novel shows History of this scene: "The Light" was written over three sittings."""

from sqlalchemy.orm import Session

from app.models.story import Story
from app.models.structure import StructureNode
from app.services import sample_titles, scene_history, seed


def test_the_light_has_earlier_versions_to_compare(db_session: Session, monkeypatch):
    monkeypatch.setattr(seed, "engine", db_session.get_bind())
    seed.seed_structure_templates()
    seed.seed_beat_sheets()
    seed.seed_admin()
    seed.seed_demo_story()

    story = db_session.query(Story).filter(Story.title == sample_titles.NOVEL).one()
    scene = db_session.query(StructureNode).filter_by(story_id=story.id, title="The Light").one()
    versions = scene_history.versions(db_session, scene)

    assert len(versions) >= 3
    assert versions[0].current
    earliest = scene_history.content_of(db_session, scene, versions[-2].id)
    assert earliest and earliest != scene.content
