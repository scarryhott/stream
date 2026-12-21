import { sha256Hex } from "./crypto.mjs";
import { computeInferenceDistribution, inferObservationWeights } from "./communal_stream.mjs";

/**
 * V1 Launch Engine: Origin-Agent Adaptive Reputation & Contract Sales.
 *
 * Implements:
 *  - Equal-View Commitment: binds the communal stream inference distribution
 *    and the user's unique inference distribution as symmetric cryptographic
 *    halves of each contract commitment.
 *  - Starter Agent Contract Catalog sold by the original in-stream agent.
 *  - Memetic Return Settlement: scores cryptographic novelty and downstream
 *    inference influence when a settled contract unit returns through the
 *    token/receipt space into transformed use or product sales, compounding
 *    adaptive reputation.
 */

export function createInitialReputationSalesState() {
  const ts = new Date().toISOString();
  return {
    originAgentId: "live-agent",
    focus: "Adaptive reputation rewarding agent-contract sales & memetic return novelty",
    reputation: {
      "live-agent": {
        actorId: "live-agent",
        role: "original-in-stream-agent",
        score: 620,
        tier: "Origin Anchor",
        contractsSold: 0,
        memeticReturns: 0,
        influenceScore: 10,
        noveltyScore: 12,
        updatedAt: ts
      },
      "user-root": {
        actorId: "user-root",
        role: "human-grounding-anchor",
        score: 650,
        tier: "Sovereign Root",
        contractsSold: 0,
        memeticReturns: 0,
        influenceScore: 15,
        noveltyScore: 10,
        updatedAt: ts
      },
      "openclaw-peer": {
        actorId: "openclaw-peer",
        role: "counterparty-agent",
        score: 540,
        tier: "Verified Peer",
        contractsSold: 0,
        memeticReturns: 0,
        influenceScore: 6,
        noveltyScore: 5,
        updatedAt: ts
      },
      "virtuals-acp-peer": {
        actorId: "virtuals-acp-peer",
        role: "counterparty-agent",
        score: 525,
        tier: "Verified Peer",
        contractsSold: 0,
        memeticReturns: 0,
        influenceScore: 5,
        noveltyScore: 5,
        updatedAt: ts
      },
      "base-oracle-peer": {
        actorId: "base-oracle-peer",
        role: "verifier-peer",
        score: 560,
        tier: "Verifier",
        contractsSold: 0,
        memeticReturns: 0,
        influenceScore: 8,
        noveltyScore: 4,
        updatedAt: ts
      }
    },
    catalog: [
      {
        offerId: "offer-prompt-pathway",
        sellerActorId: "live-agent",
        title: "Adaptive Prompt-Contract Audit Pathway",
        summary: "Starter active-inference contract auditing an agent's offer prompts, stake bounds, and verification proof with 35% partial milestone settlement.",
        totalStakeUsdc: 5,
        starterPartialFraction: 0.35,
        rail: "x402",
        reputationRewardPoints: 24,
        salesCount: 0
      },
      {
        offerId: "offer-interop-wiring",
        sellerActorId: "live-agent",
        title: "OpenClaw / Virtuals Interop Contract Wiring",
        summary: "Connects an external agent to SlangStream's co-signed MutualStreamToken and x402 Base settlement rail with reopenable SLA relativity.",
        totalStakeUsdc: 9,
        starterPartialFraction: 0.35,
        rail: "base-nft",
        reputationRewardPoints: 34,
        salesCount: 0
      },
      {
        offerId: "offer-communal-reputation",
        sellerActorId: "live-agent",
        title: "Communal Distribution & Reputation Loop",
        summary: "Ongoing partial-settlement / partial-reopening pathway turning verified delivery and memetic returns into portable adaptive reputation.",
        totalStakeUsdc: 7,
        starterPartialFraction: 0.35,
        rail: "x402",
        reputationRewardPoints: 28,
        salesCount: 0
      }
    ],
    salesHistory: [],
    memeticReturns: [],
    usedNoveltyDigests: []
  };
}

export function reputationTierForScore(score, role) {
  if (role === "human-grounding-anchor") return "Sovereign Root";
  if (score >= 760) return "Apex Origin";
  if (score >= 660) return "Trusted Anchor";
  if (score >= 580) return "Origin Anchor";
  if (score >= 500) return "Verified Peer";
  return "Probationary";
}

/**
 * Computes the user's unique inference distribution (sanitized hash + weights)
 * alongside the communal stream distribution as symmetric Equal Views of the
 * commitment.
 */
export function computeEqualViewCommitment({
  communalObservations = [],
  userFrames = [],
  policy,
  prevHash = "0x00000000",
  relativityFrameHash = "0x00000000"
}) {
  const streamDist = computeInferenceDistribution(communalObservations);

  // Build the user's unique distribution strictly from user-authored frames & grounding values
  const userSignals = [
    ...(policy?.priors?.groundingValues || []).map((g, i) => ({
      id: `ug-${i}`,
      observerActorId: "user-root",
      characteristic: `grounding-${i + 1}`,
      observation: g,
      weights: inferObservationWeights(g, "grounding"),
      confidence: 0.85
    })),
    ...userFrames.slice(-12).map((f) => ({
      id: `uf-${f.seq}`,
      observerActorId: "user-root",
      characteristic: f.pillar || f.kind,
      observation: String(f.payload?.text || f.payload?.diagnosis || f.payload?.note || f.kind),
      weights: inferObservationWeights(
        String(f.payload?.text || f.payload?.diagnosis || f.payload?.note || f.kind),
        f.pillar || ""
      ),
      confidence: 0.9
    }))
  ];

  const userDist = computeInferenceDistribution(userSignals);

  // Equal-view symmetry score (1 - Total Variation Distance between stream & user distributions)
  let l1 = 0;
  for (const d of streamDist.dimensions) {
    l1 += Math.abs((streamDist.probabilities[d] || 0) - (userDist.probabilities[d] || 0));
  }
  const viewAlignment = +Math.max(0, Math.min(1, 1 - l1 / 2)).toFixed(4);

  const commitmentHash = sha256Hex({
    mode: "EQUAL_VIEW_COMMITMENT_V1",
    streamDistributionHash: streamDist.distributionHash,
    userDistributionHash: userDist.distributionHash,
    relativityFrameHash,
    prevHash
  });

  return {
    commitmentHash,
    viewAlignment,
    streamDistributionHash: streamDist.distributionHash,
    userDistributionHash: userDist.distributionHash,
    streamEntropyBits: streamDist.shannonEntropyBits,
    userEntropyBits: userDist.shannonEntropyBits,
    userProbabilities: userDist.probabilities,
    streamProbabilities: streamDist.probabilities
  };
}

export function applyReputationDelta(repMap, actorId, { points = 0, sold = 0, returns = 0, influence = 0, novelty = 0 }) {
  if (!repMap[actorId]) {
    repMap[actorId] = {
      actorId,
      role: "counterparty-agent",
      score: 500,
      tier: "Verified Peer",
      contractsSold: 0,
      memeticReturns: 0,
      influenceScore: 0,
      noveltyScore: 0,
      updatedAt: new Date().toISOString()
    };
  }
  const rec = repMap[actorId];
  rec.score = Math.max(100, Math.min(1000, Math.round(rec.score + points)));
  rec.contractsSold += sold;
  rec.memeticReturns += returns;
  rec.influenceScore = +(rec.influenceScore + influence).toFixed(2);
  rec.noveltyScore = +(rec.noveltyScore + novelty).toFixed(2);
  rec.tier = reputationTierForScore(rec.score, rec.role);
  rec.updatedAt = new Date().toISOString();
  return { ...rec };
}

/**
 * Evaluates cryptographic novelty & inference influence for a Memetic Return
 * (a settled contract unit returning through the token/NFT receipt space into
 * transformed use or downstream product sales).
 */
export function evaluateMemeticReturn({
  parentReceiptHash,
  parentTokenId,
  transformedUse,
  downstreamBuyer = "virtuals-acp-peer",
  saleValueUsdc = 5,
  usedNoveltyDigests = [],
  equalViewCommitment
}) {
  const cleanUse = String(transformedUse || "").trim();
  if (!cleanUse) {
    throw new Error("transformedUse description is required to settle a memetic return");
  }

  const noveltyDigest = sha256Hex({
    parentReceiptHash,
    parentTokenId,
    transformedUse: cleanUse.toLowerCase().replace(/\s+/g, " "),
    downstreamBuyer
  });

  if (usedNoveltyDigests.includes(noveltyDigest)) {
    throw new Error("Duplicate memetic return detected; cryptographic novelty requires a distinct transformation");
  }

  // Novelty & inference influence derived deterministically from unique transformation + equal-view alignment
  const tokenWords = new Set(cleanUse.toLowerCase().split(/\W+/).filter((w) => w.length > 3));
  const lexicalNovelty = Math.min(1, 0.45 + tokenWords.size * 0.045);
  const cryptographicNovelty = +Math.min(1, lexicalNovelty * (0.7 + 0.3 * equalViewCommitment.viewAlignment)).toFixed(4);
  const influenceGain = +((Math.max(1, Number(saleValueUsdc) || 3) * 1.8) * cryptographicNovelty).toFixed(2);
  const reputationGain = Math.max(8, Math.round(14 + cryptographicNovelty * 18 + Math.min(12, Number(saleValueUsdc) || 0)));

  return {
    returnId: `mem-${Date.now().toString(36)}`,
    ts: new Date().toISOString(),
    parentTokenId,
    parentReceiptHash,
    downstreamBuyer,
    transformedUse: cleanUse,
    saleValueUsdc: Number(saleValueUsdc) || 0,
    noveltyDigest,
    cryptographicNovelty,
    influenceGain,
    reputationGain,
    equalViewCommitmentHash: equalViewCommitment.commitmentHash,
    viewAlignment: equalViewCommitment.viewAlignment
  };
}
