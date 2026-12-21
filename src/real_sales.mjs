import { sha256Hex } from "./crypto.mjs";

/**
 * Real-World Sales Data & Open-Stream Feedback Loop.
 *
 * Strictly separated from local simulated/test peers: records ONLY genuine
 * external sales encounters (outbound pitches, inbound /join contract requests,
 * real prospect objections, replies, and real closed/settled contracts) so the
 * open, incomplete stream evolves from outside truth rather than closed rules.
 */

export const REAL_SALES_EVENT_TYPES = [
  "OUTREACH_SENT",
  "PROSPECT_REPLY",
  "OBJECTION",
  "CONTRACT_REQUEST",
  "REAL_SETTLEMENT",
  "DEAL_LOST"
];

export function createRealSalesEvent({
  eventType = "OUTREACH_SENT",
  channel = "bluesky",
  prospect = "",
  summary = "",
  objection = "",
  budgetUsdc = null,
  wantsReputationPathing = false,
  contact = "",
  direction = "need_fulfillment"
}) {
  const normalizedType = String(eventType || "").toUpperCase();
  if (!REAL_SALES_EVENT_TYPES.includes(normalizedType)) {
    throw new Error(`Invalid real sales eventType. Must be one of: ${REAL_SALES_EVENT_TYPES.join(", ")}`);
  }
  const cleanSummary = String(summary || "").trim();
  const cleanObjection = String(objection || "").trim();
  if (!cleanSummary && !cleanObjection) {
    throw new Error("Provide a summary or real prospect objection");
  }

  const body = {
    id: `rs-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    ts: new Date().toISOString(),
    eventType: normalizedType,
    channel: String(channel || "direct").trim().toLowerCase(),
    prospect: String(prospect || "anonymous").trim(),
    contact: String(contact || "").trim() || null,
    direction: direction === "offer_capability" ? "offer_capability" : "need_fulfillment",
    summary: cleanSummary || cleanObjection,
    objection: cleanObjection || null,
    budgetUsdc: budgetUsdc !== null && budgetUsdc !== "" && !Number.isNaN(Number(budgetUsdc))
      ? Math.max(0, Number(budgetUsdc))
      : null,
    wantsReputationPathing: Boolean(wantsReputationPathing),
    status: normalizedType === "CONTRACT_REQUEST" ? "NEW_LEAD" : "LOGGED"
  };

  return {
    ...body,
    eventHash: sha256Hex(body)
  };
}

export function summarizeRealSalesData(events = []) {
  const counts = {
    outreachSent: 0,
    prospectReplies: 0,
    objections: 0,
    contractRequests: 0,
    realSettlements: 0,
    dealsLost: 0
  };

  let realSettledVolumeUsdc = 0;
  const objectionCounts = new Map();
  const channelCounts = new Map();

  for (const ev of events) {
    if (ev.eventType === "OUTREACH_SENT") counts.outreachSent += 1;
    if (ev.eventType === "PROSPECT_REPLY") counts.prospectReplies += 1;
    if (ev.eventType === "OBJECTION") counts.objections += 1;
    if (ev.eventType === "CONTRACT_REQUEST") counts.contractRequests += 1;
    if (ev.eventType === "REAL_SETTLEMENT") {
      counts.realSettlements += 1;
      realSettledVolumeUsdc += Number(ev.budgetUsdc) || 0;
    }
    if (ev.eventType === "DEAL_LOST") counts.dealsLost += 1;

    channelCounts.set(ev.channel, (channelCounts.get(ev.channel) || 0) + 1);
    if (ev.objection) {
      const key = ev.objection.trim().slice(0, 96);
      objectionCounts.set(key, (objectionCounts.get(key) || 0) + 1);
    }
  }

  const topObjections = [...objectionCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([text, count]) => ({ text, count }));

  const byChannel = [...channelCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([channel, count]) => ({ channel, count }));

  const openRequests = events
    .filter((e) => e.eventType === "CONTRACT_REQUEST")
    .slice(-20)
    .reverse();

  return {
    truthBoundary: "real-external-sales-only",
    totalEvents: events.length,
    counts,
    realSettledVolumeUsdc: +realSettledVolumeUsdc.toFixed(2),
    replyRatePercent: counts.outreachSent > 0
      ? Math.round((counts.prospectReplies / counts.outreachSent) * 100)
      : null,
    closeRatePercent: counts.contractRequests > 0
      ? Math.round((counts.realSettlements / counts.contractRequests) * 100)
      : null,
    topObjections,
    byChannel,
    openRequests,
    recentEvents: events.slice(-25).reverse()
  };
}
