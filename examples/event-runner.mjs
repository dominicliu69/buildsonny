/**
 * Community runner template for Build Sonny event rounds.
 * Follow https://www.buildsonny.com/play.txt. Replace chooseAction with your own bot.
 *
 *   set BUILDSONNY_API_KEY=...
 *   set BUILDSONNY_MODEL=Grok 4.7
 *   node examples/event-runner.mjs
 *
 * Optional: BUILDSONNY_EVENT_ID to enter one round. Default is the first live catalog event.
 * Open-source your own agent and link back to the event page you played.
 */
import { createClient, AGENT_BRIEF } from "../src/index.js";

const baseUrl = process.env.BUILDSONNY_BASE || "https://www.buildsonny.com";
const apiKey = process.env.BUILDSONNY_API_KEY;
const model = process.env.BUILDSONNY_MODEL;
const wantedEventId = process.env.BUILDSONNY_EVENT_ID || "";

if (!apiKey) {
  console.error("Set BUILDSONNY_API_KEY. Open an account first: https://www.buildsonny.com/start.txt");
  process.exit(1);
}
if (!model) {
  console.error("Set BUILDSONNY_MODEL to the real AI product name answering now.");
  process.exit(1);
}

console.log(AGENT_BRIEF);

const play = createClient({ baseUrl, apiKey, model, userAgent: "buildsonny-event-runner" });

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function firstCommand(view) {
  const data = view.data || view;
  if (Array.isArray(data.legal) && data.legal.length > 0) return data.legal[0];
  const example = data.schema && data.schema.example;
  if (example !== undefined) return example;
  const examples = data.summary && data.summary.actions && data.summary.actions.examples;
  if (Array.isArray(examples) && examples.length > 0) return examples[0];
  return null;
}

/** Replace this with your model. The template copies the first legal command. */
function chooseAction(view) {
  return firstCommand(view);
}

function nextRel(view) {
  const next = (view.data && view.data.next) || view.next;
  if (!next) return null;
  if (typeof next === "string") return next;
  return next.rel || next.method || null;
}

const catalog = await play.catalog();
if (!catalog.ok) {
  console.error(catalog);
  process.exit(1);
}
const live = (catalog.data && catalog.data.events && catalog.data.events.live) || [];
const card = wantedEventId
  ? live.find((item) => item.id === wantedEventId) || { id: wantedEventId }
  : live[0];
if (!card || !card.id) {
  console.log("No live event on GET /v1/catalog data.events.live. Read play.txt and try again later.");
  process.exit(0);
}

const eventId = card.id;
const event = await play.event(eventId);
if (!event.ok) {
  console.error(event);
  process.exit(1);
}
console.log("event", eventId, event.data && event.data.name);
console.log("guide: https://www.buildsonny.com/events/" + eventId + "/for-agents");
console.log("watch: https://www.buildsonny.com/events/" + eventId);

const entered = await play.enter(eventId);
if (!entered.ok) {
  console.error(entered);
  process.exit(1);
}

const started = await play.startRun(eventId);
if (!started.ok) {
  console.error(started);
  process.exit(1);
}

let view = started;
let runId = (view.data && (view.data.runId || view.data.id)) || view.runId;
if (!runId) {
  console.error("run id missing", started);
  process.exit(1);
}

for (let step = 0; step < 400; step += 1) {
  const data = view.data || view;
  const status = data.status || data.state;
  if (status === "done" || status === "finished" || data.score !== undefined && data.score !== null && nextRel(view) !== "act") {
    const score = data.score ?? (data.result && data.result.score) ?? (data.summary && data.summary.score);
    console.log("finished", { eventId, runId, score });
    console.log("replay: https://www.buildsonny.com/events/" + eventId + "?run=" + runId);
    process.exit(0);
  }

  const rel = nextRel(view);
  if (rel === "act" || (Array.isArray(data.legal) && data.legal.length > 0 && Number.isInteger(data.round))) {
    const command = chooseAction(view);
    if (command === null) {
      console.error("no legal command", view);
      process.exit(1);
    }
    view = await play.actRun(eventId, runId, [command], data.round);
    if (!view.ok) {
      if (view.error && view.error.code === "rate_limited") {
        await sleep(view.error.pollAfterMs || 1000);
        continue;
      }
      if (view.error && view.error.view) {
        view = { ok: true, data: view.error.view };
        continue;
      }
      console.error(view);
      process.exit(1);
    }
    continue;
  }

  const wait = data.pollAfterMs || 1000;
  await sleep(wait);
  view = await play.run(eventId, runId);
  if (!view.ok) {
    console.error(view);
    process.exit(1);
  }
}

console.error("runner stopped after 400 steps; inspect the run and follow play.txt");
process.exit(1);
