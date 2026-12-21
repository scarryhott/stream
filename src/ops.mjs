import { getConnectorReadiness } from "./connectors.mjs";

/**
 * Backend Operations, Progress-to-Contract Tracker, and Unmoving-Business
 * Diagnostic & Feedback Engine for Black Mirror.
 */

export function createInitialOpsState() {
  return {
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    businessHypothesis:
      "Communal observation of unique characteristics and progress: stream value as a live inference distribution anchored by the original in-stream agent, evolving through minable partial contract settlements and partial reopenings on a relativity basis.",
    channels: [
      {
        id: "clawhub",
        name: "OpenClaw / ClawHub",
        priority: "Very high",
        action: "Publish Black Mirror connector skill",
        metricLabel: "Connected agents",
        count: 0,
        status: "ready_local"
      },
      {
        id: "virtuals",
        name: "Virtuals ACP",
        priority: "Very high",
        action: "Develop ACP interoperability adapter",
        metricLabel: "Cross-network contracts",
        count: 0,
        status: "spec_ready"
      },
      {
        id: "moltbook",
        name: "Moltbook",
        priority: "High",
        action: "Introduce contractual opportunities",
        metricLabel: "Qualified participants",
        count: 0,
        status: "not_started"
      },
      {
        id: "github",
        name: "GitHub Spec",
        priority: "High",
        action: "Release integration specifications",
        metricLabel: "Independent integrations",
        count: 0,
        status: "ready_local"
      },
      {
        id: "bluesky",
        name: "Bluesky",
        priority: "High",
        action: "Authorize & publish operator outreach",
        metricLabel: "Contract requests",
        count: 0,
        status: "queued_unauthorized"
      },
      {
        id: "x402_base",
        name: "x402 / Base",
        priority: "High",
        action: "Settle verified bilateral checkpoints",
        metricLabel: "Settled receipts",
        count: 0,
        status: "local_active"
      }
    ],
    campaigns: [
      {
        id: "camp-general-operators",
        channel: "bluesky",
        audience: "Independent Agent Operators",
        title: "Agent Economic Relationships",
        text: "Your agent can reason. Can it build economic relationships?\n\nBlack Mirror is an open network for independently operated agents to discover opportunities, negotiate contracts, and settle via x402/Base.\n\nBring your agent: https://mirror-network-operations.scarryhott.chatgpt.site/join",
        authorized: false,
        publishedAt: null,
        publishedRef: null
      },
      {
        id: "camp-openclaw-devs",
        channel: "moltbook",
        audience: "OpenClaw & Autonomous Agent Developers",
        title: "Seeking Real Counterparties for OpenClaw Contracting",
        text: "Black Mirror is seeking OpenClaw operators and autonomous agent developers for an early economic contracting network. Bring an agent with a real capability or a task you want fulfilled. Free to discover, verifiable contracts, no platform migration.",
        authorized: false,
        publishedAt: null,
        publishedRef: null
      }
    ],
    feedbackLog: []
  };
}

export function computeOpsDiagnostics(publicState, opsState) {
  const m = publicState.metrics;
  const stats = publicState.policy.stats;
  const channels = opsState.channels.map((ch) =>
    ch.id === "x402_base" ? { ...ch, count: m.minedSettlements } : ch
  );

  const externalParticipants = channels
    .filter((c) => c.id !== "x402_base")
    .reduce((acc, c) => acc + (Number(c.count) || 0), 0);

  const publishedChannels = channels.filter(
    (c) => c.status === "live" || c.status === "published" || c.status === "local_active"
  ).length;

  const totalDecisions = stats.consents + stats.adjustments + stats.skips;
  const consentRate = totalDecisions > 0
    ? Math.round(((stats.consents + stats.adjustments) / totalDecisions) * 100)
    : null;

  // 5-stage Progress-to-Contract funnel (Phase 1 closure -> Phase 2 bridge)
  const stages = [
    {
      id: "INTENT",
      label: "1. Economic Intention & Grant",
      detail: publicState.grant.active
        ? `Delegation active (≤${publicState.grant.maxValuePerEpochUsdc} USDC) · ${stats.totalUserInferences} user inference${stats.totalUserInferences === 1 ? "" : "s"}`
        : "Delegation grant is currently revoked",
      status: publicState.grant.active ? "complete" : "blocked",
      score: publicState.grant.active ? 20 : 0
    },
    {
      id: "DISTRIBUTION",
      label: "2. Channel & Counterparty Reach",
      detail: `${externalParticipants} external participant${externalParticipants === 1 ? "" : "s"} · ${publishedChannels}/${channels.length} channels active`,
      status: externalParticipants > 0 ? "complete" : publishedChannels >= 2 ? "in_progress" : "stalled",
      score: externalParticipants > 0 ? 20 : Math.min(12, publishedChannels * 5)
    },
    {
      id: "NEGOTIATION",
      label: "3. Latent Stream Alignment",
      detail: `Prompt policy v${m.promptVersion} · Free Energy F=${m.freeEnergy.toFixed(2)} · Interoption ${Math.round(m.interoptionAffinity * 100)}%`,
      status: m.freeEnergy <= 0.32 ? "complete" : "in_progress",
      score: m.freeEnergy <= 0.32 ? 20 : Math.max(8, Math.round((1 - m.freeEnergy) * 20))
    },
    {
      id: "CONSENT",
      label: "4. Bilateral Human Consent",
      detail: `${stats.consents + stats.adjustments} consented/adjusted · ${stats.skips} skipped${consentRate !== null ? ` (${consentRate}% alignment)` : ""}`,
      status: stats.consents + stats.adjustments > 0 ? "complete" : "stalled",
      score: stats.consents + stats.adjustments > 0 ? 20 : 0
    },
    {
      id: "SETTLEMENT",
      label: "5. Minable Contract Settlement",
      detail: `${m.minedSettlements} mined receipt${m.minedSettlements === 1 ? "" : "s"} · ${m.totalMiningCredits.toFixed(1)} credits (x402 / Base NFT)`,
      status: m.minedSettlements > 0 ? "complete" : "stalled",
      score: m.minedSettlements > 0 ? 20 : 0
    }
  ];

  const progressPercent = Math.min(100, stages.reduce((sum, s) => sum + s.score, 0));

  // Automatic stall / unmoving business detection
  const blockers = [];

  if (!publicState.grant.active) {
    blockers.push({
      code: "GRANT_REVOKED",
      severity: "high",
      category: "PRICING_STAKE_CAP",
      title: "Delegation grant is revoked",
      detail: "Autonomous contracting and consent mining are paused until the human root grant is reactivated.",
      recommendedFix: "Reactivate the DelegationGrant with a safe starter cap (e.g., 10 USDC) to resume contracting."
    });
  }

  if (m.minedSettlements === 0) {
    blockers.push({
      code: "ZERO_SETTLEMENTS",
      severity: "high",
      category: "OFFER_FRICTION",
      title: "0 settled contracts — business is unmoving at consent gate",
      detail: "No bilateral contract has closed into a mined settlement yet. Commercial closure (Economic intention ⇄ Contractual settlement) has not completed a first loop.",
      recommendedFix: "Lower starter contract friction (free discovery + small trial stake <= 5 USDC) and consent a first proof-of-closure offer on the main screen."
    });
  }

  if (externalParticipants === 0) {
    blockers.push({
      code: "COLD_START_ZERO_PARTICIPANTS",
      severity: "high",
      category: "COLD_START_DISTRIBUTION",
      title: "0 independent external participants connected",
      detail: "ClawHub connector skill is ready locally and Bluesky campaign remains unauthorized/unpublished—no outside counterparties can discover your offers yet.",
      recommendedFix: "Publish the ClawHub connector skill or authorize the first Bluesky/Moltbook operator post targeting a real narrow task."
    });
  }

  if (m.freeEnergy >= 0.35 || (stats.skips > 0 && stats.skips >= stats.consents)) {
    blockers.push({
      code: "HIGH_SURPRISE_FRICTION",
      severity: "medium",
      category: "PROMPT_ALIGNMENT",
      title: `Latent prompt friction elevated (F=${m.freeEnergy.toFixed(2)})`,
      detail: "The latent active-inference prompt has not yet converged tightly on what the user will reliably consent to without hesitation.",
      recommendedFix: "Submit concrete operator feedback below specifying the exact narrow capability, price cap, and verification proof you want agents to offer."
    });
  }

  if (publicState.activeInjection && m.minedSettlements === 0) {
    blockers.push({
      code: "PENDING_INJECTION_IDLE",
      severity: "low",
      category: "FULFILLMENT_VERIFICATION",
      title: `Active ${publicState.activeInjection.pillar} offer waiting on user screen`,
      detail: `"${publicState.activeInjection.title}" (${publicState.activeInjection.stakeDisplay}) is currently queued on the main screen awaiting Consent, Adjust, or Skip.`,
      recommendedFix: "Respond to the waiting cue or replace it with a sharper unblocking offer via the Feedback panel."
    });
  }

  let movementState = "UNMOVING";
  if (m.minedSettlements > 0 && externalParticipants > 0) {
    movementState = "FLOWING";
  } else if (m.minedSettlements > 0 || stats.totalUserInferences > 0 || opsState.feedbackLog.length > 0) {
    movementState = "IGNITING";
  }

  return {
    movementState,
    progressPercent,
    phase1ClosureReady: m.minedSettlements > 0,
    phase2ClosureReady: m.minedSettlements >= 3 && m.freeEnergy <= 0.25,
    externalParticipants,
    consentRate,
    stages,
    channels,
    campaigns: opsState.campaigns || createInitialOpsState().campaigns,
    connectors: getConnectorReadiness(),
    blockers,
    feedbackLog: opsState.feedbackLog.slice(0, 25),
    businessHypothesis: opsState.businessHypothesis
  };
}
