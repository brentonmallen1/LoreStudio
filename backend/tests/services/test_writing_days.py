"""Writing days (services/writing_days.py): the writer's day, a day's words, the history and the
pace a target and a deadline ask for."""

from datetime import UTC, date, datetime

from app.models import Story, WritingDay
from app.services.writing_days import HISTORY_DAYS, history, pace, parse_day, record_words, today_everywhere
from tests.fixtures.story_factory import build_full_story

NOON = datetime(2026, 12, 18, 12, tzinfo=UTC)


def test_the_writers_own_date_is_believed_within_a_day_of_the_server():
    # Given a browser just past midnight ahead of UTC, and one just before it behind
    # When the day is read
    # Then each writer's own date stands
    assert parse_day("2026-12-19", NOON) == date(2026, 12, 19)
    assert parse_day("2026-12-17", NOON) == date(2026, 12, 17)


def test_a_missing_garbled_or_far_off_date_falls_back_to_utc():
    # Given no date, a garbled one and one a week away
    # When the day is read
    # Then the server's UTC date stands in for each
    for raw in (None, "", "not a day", "2026-12-25"):
        assert parse_day(raw, NOON) == date(2026, 12, 18)


def test_saves_on_one_day_add_up_and_cutting_takes_away(db_session, test_user):
    # Given a story
    story = build_full_story(db_session, test_user)
    day = date(2026, 12, 18)
    # When three saves add, add and cut on the same day, and a save changes nothing
    for delta in (300, 150, -50, 0):
        record_words(db_session, story_id=story.id, user_id=test_user.id, day=day, delta=delta)
    db_session.commit()
    # Then the day holds the net words in one row
    rows = db_session.query(WritingDay).filter_by(story_id=story.id, day="2026-12-18").all()
    assert [r.words for r in rows] == [400]


def test_history_is_every_day_of_the_last_thirty_oldest_first(db_session, test_user):
    # Given words today, eleven days ago and forty days ago
    story = build_full_story(db_session, test_user)
    for day, words in (("2026-12-18", 500), ("2026-12-07", 250), ("2026-11-08", 900)):
        record_words(db_session, story_id=story.id, user_id=test_user.id, day=date.fromisoformat(day), delta=words)
    db_session.commit()
    # When the history to today is read
    days = history(db_session, story.id, test_user.id, date(2026, 12, 18))
    # Then it runs thirty days ending today, with a 0 for a day with none and nothing older
    assert len(days) == HISTORY_DAYS
    assert days[0]["day"] == "2026-11-19"
    assert days[-1] == {"day": "2026-12-18", "words": 500}
    assert {d["day"]: d["words"] for d in days}["2026-12-07"] == 250
    assert sum(d["words"] for d in days) == 750


def test_today_everywhere_sums_the_writers_stories(db_session, test_user):
    # Given words today in two stories, and yesterday in one
    one = build_full_story(db_session, test_user)
    two = Story(user_id=test_user.id, title="Two")
    db_session.add(two)
    db_session.flush()
    today = date(2026, 12, 18)
    record_words(db_session, story_id=one.id, user_id=test_user.id, day=today, delta=200)
    record_words(db_session, story_id=two.id, user_id=test_user.id, day=today, delta=120)
    record_words(db_session, story_id=two.id, user_id=test_user.id, day=date(2026, 12, 17), delta=999)
    db_session.commit()
    # When today's words everywhere are read
    # Then both stories count, yesterday does not
    assert today_everywhere(db_session, test_user.id, today) == 320


def test_pace_spreads_the_words_left_over_the_days_left_today_included():
    # Given 40,000 words of an 80,000 target with the deadline 9 days after today
    out = pace(80_000, "2026-12-27", 40_000, date(2026, 12, 18))
    # Then ten days are left counting today, at 4,000 a day
    assert (out["words_left"], out["days_left"], out["per_day"]) == (40_000, 10, 4_000)
    # And an uneven split rounds up, so the deadline is made
    assert pace(100, "2026-12-20", 0, date(2026, 12, 18))["per_day"] == 34


def test_no_pace_without_both_once_met_or_once_the_deadline_has_passed():
    today = date(2026, 12, 18)
    assert pace(None, "2026-12-27", 10, today)["per_day"] is None
    assert pace(80_000, None, 10, today)["per_day"] is None
    assert pace(1_000, "2026-12-27", 1_200, today)["words_left"] == 0
    assert pace(1_000, "2026-12-27", 1_200, today)["per_day"] is None
    passed = pace(1_000, "2026-12-10", 10, today)
    assert (passed["days_left"], passed["per_day"]) == (-7, None)
