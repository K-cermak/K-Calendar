from collections.abc import Callable
from typing import Any

import pytest
from fastapi.testclient import TestClient

from app import i18n
from app.models import User
from tests.conftest import ADMIN, PASSWORD, Clock, invite_url, token_of


def test_profile_update(admin: TestClient) -> None:
    response = admin.patch(
        "/api/v1/me",
        json={
            "display_name": " Ada ",
            "timezone": "America/New_York",
            "locale": "cs",
            "week_start": "sunday",
            "time_format": "12",
            "default_view": "month",
            "theme": "dark",
            "event_tags": "names",
        },
    )
    assert response.status_code == 200
    me = admin.get("/api/v1/me").json()
    assert {k: me[k] for k in ("display_name", "timezone", "locale", "week_start", "time_format")} == {
        "display_name": "Ada",
        "timezone": "America/New_York",
        "locale": "cs",
        "week_start": "sunday",
        "time_format": "12",
    }
    assert (me["default_view"], me["theme"], me["event_tags"]) == ("month", "dark", "names")


def test_profile_rejects_unknown_values(admin: TestClient) -> None:
    assert admin.patch("/api/v1/me", json={"theme": "sepia"}).status_code == 422
    assert admin.patch("/api/v1/me", json={"locale": "<script>"}).status_code == 422
    assert admin.patch("/api/v1/me", json={"week_start": "friday"}).status_code == 422
    assert admin.patch("/api/v1/me", json={"default_view": "year"}).status_code == 422
    assert admin.patch("/api/v1/me", json={"event_tags": "labels"}).status_code == 422
    zone = admin.patch("/api/v1/me", json={"timezone": "Europe/Atlantis"})
    assert zone.status_code == 422
    assert zone.json()["code"] == "invalid_timezone"


def test_language_follows_the_device_until_one_is_chosen(client: TestClient) -> None:
    created = client.post("/api/v1/auth/setup", json={**ADMIN, "device_locale": "pt-BR"}).json()
    assert (created["locale"], created["device_locale"]) == ("system", "pt-BR")
    assert client.patch("/api/v1/me", json={"device_locale": "cs"}).json()["device_locale"] == "cs"
    assert client.patch("/api/v1/me", json={"locale": "de"}).json()["locale"] == "de"
    assert client.patch("/api/v1/me", json={"locale": "system"}).json()["locale"] == "system"
    assert client.patch("/api/v1/me", json={"device_locale": "system"}).status_code == 422
    assert client.patch("/api/v1/me", json={"device_locale": "a" * 17}).status_code == 422


def test_server_texts_use_the_chosen_language_then_the_device_one() -> None:
    user = User(locale="system", device_locale=None)
    assert i18n.message_locale(user) == "en"
    user.device_locale = "cs"
    assert i18n.message_locale(user) == "cs"
    user.locale = "de"
    assert i18n.message_locale(user) == "de"


def test_first_calendar_is_named_in_the_device_language(
    admin: TestClient, new_client: Callable[[], TestClient], monkeypatch: pytest.MonkeyPatch
) -> None:
    def messages(locale: str) -> dict[str, Any]:
        if locale == "xx":
            return {"calendar": {"default_name": "Osobní"}}
        return {"calendar": {"default_name": "Personal"}}

    monkeypatch.setattr(i18n, "_messages", messages)
    user = new_client()
    response = user.post(
        "/api/v1/auth/invite/accept",
        json={
            "token": token_of(invite_url(admin)),
            "email": "user@example.com",
            "display_name": "User",
            "password": PASSWORD,
            "device_locale": "xx",
        },
    )
    assert response.status_code == 201, response.text
    assert [c["name"] for c in user.get("/api/v1/calendars").json()] == ["Osobní"]


def test_change_password_revokes_other_sessions(
    admin: TestClient, new_client: Callable[[], TestClient]
) -> None:
    phone = new_client()
    phone.post("/api/v1/auth/login", json={"email": ADMIN["email"], "password": ADMIN["password"]})
    response = admin.post(
        "/api/v1/me/password", json={"current_password": ADMIN["password"], "new_password": "new-password-1"}
    )
    assert response.status_code == 204
    assert admin.get("/api/v1/me").status_code == 200
    assert phone.get("/api/v1/me").status_code == 401
    old = new_client().post(
        "/api/v1/auth/login", json={"email": ADMIN["email"], "password": ADMIN["password"]}
    )
    assert old.status_code == 401
    new = new_client().post(
        "/api/v1/auth/login", json={"email": ADMIN["email"], "password": "new-password-1"}
    )
    assert new.status_code == 200


def test_change_password_needs_the_current_one(admin: TestClient) -> None:
    response = admin.post(
        "/api/v1/me/password", json={"current_password": "wrong-password", "new_password": "new-password-1"}
    )
    assert response.json()["code"] == "wrong_password"
    short = admin.post(
        "/api/v1/me/password", json={"current_password": ADMIN["password"], "new_password": "x"}
    )
    assert short.json()["code"] == "password_too_short"


def test_list_and_revoke_sessions(admin: TestClient, new_client: Callable[[], TestClient]) -> None:
    phone = new_client()
    phone.post(
        "/api/v1/auth/login",
        json={"email": ADMIN["email"], "password": ADMIN["password"]},
        headers={"user-agent": "Phone"},
    )
    listed = admin.get("/api/v1/me/sessions").json()
    assert len(listed) == 2
    assert [s["current"] for s in listed].count(True) == 1
    other = next(s for s in listed if not s["current"])
    assert other["user_agent"] == "Phone"
    assert admin.delete(f"/api/v1/me/sessions/{other['id']}").status_code == 204
    assert phone.get("/api/v1/me").status_code == 401
    assert len(admin.get("/api/v1/me/sessions").json()) == 1


def test_revoke_all_other_sessions(admin: TestClient, new_client: Callable[[], TestClient]) -> None:
    for _ in range(2):
        new_client().post("/api/v1/auth/login", json={"email": ADMIN["email"], "password": ADMIN["password"]})
    assert admin.delete("/api/v1/me/sessions").status_code == 204
    assert [s["current"] for s in admin.get("/api/v1/me/sessions").json()] == [True]


def test_user_cannot_see_or_revoke_another_users_session(
    admin: TestClient, make_user: Callable[..., TestClient]
) -> None:
    user = make_user()
    admin_session = admin.get("/api/v1/me/sessions").json()[0]["id"]
    assert all(s["id"] != admin_session for s in user.get("/api/v1/me/sessions").json())
    response = user.delete(f"/api/v1/me/sessions/{admin_session}")
    assert response.status_code == 404
    assert admin.get("/api/v1/me").status_code == 200


def test_account_endpoints_need_a_session(client: TestClient) -> None:
    for method, path in [
        ("GET", "/api/v1/me"),
        ("PATCH", "/api/v1/me"),
        ("POST", "/api/v1/me/password"),
        ("GET", "/api/v1/me/sessions"),
        ("DELETE", "/api/v1/me/sessions"),
        ("POST", "/api/v1/auth/logout"),
    ]:
        response = client.request(method, path, json={})
        assert response.status_code == 401, path
        assert response.json()["code"] == "unauthorized"


def test_password_is_never_returned(admin: TestClient, make_user: Callable[..., TestClient]) -> None:
    make_user()
    for path in ("/api/v1/me", "/api/v1/admin/users"):
        assert PASSWORD not in admin.get(path).text
        assert "password_hash" not in admin.get(path).text


def test_clock_gives_the_wall_clock_time_in_the_profile_zone(admin: TestClient, clock: Clock) -> None:
    assert admin.get("/api/v1/me/clock").json() == {"timezone": "Europe/Prague", "now": "2026-11-20T13:00:00"}
    tokyo = admin.get("/api/v1/me/clock", params={"tz": "Asia/Tokyo"}).json()
    assert tokyo["now"] == "2026-11-20T21:00:00"
    assert admin.get("/api/v1/me/clock", params={"tz": "Nowhere"}).json()["code"] == "invalid_timezone"


def test_subscribing_a_private_endpoint_is_refused(admin: TestClient) -> None:
    response = admin.post(
        "/api/v1/me/push-subscriptions",
        json={"endpoint": "https://127.0.0.1/push", "keys": {"p256dh": "p", "auth": "a"}},
    )
    # The default test settings do not allow private addresses.
    assert response.json()["code"] == "invalid_endpoint"


def test_working_hours_start_off_with_nine_to_five_on_weekdays(admin: TestClient) -> None:
    me = admin.get("/api/v1/me").json()
    assert me["working_hours_enabled"] is False
    assert me["working_hours"]["monday"] == [{"start": "09:00", "end": "17:00"}]
    assert me["working_hours"]["sunday"] == []


def test_working_hours_keep_breaks_in_order(admin: TestClient) -> None:
    hours = {
        "monday": [{"start": "13:00", "end": "17:00"}, {"start": "08:00", "end": "12:00"}],
        "saturday": [{"start": "10:00", "end": "12:00"}],
    }
    response = admin.patch("/api/v1/me", json={"working_hours_enabled": True, "working_hours": hours})
    assert response.status_code == 200
    me = admin.get("/api/v1/me").json()
    assert me["working_hours_enabled"] is True
    assert me["working_hours"]["monday"] == [
        {"start": "08:00", "end": "12:00"},
        {"start": "13:00", "end": "17:00"},
    ]
    assert me["working_hours"]["saturday"] == [{"start": "10:00", "end": "12:00"}]
    assert me["working_hours"]["tuesday"] == []

    # Turning them off keeps the hours for the next time.
    admin.patch("/api/v1/me", json={"working_hours_enabled": False})
    assert admin.get("/api/v1/me").json()["working_hours"]["saturday"] == [{"start": "10:00", "end": "12:00"}]


def test_working_hours_refuse_overlaps_and_backward_intervals(admin: TestClient) -> None:
    def patch(intervals: list[dict[str, str]]) -> int:
        return admin.patch("/api/v1/me", json={"working_hours": {"monday": intervals}}).status_code

    assert patch([{"start": "09:00", "end": "12:00"}, {"start": "11:00", "end": "15:00"}]) == 422
    assert patch([{"start": "12:00", "end": "09:00"}]) == 422
    assert patch([{"start": "09:00", "end": "09:00"}]) == 422
    assert patch([{"start": "9:00", "end": "12:00"}]) == 422
    assert patch([{"start": "09:00", "end": "24:00"}]) == 422
    # Back to back is fine: the end is exclusive.
    assert patch([{"start": "09:00", "end": "12:00"}, {"start": "12:00", "end": "15:00"}]) == 200
