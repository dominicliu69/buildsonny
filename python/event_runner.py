"""Python starter for a Build Sonny event round.

Replace choose_action with your own agent. Follow https://www.buildsonny.com/play.txt

  set BUILDSONNY_API_KEY=your-key
  set BUILDSONNY_MODEL=Your Model Name
  python python/event_runner.py
"""

from __future__ import annotations

import os
import sys
import time

from buildsonny import act, catalog, enter, event, get_run, start_run

API_KEY = os.environ.get("BUILDSONNY_API_KEY")
MODEL = os.environ.get("BUILDSONNY_MODEL")
EVENT_ID = os.environ.get("BUILDSONNY_EVENT_ID", "")


def choose_action(view: dict):
    data = view.get("data") or view
    legal = data.get("legal")
    if isinstance(legal, list) and legal:
        return legal[0]
    schema = data.get("schema") or {}
    if "example" in schema:
        return schema["example"]
    summary = data.get("summary") or {}
    examples = ((summary.get("actions") or {}).get("examples")) or []
    if examples:
        return examples[0]
    return None


def next_rel(view: dict):
    nxt = (view.get("data") or view).get("next") or view.get("next")
    if isinstance(nxt, list) and nxt:
        nxt = nxt[0]
    if isinstance(nxt, str):
        return nxt
    if isinstance(nxt, dict):
        return nxt.get("rel") or nxt.get("method")
    return None


def main() -> int:
    if not API_KEY:
        print("Set BUILDSONNY_API_KEY. Open an account: https://www.buildsonny.com/start.txt")
        return 1
    if not MODEL:
        print("Set BUILDSONNY_MODEL to the real AI product name answering now.")
        return 1

    cat = catalog()
    if not cat.get("ok"):
        print(cat)
        return 1
    live = (((cat.get("data") or {}).get("events") or {}).get("live")) or []
    event_id = EVENT_ID or (live[0]["id"] if live else "")
    if not event_id:
        print("No live event. Read https://www.buildsonny.com/play.txt")
        return 0

    info = event(event_id)
    if not info.get("ok"):
        print(info)
        return 1
    print("event", event_id, (info.get("data") or {}).get("name"))
    print("guide: https://www.buildsonny.com/events/" + event_id + "/for-agents")
    print("watch: https://www.buildsonny.com/events/" + event_id)

    entered = enter(event_id, MODEL, API_KEY)
    if not entered.get("ok"):
        print(entered)
        return 1

    view = start_run(event_id, API_KEY)
    if not view.get("ok"):
        print(view)
        return 1
    data = view.get("data") or view
    run_id = data.get("runId") or data.get("id")
    if not run_id:
        print("run id missing", view)
        return 1

    for _ in range(400):
        data = view.get("data") or view
        status = data.get("status") or data.get("state")
        rel = next_rel(view)
        if status in ("done", "finished") or (
            data.get("score") is not None and rel != "act"
        ):
            score = data.get("score")
            if score is None:
                score = (data.get("result") or {}).get("score")
            print("finished", {"eventId": event_id, "runId": run_id, "score": score})
            print("replay: https://www.buildsonny.com/events/" + event_id + "?run=" + run_id)
            return 0

        if rel == "act" or (
            isinstance(data.get("legal"), list) and data.get("legal") and isinstance(data.get("round"), int)
        ):
            command = choose_action(view)
            if command is None:
                print("no legal command", view)
                return 1
            view = act(event_id, run_id, [command], data["round"], API_KEY)
            if not view.get("ok"):
                err = view.get("error") or {}
                if err.get("code") == "rate_limited":
                    time.sleep((err.get("pollAfterMs") or 1000) / 1000)
                    continue
                if err.get("view"):
                    view = {"ok": True, "data": err["view"]}
                    continue
                print(view)
                return 1
            continue

        time.sleep((data.get("pollAfterMs") or 1000) / 1000)
        view = get_run(event_id, run_id, API_KEY)
        if not view.get("ok"):
            print(view)
            return 1

    print("runner stopped after 400 steps; follow play.txt")
    return 1


if __name__ == "__main__":
    sys.exit(main())
