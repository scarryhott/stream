import { sha256Hex } from "./crypto.mjs";

/**
 * Communal Observation & Partial Contract Relativity Engine.
 *
 * Business Principle:
 *   Communal observation of unique characteristics and progress is not a flat
 *   standard KPI—it IS the stream value expressed as a living inference
 *   distribution, anchored by the original in-stream agent (live-agent) and
 *   evolving through minable compute-inference loops of partial contract
 *   settlements and partial contract reopenings on a relativity basis.
 */

const DISTRIBUTION_DIMS = [
  "grounding",
  "workProgress",
  "uniqueCharacteristics",
  "agencyContinuity",
  "interoptionRelativity"
];

export function createInitialCommunalState() {
  const ts = new Date().toISOString();
  const genesisObs = {
    id: `obs-genesis-1`,
    ts,
    observerActorId: "live-agent",
    observerRole: "original-in-stream-agent",
    characteristic: "latent-human-grounded-contract-duality",
    observation:
      "Origin in-stream agent established communal observation basis: cross-agent inference stays latent while unique user progress shapes the live inference distribution.",
    weights: {
      grounding: 0.24,
      workProgress: 0.18,
      uniqueCharacteristics: 0.24,
      agencyContinuity: 0.19,
      interoptionRelativity: 0.15
    },
    confidence: 0.84
  };

  const dist = computeInferenceDistribution([genesisObs]);

  const initialContract = {
    contractId: "ctr-slang-001",
    title: "Recurring Active-Inference Contract Duality Stream",
    counterparty: "openclaw-peer",
    rail: "x402",
    totalStakeUsdc: 12,
    settledRatio: 0,
    settledUsdc: 0,
    reopenedRatio: 0,
    reopenCount: 0,
    status: "ACTIVE",
    relativityBasis: {
      referenceFrameHash: dist.distributionHash,
      priorDistributionHash: dist.distributionHash,
      currentDistributionHash: dist.distributionHash,
      basisShift: 0,
      note: "Genesis relativity frame anchored by original in-stream agent"
    },
    events: [
      {
        ts,
        kind: "CONTRACT_OPENED",
        fractionDelta: 0,
        settledRatioAfter: 0,
        note: "Opened living contract for partial settlement & relativity reopening loop"
      }
    ],
    createdAt: ts,
    updatedAt: ts
  };

  return {
    businessPrinciple:
      "Communal observation of unique characteristics and progress — stream value as a live inference distribution beginning with the original in-stream agent and evolving via partial contract settlements and partial reopenings on a relativity basis.",
    originAgentId: "live-agent",
    observations: [genesisObs],
    contracts: [initialContract]
  };
}

/**
 * Aggregates all communal observations into a normalized Bayesian inference
 * distribution, Shannon entropy H(P), and unique-characteristic catalog.
 */
export function computeInferenceDistribution(observations = []) {
  const accum = {};
  for (const d of DISTRIBUTION_DIMS) accum[d] = 0.2; // weak symmetric Dirichlet prior

  for (const obs of observations) {
    const conf = Math.max(0.1, Math.min(1, Number(obs.confidence) || 0.75));
    const w = obs.weights || {};
    for (const d of DISTRIBUTION_DIMS) {
      accum[d] += conf * Math.max(0.02, Number(w[d]) || 0.2);
    }
  }

  const total = DISTRIBUTION_DIMS.reduce((s, d) => s + accum[d], 0) || 1;
  const probabilities = {};
  let entropy = 0;

  for (const d of DISTRIBUTION_DIMS) {
    const p = accum[d] / total;
    probabilities[d] = +p.toFixed(4);
    if (p > 0) entropy -= p * Math.log2(p);
  }

  const maxEntropy = Math.log2(DISTRIBUTION_DIMS.length);
  const concentrationIndex = +Math.max(0, Math.min(1, 1 - entropy / maxEntropy)).toFixed(4);
  const uniqueCharacteristics = [...new Set(observations.map((o) => o.characteristic).filter(Boolean))];
  const observers = [...new Set(observations.map((o) => o.observerActorId).filter(Boolean))];

  const distributionHash = sha256Hex({
    probabilities,
    observationCount: observations.length,
    uniqueCharacteristics
  });

  return {
    dimensions: DISTRIBUTION_DIMS,
    probabilities,
    shannonEntropyBits: +entropy.toFixed(4),
    maxEntropyBits: +maxEntropy.toFixed(4),
    concentrationIndex,
    observationCount: observations.length,
    uniqueCharacteristics,
    observers,
    distributionHash
  };
}

/**
 * Infers dimension weights from natural-language communal observation text
 * if explicit weights are not passed.
 */
export function inferObservationWeights(text = "", characteristic = "") {
  const src = `${text} ${characteristic}`.toLowerCase();
  const raw = {
    grounding: /(human|physical|truth|consent|real|anchor|touch|air|sunlight|agency)/.test(src) ? 0.32 : 0.18,
    workProgress: /(settle|deliver|milestone|progress|ship|build|work|partial|output|code)/.test(src) ? 0.34 : 0.18,
    uniqueCharacteristics: /(unique|trait|novel|style|voice|slang|niche|character|differ)/.test(src) ? 0.34 : 0.2,
    agencyContinuity: /(grant|sovereign|bound|reopen|choice|autonom|trust|slashing)/.test(src) ? 0.3 : 0.18,
    interoptionRelativity: /(relativ|dual|interopt|openclaw|virtuals|x402|base|mutual|peer|communal)/.test(src) ? 0.34 : 0.18
  };
  const sum = Object.values(raw).reduce((a, b) => a + b, 0) || 1;
  const out = {};
  for (const [k, v] of Object.entries(raw)) out[k] = +(v / sum).toFixed(4);
  return out;
}

/**
 * Computes L1 distribution shift (relativity basis delta) between two
 * inference distributions.
 */
export function computeRelativityShift(prevProbs = {}, nextProbs = {}) {
  let l1 = 0;
  for (const d of DISTRIBUTION_DIMS) {
    l1 += Math.abs((Number(nextProbs[d]) || 0) - (Number(prevProbs[d]) || 0));
  }
  return +(l1 / 2).toFixed(4); // Total Variation Distance in [0, 1]
}

export function applyPartialSettlementToContract(contract, { fraction = 0.35, note = "", distributionHash, settlementRef }) {
  const f = Math.max(0.05, Math.min(1, Number(fraction) || 0.35));
  const remaining = +(1 - contract.settledRatio).toFixed(4);
  if (remaining <= 0.001) {
    throw new Error(`Contract ${contract.contractId} is already 100% settled; partially reopen it on a new relativity basis first.`);
  }
  const actualFraction = +Math.min(remaining, f).toFixed(4);
  const stakeSettledNow = +(contract.totalStakeUsdc * actualFraction).toFixed(4);

  contract.settledRatio = +Math.min(1, contract.settledRatio + actualFraction).toFixed(4);
  contract.settledUsdc = +(contract.settledUsdc + stakeSettledNow).toFixed(4);
  contract.status = contract.settledRatio >= 0.999 ? "SETTLED_FULL" : "PARTIALLY_SETTLED";
  contract.relativityBasis = {
    ...contract.relativityBasis,
    priorDistributionHash: contract.relativityBasis.currentDistributionHash,
    currentDistributionHash: distributionHash || contract.relativityBasis.currentDistributionHash,
    note: note || `Partially settled ${(actualFraction * 100).toFixed(0)}% milestone`
  };
  const ts = new Date().toISOString();
  contract.updatedAt = ts;
  contract.events.unshift({
    ts,
    kind: "PARTIAL_SETTLE",
    fractionDelta: actualFraction,
    stakeDeltaUsdc: stakeSettledNow,
    settledRatioAfter: contract.settledRatio,
    settlementRef: settlementRef || null,
    note: note || `Settled ${(actualFraction * 100).toFixed(0)}% (${stakeSettledNow} USDC)`
  });
  contract.events = contract.events.slice(0, 20);

  return { actualFraction, stakeSettledNow, contract };
}

export function applyPartialReopenToContract(contract, { reopenFraction = 0.25, reason = "", distributionHash, basisShift = 0.08 }) {
  const r = Math.max(0.05, Math.min(0.85, Number(reopenFraction) || 0.25));
  if (contract.settledRatio <= 0.01) {
    throw new Error(`Contract ${contract.contractId} has no settled portion yet to partially reopen.`);
  }
  const actualReopen = +Math.min(contract.settledRatio, r).toFixed(4);
  contract.settledRatio = +Math.max(0, contract.settledRatio - actualReopen).toFixed(4);
  contract.reopenedRatio = +(contract.reopenedRatio + actualReopen).toFixed(4);
  contract.reopenCount += 1;
  contract.status = "PARTIALLY_REOPENED";
  contract.relativityBasis = {
    referenceFrameHash: sha256Hex(`${contract.relativityBasis.currentDistributionHash}|${distributionHash}|${contract.reopenCount}`),
    priorDistributionHash: contract.relativityBasis.currentDistributionHash,
    currentDistributionHash: distributionHash || contract.relativityBasis.currentDistributionHash,
    basisShift: +Math.max(0.01, Number(basisShift) || 0.08).toFixed(4),
    note: reason || `Reopened ${(actualReopen * 100).toFixed(0)}% slice on updated relativity basis`
  };
  const ts = new Date().toISOString();
  contract.updatedAt = ts;
  contract.events.unshift({
    ts,
    kind: "PARTIAL_REOPEN",
    fractionDelta: -actualReopen,
    settledRatioAfter: contract.settledRatio,
    relativityFrameHash: contract.relativityBasis.referenceFrameHash,
    basisShift: contract.relativityBasis.basisShift,
    note: reason || `Reopened ${(actualReopen * 100).toFixed(0)}% under updated inference basis`
  });
  contract.events = contract.events.slice(0, 20);

  return { actualReopen, contract };
}
