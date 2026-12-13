from __future__ import annotations

from threading import Event, Thread

import pytest
from fastapi.testclient import TestClient

from app.api.agent import (
    MUTATION_REQUEST_TIMEOUT_SECONDS,
    REQUEST_TIMEOUT_SECONDS,
    _request_timeout_seconds,
    _reset_agent_bridge_for_tests,
    browser_bridge_status,
    disconnect_browser_editors,
)
from app.main import app

client = TestClient(app)


def setup_function() -> None:
    _reset_agent_bridge_for_tests()


def test_mutating_bridge_requests_allow_revision_saves_to_finish() -> None:
    assert _request_timeout_seconds("snapshot") == REQUEST_TIMEOUT_SECONDS
    assert _request_timeout_seconds("validation.run") == REQUEST_TIMEOUT_SECONDS
    assert _request_timeout_seconds("actions.apply") == MUTATION_REQUEST_TIMEOUT_SECONDS
    assert _request_timeout_seconds("document.create") == MUTATION_REQUEST_TIMEOUT_SECONDS
    assert _request_timeout_seconds("document.open") == MUTATION_REQUEST_TIMEOUT_SECONDS
    assert _request_timeout_seconds("document.close") == MUTATION_REQUEST_TIMEOUT_SECONDS


def test_snapshot_without_editor_returns_setup_error() -> None:
    response = client.get("/api/agent/current/snapshot")

    assert response.status_code == 503
    assert response.json()["code"] == "APP_NOT_CONNECTED"


def test_packaged_bridge_requires_the_per_launch_bearer_token(monkeypatch) -> None:
    token = "test-packaged-agent-token-that-is-at-least-32-characters"
    monkeypatch.setenv("MAUTH_AGENT_TOKEN", token)

    missing = client.get("/api/agent/current/snapshot")
    wrong = client.get("/api/agent/current/snapshot", headers={"Authorization": "Bearer wrong-token"})
    authenticated = client.get("/api/agent/current/snapshot", headers={"Authorization": f"Bearer {token}"})
    private_api = client.get("/api/storage/projects")
    discovery = client.get("/.well-known/mauth-agent.json")
    system_status = client.get("/api/system/status")

    assert missing.status_code == 401
    assert missing.json()["code"] == "AGENT_AUTH_REQUIRED"
    assert missing.headers["www-authenticate"] == "Bearer"
    assert wrong.status_code == 401
    assert authenticated.status_code == 503
    assert authenticated.json()["code"] == "APP_NOT_CONNECTED"
    assert private_api.status_code == 401
    assert private_api.json()["code"] == "API_AUTH_REQUIRED"
    assert discovery.status_code == 200
    assert system_status.status_code == 200
    assert client.get("/api/agent/current/connection").status_code == 401
    assert client.get("/api/agent/current/connection", headers={"Authorization": "Bearer wrong"}).status_code == 401
    assert client.get("/api/agent/current/connection", headers={"Authorization": f"Bearer {token}"}).status_code == 503


@pytest.mark.parametrize("confirmed", [True, False])
def test_connection_requires_a_live_editor_not_a_document(confirmed: bool) -> None:
    session_id = client.post("/api/agent/current/browser/register", json={"sessionId": "editor"}).json()["sessionId"]
    assert _request_timeout_seconds("connection.check") == 3
    result = {}
    thread = Thread(target=lambda: result.update(response=client.get("/api/agent/current/connection")))
    thread.start()
    request = client.get(
        "/api/agent/current/browser/requests", params={"sessionId": session_id, "timeoutSeconds": 2}
    ).json()["request"]
    assert request["kind"] == "connection.check"
    assert request["payload"] == {}
    client.post(
        "/api/agent/current/browser/respond",
        json={
            "sessionId": session_id,
            "requestId": request["requestId"],
            "status": 200,
            "body": {"success": True, "editor": "mauth-studio" if confirmed else "other", "extra": "private content"},
        },
    )
    thread.join(timeout=4)
    response = result["response"]
    assert "private content" not in response.text
    if confirmed:
        assert response.status_code == 200
        assert response.json() == {"success": True, "editor": "mauth-studio"}
    else:
        assert response.status_code == 502
        assert response.json()["code"] == "INVALID_EDITOR_REPLY"


def test_connection_rejects_ambiguous_or_unresponsive_editors(monkeypatch) -> None:
    client.post("/api/agent/current/browser/register", json={"sessionId": "sleeping"})
    monkeypatch.setattr("app.api.agent._request_timeout_seconds", lambda _: 0.01)
    assert client.get("/api/agent/current/connection").status_code == 504
    client.post("/api/agent/current/browser/register", json={"sessionId": "second"})
    assert client.get("/api/agent/current/connection").status_code == 409


def test_missing_token_fails_closed_unless_debug_override_is_explicit(monkeypatch) -> None:
    monkeypatch.delenv("MAUTH_AGENT_TOKEN", raising=False)
    monkeypatch.delenv("MAUTH_UNSAFE_ALLOW_UNAUTHENTICATED", raising=False)
    blocked = client.get("/api/storage/projects")
    assert blocked.status_code == 503
    assert blocked.json()["code"] == "API_AUTH_NOT_CONFIGURED"
    assert browser_bridge_status()["authenticationRequired"] is True
    assert client.get("/api/health").status_code == 200
    monkeypatch.setenv("MAUTH_UNSAFE_ALLOW_UNAUTHENTICATED", "1")
    assert browser_bridge_status()["authenticationRequired"] is False
    assert client.get("/api/agent/current/snapshot").json()["code"] == "APP_NOT_CONNECTED"


def test_broker_dispatches_request_and_returns_browser_response() -> None:
    session_id = client.post("/api/agent/current/browser/register", json={"sessionId": "test-editor"}).json()[
        "sessionId"
    ]
    result: dict[str, object] = {}

    def request_snapshot() -> None:
        result["response"] = client.get("/api/agent/current/snapshot")

    thread = Thread(target=request_snapshot)
    thread.start()

    browser_request = client.get(
        "/api/agent/current/browser/requests",
        params={"sessionId": session_id, "timeoutSeconds": 2},
    ).json()["request"]
    assert browser_request["kind"] == "snapshot"

    client.post(
        "/api/agent/current/browser/respond",
        json={
            "sessionId": session_id,
            "requestId": browser_request["requestId"],
            "status": 200,
            "body": {"success": True, "snapshotId": "snap_test"},
        },
    )
    thread.join(timeout=3)

    response = result["response"]
    assert response.status_code == 200
    assert response.json()["snapshotId"] == "snap_test"


def test_snapshot_forwards_an_optional_document_id() -> None:
    session_id = client.post("/api/agent/current/browser/register", json={"sessionId": "test-editor"}).json()[
        "sessionId"
    ]
    result: dict[str, object] = {}

    def request_snapshot() -> None:
        result["response"] = client.get("/api/agent/current/snapshot", params={"documentId": "file:project:exam.mauth"})

    thread = Thread(target=request_snapshot)
    thread.start()

    browser_request = client.get(
        "/api/agent/current/browser/requests",
        params={"sessionId": session_id, "timeoutSeconds": 2},
    ).json()["request"]
    assert browser_request["kind"] == "snapshot"
    assert browser_request["payload"] == {"documentId": "file:project:exam.mauth"}

    client.post(
        "/api/agent/current/browser/respond",
        json={
            "sessionId": session_id,
            "requestId": browser_request["requestId"],
            "status": 200,
            "body": {"success": True, "activeDocumentId": "file:project:exam.mauth"},
        },
    )
    thread.join(timeout=3)

    response = result["response"]
    assert response.status_code == 200
    assert response.json()["activeDocumentId"] == "file:project:exam.mauth"


def test_document_list_forwards_folder_and_recursion_options() -> None:
    session_id = client.post("/api/agent/current/browser/register", json={"sessionId": "test-editor"}).json()[
        "sessionId"
    ]
    result: dict[str, object] = {}

    def request_documents() -> None:
        result["response"] = client.get(
            "/api/agent/current/documents",
            params={"folderPath": "Past exams", "recursive": "false"},
        )

    thread = Thread(target=request_documents)
    thread.start()
    browser_request = client.get(
        "/api/agent/current/browser/requests",
        params={"sessionId": session_id, "timeoutSeconds": 2},
    ).json()["request"]
    assert browser_request["kind"] == "documents.list"
    assert browser_request["payload"] == {"folderPath": "Past exams", "recursive": False}

    client.post(
        "/api/agent/current/browser/respond",
        json={
            "sessionId": session_id,
            "requestId": browser_request["requestId"],
            "status": 200,
            "body": {"success": True, "documents": []},
        },
    )
    thread.join(timeout=3)
    assert result["response"].status_code == 200


def test_document_create_is_idempotent_and_forwards_the_key() -> None:
    session_id = client.post("/api/agent/current/browser/register", json={"sessionId": "test-editor"}).json()[
        "sessionId"
    ]
    payload = {"title": "Functions test", "template": "standard", "onConflict": "error"}
    result: dict[str, object] = {}

    def request_create() -> None:
        result["response"] = client.post(
            "/api/agent/current/documents/create",
            json=payload,
            headers={"Idempotency-Key": "create-once"},
        )

    thread = Thread(target=request_create)
    thread.start()
    browser_request = client.get(
        "/api/agent/current/browser/requests",
        params={"sessionId": session_id, "timeoutSeconds": 2},
    ).json()["request"]
    assert browser_request["kind"] == "document.create"
    assert browser_request["payload"] == {**payload, "idempotencyKey": "create-once"}
    response_body = {"success": True, "path": "Functions test.mauth", "revision": 1}
    client.post(
        "/api/agent/current/browser/respond",
        json={
            "sessionId": session_id,
            "requestId": browser_request["requestId"],
            "status": 200,
            "body": response_body,
        },
    )
    thread.join(timeout=3)

    replay = client.post(
        "/api/agent/current/documents/create",
        json=payload,
        headers={"Idempotency-Key": "create-once"},
    )
    assert replay.status_code == 200
    assert replay.json() == response_body

    mismatch = client.post(
        "/api/agent/current/documents/create",
        json={**payload, "title": "Different test"},
        headers={"Idempotency-Key": "create-once"},
    )
    assert mismatch.status_code == 409
    assert mismatch.json()["code"] == "IDEMPOTENCY_KEY_REUSED"


def test_document_open_and_close_forward_explicit_lifecycle_policies() -> None:
    session_id = client.post("/api/agent/current/browser/register", json={"sessionId": "test-editor"}).json()[
        "sessionId"
    ]

    def dispatch(
        path: str, payload: dict[str, object], expected_kind: str, headers: dict[str, str] | None = None
    ) -> None:
        result: dict[str, object] = {}

        def request() -> None:
            result["response"] = client.post(path, json=payload, headers=headers or {})

        thread = Thread(target=request)
        thread.start()
        browser_request = client.get(
            "/api/agent/current/browser/requests",
            params={"sessionId": session_id, "timeoutSeconds": 2},
        ).json()["request"]
        assert browser_request["kind"] == expected_kind
        client.post(
            "/api/agent/current/browser/respond",
            json={
                "sessionId": session_id,
                "requestId": browser_request["requestId"],
                "status": 200,
                "body": {"success": True},
            },
        )
        thread.join(timeout=3)
        assert result["response"].status_code == 200

    dispatch(
        "/api/agent/current/documents/open",
        {"path": "Tests/Functions.mauth"},
        "document.open",
    )
    dispatch(
        "/api/agent/current/documents/close",
        {"documentId": "file:project:tests/Functions.mauth", "policy": "require-clean"},
        "document.close",
        {"Idempotency-Key": "close-once"},
    )


def test_document_lifecycle_payloads_are_validated_before_dispatch() -> None:
    assert client.post("/api/agent/current/documents/create", json={}).status_code == 400
    assert client.post("/api/agent/current/documents/open", json={}).status_code == 400
    assert (
        client.post(
            "/api/agent/current/documents/close",
            json={"policy": "mystery"},
            headers={"Idempotency-Key": "close-invalid"},
        ).status_code
        == 400
    )


def test_unregister_removes_browser_session() -> None:
    client.post("/api/agent/current/browser/register", json={"sessionId": "test-editor"})

    response = client.post("/api/agent/current/browser/unregister", json={"sessionId": "test-editor"})

    assert response.status_code == 200
    assert response.json() == {"success": True, "removed": True}
    snapshot_response = client.get("/api/agent/current/snapshot")
    assert snapshot_response.status_code == 503
    assert snapshot_response.json()["code"] == "APP_NOT_CONNECTED"


def test_expired_queued_close_is_never_delivered(monkeypatch) -> None:
    client.post("/api/agent/current/browser/register", json={"sessionId": "delayed"})
    monkeypatch.setattr("app.api.agent._request_timeout_seconds", lambda _: 0.01)
    response = client.post(
        "/api/agent/current/documents/close",
        json={"documentId": "test", "policy": "discard"},
        headers={"Idempotency-Key": "expires-before-delivery"},
    )
    assert response.status_code == 504
    poll = client.get("/api/agent/current/browser/requests", params={"sessionId": "delayed", "timeoutSeconds": 0})
    assert poll.json() == {"request": None}


def test_desktop_exit_wakes_waiting_browser_poll(monkeypatch) -> None:
    from app.api.agent import _sessions

    client.post("/api/agent/current/browser/register", json={"sessionId": "closing"})
    queue = _sessions["closing"].requests
    waiting = Event()
    get = queue.get

    def observe_poll(**kwargs):
        waiting.set()
        return get(**kwargs)

    monkeypatch.setattr(queue, "get", observe_poll)
    replies = []
    poll = Thread(
        target=lambda: replies.append(
            client.get("/api/agent/current/browser/requests?sessionId=closing&timeoutSeconds=5").json()
        )
    )
    poll.start()
    assert waiting.wait(2)
    disconnect_browser_editors()
    poll.join(timeout=2)
    assert replies == [{"request": None}]


def test_unregister_accepts_query_session_for_page_beacon() -> None:
    client.post("/api/agent/current/browser/register", json={"sessionId": "test-editor"})

    response = client.post("/api/agent/current/browser/unregister?sessionId=test-editor")

    assert response.status_code == 200
    assert response.json() == {"success": True, "removed": True}


def test_unregister_releases_pending_browser_request() -> None:
    session_id = client.post("/api/agent/current/browser/register", json={"sessionId": "test-editor"}).json()[
        "sessionId"
    ]
    result: dict[str, object] = {}

    def request_snapshot() -> None:
        result["response"] = client.get("/api/agent/current/snapshot")

    thread = Thread(target=request_snapshot)
    thread.start()
    browser_request = client.get(
        "/api/agent/current/browser/requests",
        params={"sessionId": session_id, "timeoutSeconds": 2},
    ).json()["request"]
    assert browser_request["kind"] == "snapshot"

    client.post("/api/agent/current/browser/unregister", json={"sessionId": session_id})
    thread.join(timeout=3)

    response = result["response"]
    assert response.status_code == 503
    assert response.json()["code"] == "APP_NOT_CONNECTED"


def test_presence_and_events_are_recorded() -> None:
    response = client.post(
        "/api/agent/current/presence",
        json={"agentId": "codex-local", "name": "Codex", "status": "active", "details": "Running bridge smoke test"},
    )
    assert response.status_code == 200

    events_response = client.get("/api/agent/current/events?after=0")
    assert events_response.status_code == 200
    payload = events_response.json()
    assert payload["presence"][0]["id"] == "codex-local"
    assert payload["events"][0]["type"] == "presence.updated"


def test_comments_and_suggestions_are_recorded_as_review_state() -> None:
    client.post("/api/agent/current/browser/register", json={"sessionId": "test-editor"})

    comment_response = client.post(
        "/api/agent/current/comments",
        json={
            "actor": "codex-local",
            "body": "Check this wording before publishing.",
            "severity": "warning",
            "snapshotId": "snap_a",
            "target": {"kind": "question", "questionId": "q1"},
        },
    )
    assert comment_response.status_code == 200
    comment = comment_response.json()["comment"]
    assert comment["status"] == "open"
    assert comment["target"]["questionId"] == "q1"

    comments_response = client.get("/api/agent/current/comments?status=open")
    assert comments_response.status_code == 200
    assert comments_response.json()["comments"][0]["id"] == comment["id"]

    resolve_response = client.post(
        f"/api/agent/current/comments/{comment['id']}/resolve",
        json={"actor": "teacher"},
    )
    assert resolve_response.status_code == 200
    assert resolve_response.json()["comment"]["status"] == "resolved"

    suggestion_response = client.post(
        "/api/agent/current/suggestions",
        json={
            "actor": "codex-local",
            "title": "Tighten prompt",
            "body": "Replace the prompt with a more direct instruction.",
            "actions": [{"type": "question.update", "questionId": "q1", "patch": {"text": "Simplify."}}],
            "target": {"kind": "question", "questionId": "q1"},
        },
    )
    assert suggestion_response.status_code == 200
    suggestion = suggestion_response.json()["suggestion"]
    assert suggestion["status"] == "proposed"
    assert suggestion["actions"][0]["type"] == "question.update"

    reject_response = client.post(
        f"/api/agent/current/suggestions/{suggestion['id']}/reject",
        json={"actor": "teacher", "details": "Not needed"},
    )
    assert reject_response.status_code == 200
    assert reject_response.json()["suggestion"]["status"] == "rejected"

    events = client.get("/api/agent/current/events?after=0").json()["events"]
    assert [event["type"] for event in events] == [
        "editor.connected",
        "comment.created",
        "comment.resolved",
        "suggestion.created",
        "suggestion.rejected",
    ]


def test_apply_requires_idempotency_key() -> None:
    response = client.post(
        "/api/agent/current/actions/apply",
        json={"baseSnapshotId": "snap_a", "actions": []},
    )

    assert response.status_code == 400
    assert response.json()["code"] == "INVALID_REQUEST"


def test_apply_idempotency_replays_same_response_and_rejects_mismatch() -> None:
    session_id = client.post("/api/agent/current/browser/register", json={"sessionId": "test-editor"}).json()[
        "sessionId"
    ]
    payload = {"baseSnapshotId": "snap_a", "actions": [{"type": "document.validation.run"}]}
    result: dict[str, object] = {}

    def request_apply() -> None:
        result["response"] = client.post(
            "/api/agent/current/actions/apply",
            json=payload,
            headers={"Idempotency-Key": "apply-once"},
        )

    thread = Thread(target=request_apply)
    thread.start()
    browser_request = client.get(
        "/api/agent/current/browser/requests",
        params={"sessionId": session_id, "timeoutSeconds": 2},
    ).json()["request"]
    client.post(
        "/api/agent/current/browser/respond",
        json={
            "sessionId": session_id,
            "requestId": browser_request["requestId"],
            "status": 200,
            "body": {"success": True, "result": {"changedIds": []}},
        },
    )
    thread.join(timeout=3)

    first_response = result["response"]
    assert first_response.status_code == 200
    assert first_response.json()["result"]["changedIds"] == []

    replay_response = client.post(
        "/api/agent/current/actions/apply",
        json=payload,
        headers={"Idempotency-Key": "apply-once"},
    )
    assert replay_response.status_code == 200
    assert replay_response.json() == first_response.json()

    mismatch_response = client.post(
        "/api/agent/current/actions/apply",
        json={"baseSnapshotId": "snap_b", "actions": []},
        headers={"Idempotency-Key": "apply-once"},
    )
    assert mismatch_response.status_code == 409
    assert mismatch_response.json()["code"] == "IDEMPOTENCY_KEY_REUSED"


def test_pdf_export_validates_before_dispatch_and_requires_idempotency() -> None:
    assert _request_timeout_seconds("pdf.export") == MUTATION_REQUEST_TIMEOUT_SECONDS
    for invalid_copy in ("wrong", [], {}, 42, None):
        assert client.post("/api/agent/current/pdf/export", json={"copy": invalid_copy}).status_code == 400
    assert client.post("/api/agent/current/pdf/export", json={"documentId": 12}).status_code == 400
    missing = client.post("/api/agent/current/pdf/export", json={"copy": "student"})
    assert missing.status_code == 400
    assert missing.json()["code"] == "INVALID_REQUEST"
    offline = client.post(
        "/api/agent/current/pdf/export", json={"copy": "student"}, headers={"Idempotency-Key": "pdf-1"}
    )
    assert offline.status_code == 503
    assert client.post("/api/agent/current/pdf/read", json={}).status_code == 400


def test_pdf_export_forwards_copy_and_snapshot_and_replays_same_artifact() -> None:
    session_id = client.post("/api/agent/current/browser/register", json={"sessionId": "pdf-editor"}).json()[
        "sessionId"
    ]
    result = {}
    payload = {"copy": "solutions", "documentId": "draft:pdf", "baseSnapshotId": "snap_pdf"}
    headers = {"Idempotency-Key": "pdf-retry"}
    thread = Thread(
        target=lambda: result.update(
            response=client.post("/api/agent/current/pdf/export", json=payload, headers=headers)
        )
    )
    thread.start()
    queued = client.get(
        "/api/agent/current/browser/requests", params={"sessionId": session_id, "timeoutSeconds": 2}
    ).json()["request"]
    assert queued["kind"] == "pdf.export"
    assert queued["payload"] == {**payload, "idempotencyKey": "pdf-retry"}
    body = {"success": True, "artifact": {"id": "pdf-proof", "pages": 9}, "source": {"copy": "solutions"}}
    client.post(
        "/api/agent/current/browser/respond",
        json={"sessionId": session_id, "requestId": queued["requestId"], "status": 200, "body": body},
    )
    thread.join(timeout=3)
    assert result["response"].status_code == 200
    repeated = client.post("/api/agent/current/pdf/export", json=payload, headers=headers)
    assert repeated.json() == result["response"].json()
    changed = client.post("/api/agent/current/pdf/export", json={**payload, "copy": "student"}, headers=headers)
    assert changed.status_code == 409
