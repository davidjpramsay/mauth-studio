from __future__ import annotations

import hashlib
import json
import os
from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone
from pathlib import Path
from queue import Empty, Queue
from threading import Event, Lock
from time import monotonic
from typing import Any
from uuid import uuid4

from fastapi import APIRouter, Body, Header, Query
from fastapi.responses import JSONResponse, PlainTextResponse

REQUEST_TIMEOUT_SECONDS = 20
MUTATION_REQUEST_TIMEOUT_SECONDS = 60
BROWSER_POLL_TIMEOUT_SECONDS = 25
SESSION_TTL_SECONDS = 75
EVENT_LOG_LIMIT = 500

agent_router = APIRouter()
agent_discovery_router = APIRouter()
JSON_BODY: Any = Body(default_factory=dict)
IDEMPOTENCY_KEY_HEADER: Any = Header(default=None, alias="Idempotency-Key")


@dataclass
class PendingAgentRequest:
    request_id: str
    kind: str
    payload: dict[str, Any]
    created_at: str
    response_ready: Event = field(default_factory=Event)
    response_status: int | None = None
    response_body: dict[str, Any] | None = None
    session_id: str | None = None
    deadline: float = 0


@dataclass
class BrowserEditorSession:
    session_id: str
    label: str
    connected_at: datetime
    last_seen: datetime
    requests: Queue[PendingAgentRequest | None] = field(default_factory=Queue)


@dataclass
class IdempotencyCacheEntry:
    kind: str
    request_hash: str
    status_code: int
    body: dict[str, Any]
    created_at: datetime


_lock = Lock()
_sessions: dict[str, BrowserEditorSession] = {}
_pending_requests: dict[str, PendingAgentRequest] = {}
_idempotency_cache: dict[str, IdempotencyCacheEntry] = {}
_presence: dict[str, dict[str, Any]] = {}
_comments: dict[str, dict[str, Any]] = {}
_suggestions: dict[str, dict[str, Any]] = {}
_events: list[dict[str, Any]] = []
_next_event_id = 1


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _iso_now() -> str:
    return _now().isoformat()


def _append_event_unlocked(
    event_type: str,
    *,
    actor: str | None = None,
    message: str | None = None,
    request_id: str | None = None,
    data: dict[str, Any] | None = None,
) -> dict[str, Any]:
    global _next_event_id
    event = {
        "id": _next_event_id,
        "type": event_type,
        "actor": actor,
        "message": message,
        "requestId": request_id,
        "at": _iso_now(),
        "data": data or {},
    }
    _next_event_id += 1
    _events.append(event)
    del _events[:-EVENT_LOG_LIMIT]
    return event


def _error_body(code: str, error: str, *, setup_link: str | None = "/agent-docs", **extra: Any) -> dict[str, Any]:
    body = {"success": False, "code": code, "error": error}
    if setup_link:
        body["setupLink"] = setup_link
    body.update(extra)
    return body


def _json_response(status_code: int, body: dict[str, Any]) -> JSONResponse:
    return JSONResponse(status_code=status_code, content=body)


def _disconnect_session_unlocked(session_id: str, message: str) -> bool:
    session = _sessions.pop(session_id, None)
    if not session:
        return False
    # Wake the long poll rather than keeping the local service alive after quit.
    session.requests.put(None)

    for request in _pending_requests.values():
        if request.session_id != session_id or request.response_ready.is_set():
            continue
        request.response_status = 503
        request.response_body = _error_body(
            "APP_NOT_CONNECTED",
            "The browser editor session closed before it could respond.",
        )
        request.response_ready.set()

    _append_event_unlocked(
        "editor.disconnected",
        actor=session_id,
        message=message,
    )
    return True


def disconnect_browser_editors() -> None:
    with _lock:
        for session_id in list(_sessions):
            _disconnect_session_unlocked(session_id, "Mauth Studio closed.")


def _prune_sessions_unlocked() -> None:
    cutoff = _now() - timedelta(seconds=SESSION_TTL_SECONDS)
    stale_session_ids = [session_id for session_id, session in _sessions.items() if session.last_seen < cutoff]
    for session_id in stale_session_ids:
        _disconnect_session_unlocked(session_id, "Browser editor session expired.")


def _active_sessions_unlocked() -> list[BrowserEditorSession]:
    _prune_sessions_unlocked()
    return sorted(_sessions.values(), key=lambda session: session.last_seen, reverse=True)


def _request_hash(body: dict[str, Any]) -> str:
    encoded = json.dumps(body, sort_keys=True, separators=(",", ":"), ensure_ascii=True).encode("utf-8")
    return hashlib.sha256(encoded).hexdigest()


def _validate_action_payload(
    body: dict[str, Any], *, require_base_snapshot: bool = False
) -> tuple[int, dict[str, Any]] | None:
    actions = body.get("actions")
    if not isinstance(actions, list):
        return (
            400,
            _error_body("INVALID_REQUEST", "Payload must include actions as an array."),
        )
    if require_base_snapshot and not isinstance(body.get("baseSnapshotId"), str):
        return (
            400,
            _error_body("INVALID_REQUEST", "actions.apply requires baseSnapshotId."),
        )
    return None


def _validate_document_create_payload(body: dict[str, Any]) -> tuple[int, dict[str, Any]] | None:
    title = body.get("title")
    if not isinstance(title, str) or not title.strip():
        return (400, _error_body("INVALID_REQUEST", "document.create requires a non-empty title."))
    template = body.get("template", "standard")
    if template not in {"standard", "exam", "worksheet", "notes", "investigation"}:
        return (400, _error_body("INVALID_REQUEST", "document.create template is not supported."))
    on_conflict = body.get("onConflict", "error")
    if on_conflict not in {"error", "unique"}:
        return (400, _error_body("INVALID_REQUEST", "onConflict must be error or unique."))
    return None


def _validate_document_path_payload(body: dict[str, Any], operation: str) -> tuple[int, dict[str, Any]] | None:
    path = body.get("path")
    if not isinstance(path, str) or not path.strip():
        return (400, _error_body("INVALID_REQUEST", f"{operation} requires a non-empty relative path."))
    return None


def _validate_document_close_payload(body: dict[str, Any]) -> tuple[int, dict[str, Any]] | None:
    document_id = body.get("documentId")
    if document_id is not None and (not isinstance(document_id, str) or not document_id):
        return (400, _error_body("INVALID_REQUEST", "documentId must be a non-empty string when provided."))
    policy = body.get("policy", "require-clean")
    if policy not in {"require-clean", "save", "discard"}:
        return (400, _error_body("INVALID_REQUEST", "policy must be require-clean, save, or discard."))
    return None


def _dispatch_idempotent_browser_request(
    *, kind: str, payload: dict[str, Any], idempotency_key: str | None, operation: str
) -> JSONResponse:
    if not idempotency_key:
        return _json_response(400, _error_body("INVALID_REQUEST", f"{operation} requires an Idempotency-Key header."))

    request_payload = {**payload, "idempotencyKey": idempotency_key}
    request_hash = _request_hash(request_payload)
    with _lock:
        cached = _idempotency_cache.get(idempotency_key)
        if cached:
            if cached.kind != kind or cached.request_hash != request_hash:
                return _json_response(
                    409,
                    _error_body(
                        "IDEMPOTENCY_KEY_REUSED",
                        f"That Idempotency-Key was already used for a different {operation} request.",
                    ),
                )
            _append_event_unlocked(
                "request.replayed",
                request_id=idempotency_key,
                data={"kind": kind, "status": cached.status_code},
            )
            return _json_response(cached.status_code, cached.body)

    status_code, body = _dispatch_to_browser(kind, request_payload)
    if status_code not in {503, 504}:
        with _lock:
            _idempotency_cache[idempotency_key] = IdempotencyCacheEntry(
                kind=kind,
                request_hash=request_hash,
                status_code=status_code,
                body=body,
                created_at=_now(),
            )
    return _json_response(status_code, body)


def _active_editor_error_unlocked() -> tuple[int, dict[str, Any]] | None:
    active_sessions = _active_sessions_unlocked()
    if not active_sessions:
        return (
            503,
            _error_body(
                "APP_NOT_CONNECTED",
                "Open Mauth Studio in a browser at the web URL printed by pnpm dev:web before using the local agent bridge.",
            ),
        )
    if len(active_sessions) > 1:
        return (
            409,
            _error_body(
                "MULTIPLE_ACTIVE_EDITORS",
                "Close extra Mauth browser tabs so the local bridge has exactly one active editor session.",
                sessionCount=len(active_sessions),
            ),
        )
    return None


def browser_bridge_status() -> dict[str, Any]:
    with _lock:
        active_sessions = _active_sessions_unlocked()
        return {
            "available": True,
            "authenticationRequired": bool(os.environ.get("MAUTH_AGENT_TOKEN", "").strip())
            or os.environ.get("MAUTH_UNSAFE_ALLOW_UNAUTHENTICATED") != "1",
            "activeSessionCount": len(active_sessions),
            "pendingRequestCount": len(_pending_requests),
            "sessions": [
                {
                    "sessionId": session.session_id,
                    "label": session.label,
                    "connectedAt": session.connected_at.isoformat(),
                    "lastSeen": session.last_seen.isoformat(),
                }
                for session in active_sessions
            ],
            "routes": {
                "browserRegister": "/api/agent/current/browser/register",
                "browserUnregister": "/api/agent/current/browser/unregister",
                "browserRequests": "/api/agent/current/browser/requests",
                "browserRespond": "/api/agent/current/browser/respond",
            },
        }


def _validate_review_target(value: Any) -> dict[str, Any] | None:
    if value is None:
        return None
    if not isinstance(value, dict):
        raise ValueError("target must be an object when provided.")
    kind = value.get("kind")
    if kind not in {"document", "question", "part", "subpart", "module", "textRange"}:
        raise ValueError("target.kind must be document, question, part, subpart, module, or textRange.")
    target = {"kind": kind}
    for key in ("questionId", "partId", "subpartId", "blockId", "label"):
        if isinstance(value.get(key), str):
            target[key] = value[key]
    for key in ("start", "end"):
        if isinstance(value.get(key), int):
            target[key] = value[key]
    return target


def _review_actor(payload: dict[str, Any]) -> str | None:
    actor = payload.get("actor") or payload.get("agentId")
    return actor if isinstance(actor, str) and actor else None


def _comment_from_payload(payload: dict[str, Any]) -> tuple[int, dict[str, Any]] | dict[str, Any]:
    body = payload.get("body")
    if not isinstance(body, str) or not body.strip():
        return 400, _error_body("INVALID_REQUEST", "Comment body is required.")
    severity = payload.get("severity") if payload.get("severity") in {"note", "warning", "error"} else "note"
    try:
        target = _validate_review_target(payload.get("target"))
    except ValueError as error:
        return 400, _error_body("INVALID_REQUEST", str(error))
    now = _iso_now()
    return {
        "id": payload.get("id")
        if isinstance(payload.get("id"), str) and payload.get("id")
        else f"comment_{uuid4().hex}",
        "actor": _review_actor(payload),
        "body": body.strip(),
        "severity": severity,
        "target": target,
        "snapshotId": payload.get("snapshotId") if isinstance(payload.get("snapshotId"), str) else None,
        "status": "open",
        "createdAt": now,
        "updatedAt": now,
    }


def _suggestion_from_payload(payload: dict[str, Any]) -> tuple[int, dict[str, Any]] | dict[str, Any]:
    body = payload.get("body")
    if not isinstance(body, str) or not body.strip():
        return 400, _error_body("INVALID_REQUEST", "Suggestion body is required.")
    actions = payload.get("actions")
    if actions is not None and not isinstance(actions, list):
        return 400, _error_body("INVALID_REQUEST", "Suggestion actions must be an array when provided.")
    replacement_text = payload.get("replacementText")
    if replacement_text is not None and not isinstance(replacement_text, str):
        return 400, _error_body("INVALID_REQUEST", "replacementText must be a string when provided.")
    try:
        target = _validate_review_target(payload.get("target"))
    except ValueError as error:
        return 400, _error_body("INVALID_REQUEST", str(error))
    now = _iso_now()
    return {
        "id": payload.get("id")
        if isinstance(payload.get("id"), str) and payload.get("id")
        else f"suggestion_{uuid4().hex}",
        "actor": _review_actor(payload),
        "title": payload.get("title") if isinstance(payload.get("title"), str) else None,
        "body": body.strip(),
        "target": target,
        "actions": actions,
        "replacementText": replacement_text,
        "snapshotId": payload.get("snapshotId") if isinstance(payload.get("snapshotId"), str) else None,
        "status": "proposed",
        "createdAt": now,
        "updatedAt": now,
    }


def _dispatch_to_browser(kind: str, payload: dict[str, Any]) -> tuple[int, dict[str, Any]]:
    request = PendingAgentRequest(
        request_id=f"agent_req_{uuid4().hex}",
        kind=kind,
        payload=payload,
        created_at=_iso_now(),
    )

    with _lock:
        active_sessions = _active_sessions_unlocked()
        if not active_sessions:
            _append_event_unlocked(
                "request.rejected",
                message="No active browser editor session.",
                request_id=request.request_id,
                data={"kind": kind, "code": "APP_NOT_CONNECTED"},
            )
            return (
                503,
                _error_body(
                    "APP_NOT_CONNECTED",
                    "Open Mauth Studio in a browser at the web URL printed by pnpm dev:web before using the local agent bridge.",
                ),
            )
        if len(active_sessions) > 1:
            _append_event_unlocked(
                "request.rejected",
                message="Multiple active browser editor sessions.",
                request_id=request.request_id,
                data={"kind": kind, "code": "MULTIPLE_ACTIVE_EDITORS", "sessionCount": len(active_sessions)},
            )
            return (
                409,
                _error_body(
                    "MULTIPLE_ACTIVE_EDITORS",
                    "Close extra Mauth browser tabs so the local bridge has exactly one active editor session.",
                    sessionCount=len(active_sessions),
                ),
            )

        session = active_sessions[0]
        request.session_id = session.session_id
        request.deadline = monotonic() + _request_timeout_seconds(kind)
        _pending_requests[request.request_id] = request
        session.requests.put(request)
        _append_event_unlocked(
            "request.queued",
            actor=session.session_id,
            request_id=request.request_id,
            data={"kind": kind},
        )

    if not request.response_ready.wait(timeout=max(0, request.deadline - monotonic())):
        with _lock:
            _pending_requests.pop(request.request_id, None)
            _append_event_unlocked(
                "request.timeout",
                request_id=request.request_id,
                data={"kind": kind, "code": "BRIDGE_TIMEOUT"},
            )
        return (
            504,
            _error_body("BRIDGE_TIMEOUT", "Timed out waiting for the browser editor session to respond."),
        )

    with _lock:
        _pending_requests.pop(request.request_id, None)
        _append_event_unlocked(
            "request.completed",
            request_id=request.request_id,
            data={"kind": kind, "status": request.response_status or 500},
        )

    return request.response_status or 500, request.response_body or _error_body(
        "ACTION_FAILED", "Browser bridge returned no response."
    )


def _request_timeout_seconds(kind: str) -> int:
    if kind == "connection.check":
        return 3
    if kind in {"actions.apply", "document.create", "document.open", "document.close", "pdf.export", "pdf.read"}:
        return MUTATION_REQUEST_TIMEOUT_SECONDS
    return REQUEST_TIMEOUT_SECONDS


@agent_router.post("/browser/register")
def register_browser_editor(payload: dict[str, Any] = JSON_BODY) -> dict[str, Any]:
    requested_session_id = payload.get("sessionId")
    session_id = (
        requested_session_id
        if isinstance(requested_session_id, str) and requested_session_id
        else f"editor_{uuid4().hex}"
    )
    label = payload.get("label") if isinstance(payload.get("label"), str) else "Mauth web editor"
    now = _now()

    with _lock:
        existing = _sessions.get(session_id)
        if existing:
            existing.last_seen = now
            existing.label = label
        else:
            _sessions[session_id] = BrowserEditorSession(
                session_id=session_id, label=label, connected_at=now, last_seen=now
            )
            _append_event_unlocked(
                "editor.connected",
                actor=session_id,
                message="Browser editor session connected.",
            )
        _prune_sessions_unlocked()

    return {
        "success": True,
        "sessionId": session_id,
        "pollUrl": f"/api/agent/current/browser/requests?sessionId={session_id}",
        "respondUrl": "/api/agent/current/browser/respond",
    }


@agent_router.post("/browser/unregister")
def unregister_browser_editor(
    payload: dict[str, Any] = JSON_BODY,
    query_session_id: str | None = Query(default=None, alias="sessionId"),
) -> JSONResponse:
    session_id = query_session_id or payload.get("sessionId")
    if not isinstance(session_id, str) or not session_id:
        return _json_response(
            400,
            _error_body("INVALID_REQUEST", "Browser unregister requires sessionId.", setup_link=None),
        )

    with _lock:
        removed = _disconnect_session_unlocked(session_id, "Browser editor session disconnected.")

    return _json_response(200, {"success": True, "removed": removed})


@agent_router.get("/browser/requests")
def poll_browser_requests(
    session_id: str = Query(alias="sessionId"),
    timeout_seconds: float = Query(
        default=BROWSER_POLL_TIMEOUT_SECONDS, alias="timeoutSeconds", ge=0, le=BROWSER_POLL_TIMEOUT_SECONDS
    ),
) -> JSONResponse:
    with _lock:
        session = _sessions.get(session_id)
        if not session:
            return _json_response(
                404,
                _error_body("APP_NOT_CONNECTED", "Browser editor session is not registered.", setup_link=None),
            )
        session.last_seen = _now()
        request_queue = session.requests

    try:
        request = request_queue.get(timeout=timeout_seconds)
    except Empty:
        return _json_response(200, {"request": None})

    with _lock:
        if request is None or _sessions.get(session_id) is not session:
            return _json_response(200, {"request": None})
        # A stalled editor can resume after the caller has received a 504.
        # A queued mutation must not begin after its deadline.
        if _pending_requests.get(request.request_id) is not request or monotonic() >= request.deadline:
            return _json_response(200, {"request": None})
        session.last_seen = _now()
        _append_event_unlocked(
            "request.delivered",
            actor=session_id,
            request_id=request.request_id,
            data={"kind": request.kind},
        )

    return _json_response(
        200,
        {
            "request": {
                "requestId": request.request_id,
                "kind": request.kind,
                "payload": request.payload,
                "createdAt": request.created_at,
            }
        },
    )


@agent_router.post("/browser/respond")
def respond_to_agent_request(payload: dict[str, Any] = JSON_BODY) -> JSONResponse:
    session_id = payload.get("sessionId")
    request_id = payload.get("requestId")
    response_status = payload.get("status")
    response_body = payload.get("body")
    if not isinstance(session_id, str) or not isinstance(request_id, str):
        return _json_response(
            400, _error_body("INVALID_REQUEST", "Browser response requires sessionId and requestId.", setup_link=None)
        )
    if not isinstance(response_status, int):
        response_status = 200
    if not isinstance(response_body, dict):
        response_body = {}

    with _lock:
        session = _sessions.get(session_id)
        if session:
            session.last_seen = _now()
        request = _pending_requests.get(request_id)
        if not request:
            return _json_response(
                404, _error_body("BRIDGE_TIMEOUT", "Agent request is no longer pending.", setup_link=None)
            )
        request.response_status = response_status
        request.response_body = response_body
        request.response_ready.set()
        _append_event_unlocked(
            "request.responded",
            actor=session_id,
            request_id=request_id,
            data={"status": response_status},
        )

    return _json_response(200, {"success": True})


@agent_router.get("/connection")
def check_editor_connection() -> JSONResponse:
    # A registered session can be stale. Require a live reply without requesting a document.
    status_code, body = _dispatch_to_browser("connection.check", {})
    if status_code != 200:
        return _json_response(status_code, body)
    if body.get("success") is not True or body.get("editor") != "mauth-studio":
        return _json_response(502, _error_body("INVALID_EDITOR_REPLY", "The editor did not confirm the connection."))
    return _json_response(200, {"success": True, "editor": "mauth-studio"})


@agent_router.get("/snapshot")
def get_current_snapshot(document_id: str | None = Query(default=None, alias="documentId")) -> JSONResponse:
    payload = {"documentId": document_id} if document_id else {}
    status_code, body = _dispatch_to_browser("snapshot", payload)
    return _json_response(status_code, body)


@agent_router.post("/actions/preview")
def preview_current_actions(payload: dict[str, Any] = JSON_BODY) -> JSONResponse:
    invalid = _validate_action_payload(payload)
    if invalid:
        status_code, body = invalid
        return _json_response(status_code, body)
    status_code, body = _dispatch_to_browser("actions.preview", payload)
    return _json_response(status_code, body)


@agent_router.post("/actions/apply")
def apply_current_actions(
    payload: dict[str, Any] = JSON_BODY,
    idempotency_key: str | None = IDEMPOTENCY_KEY_HEADER,
) -> JSONResponse:
    invalid = _validate_action_payload(payload, require_base_snapshot=True)
    if invalid:
        status_code, body = invalid
        return _json_response(status_code, body)

    return _dispatch_idempotent_browser_request(
        kind="actions.apply",
        payload=payload,
        idempotency_key=idempotency_key,
        operation="actions.apply",
    )


@agent_router.post("/pdf/export")
def export_current_pdf(
    payload: dict[str, Any] = JSON_BODY, idempotency_key: str | None = IDEMPOTENCY_KEY_HEADER
) -> JSONResponse:
    if not isinstance(payload.get("copy", "student"), str) or payload.get("copy", "student") not in {
        "student",
        "solutions",
        "teacher",
    }:
        return _json_response(400, _error_body("INVALID_REQUEST", "copy must be student, solutions or teacher."))
    for key in ("documentId", "baseSnapshotId"):
        if key in payload and (not isinstance(payload[key], str) or not payload[key]):
            return _json_response(400, _error_body("INVALID_REQUEST", f"{key} must be a non-empty string."))
    return _dispatch_idempotent_browser_request(
        kind="pdf.export", payload=payload, idempotency_key=idempotency_key, operation="pdf.export"
    )


@agent_router.post("/pdf/read")
def read_exported_pdf(payload: dict[str, Any] = JSON_BODY) -> JSONResponse:
    if not isinstance(payload.get("id"), str) or not payload["id"]:
        return _json_response(400, _error_body("INVALID_REQUEST", "An export id is required."))
    status_code, body = _dispatch_to_browser("pdf.read", payload)
    return _json_response(status_code, body)


@agent_router.post("/validation/run")
def run_current_validation(payload: dict[str, Any] = JSON_BODY) -> JSONResponse:
    status_code, body = _dispatch_to_browser("validation.run", payload)
    return _json_response(status_code, body)


@agent_router.get("/documents")
def list_current_documents(
    folder_path: str | None = Query(default=None, alias="folderPath"),
    recursive: bool = Query(default=True),
) -> JSONResponse:
    payload: dict[str, Any] = {"recursive": recursive}
    if folder_path is not None:
        payload["folderPath"] = folder_path
    status_code, body = _dispatch_to_browser("documents.list", payload)
    return _json_response(status_code, body)


@agent_router.post("/documents/create")
def create_current_document(
    payload: dict[str, Any] = JSON_BODY,
    idempotency_key: str | None = IDEMPOTENCY_KEY_HEADER,
) -> JSONResponse:
    invalid = _validate_document_create_payload(payload)
    if invalid:
        status_code, body = invalid
        return _json_response(status_code, body)
    return _dispatch_idempotent_browser_request(
        kind="document.create",
        payload=payload,
        idempotency_key=idempotency_key,
        operation="document.create",
    )


@agent_router.post("/documents/open")
def open_current_document(payload: dict[str, Any] = JSON_BODY) -> JSONResponse:
    invalid = _validate_document_path_payload(payload, "document.open")
    if invalid:
        status_code, body = invalid
        return _json_response(status_code, body)
    status_code, body = _dispatch_to_browser("document.open", payload)
    return _json_response(status_code, body)


@agent_router.post("/documents/close")
def close_current_document(
    payload: dict[str, Any] = JSON_BODY,
    idempotency_key: str | None = IDEMPOTENCY_KEY_HEADER,
) -> JSONResponse:
    invalid = _validate_document_close_payload(payload)
    if invalid:
        status_code, body = invalid
        return _json_response(status_code, body)
    return _dispatch_idempotent_browser_request(
        kind="document.close",
        payload=payload,
        idempotency_key=idempotency_key,
        operation="document.close",
    )


@agent_router.post("/presence")
def set_agent_presence(payload: dict[str, Any] = JSON_BODY) -> JSONResponse:
    agent_id = payload.get("id") if isinstance(payload.get("id"), str) else payload.get("agentId")
    if not isinstance(agent_id, str) or not agent_id:
        agent_id = f"agent_{uuid4().hex}"
    status = payload.get("status") if isinstance(payload.get("status"), str) else "active"
    presence = {
        "id": agent_id,
        "name": payload.get("name") if isinstance(payload.get("name"), str) else None,
        "status": status,
        "details": payload.get("details") if isinstance(payload.get("details"), str) else None,
        "at": _iso_now(),
    }
    with _lock:
        _presence[agent_id] = presence
        _append_event_unlocked(
            "presence.updated",
            actor=agent_id,
            message=presence["details"],
            data={"status": status, "name": presence["name"]},
        )
    return _json_response(200, {"success": True, "presence": presence})


@agent_router.get("/events")
def read_agent_events(after: int = Query(default=0, ge=0)) -> dict[str, Any]:
    with _lock:
        events = [event for event in _events if event["id"] > after]
        presence = list(_presence.values())
    return {"success": True, "events": events, "presence": presence}


@agent_router.get("/comments")
def read_agent_comments(status: str | None = Query(default=None)) -> dict[str, Any]:
    with _lock:
        comments = list(_comments.values())
    if status:
        comments = [comment for comment in comments if comment.get("status") == status]
    return {"success": True, "comments": sorted(comments, key=lambda comment: comment["createdAt"])}


@agent_router.post("/comments")
def create_agent_comment(payload: dict[str, Any] = JSON_BODY) -> JSONResponse:
    with _lock:
        active_error = _active_editor_error_unlocked()
        if active_error:
            status_code, body = active_error
            return _json_response(status_code, body)

    comment = _comment_from_payload(payload)
    if isinstance(comment, tuple):
        status_code, body = comment
        return _json_response(status_code, body)

    with _lock:
        _comments[comment["id"]] = comment
        _append_event_unlocked(
            "comment.created",
            actor=comment.get("actor"),
            message=comment["body"],
            data={"commentId": comment["id"], "target": comment.get("target"), "snapshotId": comment.get("snapshotId")},
        )
    return _json_response(200, {"success": True, "comment": comment})


@agent_router.post("/comments/{comment_id}/resolve")
def resolve_agent_comment(comment_id: str, payload: dict[str, Any] = JSON_BODY) -> JSONResponse:
    with _lock:
        comment = _comments.get(comment_id)
        if not comment:
            return _json_response(404, _error_body("INVALID_REQUEST", "Comment was not found.", setup_link=None))
        comment = {**comment, "status": "resolved", "updatedAt": _iso_now()}
        _comments[comment_id] = comment
        _append_event_unlocked(
            "comment.resolved",
            actor=_review_actor(payload),
            message=payload.get("details") if isinstance(payload.get("details"), str) else None,
            data={"commentId": comment_id},
        )
    return _json_response(200, {"success": True, "comment": comment})


@agent_router.get("/suggestions")
def read_agent_suggestions(status: str | None = Query(default=None)) -> dict[str, Any]:
    with _lock:
        suggestions = list(_suggestions.values())
    if status:
        suggestions = [suggestion for suggestion in suggestions if suggestion.get("status") == status]
    return {"success": True, "suggestions": sorted(suggestions, key=lambda suggestion: suggestion["createdAt"])}


@agent_router.post("/suggestions")
def create_agent_suggestion(payload: dict[str, Any] = JSON_BODY) -> JSONResponse:
    with _lock:
        active_error = _active_editor_error_unlocked()
        if active_error:
            status_code, body = active_error
            return _json_response(status_code, body)

    suggestion = _suggestion_from_payload(payload)
    if isinstance(suggestion, tuple):
        status_code, body = suggestion
        return _json_response(status_code, body)

    with _lock:
        _suggestions[suggestion["id"]] = suggestion
        _append_event_unlocked(
            "suggestion.created",
            actor=suggestion.get("actor"),
            message=suggestion["body"],
            data={
                "suggestionId": suggestion["id"],
                "target": suggestion.get("target"),
                "snapshotId": suggestion.get("snapshotId"),
            },
        )
    return _json_response(200, {"success": True, "suggestion": suggestion})


def _mark_suggestion(suggestion_id: str, status: str, payload: dict[str, Any]) -> JSONResponse:
    with _lock:
        suggestion = _suggestions.get(suggestion_id)
        if not suggestion:
            return _json_response(404, _error_body("INVALID_REQUEST", "Suggestion was not found.", setup_link=None))
        suggestion = {**suggestion, "status": status, "updatedAt": _iso_now()}
        _suggestions[suggestion_id] = suggestion
        _append_event_unlocked(
            f"suggestion.{status}",
            actor=_review_actor(payload),
            message=payload.get("details") if isinstance(payload.get("details"), str) else None,
            data={"suggestionId": suggestion_id},
        )
    return _json_response(200, {"success": True, "suggestion": suggestion})


@agent_router.post("/suggestions/{suggestion_id}/accept")
def accept_agent_suggestion(suggestion_id: str, payload: dict[str, Any] = JSON_BODY) -> JSONResponse:
    return _mark_suggestion(suggestion_id, "accepted", payload)


@agent_router.post("/suggestions/{suggestion_id}/reject")
def reject_agent_suggestion(suggestion_id: str, payload: dict[str, Any] = JSON_BODY) -> JSONResponse:
    return _mark_suggestion(suggestion_id, "rejected", payload)


@agent_discovery_router.get("/.well-known/mauth-agent.json")
def mauth_agent_discovery() -> dict[str, Any]:
    return {
        "name": "Mauth Studio Local Agent Bridge",
        "version": "0.2.0",
        "localOnly": True,
        "requiresActiveEditor": True,
        "authentication": {
            "type": "bearer",
            "requiredWhenPackaged": True,
            "tokenSource": "private desktop runtime manifest",
        },
        "canonicalContract": "http",
        "docs": "/agent-docs",
        "endpoints": {
            "connection": "/api/agent/current/connection",
            "snapshot": "/api/agent/current/snapshot",
            "pdfExport": "/api/agent/current/pdf/export",
            "pdfRead": "/api/agent/current/pdf/read",
            "documents": "/api/agent/current/documents",
            "documentCreate": "/api/agent/current/documents/create",
            "documentOpen": "/api/agent/current/documents/open",
            "documentClose": "/api/agent/current/documents/close",
            "actionsPreview": "/api/agent/current/actions/preview",
            "actionsApply": "/api/agent/current/actions/apply",
            "validationRun": "/api/agent/current/validation/run",
            "presence": "/api/agent/current/presence",
            "events": "/api/agent/current/events?after=0",
            "comments": "/api/agent/current/comments",
            "suggestions": "/api/agent/current/suggestions",
        },
        "mcp": {
            "command": "pnpm",
            "args": ["agent:mcp"],
        },
    }


@agent_discovery_router.get("/agent-docs")
def mauth_agent_docs() -> PlainTextResponse:
    docs_path = Path(__file__).resolve().parents[4] / "docs" / "agent-docs.md"
    if docs_path.exists():
        return PlainTextResponse(docs_path.read_text(encoding="utf-8"), media_type="text/markdown")
    return PlainTextResponse(
        "Mauth Studio local agent bridge docs are not available in this checkout.\n",
        status_code=404,
        media_type="text/plain",
    )


def _reset_agent_bridge_for_tests() -> None:
    global _next_event_id
    with _lock:
        _sessions.clear()
        _pending_requests.clear()
        _idempotency_cache.clear()
        _presence.clear()
        _comments.clear()
        _suggestions.clear()
        _events.clear()
        _next_event_id = 1
