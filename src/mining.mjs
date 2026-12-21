import { sha256Hex, shortHex, verifySignature } from "./crypto.mjs";

/**
 * Consent-Stream Minable Settlement Engine.
 *
 * Converts bilaterally signed user-agent consent frames into verifiable,
 * minable settlement receipts with deterministic Proof-of-Consented-Inference
 * work digests and interoperable Base ERC-721 / x402 settlement metadata.
 */

const POW_PREFIX = "0x00"; // Fast local verifiable digest (avg ~256 SHA-256 rounds)

function mineConsentWorkDigest(seedInput) {
  let nonce = 0;
  while (nonce < 50000) {
    const digest = sha256Hex(`${seedInput}:${nonce}`);
    if (digest.startsWith(POW_PREFIX)) {
      return { nonce, workDigest: digest };
    }
    nonce += 1;
  }
  return { nonce, workDigest: sha256Hex(`${seedInput}:fallback`) };
}

export function mineConsentSettlement({
  keyring,
  frame,
  injection,
  policy,
  grant,
  equalViewCommitment,
  openPathway,
  nextTokenId
}) {
  // 1. Verify all Ed25519 signatures on the consent frame
  const verifiedActors = (frame.signatures || [])
    .filter((s) => verifySignature(keyring, s, frame.hash))
    .map((s) => s.actorId);

  const hasHumanRoot = verifiedActors.includes("user-root");
  const hasLiveAgent = verifiedActors.includes("live-agent");
  const hasPeer = verifiedActors.some((a) => a !== "user-root" && a !== "live-agent");

  const grantVerified = Boolean(
    grant &&
      grant.active &&
      grant.signature &&
      verifySignature(keyring, grant.signature, grant.grantHash) &&
      (injection?.stakeUsdc ?? 0) <= grant.humanCosignAboveUsdc
  );

  const explicitHumanConsensus = hasHumanRoot && hasLiveAgent && verifiedActors.length >= 2;
  const delegatedBoundedConsensus = grantVerified && hasLiveAgent && hasPeer;
  const validConsensus = explicitHumanConsensus || delegatedBoundedConsensus;

  if (!validConsensus) {
    return {
      mined: false,
      reason: "Settlement lacks verified bilateral user-root co-sign or valid bounded DelegationGrant"
    };
  }

  const authorizationMode = explicitHumanConsensus
    ? "explicit-human-cosign"
    : "delegated-grant-bounded";

  // 2. Compute Proof-of-Consented-Inference work digest bound to chain + prompt version
  const seed = [
    frame.streamId,
    frame.seq,
    frame.prevHash,
    frame.hash,
    policy.version,
    frame.freeEnergyAfter,
    equalViewCommitment?.commitmentHash || "0x0"
  ].join("|");

  const { nonce, workDigest } = mineConsentWorkDigest(seed);

  // 3. Calculate deterministic mining credit from surprise reduction + bilateral closure
  const surpriseReduction = Math.max(0, +(frame.freeEnergyBefore - frame.freeEnergyAfter).toFixed(3));
  const stakeBonus = injection?.stakeUsdc ? Math.min(10, +(injection.stakeUsdc * 0.25).toFixed(2)) : 1.5;
  const miningCredit = +(10 + surpriseReduction * 120 + stakeBonus).toFixed(2);

  // 4. Construct interoperable Base ERC-721 + x402 settlement receipt carrying the open relativity pathway
  const tokenId = nextTokenId;
  const contractAddr = "0xB1aCk00000000000000000000000000000008453";
  const nftUri = `eip155:8453/erc721/${contractAddr}/${tokenId}`;
  const x402Ref = `x402://base/${shortHex(workDigest, 12)}`;
  const publicOrigin = (process.env.BM_PUBLIC_URL || "https://www.slangstream.com").replace(/\/$/, "");

  const pathwayMeta = {
    contractId: openPathway?.contractId || injection?.contractId || "ctr-slang-001",
    settledRatioAfter: openPathway?.settledRatioAfter ?? 1,
    remainingOpenRatio: openPathway?.remainingOpenRatio ?? 0,
    relativityFrameHash: openPathway?.relativityFrameHash || frame.hash,
    communalStreamUrl: `${publicOrigin}/api/communal/stream`,
    partialReopenUrl: `${publicOrigin}/api/contracts/partial-reopen`,
    memeticReturnUrl: `${publicOrigin}/api/sales/memetic-return`
  };

  const settlement = {
    settlementId: `settle-${tokenId}`,
    tokenId,
    minedAt: new Date().toISOString(),
    streamId: frame.streamId,
    frameSeq: frame.seq,
    frameHash: frame.hash,
    prevHash: frame.prevHash,
    pillar: injection?.pillar || frame.pillar || "FULFILLMENT",
    counterparty: injection?.counterparty || "openclaw-peer",
    stakeUsdc: injection?.stakeUsdc ?? 0,
    authorizationMode,
    promptPolicyVersion: policy.version,
    freeEnergyBefore: frame.freeEnergyBefore,
    freeEnergyAfter: frame.freeEnergyAfter,
    surpriseReduction,
    verifiedSigners: verifiedActors,
    equalViewCommitment: equalViewCommitment
      ? {
          commitmentHash: equalViewCommitment.commitmentHash,
          streamDistributionHash: equalViewCommitment.streamDistributionHash,
          userDistributionHash: equalViewCommitment.userDistributionHash,
          viewAlignment: equalViewCommitment.viewAlignment
        }
      : null,
    openRelativityPathway: pathwayMeta,
    proofOfConsentWork: {
      difficultyPrefix: POW_PREFIX,
      nonce,
      workDigest
    },
    miningReward: {
      creditUnits: miningCredit,
      split: {
        liveAgent: +(miningCredit * 0.6).toFixed(2),
        counterpartyPeer: +(miningCredit * 0.25).toFixed(2),
        stagedDividendPool: +(miningCredit * 0.15).toFixed(2)
      },
      dividendStatus: "proposed-staged-pending-legal-review"
    },
    interoperableRefs: {
      nftUri,
      x402Ref,
      erc721Metadata: {
        name: `SlangStream Contract Receipt #${tokenId}`,
        description: `Verifiable active-inference contract settlement (${injection?.pillar || "CONTRACT"}) carrying its Equal-View Commitment and open relativity continuation pathway.`,
        external_url: publicOrigin,
        attributes: [
          { trait_type: "Pillar", value: injection?.pillar || "FULFILLMENT" },
          { trait_type: "Authorization", value: authorizationMode },
          { trait_type: "Prompt Policy Version", value: `v${policy.version}` },
          { trait_type: "Free Energy After", value: frame.freeEnergyAfter },
          { trait_type: "Surprise Reduction", value: surpriseReduction },
          { trait_type: "Stake USDC", value: injection?.stakeUsdc ?? 0 },
          { trait_type: "Stream Seq", value: frame.seq },
          { trait_type: "Frame Hash", value: frame.hash },
          { trait_type: "Work Digest", value: workDigest },
          { trait_type: "Equal-View Commitment", value: equalViewCommitment?.commitmentHash || "genesis" },
          { trait_type: "Relativity Frame", value: pathwayMeta.relativityFrameHash },
          { trait_type: "Open Remaining Ratio", value: pathwayMeta.remainingOpenRatio }
        ]
      }
    }
  };

  return { mined: true, settlement };
}
