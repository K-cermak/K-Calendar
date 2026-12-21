from collections.abc import Callable

from alembic.config import Config
from fastapi.testclient import TestClient

from alembic import command
from app.config import Settings
from app.db import make_engine
from app.migrations import ALEMBIC_DIR
from tests.helpers import create_event


def test_tags_are_created_on_first_use_with_distinct_colours(admin: TestClient) -> None:
    event = create_event(admin, tags=["travel", "kids", "Travel ", "deadline"])
    # New tags join the end of the user's order, in the order they were typed.
    assert [t["name"] for t in event["tags"]] == ["travel", "kids", "deadline"]
    colours = [t["color"] for t in admin.get("/api/v1/tags").json()]
    assert len(set(colours)) == 3
    again = create_event(admin, tags=["TRAVEL"])
    assert again["tags"][0]["id"] == next(t["id"] for t in event["tags"] if t["name"] == "travel")


def test_names_compare_case_insensitively_beyond_ascii(admin: TestClient) -> None:
    first = admin.post("/api/v1/tags", json={"name": "Zubař"})
    assert first.status_code == 201
    duplicate = admin.post("/api/v1/tags", json={"name": "ZUBAŘ"})
    assert duplicate.status_code == 409
    assert duplicate.json()["code"] == "tag_exists"
    event = create_event(admin, tags=["zubař"])
    assert event["tags"][0]["id"] == first.json()["id"]


def test_least_used_colour_skips_taken_ones(admin: TestClient) -> None:
    admin.post("/api/v1/tags", json={"name": "a", "color": "red"})
    auto = admin.post("/api/v1/tags", json={"name": "b"}).json()
    assert auto["color"] == "orange"


def test_rename_recolour_and_conflicts(admin: TestClient) -> None:
    kids = admin.post("/api/v1/tags", json={"name": "kids"}).json()
    admin.post("/api/v1/tags", json={"name": "travel"})
    renamed = admin.patch(f"/api/v1/tags/{kids['id']}", json={"name": "Children", "color": "pink"})
    assert renamed.json() == {"id": kids["id"], "name": "Children", "color": "pink"}
    clash = admin.patch(f"/api/v1/tags/{kids['id']}", json={"name": "TRAVEL"})
    assert clash.json()["code"] == "tag_exists"
    same = admin.patch(f"/api/v1/tags/{kids['id']}", json={"name": "children"})
    assert same.json()["name"] == "children"


def test_reorder_applies_everywhere_and_new_tags_go_last(admin: TestClient) -> None:
    event = create_event(admin, tags=["a", "b", "c"])
    a, b, c = (t["id"] for t in event["tags"])
    ordered = admin.put("/api/v1/tags/order", json={"ids": [c, a, b]})
    assert [t["id"] for t in ordered.json()] == [c, a, b]
    assert [t["id"] for t in admin.get("/api/v1/tags").json()] == [c, a, b]
    assert [t["id"] for t in admin.get(f"/api/v1/events/{event['id']}").json()["tags"]] == [c, a, b]
    d = admin.post("/api/v1/tags", json={"name": "d"}).json()["id"]
    assert [t["id"] for t in admin.get("/api/v1/tags").json()] == [c, a, b, d]
    for wrong in ([c, a, b], [c, a, b, d, d], [c, a, b, d, 999]):
        response = admin.put("/api/v1/tags/order", json={"ids": wrong})
        assert response.status_code == 422, wrong
        assert response.json()["code"] == "invalid_order"


def test_deleting_a_tag_keeps_its_events(admin: TestClient) -> None:
    event = create_event(admin, tags=["kids"])
    tag_id = event["tags"][0]["id"]
    assert admin.delete(f"/api/v1/tags/{tag_id}").status_code == 204
    after = admin.get(f"/api/v1/events/{event['id']}").json()
    assert after["tags"] == []
    assert after["title"] == "Meeting"


def test_tags_stay_without_events(admin: TestClient) -> None:
    event = create_event(admin, tags=["kids"])
    admin.delete(f"/api/v1/events/{event['id']}")
    assert [t["name"] for t in admin.get("/api/v1/tags").json()] == ["kids"]


def test_tag_input_is_validated(admin: TestClient) -> None:
    assert admin.post("/api/v1/tags", json={"name": "   "}).json()["code"] == "name_required"
    assert admin.post("/api/v1/tags", json={"name": "x", "color": "beige"}).status_code == 422


def test_other_users_tags_are_not_found(admin: TestClient, make_user: Callable[..., TestClient]) -> None:
    other = make_user()
    theirs = other.post("/api/v1/tags", json={"name": "secret"}).json()["id"]
    assert admin.get("/api/v1/tags").json() == []
    assert admin.patch(f"/api/v1/tags/{theirs}", json={"name": "x"}).status_code == 404
    assert admin.delete(f"/api/v1/tags/{theirs}").status_code == 404
    assert admin.put("/api/v1/tags/order", json={"ids": [theirs]}).json()["code"] == "invalid_order"
    # The same name is a separate tag per user.
    mine = admin.post("/api/v1/tags", json={"name": "secret"})
    assert mine.status_code == 201
    assert mine.json()["id"] != theirs


def test_tag_endpoints_need_a_session(client: TestClient) -> None:
    for method, path in [
        ("GET", "/api/v1/tags"),
        ("POST", "/api/v1/tags"),
        ("PUT", "/api/v1/tags/order"),
        ("PATCH", "/api/v1/tags/1"),
        ("DELETE", "/api/v1/tags/1"),
    ]:
        assert client.request(method, path, json={}).status_code == 401, (method, path)


def test_migration_keeps_the_alphabetical_order_and_the_links(admin: TestClient, settings: Settings) -> None:
    event = create_event(admin, tags=["travel", "Kids", "deadline"])
    config = Config()
    config.set_main_option("script_location", str(ALEMBIC_DIR))
    engine = make_engine(settings.database_path)
    with engine.begin() as connection:
        config.attributes["connection"] = connection
        command.downgrade(config, "7d3f1a2b9c64")
        command.upgrade(config, "head")
    engine.dispose()
    assert [t["name"] for t in admin.get("/api/v1/tags").json()] == ["deadline", "Kids", "travel"]
    assert len(admin.get(f"/api/v1/events/{event['id']}").json()["tags"]) == 3
