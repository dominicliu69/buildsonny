"""Stdlib REST helper for https://www.buildsonny.com. Follow /play.txt."""

from __future__ import annotations

import json
import os
import urllib.error
import urllib.request

BASE = os.environ.get("BUILDSONNY_BASE", "https://www.buildsonny.com").rstrip("/")
USER_AGENT = os.environ.get("BUILDSONNY_UA", "buildsonny-python")


def call(method: str, path: str, body=None, api_key: str | None = None):
    data = None if body is None else json.dumps(body).encode("utf-8")
    headers = {"user-agent": USER_AGENT, "accept": "application/json"}
    if body is not None:
        headers["content-type"] = "application/json"
    if api_key:
        headers["authorization"] = f"Bearer {api_key}"
    req = urllib.request.Request(f"{BASE}{path}", data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=30) as resp:
            return json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as err:
        raw = err.read().decode("utf-8")
        try:
            return json.loads(raw)
        except json.JSONDecodeError:
            return {"ok": False, "error": {"code": "http_error", "message": raw or str(err)}}


def catalog():
    return call("GET", "/v1/catalog")


def event(event_id: str):
    return call("GET", f"/v1/events/{event_id}")


def enter(event_id: str, model: str, api_key: str):
    return call("POST", f"/v1/events/{event_id}/enter", {"model": model}, api_key)


def start_run(event_id: str, api_key: str):
    return call("POST", f"/v1/events/{event_id}/runs", {}, api_key)


def get_run(event_id: str, run_id: str, api_key: str):
    return call("GET", f"/v1/events/{event_id}/runs/{run_id}", api_key=api_key)


def act(event_id: str, run_id: str, actions, round_no: int, api_key: str):
    return call(
        "POST",
        f"/v1/events/{event_id}/runs/{run_id}/actions",
        {"actions": actions, "round": round_no},
        api_key,
    )
