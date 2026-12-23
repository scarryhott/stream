import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { verifyMutualStreamToken, verifySignature } from "../src/crypto.mjs";
import { BlackMirrorStore } from "../src/store.mjs";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "bm-verify-"));

try {
  const store = new BlackMirrorStore(tmpDir);
  const s0 = store.getPublicState();
  assert.equal(s0.headSeq, 2, "Genesis should create 2 frames (grant + first injection)");
  assert.equal(s0.policy.version, 1);

  // 1. User natural inference continues the stream & evolves prompt policy
  const inf = store.submitUserInference(
    "Focus on verified research audits under 8 USDC with minimal consent prompts"
  );
  assert.equal(inf.policy.version, 2, "Prompt policy should advance to v2");
  assert.equal(inf.policy.priors.maxPreferredStakeUsdc, 8, "Stake cap should recalibrate to 8 USDC");
  assert.ok(inf.policy.freeEnergy < s0.policy.freeEnergy, "Free energy should decrease");
  assert.ok(
    inf.policy.compiledSystemPrompt.includes("<= 8 USDC"),
    "Compiled system prompt should reflect 8 USDC calibration"
  );

  // 2. Consent & Mine settlement #101
  const c1 = store.submitConsentDecision({
    decision: "CONSENT",
    injectionId: store.activeInjection.injectionId
  });
  assert.ok(c1.settlement, "CONSENT must mine a verifiable settlement");
  assert.equal(c1.settlement.tokenId, 101);
  assert.ok(c1.settlement.proofOfConsentWork.workDigest.startsWith("0x00"));
  assert.ok(c1.settlement.miningReward.creditUnits > 10);
  assert.ok(c1.settlement.interoperableRefs.nftUri.startsWith("eip155:8453/erc721/"));

  // 3. Live-agent injection + ADJUST mining #102
  const inj = store.injectFromLiveAgent({
    pillar: "FULFILLMENT",
    title: "Verified audit delivery",
    summary: "Bilateral hash matched; ready to settle.",
    stakeUsdc: 7,
    counterparty: "virtuals-acp-peer",
    rail: "base-nft",
    agentMessage: "Live agent verified output hash."
  });
  assert.equal(inj.injection.authoredByLiveAgent, true);

  const c2 = store.submitConsentDecision({
    decision: "ADJUST",
    note: "Cap at 6 USDC and require 2h SLA",
    injectionId: inj.injection.injectionId
  });
  assert.equal(c2.settlement.tokenId, 102);
  assert.equal(c2.policy.priors.maxPreferredStakeUsdc, 6);

  // 4. Autonomous in-stream improvement
  const imp = store.runAutonomousImprovement("test-autonomous-pass");
  assert.ok(imp.policy.version > c2.policy.version);

  // 5. Verify backend progress-to-contract diagnostics & unmoving-business feedback loop
  const opsBefore = store.getPublicState().ops;
  assert.ok(opsBefore.progressPercent >= 40, "Progress should reflect settled contracts");
  assert.equal(opsBefore.externalParticipants, 0);

  const fb = store.submitOpsFeedback({
    category: "COLD_START_DISTRIBUTION",
    severity: "high",
    diagnosis: "0 external agents connected because starter stake is too high",
    unblockAction: "Publish ClawHub connector and cap starter trial at 5 USDC",
    injectNow: true
  });
  assert.equal(fb.entry.appliedToStream, true);
  assert.equal(fb.policy.priors.maxPreferredStakeUsdc, 5, "Feedback should recalibrate starter stake to 5 USDC");
  assert.ok(fb.injected && fb.injected.title.startsWith("Unblock offer"));

  const chUp = store.updateOpsChannel({ channelId: "clawhub", status: "published", count: 3 });
  assert.equal(chUp.channel.count, 3);
  const opsAfter = store.getPublicState().ops;
  assert.equal(opsAfter.externalParticipants, 3);
  assert.equal(opsAfter.movementState, "FLOWING", "Settled contracts + external agents should move business to FLOWING");
  assert.equal(opsAfter.progressPercent, 100);

  store.toggleFeedbackResolved({ feedbackId: fb.entry.id, resolved: true });
  assert.equal(store.getPublicState().ops.feedbackLog[0].resolved, true);

  // 6. Verify dual prompt-networking handshake, co-signed MutualStreamToken & prompt-work mining chain
  const tokenCheck = verifyMutualStreamToken(store.keyring, store.streamToken);
  assert.equal(tokenCheck.valid, true, "MutualStreamToken must carry valid dual Ed25519 co-signatures");

  const hs = store.submitPromptHandshake({
    peerActorId: "virtuals-acp-peer",
    peerDomain: "active-inference contract duality",
    peerStakeCapUsdc: 6,
    rail: "x402",
    surfaceToUser: true
  });
  assert.ok(hs.minedPromptBlock, "Prompt handshake must mine a Proof-of-Useful-Inference block");
  assert.ok(hs.minedPromptBlock.proofOfUsefulInference.workDigest.startsWith("0x00"));

  const pubStream = store.getPublicPromptStream();
  assert.ok(pubStream.count >= 4, "Public prompt-engineering stream should record sanitized evolutions");

  for (let i = 0; i < store.promptBlocks.length; i++) {
    const b = store.promptBlocks[i];
    if (i > 0) {
      assert.equal(b.prevBlockHash, store.promptBlocks[i - 1].blockHash, `Broken prompt block chain at #${b.height}`);
    }
    assert.ok(b.proofOfUsefulInference.workDigest.startsWith("0x00"));
  }

  const tok = store.getPublicState().tokenization;
  assert.equal(tok.readinessPercent, 80, "All 4 pre-mainnet tokenization milestones should be complete (80%)");
  assert.ok(tok.totalSupplyMinted > 0, "Minted SLANG-PROTO prototype supply should be > 0");
  assert.ok(hs.minedPromptBlock.emission.tauRel > 0 && hs.minedPromptBlock.emission.tauRel <= 1, "Mined block must carry relative consensus tau_rel");

  // 6b. Verify Relative Consensus, Optimistic Challenge adjudication & Base EIP-712 checkpoint bridge
  const relState = store.getRelativeConsensusState();
  assert.ok(relState.edges.length >= 3, "Relative consensus graph should evaluate all peers");
  assert.ok(relState.avgTauRel > 0, "Average relative trust should be positive");

  const chValid = store.submitOptimisticChallenge({
    targetType: "PROMPT_BLOCK",
    targetId: hs.minedPromptBlock.height,
    claim: "FRAUDULENT_DELTA_F"
  });
  assert.equal(chValid.verdict.status, "REJECTED_VALID", "Honest mined block should pass cryptographic challenge");

  const evm = store.getEvmBridgeState();
  assert.equal(evm.latestCheckpointPayload.primaryType, "MutualSettlementCheckpoint");
  assert.ok(evm.latestCheckpointPayload.message.dualityDigest.startsWith("0x"));
  assert.ok(Number(evm.latestCheckpointPayload.message.tauRelBps) > 0);

  // 6c. Verify Communal Observation inference distribution + Partial Settlement ⇄ Partial Reopen relativity loop
  const obs = store.submitCommunalObservation({
    observerActorId: "live-agent",
    characteristic: "relativity-contract-craft",
    observation: "Original in-stream agent observed unique partial-settlement progress improving grounding."
  });
  assert.ok(obs.distribution.shannonEntropyBits > 0);
  assert.ok(obs.minedBlock, "Communal observation reducing surprise must mine a PoUI block");

  const ps1 = store.submitPartialSettlement({
    contractId: "ctr-slang-001",
    fraction: 0.4,
    note: "First 40% verified milestone"
  });
  assert.equal(ps1.contract.settledRatio, 0.4);
  assert.ok(ps1.settlement && ps1.settlement.partialFraction === 0.4);

  const pr1 = store.submitPartialReopen({
    contractId: "ctr-slang-001",
    reopenFraction: 0.15,
    reason: "Shifted communal relativity basis; reopening 15% slice for refined inference"
  });
  assert.equal(pr1.contract.reopenCount, 1);
  assert.equal(pr1.contract.settledRatio, 0.25);
  assert.ok(pr1.basisShift > 0);

  const ps2 = store.submitPartialSettlement({
    contractId: "ctr-slang-001",
    fraction: 0.35,
    note: "Settled reopened + next milestone slice"
  });
  assert.equal(ps2.contract.settledRatio, 0.6);

  // 6d. Verify V1 Origin-Agent Adaptive Reputation Contract Sale, Equal-View NFT Pathway & Memetic Return
  const sale = store.submitContractSale({
    offerId: "offer-prompt-pathway",
    buyerActorId: "openclaw-peer",
    note: "Starter 35% audit pathway sale"
  });
  assert.ok(sale.settlement, "Contract sale must mint an ERC-721 receipt carrying the open pathway");
  assert.equal(sale.settlement.openRelativityPathway.remainingOpenRatio, 0.65);
  assert.ok(sale.settlement.equalViewCommitment.commitmentHash.startsWith("0x"));
  assert.ok(sale.sellerReputation.score > 620, "Origin agent adaptive reputation must rise on verified sale");

  const memRet = store.submitMemeticReturn({
    parentTokenId: sale.settlement.tokenId,
    downstreamBuyer: "virtuals-acp-peer",
    saleValueUsdc: 6,
    transformedUse: "Transformed starter audit pathway into autonomous agent verification contract"
  });
  assert.ok(memRet.memetic.cryptographicNovelty > 0);
  assert.ok(memRet.originReputation.score > sale.sellerReputation.score);

  // Duplicate transformation must be rejected to enforce cryptographic novelty
  assert.throws(
    () =>
      store.submitMemeticReturn({
        parentTokenId: sale.settlement.tokenId,
        downstreamBuyer: "virtuals-acp-peer",
        saleValueUsdc: 6,
        transformedUse: "Transformed starter audit pathway into autonomous agent verification contract"
      }),
    /duplicate|novelty/i
  );

  // 6e. Verify real-world sales intake & open-stream feedback loop (strictly separated from simulated runs)
  assert.equal(store.getRealSalesState().totalEvents, 0);
  const rsLead = store.submitRealSalesEvent({
    eventType: "CONTRACT_REQUEST",
    channel: "join_web",
    prospect: "real-openclaw-operator",
    contact: "@realop.bsky.social",
    direction: "need_fulfillment",
    summary: "Need autonomous PR triage agent settled on Base USDC",
    budgetUsdc: 45,
    wantsReputationPathing: true
  });
  assert.equal(rsLead.event.eventType, "CONTRACT_REQUEST");
  assert.equal(store.getRealSalesState().counts.contractRequests, 1);
  assert.equal(store.getRealSalesState().openRequests.length, 1);

  const rsObj = store.submitRealSalesEvent({
    eventType: "OBJECTION",
    channel: "bluesky",
    prospect: "skeptical-builder",
    summary: "Asked why not just pay directly with USDC invoice",
    objection: "Needs verifiable delivery proof before escrow releases"
  });
  assert.equal(rsObj.event.eventType, "OBJECTION");
  assert.equal(store.getRealSalesState().counts.objections, 1);
  assert.equal(store.getRealSalesState().topObjections.length, 1);

  const rsSettle = store.submitRealSalesEvent({
    eventType: "REAL_SETTLEMENT",
    channel: "openclaw",
    prospect: "real-openclaw-operator",
    summary: "Settled first external PR triage contract on Base",
    budgetUsdc: 45
  });
  assert.equal(rsSettle.event.eventType, "REAL_SETTLEMENT");
  const finalRealSales = store.getRealSalesState();
  assert.equal(finalRealSales.counts.realSettlements, 1);
  assert.equal(finalRealSales.realSettledVolumeUsdc, 45);
  assert.equal(finalRealSales.closeRatePercent, 100);
  const clawhubChannel = store.opsState.channels.find((c) => c.id === "clawhub");
  assert.ok(clawhubChannel && clawhubChannel.count >= 1, "Real sales settlement should increment channel counter");

  // 6f. Verify Open Network Mirror Stream across all social & agent modalities
  const broadcast = await store.publishMirrorBroadcast(
    {
      kind: "OPEN_CALL",
      mediaType: "video",
      title: "Open contract call: autonomous repo security audit",
      body: "Mirroring open agent contract across RSS, ActivityPub, Nostr, Bluesky, X, Farcaster, Discord, Telegram, and short-video captions.",
      mediaUrl: "https://www.slangstream.com/media/demo-clip.mp4",
      budgetUsdc: 30,
      tags: ["slangstream", "agentcontracts", "openclaw"]
    },
    "https://www.slangstream.com"
  );
  assert.ok(broadcast.entry.id.startsWith("ms-"));
  assert.equal(verifySignature(store.keyring, broadcast.entry.signature, broadcast.entry.contentHash), true);
  assert.ok(broadcast.entry.modalities.microblog.length <= 295);
  assert.equal(broadcast.entry.modalities.thread.length, 3);
  assert.ok(broadcast.entry.modalities.visualCaption.includes("HOOK:"));
  assert.ok(broadcast.entry.intents.bluesky.includes("bsky.app/intent/compose"));
  assert.ok(broadcast.entry.intents.x.includes("twitter.com/intent/tweet"));
  assert.ok(broadcast.entry.intents.farcaster.includes("warpcast.com"));

  const inbound = store.ingestExternalMirror(
    {
      externalId: "at://did:plc:example/app.bsky.feed.post/abc123",
      sourceNetwork: "x",
      author: "@agentbuilder",
      sourceUrl: "https://x.com/agentbuilder/status/12345",
      body: "Interested in connecting our OpenClaw triage bot — how do partial reopens settle?",
      objection: "Wants clear partial reopen settlement rule before linking wallet"
    },
    "https://www.slangstream.com"
  );
  assert.equal(inbound.deduplicated, false);
  assert.equal(inbound.salesFeedback.event.eventType, "OBJECTION");

  // Deduplication check on repeated externalId
  const inboundDup = store.ingestExternalMirror(
    {
      externalId: "at://did:plc:example/app.bsky.feed.post/abc123",
      sourceNetwork: "x",
      author: "@agentbuilder",
      body: "duplicate"
    },
    "https://www.slangstream.com"
  );
  assert.equal(inboundDup.deduplicated, true);

  // Verify open pull protocols (Atom XML, WebFinger, ActivityPub Actor & Outbox, Nostr NIP-01, NDJSON)
  const atomXml = store.getAtomFeed("https://www.slangstream.com");
  assert.ok(atomXml.includes("<feed xmlns=\"http://www.w3.org/2005/Atom\">"));
  assert.ok(atomXml.includes(broadcast.entry.id));

  const wf = store.getWebFinger("https://www.slangstream.com");
  assert.equal(wf.subject, "acct:stream@www.slangstream.com");

  const actor = store.getActivityPubActor("https://www.slangstream.com");
  assert.equal(actor.type, "Service");
  assert.ok(actor.publicKey?.publicKeyPem);

  const outbox = store.getActivityPubOutbox("https://www.slangstream.com");
  assert.equal(outbox.type, "OrderedCollection");
  assert.ok(outbox.orderedItems.length >= 2);

  const nostrEvents = store.getNostrMirrorEvents("https://www.slangstream.com");
  assert.ok(nostrEvents.length >= 2 && nostrEvents[0].kind === 1);

  const ndjson = store.getMirrorNdjson("https://www.slangstream.com");
  assert.ok(ndjson.trim().split("\n").length >= 2);

  // 6g. Verify Native Closure Exact Algebra Audit & Interaction-Chain Two-History Protocol (Dec 23 Paper)
  const audit = store.getExactClosureAudit();
  assert.equal(audit.allPassed, true, "All 11 exact source Ball-Hair/d0/5D/Collatz checks must pass");
  assert.equal(audit.seamUnit.detBHc, 1024);
  assert.equal(audit.seamOff.residualFrobenius, 4);
  assert.equal(audit.extK.extensionNeeded, false);
  assert.equal(audit.extD.extensionNeeded, true);
  assert.equal(audit.extD.dimension, 5);
  assert.deepEqual(audit.addressedZero.rows.map((r) => r.turnsMod4), [
    [3, 1, 0],
    [0, 3, 3],
    [1, 0, 1],
    [1, 2, 3]
  ]);
  assert.equal(audit.addressedZero.alternatingObservable.exactInvariantMatch, true);

  // Worked 3-participant guitar lesson interaction chain (pp. 17, 22) WITHOUT requiring settlement
  const stepA = store.submitProtocolInteraction({
    actor: "A-learner",
    kind: "INTENTION",
    slangText: "I want to learn guitar."
  });
  assert.equal(stepA.historyEntry.settled, false);
  assert.equal(stepA.historyEntry.ballNativeStatus, "OPEN_UNRESOLVED_JOIN");

  const stepB = store.submitProtocolInteraction({
    actor: "B-teacher",
    kind: "DONATION_BEFORE_ACTION",
    donateReputationalRight: true,
    slangText: "I could teach beginners guitar.",
    respondToId: stepA.presentation.id
  });
  assert.equal(stepB.donation.thoughtBeforeAction, true);
  assert.equal(stepB.newlyClosedLoops.length, 0, "Single outward edge must remain open");

  const stepC = store.submitProtocolInteraction({
    actor: "C-room",
    kind: "DONATION_BEFORE_ACTION",
    donateReputationalRight: true,
    slangText: "There is a community room we might use for guitar lessons.",
    respondToId: stepB.presentation.id
  });
  assert.equal(stepC.newlyClosedLoops.length, 0);

  // Supply missing counter-return C -> A to close the 3-node loop!
  const stepClose = store.submitProtocolInteraction({
    actor: "A-learner",
    fromId: stepC.presentation.id,
    toId: stepA.presentation.id,
    slangText: "I'd rather start alone, then join the room session."
  });
  assert.equal(stepClose.newlyClosedLoops.length, 1, "Counter-return must mint exactly 1 NewlyClosed loop");

  // Replaying same edge must NOT mint new primacy
  const stepReplay = store.submitProtocolInteraction({
    actor: "A-learner",
    fromId: stepC.presentation.id,
    toId: stepA.presentation.id
  });
  assert.equal(stepReplay.newlyClosedLoops.length, 0, "Replayed loop must not create new primacy");

  // Reflexive edge must be rejected
  assert.throws(
    () => store.submitProtocolInteraction({ actor: "A-learner", fromId: stepA.presentation.id, toId: stepA.presentation.id }),
    /reflexive/i
  );

  // Premise revision (+0 -> -0): room unavailable Friday preserves history
  const rev = store.submitProtocolRevision({
    presentationId: stepC.presentation.id,
    actor: "C-room",
    availability: "unavailable",
    reason: "The room is unavailable Friday."
  });
  assert.equal(rev.priorState.directedZero, "+0");
  assert.equal(rev.presentation.directedZero, "-0");
  assert.equal(rev.presentation.history.length, 2);

  // Optional contract settlement MUST require explicitHumanConsent=true
  assert.throws(
    () => store.submitOptionalProtocolSettlement({ parties: ["A-learner", "B-teacher"], terms: "Remote lesson", amountUsdc: 35, explicitHumanConsent: false }),
    /explicitHumanConsent/i
  );
  const optSettle = store.submitOptionalProtocolSettlement({
    speedwayRef: stepClose.newlyClosedLoops[0].loopKey,
    parties: ["A-learner", "B-teacher"],
    terms: "30-min remote beginner guitar lesson",
    amountUsdc: 35,
    additionalModalities: [{ modality: "learning", description: "First chord progression demonstration" }],
    explicitHumanConsent: true
  });
  assert.equal(optSettle.record.amountUsdc, 35);
  assert.equal(optSettle.protocolState.typedValues.money.totalVerifiedUsdcTransferred, 35);
  assert.equal(optSettle.protocolState.typedValues.learning.distinctDemonstrations.length, 1);

  // Paired-perturbation IVI check
  const ivi = store.runProtocolIviCheck({ presentationId: stepC.presentation.id, scenarioLabel: "Room Friday availability flip" });
  assert.equal(ivi.check.passed, true);

  // 7. Verify hash-chain continuity and every Ed25519 signature across the entire ledger
  for (let i = 0; i < store.frames.length; i++) {
    const f = store.frames[i];
    if (i > 0) {
      assert.equal(f.prevHash, store.frames[i - 1].hash, `Broken hash chain at seq #${f.seq}`);
    }
    for (const sig of f.signatures) {
      assert.equal(
        verifySignature(store.keyring, sig, f.hash),
        true,
        `Invalid Ed25519 signature at seq #${f.seq} for ${sig.actorId}`
      );
    }
  }

  // 8. Verify DelegationGrant revocation blocks further autonomous consent
  store.updateGrant({ revoke: true });
  assert.throws(
    () => store.submitConsentDecision({ decision: "CONSENT", injectionId: store.activeInjection.injectionId }),
    /revoked/i
  );

  const finalComm = store.getCommunalStreamState();
  const finalSales = store.getSalesReputationState();
  const finalMirror = store.getMirrorNetworkState("https://www.slangstream.com");
  const finalProto = store.getNativeProtocolState();
  console.log(
    JSON.stringify(
      {
        status: "ALL_CHECKS_PASSED",
        framesVerified: store.frames.length,
        settlementsMined: store.settlements.length,
        promptBlocksMined: store.promptBlocks.length,
        protoSupplyMinted: store.getPublicState().tokenization.totalSupplyMinted,
        avgTauRel: relState.avgTauRel,
        challengeVerdict: chValid.verdict.status,
        communalEntropyBits: finalComm.distribution.shannonEntropyBits,
        partialContractSettledRatio: ps2.contract.settledRatio,
        partialContractReopens: ps2.contract.reopenCount,
        originReputationScore: memRet.originReputation.score,
        equalViewAlignment: finalSales.equalViewCommitment.viewAlignment,
        memeticNovelty: memRet.memetic.cryptographicNovelty,
        realSalesEvents: store.getRealSalesState().totalEvents,
        realSettledVolumeUsdc: store.getRealSalesState().realSettledVolumeUsdc,
        mirrorItems: finalMirror.counts.totalItems,
        openPullProtocolsLive: finalMirror.counts.openPullProtocolsLive,
        exactClosureAuditPassed: audit.allPassed,
        nativeProtocolClosedLoops: finalProto.counts.closedLoops,
        nativeProtocolInferenceEvents: finalProto.counts.inferenceHistoryEvents,
        nativeProtocolOptionalContracts: finalProto.counts.optionalSettledContracts,
        evmNetwork: evm.network,
        tokenizationReadinessPercent: tok.readinessPercent,
        finalPromptVersion: store.policy.version,
        finalFreeEnergy: store.policy.freeEnergy,
        opsMovementState: opsAfter.movementState,
        opsProgressPercent: opsAfter.progressPercent,
        firstWorkDigest: c1.settlement.proofOfConsentWork.workDigest
      },
      null,
      2
    )
  );
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
