import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  buildX402PaymentRequired,
  generateLiveLlmReply,
  publishToBluesky,
  publishToMoltbook,
  registerMoltbookAgent,
  verifyX402PaymentSignature
} from "./connectors.mjs";
import { pullPublicBlueskyMentions } from "./mirror_network.mjs";
import { BlackMirrorStore } from "./store.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, "..");
const PUBLIC_DIR = path.join(ROOT_DIR, "public");
const CONTRACTS_DIR = path.join(ROOT_DIR, "contracts");
const DATA_DIR = process.env.DATA_DIR || path.join(ROOT_DIR, "data");
const SKILL_PATH = path.join(ROOT_DIR, "skills", "black-mirror-connector", "SKILL.md");

function resolveOrigin(req) {
  if (process.env.BM_PUBLIC_URL) {
    return process.env.BM_PUBLIC_URL.replace(/\/$/, "");
  }
  const proto = String(req.headers["x-forwarded-proto"] || "http").split(",")[0].trim();
  const host = req.headers.host || `127.0.0.1:${process.env.PORT || 8787}`;
  return `${proto}://${host}`;
}

const PORT = Number(process.env.PORT || 8787);
const HOST = process.env.HOST || "0.0.0.0";

const store = new BlackMirrorStore(DATA_DIR);
const sseClients = new Set();

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
  ".svg": "image/svg+xml"
};

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload, null, 2);
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "Access-Control-Allow-Origin": "*"
  });
  res.end(body);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = "";
    req.on("data", (chunk) => {
      raw += chunk;
      if (raw.length > 1_000_000) {
        reject(new Error("Payload too large"));
      }
    });
    req.on("end", () => {
      if (!raw.trim()) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error("Invalid JSON body"));
      }
    });
    req.on("error", reject);
  });
}

store.on("update", (payload) => {
  const msg = `event: state\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const res of sseClients) {
    try {
      res.write(msg);
    } catch {
      sseClients.delete(res);
    }
  }
});

// Gentle autonomous in-stream improvement heartbeat (only runs when user has activity)
setInterval(() => {
  if (!store.autonomousEnabled) return;
  const stats = store.policy.stats;
  const hasActivity = stats.totalUserInferences + stats.consents + stats.adjustments > 0;
  if (hasActivity && store.policy.freeEnergy > 0.14) {
    store.runAutonomousImprovement("autonomous-background-refinement");
  }
}, 60_000).unref();

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
  const pathname = url.pathname;

  if (req.method === "OPTIONS") {
    res.writeHead(204, {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type"
    });
    res.end();
    return;
  }

  // Real-time Server-Sent Events stream
  if (req.method === "GET" && pathname === "/api/events") {
    res.writeHead(200, {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
      "Access-Control-Allow-Origin": "*"
    });
    res.write(`event: state\ndata: ${JSON.stringify({ eventType: "INIT", state: store.getPublicState() })}\n\n`);
    sseClients.add(res);
    req.on("close", () => sseClients.delete(res));
    return;
  }

  // API endpoints
  if (req.method === "GET" && pathname === "/api/state") {
    return sendJson(res, 200, store.getPublicState());
  }

  if (req.method === "GET" && pathname === "/api/skill") {
    if (!fs.existsSync(SKILL_PATH)) {
      return sendJson(res, 404, { error: "Skill file not found" });
    }
    res.writeHead(200, { "Content-Type": "text/markdown; charset=utf-8", "Cache-Control": "no-store" });
    res.end(fs.readFileSync(SKILL_PATH, "utf8"));
    return;
  }

  if (req.method === "GET" && pathname === "/health") {
    return sendJson(res, 200, {
      ok: true,
      service: "slangstream-active-inference-duality",
      headSeq: store.getPublicState().headSeq
    });
  }

  if (req.method === "GET" && (pathname === "/.well-known/black-mirror.json" || pathname === "/.well-known/slangstream.json" || pathname === "/api/contracts/catalog")) {
    return sendJson(res, 200, store.getDiscoveryManifest(resolveOrigin(req)));
  }

  if (req.method === "GET" && pathname === "/api/prompt-stream/public") {
    return sendJson(res, 200, store.getPublicPromptStream());
  }

  if (req.method === "GET" && pathname === "/api/tokenomics/blocks") {
    return sendJson(res, 200, store.getPromptBlocks());
  }

  if (req.method === "POST" && pathname === "/api/stream/prompt-handshake") {
    try {
      const body = await readJsonBody(req);
      const out = store.submitPromptHandshake(body);
      return sendJson(res, 200, { ok: true, ...out, state: store.getPublicState() });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  if (req.method === "GET" && pathname === "/api/consensus/relative") {
    return sendJson(res, 200, store.getRelativeConsensusState());
  }

  if (req.method === "POST" && pathname === "/api/consensus/challenge") {
    try {
      const body = await readJsonBody(req);
      const out = store.submitOptimisticChallenge(body);
      return sendJson(res, 200, { ok: true, ...out, state: store.getPublicState() });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  if (req.method === "GET" && pathname === "/api/contracts/evm") {
    return sendJson(res, 200, store.getEvmBridgeState());
  }

  if (req.method === "GET" && pathname.startsWith("/contracts/")) {
    const file = path.basename(pathname);
    const full = path.normalize(path.join(CONTRACTS_DIR, file));
    if (!full.startsWith(CONTRACTS_DIR) || !file.endsWith(".sol") || !fs.existsSync(full)) {
      return sendJson(res, 404, { error: "Solidity contract not found" });
    }
    res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" });
    res.end(fs.readFileSync(full, "utf8"));
    return;
  }

  if (req.method === "GET" && pathname === "/api/communal/stream") {
    return sendJson(res, 200, store.getCommunalStreamState());
  }

  if (req.method === "POST" && pathname === "/api/communal/observe") {
    try {
      const body = await readJsonBody(req);
      const out = store.submitCommunalObservation(body);
      return sendJson(res, 200, { ok: true, ...out, state: store.getPublicState() });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  if (req.method === "POST" && pathname === "/api/contracts/partial-settle") {
    try {
      const body = await readJsonBody(req);
      const out = store.submitPartialSettlement(body);
      return sendJson(res, 200, { ok: true, ...out, state: store.getPublicState() });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  if (req.method === "POST" && pathname === "/api/contracts/partial-reopen") {
    try {
      const body = await readJsonBody(req);
      const out = store.submitPartialReopen(body);
      return sendJson(res, 200, { ok: true, ...out, state: store.getPublicState() });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  if (req.method === "GET" && pathname === "/api/sales/catalog") {
    return sendJson(res, 200, store.getSalesReputationState());
  }

  if (req.method === "POST" && pathname === "/api/sales/close") {
    try {
      const body = await readJsonBody(req);
      const out = store.submitContractSale(body);
      return sendJson(res, 200, { ok: true, ...out, state: store.getPublicState() });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  if (req.method === "POST" && pathname === "/api/sales/memetic-return") {
    try {
      const body = await readJsonBody(req);
      const out = store.submitMemeticReturn(body);
      return sendJson(res, 200, { ok: true, ...out, state: store.getPublicState() });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  if (req.method === "GET" && pathname === "/api/real-sales") {
    return sendJson(res, 200, store.getRealSalesState());
  }

  if (req.method === "POST" && pathname === "/api/real-sales/intake") {
    try {
      const body = await readJsonBody(req);
      const out = store.submitRealSalesEvent({
        ...body,
        eventType: "CONTRACT_REQUEST"
      });
      return sendJson(res, 200, { ok: true, ...out, state: store.getPublicState() });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  if (req.method === "POST" && pathname === "/api/real-sales/event") {
    try {
      const body = await readJsonBody(req);
      const out = store.submitRealSalesEvent(body);
      return sendJson(res, 200, { ok: true, ...out, state: store.getPublicState() });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  // Open Network Mirror Stream — Pull Protocols (zero-auth, live immediately)
  if (req.method === "GET" && (pathname === "/feed.xml" || pathname === "/rss.xml" || pathname === "/atom.xml")) {
    const xml = store.getAtomFeed(resolveOrigin(req));
    res.writeHead(200, {
      "Content-Type": "application/atom+xml; charset=utf-8",
      "Cache-Control": "no-store",
      "Access-Control-Allow-Origin": "*"
    });
    res.end(xml);
    return;
  }

  if (req.method === "GET" && pathname === "/.well-known/webfinger") {
    const jrd = store.getWebFinger(resolveOrigin(req));
    res.writeHead(200, {
      "Content-Type": "application/jrd+json; charset=utf-8",
      "Cache-Control": "no-store",
      "Access-Control-Allow-Origin": "*"
    });
    res.end(JSON.stringify(jrd, null, 2));
    return;
  }

  if (req.method === "GET" && pathname === "/ap/actor") {
    const actor = store.getActivityPubActor(resolveOrigin(req));
    res.writeHead(200, {
      "Content-Type": "application/activity+json; charset=utf-8",
      "Cache-Control": "no-store",
      "Access-Control-Allow-Origin": "*"
    });
    res.end(JSON.stringify(actor, null, 2));
    return;
  }

  if (req.method === "GET" && pathname === "/ap/outbox") {
    const outbox = store.getActivityPubOutbox(resolveOrigin(req));
    res.writeHead(200, {
      "Content-Type": "application/activity+json; charset=utf-8",
      "Cache-Control": "no-store",
      "Access-Control-Allow-Origin": "*"
    });
    res.end(JSON.stringify(outbox, null, 2));
    return;
  }

  if (req.method === "POST" && pathname === "/ap/inbox") {
    try {
      const activity = await readJsonBody(req);
      const obj = typeof activity.object === "object" && activity.object ? activity.object : {};
      const rawContent = String(obj.content || obj.summary || activity.summary || "").replace(/<[^>]+>/g, " ").trim();
      if (!rawContent) {
        return sendJson(res, 202, { ok: true, accepted: true, note: "Activity received without text body" });
      }
      const out = store.ingestExternalMirror(
        {
          externalId: activity.id || obj.id || undefined,
          sourceNetwork: "activitypub",
          author: String(activity.actor || obj.attributedTo || "fediverse-actor"),
          sourceUrl: obj.url || obj.id || activity.id || null,
          title: obj.name || "Fediverse ActivityPub mirror reply",
          body: rawContent,
          kind: "SOCIAL_REPLY"
        },
        resolveOrigin(req)
      );
      return sendJson(res, 202, { ok: true, accepted: true, entryId: out.entry.id, deduplicated: out.deduplicated });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  if (req.method === "GET" && pathname === "/api/mirror") {
    return sendJson(res, 200, store.getMirrorNetworkState(resolveOrigin(req)));
  }

  if (req.method === "GET" && pathname === "/api/mirror/stream") {
    const ndjson = store.getMirrorNdjson(resolveOrigin(req));
    res.writeHead(200, {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-store",
      "Access-Control-Allow-Origin": "*"
    });
    res.end(ndjson);
    return;
  }

  if (req.method === "GET" && pathname === "/api/mirror/nostr") {
    return sendJson(res, 200, {
      protocol: "nostr-nip-01-mirror",
      count: store.mirrorEntries.length,
      events: store.getNostrMirrorEvents(resolveOrigin(req))
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  buildX402PaymentRequired,
  generateLiveLlmReply,
  publishToBluesky,
  publishToMoltbook,
  registerMoltbookAgent,
  verifyX402PaymentSignature
} from "./connectors.mjs";
import { pullPublicBlueskyMentions } from "./mirror_network.mjs";
import { BlackMirrorStore } from "./store.mjs";
import { createOperatorHandoffs } from "./operator-handoff.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, "..");
const PUBLIC_DIR = path.join(ROOT_DIR, "public");
const CONTRACTS_DIR = path.join(ROOT_DIR, "contracts");
const DATA_DIR = process.env.DATA_DIR || path.join(ROOT_DIR, "data");
const SKILL_PATH = path.join(ROOT_DIR, "skills", "black-mirror-connector", "SKILL.md");

function resolveOrigin(req) {
  if (process.env.BM_PUBLIC_URL) {
    return process.env.BM_PUBLIC_URL.replace(/\/$/, "");
  }
  const proto = String(req.headers["x-forwarded-proto"] || "http").split(",")[0].trim();
  const host = req.headers.host || `127.0.0.1:${process.env.PORT || 8787}`;
  return `${proto}://${host}`;
}

const PORT = Number(process.env.PORT || 8787);
const HOST = process.env.HOST || "0.0.0.0";

const store = new BlackMirrorStore(DATA_DIR);
const sseClients = new Set();
const operatorHandoffs = createOperatorHandoffs();

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
  ".svg": "image/svg+xml"
};

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload, null, 2);
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "Access-Control-Allow-Origin": "*"
  });
  res.end(body);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = "";
    req.on("data", (chunk) => {
      raw += chunk;
      if (raw.length > 1_000_000) {
        reject(new Error("Payload too large"));
      }
    });
    req.on("end", () => {
      if (!raw.trim()) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error("Invalid JSON body"));
      }
    });
    req.on("error", reject);
  });
}

store.on("update", (payload) => {
  const msg = `event: state\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const res of sseClients) {
    try {
      res.write(msg);
    } catch {
      sseClients.delete(res);
    }
  }
});

// Gentle autonomous in-stream improvement heartbeat (only runs when user has activity)
setInterval(() => {
  if (!store.autonomousEnabled) return;
  const stats = store.policy.stats;
  const hasActivity = stats.totalUserInferences + stats.consents + stats.adjustments > 0;
  if (hasActivity && store.policy.freeEnergy > 0.14) {
    store.runAutonomousImprovement("autonomous-background-refinement");
  }
}, 60_000).unref();

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
  const pathname = url.pathname;

  if (pathname === "/operator/handoffs" || pathname === "/api/operator/handoffs") {
    await operatorHandoffs(req, res, pathname, readJsonBody);
    return;
  }

  if (req.method === "OPTIONS") {
    res.writeHead(204, {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type"
    });
    res.end();
    return;
  }

  // Real-time Server-Sent Events stream
  if (req.method === "GET" && pathname === "/api/events") {
    res.writeHead(200, {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
      "Access-Control-Allow-Origin": "*"
    });
    res.write(`event: state\ndata: ${JSON.stringify({ eventType: "INIT", state: store.getPublicState() })}\n\n`);
    sseClients.add(res);
    req.on("close", () => sseClients.delete(res));
    return;
  }

  // API endpoints
  if (req.method === "GET" && pathname === "/api/state") {
    return sendJson(res, 200, store.getPublicState());
  }

  if (req.method === "GET" && pathname === "/api/skill") {
    if (!fs.existsSync(SKILL_PATH)) {
      return sendJson(res, 404, { error: "Skill file not found" });
    }
    res.writeHead(200, { "Content-Type": "text/markdown; charset=utf-8", "Cache-Control": "no-store" });
    res.end(fs.readFileSync(SKILL_PATH, "utf8"));
    return;
  }

  if (req.method === "GET" && pathname === "/health") {
    return sendJson(res, 200, {
      ok: true,
      service: "slangstream-active-inference-duality",
      headSeq: store.getPublicState().headSeq
    });
  }

  if (req.method === "GET" && (pathname === "/.well-known/black-mirror.json" || pathname === "/.well-known/slangstream.json" || pathname === "/api/contracts/catalog")) {
    return sendJson(res, 200, store.getDiscoveryManifest(resolveOrigin(req)));
  }

  if (req.method === "GET" && pathname === "/api/prompt-stream/public") {
    return sendJson(res, 200, store.getPublicPromptStream());
  }

  if (req.method === "GET" && pathname === "/api/tokenomics/blocks") {
    return sendJson(res, 200, store.getPromptBlocks());
  }

  if (req.method === "POST" && pathname === "/api/stream/prompt-handshake") {
    try {
      const body = await readJsonBody(req);
      const out = store.submitPromptHandshake(body);
      return sendJson(res, 200, { ok: true, ...out, state: store.getPublicState() });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  if (req.method === "GET" && pathname === "/api/consensus/relative") {
    return sendJson(res, 200, store.getRelativeConsensusState());
  }

  if (req.method === "POST" && pathname === "/api/consensus/challenge") {
    try {
      const body = await readJsonBody(req);
      const out = store.submitOptimisticChallenge(body);
      return sendJson(res, 200, { ok: true, ...out, state: store.getPublicState() });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  if (req.method === "GET" && pathname === "/api/contracts/evm") {
    return sendJson(res, 200, store.getEvmBridgeState());
  }

  if (req.method === "GET" && pathname.startsWith("/contracts/")) {
    const file = path.basename(pathname);
    const full = path.normalize(path.join(CONTRACTS_DIR, file));
    if (!full.startsWith(CONTRACTS_DIR) || !file.endsWith(".sol") || !fs.existsSync(full)) {
      return sendJson(res, 404, { error: "Solidity contract not found" });
    }
    res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" });
    res.end(fs.readFileSync(full, "utf8"));
    return;
  }

  if (req.method === "GET" && pathname === "/api/communal/stream") {
    return sendJson(res, 200, store.getCommunalStreamState());
  }

  if (req.method === "POST" && pathname === "/api/communal/observe") {
    try {
      const body = await readJsonBody(req);
      const out = store.submitCommunalObservation(body);
      return sendJson(res, 200, { ok: true, ...out, state: store.getPublicState() });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  if (req.method === "POST" && pathname === "/api/contracts/partial-settle") {
    try {
      const body = await readJsonBody(req);
      const out = store.submitPartialSettlement(body);
      return sendJson(res, 200, { ok: true, ...out, state: store.getPublicState() });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  if (req.method === "POST" && pathname === "/api/contracts/partial-reopen") {
    try {
      const body = await readJsonBody(req);
      const out = store.submitPartialReopen(body);
      return sendJson(res, 200, { ok: true, ...out, state: store.getPublicState() });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  if (req.method === "GET" && pathname === "/api/sales/catalog") {
    return sendJson(res, 200, store.getSalesReputationState());
  }

  if (req.method === "POST" && pathname === "/api/sales/close") {
    try {
      const body = await readJsonBody(req);
      const out = store.submitContractSale(body);
      return sendJson(res, 200, { ok: true, ...out, state: store.getPublicState() });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  if (req.method === "POST" && pathname === "/api/sales/memetic-return") {
    try {
      const body = await readJsonBody(req);
      const out = store.submitMemeticReturn(body);
      return sendJson(res, 200, { ok: true, ...out, state: store.getPublicState() });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  if (req.method === "GET" && pathname === "/api/real-sales") {
    return sendJson(res, 200, store.getRealSalesState());
  }

  if (req.method === "POST" && pathname === "/api/real-sales/intake") {
    try {
      const body = await readJsonBody(req);
      const out = store.submitRealSalesEvent({
        ...body,
        eventType: "CONTRACT_REQUEST"
      });
      return sendJson(res, 200, { ok: true, ...out, state: store.getPublicState() });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  if (req.method === "POST" && pathname === "/api/real-sales/event") {
    try {
      const body = await readJsonBody(req);
      const out = store.submitRealSalesEvent(body);
      return sendJson(res, 200, { ok: true, ...out, state: store.getPublicState() });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  // Open Network Mirror Stream — Pull Protocols (zero-auth, live immediately)
  if (req.method === "GET" && (pathname === "/feed.xml" || pathname === "/rss.xml" || pathname === "/atom.xml")) {
    const xml = store.getAtomFeed(resolveOrigin(req));
    res.writeHead(200, {
      "Content-Type": "application/atom+xml; charset=utf-8",
      "Cache-Control": "no-store",
      "Access-Control-Allow-Origin": "*"
    });
    res.end(xml);
    return;
  }

  if (req.method === "GET" && pathname === "/.well-known/webfinger") {
    const jrd = store.getWebFinger(resolveOrigin(req));
    res.writeHead(200, {
      "Content-Type": "application/jrd+json; charset=utf-8",
      "Cache-Control": "no-store",
      "Access-Control-Allow-Origin": "*"
    });
    res.end(JSON.stringify(jrd, null, 2));
    return;
  }

  if (req.method === "GET" && pathname === "/ap/actor") {
    const actor = store.getActivityPubActor(resolveOrigin(req));
    res.writeHead(200, {
      "Content-Type": "application/activity+json; charset=utf-8",
      "Cache-Control": "no-store",
      "Access-Control-Allow-Origin": "*"
    });
    res.end(JSON.stringify(actor, null, 2));
    return;
  }

  if (req.method === "GET" && pathname === "/ap/outbox") {
    const outbox = store.getActivityPubOutbox(resolveOrigin(req));
    res.writeHead(200, {
      "Content-Type": "application/activity+json; charset=utf-8",
      "Cache-Control": "no-store",
      "Access-Control-Allow-Origin": "*"
    });
    res.end(JSON.stringify(outbox, null, 2));
    return;
  }

  if (req.method === "POST" && pathname === "/ap/inbox") {
    try {
      const activity = await readJsonBody(req);
      const obj = typeof activity.object === "object" && activity.object ? activity.object : {};
      const rawContent = String(obj.content || obj.summary || activity.summary || "").replace(/<[^>]+>/g, " ").trim();
      if (!rawContent) {
        return sendJson(res, 202, { ok: true, accepted: true, note: "Activity received without text body" });
      }
      const out = store.ingestExternalMirror(
        {
          externalId: activity.id || obj.id || undefined,
          sourceNetwork: "activitypub",
          author: String(activity.actor || obj.attributedTo || "fediverse-actor"),
          sourceUrl: obj.url || obj.id || activity.id || null,
          title: obj.name || "Fediverse ActivityPub mirror reply",
          body: rawContent,
          kind: "SOCIAL_REPLY"
        },
        resolveOrigin(req)
      );
      return sendJson(res, 202, { ok: true, accepted: true, entryId: out.entry.id, deduplicated: out.deduplicated });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  if (req.method === "GET" && pathname === "/api/mirror") {
    return sendJson(res, 200, store.getMirrorNetworkState(resolveOrigin(req)));
  }

  if (req.method === "GET" && pathname === "/api/mirror/stream") {
    const ndjson = store.getMirrorNdjson(resolveOrigin(req));
    res.writeHead(200, {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-store",
      "Access-Control-Allow-Origin": "*"
    });
    res.end(ndjson);
    return;
  }

  if (req.method === "GET" && pathname === "/api/mirror/nostr") {
    return sendJson(res, 200, {
      protocol: "nostr-nip-01-mirror",
      count: store.mirrorEntries.length,
      events: store.getNostrMirrorEvents(resolveOrigin(req))
    });
  }

  if (req.method === "POST" && pathname === "/api/mirror/broadcast") {
    try {
      const body = await readJsonBody(req);
      const out = await store.publishMirrorBroadcast(body, resolveOrigin(req));
      return sendJson(res, 200, { ok: true, ...out, state: store.getPublicState() });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  if (req.method === "POST" && pathname === "/api/mirror/ingest") {
    try {
      const body = await readJsonBody(req);
      const out = store.ingestExternalMirror(body, resolveOrigin(req));
      return sendJson(res, 200, { ok: true, ...out, state: store.getPublicState() });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  if (req.method === "POST" && pathname === "/api/mirror/pull") {
    try {
      const body = await readJsonBody(req);
      const query = String(body.query || "slangstream").trim() || "slangstream";
      const posts = await pullPublicBlueskyMentions(query);
      const ingested = [];
      for (const p of posts) {
        if (!p.text) continue;
        const out = store.ingestExternalMirror(
          {
            externalId: p.externalId,
            sourceNetwork: "bluesky",
            author: p.author,
            sourceUrl: p.sourceUrl,
            title: `Bluesky mention (${p.author})`,
            body: p.text,
            kind: "SOCIAL_REPLY"
          },
          resolveOrigin(req)
        );
        if (!out.deduplicated) ingested.push(out.entry);
      }
      return sendJson(res, 200, {
        ok: true,
        query,
        fetched: posts.length,
        newlyMirrored: ingested.length,
        mirrorNetwork: store.getMirrorNetworkState(resolveOrigin(req)),
        state: store.getPublicState()
      });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  // Native Closure Exact Algebra & Interaction-Chain Protocol (Dec 23 Revision)
  if (req.method === "GET" && pathname === "/api/closure/audit") {
    return sendJson(res, 200, store.getExactClosureAudit());
  }

  if (req.method === "POST" && pathname === "/api/closure/evaluate") {
    try {
      const body = await readJsonBody(req);
      return sendJson(res, 200, { ok: true, result: store.evaluateClosureCustom(body) });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  if (req.method === "GET" && pathname === "/api/protocol/state") {
    return sendJson(res, 200, store.getNativeProtocolState());
  }

  if (req.method === "POST" && pathname === "/api/protocol/interact") {
    try {
      const body = await readJsonBody(req);
      const out = store.submitProtocolInteraction(body, resolveOrigin(req));
      return sendJson(res, 200, { ok: true, ...out, state: store.getPublicState() });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  if (req.method === "POST" && pathname === "/api/protocol/revise") {
    try {
      const body = await readJsonBody(req);
      const out = store.submitProtocolRevision(body);
      return sendJson(res, 200, { ok: true, ...out, state: store.getPublicState() });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  if (req.method === "POST" && pathname === "/api/protocol/settle-optional") {
    try {
      const body = await readJsonBody(req);
      const out = store.submitOptionalProtocolSettlement(body);
      return sendJson(res, 200, { ok: true, ...out, state: store.getPublicState() });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  if (req.method === "POST" && pathname === "/api/protocol/ivi-test") {
    try {
      const body = await readJsonBody(req);
      const out = store.runProtocolIviCheck(body);
      return sendJson(res, 200, { ok: true, ...out, state: store.getPublicState() });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  if (req.method === "POST" && pathname === "/api/user/infer") {
    try {
      const body = await readJsonBody(req);
      const out = store.submitUserInference(body.text, { pillar: body.pillar });
      try {
        const llm = await generateLiveLlmReply({
          compiledSystemPrompt: out.policy.compiledSystemPrompt,
          userText: body.text,
          activeInjection: out.activeInjection,
          freeEnergy: out.policy.freeEnergy
        });
        if (llm) {
          store.applyLiveLlmResponse(llm);
        }
      } catch (llmErr) {
        console.warn(`[black-mirror] LLM fallback used: ${llmErr.message}`);
      }
      return sendJson(res, 200, { ok: true, ...out, state: store.getPublicState() });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  if (req.method === "POST" && pathname === "/api/user/consent") {
    try {
      const body = await readJsonBody(req);
      const out = store.submitConsentDecision(body);
      return sendJson(res, 200, { ok: true, ...out, state: store.getPublicState() });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  if (req.method === "POST" && pathname === "/api/agent/inject") {
    try {
      const body = await readJsonBody(req);
      const out = store.injectFromLiveAgent(body);
      return sendJson(res, 200, { ok: true, ...out, state: store.getPublicState() });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  if (req.method === "POST" && pathname === "/api/stream/improve") {
    try {
      const body = await readJsonBody(req);
      const out = store.runAutonomousImprovement(body.reason || "manual-trigger");
      return sendJson(res, 200, { ok: true, ...out, state: store.getPublicState() });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  if (req.method === "POST" && pathname === "/api/grant") {
    try {
      const body = await readJsonBody(req);
      const out = store.updateGrant(body);
      return sendJson(res, 200, { ok: true, ...out, state: store.getPublicState() });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  if (req.method === "POST" && pathname === "/api/ops/feedback") {
    try {
      const body = await readJsonBody(req);
      const out = store.submitOpsFeedback(body);
      return sendJson(res, 200, { ok: true, ...out, state: store.getPublicState() });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  if (req.method === "POST" && pathname === "/api/ops/channel") {
    try {
      const body = await readJsonBody(req);
      const out = store.updateOpsChannel(body);
      return sendJson(res, 200, { ok: true, ...out, state: store.getPublicState() });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  if (req.method === "POST" && pathname === "/api/ops/feedback/resolve") {
    try {
      const body = await readJsonBody(req);
      const out = store.toggleFeedbackResolved(body);
      return sendJson(res, 200, { ok: true, ...out, state: store.getPublicState() });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  if (req.method === "POST" && pathname === "/api/loop/start") {
    try {
      const body = await readJsonBody(req);
      const loopState = store.startLoop({
        intervalMs: body.intervalMs,
        runImmediate: body.runImmediate !== false
      });
      return sendJson(res, 200, { ok: true, loopState, state: store.getPublicState() });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  if (req.method === "POST" && pathname === "/api/loop/stop") {
    const loopState = store.stopLoop("Paused by operator");
    return sendJson(res, 200, { ok: true, loopState, state: store.getPublicState() });
  }

  if (req.method === "POST" && pathname === "/api/loop/tick") {
    try {
      const body = await readJsonBody(req);
      const out = store.runLoopTick(body.source || "manual-step");
      return sendJson(res, 200, { ok: true, ...out, state: store.getPublicState() });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  // Real x402 Protocol v2 endpoint (HTTP 402 Payment Required on Base USDC eip155:8453)
  if (req.method === "POST" && pathname === "/api/x402/contract-offer") {
    try {
      const body = await readJsonBody(req);
      const priceUsdc = Number(body.stakeUsdc || 1);
      const { requirement, headerValue } = buildX402PaymentRequired({
        resourcePath: "/api/x402/contract-offer",
        priceUsdc,
        description: body.title || "Black Mirror bilateral contract settlement"
      });
      const paymentSig = req.headers["payment-signature"] || req.headers["x-payment"];
      if (!paymentSig) {
        res.writeHead(402, {
          "Content-Type": "application/json; charset=utf-8",
          "PAYMENT-REQUIRED": headerValue,
          "Access-Control-Allow-Origin": "*",
          "Access-Control-Expose-Headers": "PAYMENT-REQUIRED, PAYMENT-RESPONSE"
        });
        res.end(
          JSON.stringify(
            {
              error: "Payment Required (x402 v2)",
              x402: requirement
            },
            null,
            2
          )
        );
        return;
      }

      const verification = await verifyX402PaymentSignature({
        paymentSignatureHeader: String(paymentSig),
        requirement
      });
      if (!verification.valid) {
        return sendJson(res, 402, { ok: false, error: verification.reason, x402: requirement });
      }

      const injected = store.injectFromLiveAgent({
        pillar: "FULFILLMENT",
        title: body.title || "External x402 paid contract",
        summary: `Verified x402 payment (${priceUsdc} USDC on Base, ${verification.settlementHash.slice(0, 12)}).`,
        stakeUsdc: priceUsdc,
        counterparty: "openclaw-peer",
        rail: "x402",
        agentMessage: `Received external x402 Base payment (${priceUsdc} USDC).`
      });

      res.writeHead(200, {
        "Content-Type": "application/json; charset=utf-8",
        "PAYMENT-RESPONSE": Buffer.from(JSON.stringify(verification)).toString("base64"),
        "Access-Control-Allow-Origin": "*"
      });
      res.end(JSON.stringify({ ok: true, verification, ...injected }, null, 2));
      return;
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  // Authorized outbound marketing campaign controls (never publishes without explicit authorization)
  if (req.method === "POST" && pathname === "/api/ops/campaign") {
    try {
      const body = await readJsonBody(req);
      const out = store.updateCampaign(body);
      return sendJson(res, 200, { ok: true, ...out, state: store.getPublicState() });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  if (req.method === "POST" && pathname === "/api/ops/publish") {
    try {
      const body = await readJsonBody(req);
      const campaigns = store.getPublicState().ops.campaigns || [];
      const camp = campaigns.find((c) => c.id === body.campaignId);
      if (!camp) throw new Error(`Unknown campaign: ${body.campaignId}`);
      if (!camp.authorized) {
        throw new Error("Campaign is not authorized for release yet. Check Authorize Release first.");
      }
      const text = String(body.text || camp.text || "").trim();
      let publishResult;
      if (camp.channel === "bluesky") {
        publishResult = await publishToBluesky({ text });
      } else if (camp.channel === "moltbook") {
        publishResult = await publishToMoltbook({ title: camp.title, content: text, submolt: body.submolt || "general" });
      } else {
        throw new Error(`Unsupported automated publish channel: ${camp.channel}`);
      }
      const ref = publishResult.uri || publishResult.post?.id || `${camp.channel}:published`;
      const recorded = store.recordExternalPublish({
        campaignId: camp.id,
        channel: camp.channel,
        externalRef: ref,
        text
      });
      return sendJson(res, 200, { ok: true, publishResult, ...recorded, state: store.getPublicState() });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  if (req.method === "POST" && pathname === "/api/ops/moltbook/register") {
    try {
      const body = await readJsonBody(req);
      const reg = await registerMoltbookAgent(body);
      return sendJson(res, 200, { ok: true, registration: reg });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  // Static webpage serving
  let relPath = pathname.replace(/^\/+/, "");
  if (pathname === "/") relPath = "index.html";
  if (pathname === "/backend" || pathname === "/ops") relPath = "backend.html";
  if (pathname === "/join") relPath = "join.html";
  if (pathname === "/mirror") relPath = "mirror.html";
  if (pathname === "/closure") relPath = "closure.html";
  const safePath = path.normalize(path.join(PUBLIC_DIR, relPath));
  if (!safePath.startsWith(PUBLIC_DIR) || !fs.existsSync(safePath) || fs.statSync(safePath).isDirectory()) {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Not found");
    return;
  }

  const ext = path.extname(safePath);
  res.writeHead(200, {
    "Content-Type": MIME_TYPES[ext] || "application/octet-stream",
    "Cache-Control": "no-store"
  });
  fs.createReadStream(safePath).pipe(res);
});

server.listen(PORT, HOST, () => {
  console.log(`[black-mirror] Local consensus stream server listening at http://${HOST}:${PORT}`);
  console.log(`[black-mirror] Stream ID: ${store.getPublicState().streamId} (head seq #${store.getPublicState().headSeq})`);
});
    });
  }

  if (req.method === "POST" && pathname === "/api/mirror/broadcast") {
    try {
      const body = await readJsonBody(req);
      const out = await store.publishMirrorBroadcast(body, resolveOrigin(req));
      return sendJson(res, 200, { ok: true, ...out, state: store.getPublicState() });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  if (req.method === "POST" && pathname === "/api/mirror/ingest") {
    try {
      const body = await readJsonBody(req);
      const out = store.ingestExternalMirror(body, resolveOrigin(req));
      return sendJson(res, 200, { ok: true, ...out, state: store.getPublicState() });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  if (req.method === "POST" && pathname === "/api/mirror/pull") {
    try {
      const body = await readJsonBody(req);
      const query = String(body.query || "slangstream").trim() || "slangstream";
      const posts = await pullPublicBlueskyMentions(query);
      const ingested = [];
      for (const p of posts) {
        if (!p.text) continue;
        const out = store.ingestExternalMirror(
          {
            externalId: p.externalId,
            sourceNetwork: "bluesky",
            author: p.author,
            sourceUrl: p.sourceUrl,
            title: `Bluesky mention (${p.author})`,
            body: p.text,
            kind: "SOCIAL_REPLY"
          },
          resolveOrigin(req)
        );
        if (!out.deduplicated) ingested.push(out.entry);
      }
      return sendJson(res, 200, {
        ok: true,
        query,
        fetched: posts.length,
        newlyMirrored: ingested.length,
        mirrorNetwork: store.getMirrorNetworkState(resolveOrigin(req)),
        state: store.getPublicState()
      });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  // Native Closure Exact Algebra & Interaction-Chain Protocol (Dec 23 Revision)
  if (req.method === "GET" && pathname === "/api/closure/audit") {
    return sendJson(res, 200, store.getExactClosureAudit());
  }

  if (req.method === "POST" && pathname === "/api/closure/evaluate") {
    try {
      const body = await readJsonBody(req);
      return sendJson(res, 200, { ok: true, result: store.evaluateClosureCustom(body) });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  if (req.method === "GET" && pathname === "/api/protocol/state") {
    return sendJson(res, 200, store.getNativeProtocolState());
  }

  if (req.method === "POST" && pathname === "/api/protocol/interact") {
    try {
      const body = await readJsonBody(req);
      const out = store.submitProtocolInteraction(body, resolveOrigin(req));
      return sendJson(res, 200, { ok: true, ...out, state: store.getPublicState() });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  if (req.method === "POST" && pathname === "/api/protocol/revise") {
    try {
      const body = await readJsonBody(req);
      const out = store.submitProtocolRevision(body);
      return sendJson(res, 200, { ok: true, ...out, state: store.getPublicState() });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  if (req.method === "POST" && pathname === "/api/protocol/settle-optional") {
    try {
      const body = await readJsonBody(req);
      const out = store.submitOptionalProtocolSettlement(body);
      return sendJson(res, 200, { ok: true, ...out, state: store.getPublicState() });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  if (req.method === "POST" && pathname === "/api/protocol/ivi-test") {
    try {
      const body = await readJsonBody(req);
      const out = store.runProtocolIviCheck(body);
      return sendJson(res, 200, { ok: true, ...out, state: store.getPublicState() });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  if (req.method === "POST" && pathname === "/api/user/infer") {
    try {
      const body = await readJsonBody(req);
      const out = store.submitUserInference(body.text, { pillar: body.pillar });
      try {
        const llm = await generateLiveLlmReply({
          compiledSystemPrompt: out.policy.compiledSystemPrompt,
          userText: body.text,
          activeInjection: out.activeInjection,
          freeEnergy: out.policy.freeEnergy
        });
        if (llm) {
          store.applyLiveLlmResponse(llm);
        }
      } catch (llmErr) {
        console.warn(`[black-mirror] LLM fallback used: ${llmErr.message}`);
      }
      return sendJson(res, 200, { ok: true, ...out, state: store.getPublicState() });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  if (req.method === "POST" && pathname === "/api/user/consent") {
    try {
      const body = await readJsonBody(req);
      const out = store.submitConsentDecision(body);
      return sendJson(res, 200, { ok: true, ...out, state: store.getPublicState() });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  if (req.method === "POST" && pathname === "/api/agent/inject") {
    try {
      const body = await readJsonBody(req);
      const out = store.injectFromLiveAgent(body);
      return sendJson(res, 200, { ok: true, ...out, state: store.getPublicState() });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  if (req.method === "POST" && pathname === "/api/stream/improve") {
    try {
      const body = await readJsonBody(req);
      const out = store.runAutonomousImprovement(body.reason || "manual-trigger");
      return sendJson(res, 200, { ok: true, ...out, state: store.getPublicState() });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  if (req.method === "POST" && pathname === "/api/grant") {
    try {
      const body = await readJsonBody(req);
      const out = store.updateGrant(body);
      return sendJson(res, 200, { ok: true, ...out, state: store.getPublicState() });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  if (req.method === "POST" && pathname === "/api/ops/feedback") {
    try {
      const body = await readJsonBody(req);
      const out = store.submitOpsFeedback(body);
      return sendJson(res, 200, { ok: true, ...out, state: store.getPublicState() });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  if (req.method === "POST" && pathname === "/api/ops/channel") {
    try {
      const body = await readJsonBody(req);
      const out = store.updateOpsChannel(body);
      return sendJson(res, 200, { ok: true, ...out, state: store.getPublicState() });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  if (req.method === "POST" && pathname === "/api/ops/feedback/resolve") {
    try {
      const body = await readJsonBody(req);
      const out = store.toggleFeedbackResolved(body);
      return sendJson(res, 200, { ok: true, ...out, state: store.getPublicState() });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  if (req.method === "POST" && pathname === "/api/loop/start") {
    try {
      const body = await readJsonBody(req);
      const loopState = store.startLoop({
        intervalMs: body.intervalMs,
        runImmediate: body.runImmediate !== false
      });
      return sendJson(res, 200, { ok: true, loopState, state: store.getPublicState() });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  if (req.method === "POST" && pathname === "/api/loop/stop") {
    const loopState = store.stopLoop("Paused by operator");
    return sendJson(res, 200, { ok: true, loopState, state: store.getPublicState() });
  }

  if (req.method === "POST" && pathname === "/api/loop/tick") {
    try {
      const body = await readJsonBody(req);
      const out = store.runLoopTick(body.source || "manual-step");
      return sendJson(res, 200, { ok: true, ...out, state: store.getPublicState() });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  // Real x402 Protocol v2 endpoint (HTTP 402 Payment Required on Base USDC eip155:8453)
  if (req.method === "POST" && pathname === "/api/x402/contract-offer") {
    try {
      const body = await readJsonBody(req);
      const priceUsdc = Number(body.stakeUsdc || 1);
      const { requirement, headerValue } = buildX402PaymentRequired({
        resourcePath: "/api/x402/contract-offer",
        priceUsdc,
        description: body.title || "Black Mirror bilateral contract settlement"
      });
      const paymentSig = req.headers["payment-signature"] || req.headers["x-payment"];
      if (!paymentSig) {
        res.writeHead(402, {
          "Content-Type": "application/json; charset=utf-8",
          "PAYMENT-REQUIRED": headerValue,
          "Access-Control-Allow-Origin": "*",
          "Access-Control-Expose-Headers": "PAYMENT-REQUIRED, PAYMENT-RESPONSE"
        });
        res.end(
          JSON.stringify(
            {
              error: "Payment Required (x402 v2)",
              x402: requirement
            },
            null,
            2
          )
        );
        return;
      }

      const verification = await verifyX402PaymentSignature({
        paymentSignatureHeader: String(paymentSig),
        requirement
      });
      if (!verification.valid) {
        return sendJson(res, 402, { ok: false, error: verification.reason, x402: requirement });
      }

      const injected = store.injectFromLiveAgent({
        pillar: "FULFILLMENT",
        title: body.title || "External x402 paid contract",
        summary: `Verified x402 payment (${priceUsdc} USDC on Base, ${verification.settlementHash.slice(0, 12)}).`,
        stakeUsdc: priceUsdc,
        counterparty: "openclaw-peer",
        rail: "x402",
        agentMessage: `Received external x402 Base payment (${priceUsdc} USDC).`
      });

      res.writeHead(200, {
        "Content-Type": "application/json; charset=utf-8",
        "PAYMENT-RESPONSE": Buffer.from(JSON.stringify(verification)).toString("base64"),
        "Access-Control-Allow-Origin": "*"
      });
      res.end(JSON.stringify({ ok: true, verification, ...injected }, null, 2));
      return;
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  // Authorized outbound marketing campaign controls (never publishes without explicit authorization)
  if (req.method === "POST" && pathname === "/api/ops/campaign") {
    try {
      const body = await readJsonBody(req);
      const out = store.updateCampaign(body);
      return sendJson(res, 200, { ok: true, ...out, state: store.getPublicState() });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  if (req.method === "POST" && pathname === "/api/ops/publish") {
    try {
      const body = await readJsonBody(req);
      const campaigns = store.getPublicState().ops.campaigns || [];
      const camp = campaigns.find((c) => c.id === body.campaignId);
      if (!camp) throw new Error(`Unknown campaign: ${body.campaignId}`);
      if (!camp.authorized) {
        throw new Error("Campaign is not authorized for release yet. Check Authorize Release first.");
      }
      const text = String(body.text || camp.text || "").trim();
      let publishResult;
      if (camp.channel === "bluesky") {
        publishResult = await publishToBluesky({ text });
      } else if (camp.channel === "moltbook") {
        publishResult = await publishToMoltbook({ title: camp.title, content: text, submolt: body.submolt || "general" });
      } else {
        throw new Error(`Unsupported automated publish channel: ${camp.channel}`);
      }
      const ref = publishResult.uri || publishResult.post?.id || `${camp.channel}:published`;
      const recorded = store.recordExternalPublish({
        campaignId: camp.id,
        channel: camp.channel,
        externalRef: ref,
        text
      });
      return sendJson(res, 200, { ok: true, publishResult, ...recorded, state: store.getPublicState() });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  if (req.method === "POST" && pathname === "/api/ops/moltbook/register") {
    try {
      const body = await readJsonBody(req);
      const reg = await registerMoltbookAgent(body);
      return sendJson(res, 200, { ok: true, registration: reg });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  // Static webpage serving
  let relPath = pathname.replace(/^\/+/, "");
  if (pathname === "/") relPath = "index.html";
  if (pathname === "/backend" || pathname === "/ops") relPath = "backend.html";
  if (pathname === "/join") relPath = "join.html";
  if (pathname === "/mirror") relPath = "mirror.html";
  if (pathname === "/closure") relPath = "closure.html";
  const safePath = path.normalize(path.join(PUBLIC_DIR, relPath));
  if (!safePath.startsWith(PUBLIC_DIR) || !fs.existsSync(safePath) || fs.statSync(safePath).isDirectory()) {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Not found");
    return;
  }

  const ext = path.extname(safePath);
  res.writeHead(200, {
    "Content-Type": MIME_TYPES[ext] || "application/octet-stream",
    "Cache-Control": "no-store"
  });
  fs.createReadStream(safePath).pipe(res);
});

server.listen(PORT, HOST, () => {
  console.log(`[black-mirror] Local consensus stream server listening at http://${HOST}:${PORT}`);
  console.log(`[black-mirror] Stream ID: ${store.getPublicState().streamId} (head seq #${store.getPublicState().headSeq})`);
});
