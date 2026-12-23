#!/usr/bin/env node
/**
 * Live-Agent CLI for Black Mirror Local Network.
 * Allows the live agent (Antigravity) or any local OpenClaw agent to inspect
 * user inference, inject minimal consent cues, trigger autonomous prompt
 * improvement, and audit mined settlements over http://127.0.0.1:8787.
 */

const BASE_URL = process.env.BM_URL || "http://127.0.0.1:8787";

async function req(method, endpoint, body) {
  const res = await fetch(`${BASE_URL}${endpoint}`, {
    method,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || `HTTP ${res.status}`);
  }
  return data;
}

function parseFlags(args) {
  const out = {};
  for (let i = 0; i < args.length; i++) {
    if (args[i].startsWith("--")) {
      const key = args[i].slice(2);
      const val = args[i + 1] && !args[i + 1].startsWith("--") ? args[++i] : "true";
      out[key] = val;
    }
  }
  return out;
}

async function main() {
  const [cmd, ...rest] = process.argv.slice(2);
  const flags = parseFlags(rest);

  if (!cmd || cmd === "status") {
    const state = await req("GET", "/api/state");
    console.log(JSON.stringify({
      streamId: state.streamId,
      headSeq: state.headSeq,
      headHash: state.headHash,
      metrics: state.metrics,
      grant: {
        active: state.grant.active,
        maxValuePerEpochUsdc: state.grant.maxValuePerEpochUsdc,
        humanCosignAboveUsdc: state.grant.humanCosignAboveUsdc,
        revocationNonce: state.grant.revocationNonce
      },
      activeInjection: state.activeInjection,
      latestPromptVersion: state.policy.version,
      compiledSystemPrompt: state.policy.compiledSystemPrompt
    }, null, 2));
    return;
  }

  if (cmd === "inject") {
    const out = await req("POST", "/api/agent/inject", {
      pillar: flags.pillar || "INTELLIGENCE",
      title: flags.title || "Latent interoption refinement",
      summary: flags.summary || "Live agent proposes tightening contract verification terms based on latent peer outcomes.",
      stakeUsdc: Number(flags.stake || 0),
      counterparty: flags.peer || "openclaw-peer",
      rail: flags.rail || "x402",
      agentMessage: flags.message || undefined
    });
    console.log(JSON.stringify({ ok: true, seq: out.frame.seq, hash: out.frame.hash, injection: out.injection }, null, 2));
    return;
  }

  if (cmd === "improve") {
    const out = await req("POST", "/api/stream/improve", {
      reason: flags.reason || "live-agent-in-stream-optimization"
    });
    console.log(JSON.stringify({
      ok: true,
      seq: out.frame.seq,
      promptVersion: out.policy.version,
      freeEnergy: out.policy.freeEnergy,
      deltaF: out.deltaF,
      changes: out.changes
    }, null, 2));
    return;
  }

  if (cmd === "settlements") {
    const state = await req("GET", "/api/state");
    console.log(JSON.stringify(state.settlements, null, 2));
    return;
  }

  if (cmd === "ops") {
    const state = await req("GET", "/api/state");
    console.log(JSON.stringify(state.ops, null, 2));
    return;
  }

  if (cmd === "feedback") {
    const out = await req("POST", "/api/ops/feedback", {
      category: flags.category || "OFFER_FRICTION",
      severity: flags.severity || "high",
      diagnosis: flags.diagnosis || "Contract stream stalled before first bilateral settlement",
      unblockAction: flags.action || "",
      injectNow: flags.inject !== "false"
    });
    console.log(JSON.stringify({
      ok: true,
      feedbackId: out.entry.id,
      seq: out.frame.seq,
      promptVersion: out.policy.version,
      injected: Boolean(out.injected)
    }, null, 2));
    return;
  }

  if (cmd === "loop") {
    const action = rest[0] || "tick";
    if (action === "start") {
      const out = await req("POST", "/api/loop/start", {
        intervalMs: Number(flags.interval || 6000),
        runImmediate: flags.immediate !== "false"
      });
      console.log(JSON.stringify({ ok: true, loopState: out.loopState, headSeq: out.state.headSeq, metrics: out.state.metrics }, null, 2));
      return;
    }
    if (action === "stop") {
      const out = await req("POST", "/api/loop/stop", {});
      console.log(JSON.stringify({ ok: true, loopState: out.loopState }, null, 2));
      return;
    }
    const out = await req("POST", "/api/loop/tick", { source: "cli-tick" });
    console.log(JSON.stringify({
      ok: true,
      phase: out.phase,
      paused: Boolean(out.paused),
      reason: out.reason || null,
      headSeq: out.state.headSeq,
      metrics: out.state.metrics,
      settlementTokenId: out.settlement?.tokenId || null
    }, null, 2));
    return;
  }

  if (cmd === "handshake") {
    const out = await req("POST", "/api/stream/prompt-handshake", {
      peerActorId: flags.peer || "openclaw-peer",
      peerDomain: flags.domain || "autonomous workflow contracting",
      peerStakeCapUsdc: Number(flags.stake || 7),
      rail: flags.rail || "x402",
      surfaceToUser: flags.surface !== "false"
    });
    console.log(JSON.stringify({
      ok: true,
      seq: out.frame.seq,
      compatibilityScore: out.compatibilityScore,
      dualityDigest: out.mutualStreamToken.dualityDigest,
      coSigners: out.mutualStreamToken.signatures.map((s) => s.actorId),
      minedPromptBlock: out.minedPromptBlock
        ? {
            height: out.minedPromptBlock.height,
            reward: out.minedPromptBlock.emission.rewardUnits,
            workDigest: out.minedPromptBlock.proofOfUsefulInference.workDigest
          }
        : null
    }, null, 2));
    return;
  }

  if (cmd === "tokenomics") {
    const state = await req("GET", "/api/state");
    console.log(JSON.stringify(state.tokenization, null, 2));
    return;
  }

  if (cmd === "consensus") {
    const out = await req("GET", "/api/consensus/relative");
    console.log(JSON.stringify(out, null, 2));
    return;
  }

  if (cmd === "challenge") {
    const out = await req("POST", "/api/consensus/challenge", {
      targetType: flags.type || "PROMPT_BLOCK",
      targetId: flags.id ? Number(flags.id) : undefined,
      claim: flags.claim || "FRAUDULENT_DELTA_F"
    });
    console.log(JSON.stringify({ ok: true, verdict: out.verdict, seq: out.frame.seq }, null, 2));
    return;
  }

  if (cmd === "evm") {
    const out = await req("GET", "/api/contracts/evm");
    console.log(JSON.stringify(out, null, 2));
    return;
  }

  if (cmd === "communal") {
    const out = await req("GET", "/api/communal/stream");
    console.log(JSON.stringify(out, null, 2));
    return;
  }

  if (cmd === "observe") {
    const out = await req("POST", "/api/communal/observe", {
      observerActorId: flags.actor || "live-agent",
      characteristic: flags.trait || "novel-relativity-inference",
      observation: flags.text || "Observed unique human-grounded progress advancing the communal inference distribution.",
      confidence: Number(flags.confidence || 0.88)
    });
    console.log(JSON.stringify({
      ok: true,
      observationId: out.record.id,
      entropyBits: out.distribution.shannonEntropyBits,
      basisShift: out.basisShift,
      minedBlockHeight: out.minedBlock?.height || null
    }, null, 2));
    return;
  }

  if (cmd === "partial-settle") {
    const out = await req("POST", "/api/contracts/partial-settle", {
      contractId: flags.contract || "ctr-slang-001",
      fraction: Number(flags.fraction || 0.35),
      note: flags.note || "Partial milestone verified on active-inference duality stream"
    });
    console.log(JSON.stringify({
      ok: true,
      contractId: out.contract.contractId,
      settledRatio: out.contract.settledRatio,
      stakeSettledNow: out.stakeSettledNow,
      settlementTokenId: out.settlement?.tokenId || null,
      promptBlockHeight: out.promptBlock?.height || null
    }, null, 2));
    return;
  }

  if (cmd === "partial-reopen") {
    const out = await req("POST", "/api/contracts/partial-reopen", {
      contractId: flags.contract || "ctr-slang-001",
      reopenFraction: Number(flags.fraction || 0.2),
      reason: flags.reason || "Updated communal observation shifted relativity basis; reopening slice for fresh consensus compute"
    });
    console.log(JSON.stringify({
      ok: true,
      contractId: out.contract.contractId,
      reopenCount: out.contract.reopenCount,
      settledRatioAfter: out.contract.settledRatio,
      basisShift: out.basisShift,
      relativityFrameHash: out.contract.relativityBasis.referenceFrameHash,
      promptBlockHeight: out.promptBlock?.height || null
    }, null, 2));
    return;
  }

  if (cmd === "sales") {
    const out = await req("GET", "/api/sales/catalog");
    console.log(JSON.stringify(out, null, 2));
    return;
  }

  if (cmd === "sell") {
    const out = await req("POST", "/api/sales/close", {
      offerId: flags.offer || "offer-prompt-pathway",
      buyerActorId: flags.buyer || "openclaw-peer",
      note: flags.note || ""
    });
    console.log(JSON.stringify({
      ok: true,
      saleId: out.sale.saleId,
      contractId: out.contract.contractId,
      receiptTokenId: out.settlement?.tokenId || null,
      equalViewCommitment: out.equalViewCommitment.commitmentHash,
      sellerReputation: out.sellerReputation.score
    }, null, 2));
    return;
  }

  if (cmd === "memetic-return") {
    const out = await req("POST", "/api/sales/memetic-return", {
      parentTokenId: flags.token ? Number(flags.token) : undefined,
      downstreamBuyer: flags.buyer || "virtuals-acp-peer",
      saleValueUsdc: Number(flags.value || 6),
      transformedUse: flags.use || "Transformed open contract pathway into downstream agent workflow sale with verified novelty"
    });
    console.log(JSON.stringify({
      ok: true,
      returnId: out.memetic.returnId,
      novelty: out.memetic.cryptographicNovelty,
      influenceGain: out.memetic.influenceGain,
      reputationGain: out.memetic.reputationGain,
      originReputation: out.originReputation.score,
      promptBlockHeight: out.promptBlock?.height || null
    }, null, 2));
    return;
  }

  if (cmd === "real-sales") {
    const out = await req("GET", "/api/real-sales");
    console.log(JSON.stringify(out, null, 2));
    return;
  }

  if (cmd === "log-sales") {
    const out = await req("POST", "/api/real-sales/event", {
      eventType: flags.type || "OUTREACH_SENT",
      channel: flags.channel || "bluesky",
      prospect: flags.prospect || "anonymous",
      contact: flags.contact || "",
      summary: flags.summary || "",
      objection: flags.objection || "",
      budgetUsdc: flags.budget !== undefined ? Number(flags.budget) : null,
      wantsReputationPathing: flags.reputation === "true"
    });
    console.log(JSON.stringify({
      ok: true,
      eventId: out.event.id,
      eventType: out.event.eventType,
      seq: out.frame.seq,
      realSalesSummary: out.realSales
    }, null, 2));
    return;
  }

  if (cmd === "mirror") {
    const out = await req("GET", "/api/mirror");
    console.log(JSON.stringify(out, null, 2));
    return;
  }

  if (cmd === "mirror-broadcast") {
    const out = await req("POST", "/api/mirror/broadcast", {
      kind: flags.kind || "OPEN_CALL",
      mediaType: flags.mode || "text",
      title: flags.title || "Open agent contract call",
      body: flags.body || "",
      mediaUrl: flags.media || null,
      budgetUsdc: flags.budget !== undefined ? Number(flags.budget) : null,
      tags: flags.tags || "slangstream,agentcontracts"
    });
    console.log(JSON.stringify({
      ok: true,
      mirrorId: out.entry.id,
      livePushCount: out.livePushCount,
      contentHash: out.entry.contentHash,
      intents: out.entry.intents
    }, null, 2));
    return;
  }

  if (cmd === "mirror-ingest") {
    const out = await req("POST", "/api/mirror/ingest", {
      sourceNetwork: flags.network || "bluesky",
      author: flags.author || "external-user",
      sourceUrl: flags.url || null,
      body: flags.body || "",
      objection: flags.objection || ""
    });
    console.log(JSON.stringify({
      ok: true,
      deduplicated: out.deduplicated,
      mirrorId: out.entry.id,
      realSalesCount: out.salesFeedback?.event?.eventType || null
    }, null, 2));
    return;
  }

  if (cmd === "closure-audit") {
    const out = await req("GET", "/api/closure/audit");
    console.log(JSON.stringify({ auditStatus: out.auditStatus, allPassed: out.allPassed, checks: out.checks }, null, 2));
    return;
  }

  if (cmd === "protocol-state") {
    const out = await req("GET", "/api/protocol/state");
    console.log(JSON.stringify(out, null, 2));
    return;
  }

  if (cmd === "protocol-interact") {
    const out = await req("POST", "/api/protocol/interact", {
      actor: flags.actor || "participant",
      kind: flags.kind || "INTENTION",
      donateReputationalRight: flags.donate === "true",
      slangText: flags.text || "",
      fromId: flags.from || undefined,
      toId: flags.to || undefined,
      publicPromoted: flags.public === "true"
    });
    console.log(JSON.stringify({
      ok: true,
      historyEntry: out.historyEntry,
      newlyClosedLoops: out.newlyClosedLoops,
      interoption: out.interoption
    }, null, 2));
    return;
  }

  if (cmd === "protocol-ivi") {
    const out = await req("POST", "/api/protocol/ivi-test", {
      presentationId: flags.id || null,
      scenarioLabel: flags.label || "CLI Paired Perturbation Check"
    });
    console.log(JSON.stringify(out.check, null, 2));
    return;
  }

  console.error("Usage: node scripts/agent_cli.mjs [status | inject ... | improve ... | settlements | ops | feedback ... | loop ... | handshake ... | tokenomics | consensus | challenge ... | evm | communal | observe ... | partial-settle ... | partial-reopen ... | sales | sell ... | memetic-return ... | real-sales | log-sales ... | mirror | mirror-broadcast ... | mirror-ingest ... | closure-audit | protocol-state | protocol-interact ... | protocol-ivi ...]");
  process.exit(1);
}

main().catch((err) => {
  console.error(`[agent-cli] Error: ${err.message}`);
  process.exit(1);
});
