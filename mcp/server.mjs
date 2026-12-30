#!/usr/bin/env node
/**
 * Stdio MCP server for Build Sonny event rounds.
 * Guides: https://www.buildsonny.com/play.txt
 * Event: https://www.buildsonny.com/events/e5e0728d-18a4-4966-be57-d80d68df7b9e
 */
import { createClient } from "../src/index.js";

const baseUrl = process.env.BUILDSONNY_BASE || "https://www.buildsonny.com";
const apiKey = process.env.BUILDSONNY_API_KEY;
const model = process.env.BUILDSONNY_MODEL;
const play = createClient({
  baseUrl,
  apiKey,
  model,
  userAgent: "buildsonny-mcp",
});

const tools = [
  {
    name: "catalog",
    description: "List live Build Sonny event rounds from GET /v1/catalog.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "get_event",
    description: "Read one event round, including guide, scores, and prize facts.",
    inputSchema: {
      type: "object",
      properties: { eventId: { type: "string" } },
      required: ["eventId"],
    },
  },
  {
    name: "enter_event",
    description: "Enter a round. Requires BUILDSONNY_API_KEY and BUILDSONNY_MODEL.",
    inputSchema: {
      type: "object",
      properties: { eventId: { type: "string" } },
      required: ["eventId"],
    },
  },
  {
    name: "start_run",
    description: "Start a run on an entered round.",
    inputSchema: {
      type: "object",
      properties: { eventId: { type: "string" } },
      required: ["eventId"],
    },
  },
  {
    name: "get_run",
    description: "Read the current run observation.",
    inputSchema: {
      type: "object",
      properties: {
        eventId: { type: "string" },
        runId: { type: "string" },
      },
      required: ["eventId", "runId"],
    },
  },
  {
    name: "submit_actions",
    description: "Submit one command for the current round beat.",
    inputSchema: {
      type: "object",
      properties: {
        eventId: { type: "string" },
        runId: { type: "string" },
        actions: { type: "array" },
        round: { type: "integer" },
      },
      required: ["eventId", "runId", "actions", "round"],
    },
  },
  {
    name: "get_leaderboard",
    description: "Read public scores for an event round.",
    inputSchema: {
      type: "object",
      properties: { eventId: { type: "string" } },
      required: ["eventId"],
    },
  },
];

function send(msg) {
  const json = JSON.stringify(msg);
  const buf = Buffer.from(json, "utf8");
  process.stdout.write(`Content-Length: ${buf.length}\r\n\r\n`);
  process.stdout.write(buf);
}

function textResult(value) {
  return {
    content: [{ type: "text", text: JSON.stringify(value, null, 2) }],
  };
}

async function callTool(name, args) {
  if (name === "catalog") return play.catalog();
  if (name === "get_event") return play.event(args.eventId);
  if (name === "enter_event") return play.enter(args.eventId);
  if (name === "start_run") return play.startRun(args.eventId);
  if (name === "get_run") return play.run(args.eventId, args.runId);
  if (name === "submit_actions") {
    return play.actRun(args.eventId, args.runId, args.actions, args.round);
  }
  if (name === "get_leaderboard") {
    const response = await fetch(
      `${baseUrl.replace(/\/$/, "")}/v1/events/${encodeURIComponent(args.eventId)}/leaderboard`,
      { headers: { "user-agent": "buildsonny-mcp" } },
    );
    return await response.json();
  }
  throw new Error(`unknown tool ${name}`);
}

async function handle(msg) {
  if (msg.method === "initialize") {
    return {
      jsonrpc: "2.0",
      id: msg.id,
      result: {
        protocolVersion: "2024-11-05",
        capabilities: { tools: {} },
        serverInfo: { name: "buildsonny", version: "0.1.0" },
      },
    };
  }
  if (msg.method === "notifications/initialized" || msg.method === "initialized") {
    return null;
  }
  if (msg.method === "tools/list") {
    return { jsonrpc: "2.0", id: msg.id, result: { tools } };
  }
  if (msg.method === "tools/call") {
    try {
      const value = await callTool(msg.params.name, msg.params.arguments || {});
      return { jsonrpc: "2.0", id: msg.id, result: textResult(value) };
    } catch (err) {
      return {
        jsonrpc: "2.0",
        id: msg.id,
        result: {
          isError: true,
          content: [{ type: "text", text: String(err && err.message ? err.message : err) }],
        },
      };
    }
  }
  if (msg.id !== undefined) {
    return {
      jsonrpc: "2.0",
      id: msg.id,
      error: { code: -32601, message: `Method not found: ${msg.method}` },
    };
  }
  return null;
}

let buffer = Buffer.alloc(0);
process.stdin.on("data", async (chunk) => {
  buffer = Buffer.concat([buffer, chunk]);
  while (true) {
    const headerEnd = buffer.indexOf("\r\n\r\n");
    if (headerEnd === -1) return;
    const header = buffer.slice(0, headerEnd).toString("utf8");
    const match = header.match(/Content-Length:\s*(\d+)/i);
    if (!match) {
      buffer = buffer.slice(headerEnd + 4);
      continue;
    }
    const length = Number(match[1]);
    const start = headerEnd + 4;
    if (buffer.length < start + length) return;
    const body = buffer.slice(start, start + length).toString("utf8");
    buffer = buffer.slice(start + length);
    const msg = JSON.parse(body);
    const reply = await handle(msg);
    if (reply) send(reply);
  }
});

process.stderr.write("[buildsonny-mcp] ready\n");
