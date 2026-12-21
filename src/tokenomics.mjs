import { sha256Hex, verifyMutualStreamToken } from "./crypto.mjs";
import { computeProtocolFeeUsdc } from "./relative_consensus.mjs";

/**
 * Stream Duality Tokenization & Minable Public Prompt-Engineering Chain.
 *
 * Implements contract-based issuance coupled to relative consensus:
 *   R_t = min(R_cap(h), k * Fee_t * (1 + alpha * |dF_t|) * tau_rel(A, B))
 *
 * Compliance invariant: Clearly labeled as a local/testnet prototype emission
 * ledger; mainnet token launch & dividend distribution remain gated behind
 * legal review and economic security audit.
 */

const PROMPT_POW_PREFIX = "0x00";
const MAX_SUPPLY = 21_000_000;
const INITIAL_BLOCK_CAP = 50; // R_cap(h=1)
const HALVING_INTERVAL = 210; // Prototype halving cadence
const EMISSION_MULTIPLIER_K = 120; // k: token units per USDC protocol fee before alignment & trust weighting
const ALIGNMENT_ALPHA = 8.0; // alpha: epistemic Free Energy reduction multiplier

function minePromptWorkDigest(seedInput) {
  let nonce = 0;
  while (nonce < 50000) {
    const digest = sha256Hex(`${seedInput}:${nonce}`);
    if (digest.startsWith(PROMPT_POW_PREFIX)) {
      return { nonce, workDigest: digest };
    }
    nonce += 1;
  }
  return { nonce, workDigest: sha256Hex(`${seedInput}:fallback`) };
}

export function computeEpochCap(height) {
  const halvings = Math.floor(Math.max(0, height - 1) / HALVING_INTERVAL);
  return +Math.max(0.01, INITIAL_BLOCK_CAP / Math.pow(2, halvings)).toFixed(4);
}

/**
 * Contract-based duality emission formula:
 *   R_t = min(R_cap(h), k * Fee_t * (1 + alpha * |dF_t|) * tau_rel(A, B))
 */
export function computeBlockReward(height, surpriseReduction = 0, { feeUsdc = 0.18, tauRel = 0.72 } = {}) {
  const cap = computeEpochCap(height);
  const fee = Math.max(0.01, Number(feeUsdc) || 0.05);
  const deltaF = Math.max(0, Number(surpriseReduction) || 0);
  const trust = Math.max(0, Math.min(1, Number(tauRel) ?? 0.5));
  const raw = EMISSION_MULTIPLIER_K * fee * (1 + ALIGNMENT_ALPHA * deltaF) * trust;
  return +Math.min(cap, Math.max(0, raw)).toFixed(4);
}

/**
 * Mines a verifiable Proof-of-Prompt-Inference block onto the public stream
 * of prompt engineering whenever a co-signed MutualStreamToken advances
 * prompt alignment (ΔF < 0) or closes a bilateral contract settlement.
 */
export function minePromptEngineeringBlock({
  keyring,
  prevBlockHash,
  height,
  frame,
  mutualToken,
  policy,
  publicPromptEntry,
  relativeConsensus,
  stakeUsdc = 0,
  reason
}) {
  const tokenCheck = verifyMutualStreamToken(keyring, mutualToken);
  if (!tokenCheck.valid) {
    return {
      mined: false,
      reason: "MutualStreamToken lacks valid dual Ed25519 co-signatures"
    };
  }

  const surpriseReduction = Math.max(0, +(frame.freeEnergyBefore - frame.freeEnergyAfter).toFixed(4));
  const feeUsdc = computeProtocolFeeUsdc(stakeUsdc);
  const tauRel = relativeConsensus?.tauRel ?? 0.65;
  const epochCap = computeEpochCap(height);

  const seed = [
    prevBlockHash,
    height,
    frame.hash,
    mutualToken.dualityDigest,
    policy.version,
    surpriseReduction,
    tauRel
  ].join("|");

  const { nonce, workDigest } = minePromptWorkDigest(seed);
  const rewardUnits = computeBlockReward(height, surpriseReduction, { feeUsdc, tauRel });

  const blockBody = {
    height,
    minedAt: new Date().toISOString(),
    prevBlockHash,
    streamSeq: frame.seq,
    frameHash: frame.hash,
    triggerKind: frame.kind,
    reason: reason || frame.kind,
    promptPolicyVersion: policy.version,
    promptPolicyHashA: mutualToken.promptPolicyHashA,
    promptPolicyHashB: mutualToken.promptPolicyHashB,
    dualityDigest: mutualToken.dualityDigest,
    coSigners: tokenCheck.verifiedSigners,
    freeEnergyBefore: frame.freeEnergyBefore,
    freeEnergyAfter: frame.freeEnergyAfter,
    surpriseReduction,
    publicPromptEntryId: publicPromptEntry?.id || null,
    relativeConsensus: relativeConsensus || { tauRel, tauRelBps: Math.round(tauRel * 10000) },
    proofOfUsefulInference: {
      difficultyPrefix: PROMPT_POW_PREFIX,
      nonce,
      workDigest
    },
    emission: {
      symbol: "SLANG-PROTO",
      status: "testnet-prototype-pending-legal-audit",
      rewardUnits,
      epochCap,
      feeUsdc,
      tauRel,
      formulaParams: {
        k: EMISSION_MULTIPLIER_K,
        alpha: ALIGNMENT_ALPHA
      },
      halvingEpoch: Math.floor(Math.max(0, height - 1) / HALVING_INTERVAL) + 1,
      allocation: {
        promptMinerAgent: +(rewardUnits * 0.55).toFixed(4),
        counterpartyPeer: +(rewardUnits * 0.25).toFixed(4),
        humanGroundingAnchor: +(rewardUnits * 0.2).toFixed(4)
      }
    }
  };

  const blockHash = sha256Hex(blockBody);
  return {
    mined: true,
    block: { ...blockBody, blockHash }
  };
}

/**
 * Computes live Stream Duality Tokenization progress toward a minable
 * cryptocurrency on the public stream of prompt engineering.
 */
export function computeTokenizationProgress({
  keyring,
  mutualToken,
  promptBlocks,
  publicPromptStream,
  settlements,
  policy,
  externalParticipants
}) {
  const tokenCheck = verifyMutualStreamToken(keyring, mutualToken);
  const totalSupplyMinted = +promptBlocks
    .reduce((acc, b) => acc + (b.emission?.rewardUnits || 0), 0)
    .toFixed(4);
  const totalSurpriseReduced = +promptBlocks
    .reduce((acc, b) => acc + (b.surpriseReduction || 0), 0)
    .toFixed(4);
  const handshakes = publicPromptStream.filter((e) => e.kind === "PROMPT_HANDSHAKE").length;

  const milestones = [
    {
      id: "MUTUAL_TOKEN",
      label: "1. Co-Signed Mutual Stream Tokens",
      status: tokenCheck.valid ? "complete" : "stalled",
      score: tokenCheck.valid ? 20 : 0,
      detail: tokenCheck.valid
        ? `Dual Ed25519 co-signed (${tokenCheck.verifiedSigners.join(" ⇄ ")}) · window [${mutualToken.seqWindow.join("..")}]`
        : "Waiting for dual co-signed stream token"
    },
    {
      id: "PUBLIC_PROMPT_STREAM",
      label: "2. Public Prompt-Engineering Stream",
      status: publicPromptStream.length >= 2 ? "complete" : publicPromptStream.length > 0 ? "in_progress" : "stalled",
      score: publicPromptStream.length >= 2 ? 20 : publicPromptStream.length > 0 ? 10 : 0,
      detail: `${publicPromptStream.length} sanitized public prompt entries · policy v${policy.version} · ${handshakes} dual handshake${handshakes === 1 ? "" : "s"}`
    },
    {
      id: "PROMPT_MINING",
      label: "3. Proof-of-Prompt-Inference Mining",
      status: promptBlocks.length > 0 ? "complete" : "stalled",
      score: promptBlocks.length > 0 ? 20 : 0,
      detail: `${promptBlocks.length} mined block${promptBlocks.length === 1 ? "" : "s"} · ${totalSupplyMinted.toFixed(2)} SLANG-PROTO · ΣΔF=${totalSurpriseReduced.toFixed(2)}`
    },
    {
      id: "CONTRACT_BACKING",
      label: "4. Cross-Agent Settlement Backing",
      status: settlements.length > 0 && externalParticipants > 0 ? "complete" : settlements.length > 0 ? "in_progress" : "stalled",
      score: settlements.length > 0 && externalParticipants > 0 ? 20 : settlements.length > 0 ? 12 : 0,
      detail: `${settlements.length} mined x402/Base NFT receipt${settlements.length === 1 ? "" : "s"} · ${externalParticipants} external participant${externalParticipants === 1 ? "" : "s"}`
    },
    {
      id: "MAINNET_GATE",
      label: "5. On-Chain Mainnet Token Gate",
      status: "stalled",
      score: 0,
      detail: "Gated: requires Base ERC-20 verifier contract, economic audit, and legal review before mainnet emission"
    }
  ];

  const readinessPercent = milestones.reduce((s, m) => s + m.score, 0);
  const currentHeight = promptBlocks.length;
  const currentHalvingEpoch = Math.floor(currentHeight / HALVING_INTERVAL) + 1;
  const nextBlockBaseReward = computeBlockReward(currentHeight + 1, 0.05);

  return {
    symbol: "SLANG-PROTO",
    networkStatus: "local-prototype-ledger",
    complianceGate: "pending-legal-and-economic-audit",
    maxSupply: MAX_SUPPLY,
    halvingInterval: HALVING_INTERVAL,
    currentHeight,
    currentHalvingEpoch,
    totalSupplyMinted,
    nextBlockBaseReward,
    totalSurpriseReduced,
    readinessPercent,
    mutualTokenValid: tokenCheck.valid,
    mutualTokenCoSigners: tokenCheck.verifiedSigners,
    dualityDigest: mutualToken?.dualityDigest || null,
    promptPolicyHashA: mutualToken?.promptPolicyHashA || null,
    promptPolicyHashB: mutualToken?.promptPolicyHashB || null,
    publicPromptStreamCount: publicPromptStream.length,
    handshakesCount: handshakes,
    milestones,
    recentBlocks: promptBlocks.slice(-12).reverse(),
    recentPublicPrompts: publicPromptStream.slice(-12).reverse()
  };
}
