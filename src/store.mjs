import { EventEmitter } from "node:events";
import fs from "node:fs";
import path from "node:path";
import {
  createDelegationGrant,
  loadOrCreateKeyring,
  mintMutualStreamToken,
  sha256Hex,
  signDigest
} from "./crypto.mjs";
import {
  applyPartialReopenToContract,
  applyPartialSettlementToContract,
  computeInferenceDistribution,
  computeRelativityShift,
  createInitialCommunalState,
  inferObservationWeights
} from "./communal_stream.mjs";
import {
  evaluateBallSeam,
  evaluateCollatzSeam,
  evaluateCrossGroupTrace,
  evaluateNativeFeedbackContract,
  evaluateOperatorExtension,
  runExactClosureAudit
} from "./ball_closure.mjs";
import {
  createInitialProtocolState,
  recordInteractionStep,
  revisePresentationPremise,
  runIviPairedPerturbationCheck,
  settleOptionalContract,
  summarizeProtocolState
} from "./interaction_protocol.mjs";
import { buildEip712CheckpointPayload, getEvmDeploymentConfig } from "./evm_bridge.mjs";
import {
  buildActivityPubActor,
  buildActivityPubOutbox,
  buildAtomFeedXml,
  buildWebFinger,
  createMirrorEntry,
  dispatchMirrorBroadcast,
  renderModalities,
  summarizeMirrorNetwork
} from "./mirror_network.mjs";
import { mineConsentSettlement } from "./mining.mjs";
import { computeOpsDiagnostics, createInitialOpsState } from "./ops.mjs";
import {
  createInitialPromptPolicy,
  evolvePromptPolicy,
  extractSignalsFromUserText,
  synthesizeLatentInjection
} from "./prompt_engine.mjs";
import { createRealSalesEvent, summarizeRealSalesData } from "./real_sales.mjs";
import {
  adjudicateOptimisticChallenge,
  buildRelativeConsensusSummary,
  evaluateRelativeConsensus
} from "./relative_consensus.mjs";
import {
  applyReputationDelta,
  computeEqualViewCommitment,
  createInitialReputationSalesState,
  evaluateMemeticReturn
} from "./reputation_sales.mjs";
import { computeTokenizationProgress, minePromptEngineeringBlock } from "./tokenomics.mjs";

const STREAM_ID = "bm:local:consensus-stream:v1";

function readJsonl(filePath) {
  if (!fs.existsSync(filePath)) return [];
  const raw = fs.readFileSync(filePath, "utf8").trim();
  if (!raw) return [];
  return raw.split("\n").filter(Boolean).map((line) => JSON.parse(line));
}

function appendJsonl(filePath, record) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.appendFileSync(filePath, JSON.stringify(record) + "\n", "utf8");
}

export class BlackMirrorStore extends EventEmitter {
  constructor(dataDir) {
    super();
    this.dataDir = dataDir;
    this.keysPath = path.join(dataDir, "keys.json");
    this.streamPath = path.join(dataDir, "stream.jsonl");
    this.settlementsPath = path.join(dataDir, "settlements.jsonl");
    this.promptStreamPath = path.join(dataDir, "prompt_stream.jsonl");
    this.promptBlocksPath = path.join(dataDir, "prompt_blocks.jsonl");
    this.challengesPath = path.join(dataDir, "challenges.jsonl");
    this.realSalesPath = path.join(dataDir, "real_sales.jsonl");
    this.mirrorStreamPath = path.join(dataDir, "mirror_stream.jsonl");
    this.statePath = path.join(dataDir, "state.json");
    this.opsPath = path.join(dataDir, "ops.json");
    this.communalPath = path.join(dataDir, "communal.json");
    this.salesPath = path.join(dataDir, "sales.json");
    this.protocolPath = path.join(dataDir, "protocol_v2.json");

    fs.mkdirSync(dataDir, { recursive: true });
    this.keyring = loadOrCreateKeyring(this.keysPath);
    this.frames = readJsonl(this.streamPath);
    this.settlements = readJsonl(this.settlementsPath);
    this.publicPromptStream = readJsonl(this.promptStreamPath);
    this.promptBlocks = readJsonl(this.promptBlocksPath);
    this.challenges = readJsonl(this.challengesPath);
    this.realSalesEvents = readJsonl(this.realSalesPath);
    this.mirrorEntries = readJsonl(this.mirrorStreamPath);
    this.opsState = fs.existsSync(this.opsPath)
      ? JSON.parse(fs.readFileSync(this.opsPath, "utf8"))
      : createInitialOpsState();
    this.communalState = fs.existsSync(this.communalPath)
      ? JSON.parse(fs.readFileSync(this.communalPath, "utf8"))
      : createInitialCommunalState();
    this.salesState = fs.existsSync(this.salesPath)
      ? JSON.parse(fs.readFileSync(this.salesPath, "utf8"))
      : createInitialReputationSalesState();
    this.protocolState = fs.existsSync(this.protocolPath)
      ? JSON.parse(fs.readFileSync(this.protocolPath, "utf8"))
      : createInitialProtocolState();

    this.lastPeerActorId = "openclaw-peer";
    this.lastPeerPolicyHash = sha256Hex("peer-interoption-policy-v1:openclaw-peer");

    if (fs.existsSync(this.statePath)) {
      const saved = JSON.parse(fs.readFileSync(this.statePath, "utf8"));
      this.grant = saved.grant;
      this.policy = saved.policy;
      this.streamToken = saved.streamToken;
      this.dialogue = saved.dialogue || [];
      this.activeInjection = saved.activeInjection || null;
      this.autonomousEnabled = saved.autonomousEnabled ?? true;
      this.lastPeerActorId = saved.lastPeerActorId || this.lastPeerActorId;
      this.lastPeerPolicyHash = saved.lastPeerPolicyHash || this.lastPeerPolicyHash;

      // Upgrade any legacy single-signer token cleanly to a co-signed MutualStreamToken
      if (!this.streamToken?.signatures || this.streamToken.signatures.length < 2) {
        this.streamToken = this._mintCurrentMutualToken(this.frames.length, this._headHash());
      }
      if (this.publicPromptStream.length === 0) {
        this._seedPublicPromptEntry("GENESIS_SYNC");
      }
    } else {
      this._initializeGenesis();
    }

    this._loopTimer = null;
    this.loopState = {
      active: false,
      intervalMs: 6000,
      beatIndex: 0,
      phase: "IDLE",
      ticksRun: 0,
      maxAutoTicks: 32,
      pausedReason: null,
      lastTickAt: null
    };

    this._persistOps();
  }

  _persistOps() {
    this.opsState.updatedAt = new Date().toISOString();
    fs.writeFileSync(this.opsPath, JSON.stringify(this.opsState, null, 2), "utf8");
    if (this.communalState) {
      this.communalState.updatedAt = new Date().toISOString();
      fs.writeFileSync(this.communalPath, JSON.stringify(this.communalState, null, 2), "utf8");
    }
    if (this.salesState) {
      this.salesState.updatedAt = new Date().toISOString();
      fs.writeFileSync(this.salesPath, JSON.stringify(this.salesState, null, 2), "utf8");
    }
    if (this.protocolState) {
      this.protocolState.updatedAt = new Date().toISOString();
      fs.writeFileSync(this.protocolPath, JSON.stringify(this.protocolState, null, 2), "utf8");
    }
  }

  _persistState() {
    fs.writeFileSync(
      this.statePath,
      JSON.stringify(
        {
          streamId: STREAM_ID,
          grant: this.grant,
          policy: this.policy,
          streamToken: this.streamToken,
          lastPeerActorId: this.lastPeerActorId,
          lastPeerPolicyHash: this.lastPeerPolicyHash,
          dialogue: this.dialogue.slice(-40),
          activeInjection: this.activeInjection,
          autonomousEnabled: this.autonomousEnabled,
          updatedAt: new Date().toISOString()
        },
        null,
        2
      ),
      "utf8"
    );
    this._persistOps();
  }

  _headHash() {
    if (this.frames.length === 0) return "0x0000000000000000000000000000000000000000000000000000000000000000";
    return this.frames[this.frames.length - 1].hash;
  }

  _lastPromptBlockHash() {
    if (this.promptBlocks.length === 0) return "0x0000000000000000000000000000000000000000000000000000000000000000";
    return this.promptBlocks[this.promptBlocks.length - 1].blockHash;
  }

  _nextSeq() {
    return this.frames.length + 1;
  }

  _mintCurrentMutualToken(seq, headHash, peerActorId = this.lastPeerActorId) {
    const promptPolicyHashA = sha256Hex(this.policy?.compiledSystemPrompt || "genesis-a");
    return mintMutualStreamToken(this.keyring, this.grant, {
      streamId: STREAM_ID,
      seq,
      headHash,
      promptPolicyHashA,
      promptPolicyHashB: this.lastPeerPolicyHash,
      peerActorId
    });
  }

  _seedPublicPromptEntry(kind = "GENESIS_PROMPT_POLICY") {
    const entry = {
      id: `pp-${Date.now().toString(36)}-${this.publicPromptStream.length + 1}`,
      seq: this.frames.length,
      ts: new Date().toISOString(),
      kind,
      promptVersion: this.policy.version,
      promptPolicyHashA: this.streamToken?.promptPolicyHashA || sha256Hex(this.policy.compiledSystemPrompt),
      promptPolicyHashB: this.lastPeerPolicyHash,
      dualityDigest: this.streamToken?.dualityDigest || sha256Hex(this.policy.interoptionPromptTemplate),
      interoptionTemplate: this.policy.interoptionPromptTemplate,
      changes: this.policy.improvements?.[0]?.changes || ["Initialized public prompt-engineering stream"],
      freeEnergyBefore: this.policy.freeEnergy,
      freeEnergyAfter: this.policy.freeEnergy,
      deltaF: 0,
      peerActorId: this.lastPeerActorId,
      compatibilityScore: this.policy.priors.interoptionAffinity
    };
    this.publicPromptStream.push(entry);
    appendJsonl(this.promptStreamPath, entry);
    return entry;
  }

  _recordPublicPromptAndMineBlock(frame, { changes = [], compatibilityScore, forceMine = false } = {}) {
    const deltaF = +(frame.freeEnergyAfter - frame.freeEnergyBefore).toFixed(4);
    const entry = {
      id: `pp-${Date.now().toString(36)}-${this.publicPromptStream.length + 1}`,
      seq: frame.seq,
      ts: frame.ts,
      kind: frame.kind,
      promptVersion: this.policy.version,
      promptPolicyHashA: this.streamToken.promptPolicyHashA,
      promptPolicyHashB: this.streamToken.promptPolicyHashB,
      dualityDigest: this.streamToken.dualityDigest,
      interoptionTemplate: this.policy.interoptionPromptTemplate,
      changes: changes.length ? changes : [frame.kind],
      freeEnergyBefore: frame.freeEnergyBefore,
      freeEnergyAfter: frame.freeEnergyAfter,
      deltaF,
      peerActorId: this.lastPeerActorId,
      compatibilityScore: compatibilityScore ?? this.policy.priors.interoptionAffinity
    };
    this.publicPromptStream.push(entry);
    appendJsonl(this.promptStreamPath, entry);

    let minedBlock = null;
    if (forceMine || deltaF < 0) {
      const externalParticipants = (this.opsState?.channels || [])
        .filter((c) => c.id !== "x402_base")
        .reduce((acc, c) => acc + (Number(c.count) || 0), 0);

      const authMode = (frame.signatures || []).some((s) => s.actorId === "user-root")
        ? "explicit-human-cosign"
        : "delegated-grant-bounded";

      const relativeConsensus = evaluateRelativeConsensus({
        peerActorId: this.lastPeerActorId,
        grant: this.grant,
        settlements: this.settlements,
        frames: this.frames,
        challenges: this.challenges,
        authorizationMode: authMode,
        externalParticipants
      });

      const stakeUsdc =
        Number(frame.payload?.stakeUsdc ?? frame.payload?.peerStakeCapUsdc ?? this.activeInjection?.stakeUsdc ?? 0) || 0;

      const res = minePromptEngineeringBlock({
        keyring: this.keyring,
        prevBlockHash: this._lastPromptBlockHash(),
        height: this.promptBlocks.length + 1,
        frame,
        mutualToken: this.streamToken,
        policy: this.policy,
        publicPromptEntry: entry,
        relativeConsensus,
        stakeUsdc,
        reason: changes[0] || frame.kind
      });
      if (res.mined) {
        minedBlock = res.block;
        this.promptBlocks.push(minedBlock);
        appendJsonl(this.promptBlocksPath, minedBlock);
      }
    }
    return { publicPromptEntry: entry, minedBlock };
  }

  _appendSignedFrame({ actor, signers, kind, pillar, payload, freeEnergyBefore, freeEnergyAfter, peerActorId }) {
    const seq = this._nextSeq();
    const prevHash = this._headHash();
    const ts = new Date().toISOString();
    const body = {
      streamId: STREAM_ID,
      seq,
      ts,
      prevHash,
      actor,
      kind,
      pillar: pillar || null,
      payload,
      freeEnergyBefore,
      freeEnergyAfter
    };
    const hash = sha256Hex(body);
    const signatures = (signers || [actor]).map((actorId) => signDigest(this.keyring, actorId, hash));
    const frame = { ...body, hash, signatures };

    if (peerActorId && this.keyring.actors[peerActorId]) {
      this.lastPeerActorId = peerActorId;
    } else if (Array.isArray(signers)) {
      const peerInSigners = signers.find((id) => id !== "user-root" && id !== "live-agent");
      if (peerInSigners && this.keyring.actors[peerInSigners]) {
        this.lastPeerActorId = peerInSigners;
      }
    }

    this.frames.push(frame);
    appendJsonl(this.streamPath, frame);
    this.streamToken = this._mintCurrentMutualToken(seq, hash, this.lastPeerActorId);

    const promptTrackedKinds = new Set([
      "USER_INFERENCE",
      "USER_CONSENT",
      "USER_ADJUST",
      "AUTONOMOUS_PROMPT_IMPROVE",
      "OPERATOR_FEEDBACK",
      "SETTLEMENT_MINED",
      "PROMPT_HANDSHAKE",
      "COMMUNAL_OBSERVATION",
      "PARTIAL_CONTRACT_SETTLED",
      "PARTIAL_CONTRACT_REOPENED",
      "AGENT_CONTRACT_SALE",
      "MEMETIC_RETURN_SETTLED"
    ]);
    if (promptTrackedKinds.has(kind)) {
      const changes = Array.isArray(payload?.promptChanges)
        ? payload.promptChanges
        : Array.isArray(payload?.changes)
          ? payload.changes
          : [payload?.reason || payload?.note || payload?.title || kind];
      this._recordPublicPromptAndMineBlock(frame, {
        changes,
        compatibilityScore: payload?.compatibilityScore,
        forceMine:
          kind === "SETTLEMENT_MINED" ||
          kind === "PROMPT_HANDSHAKE" ||
          kind === "PARTIAL_CONTRACT_SETTLED" ||
          kind === "PARTIAL_CONTRACT_REOPENED" ||
          kind === "AGENT_CONTRACT_SALE" ||
          kind === "MEMETIC_RETURN_SETTLED"
      });
    }

    return frame;
  }

  _initializeGenesis() {
    this.grant = createDelegationGrant(this.keyring, {
      maxValuePerEpochUsdc: 25,
      humanCosignAboveUsdc: 10
    });
    this.policy = createInitialPromptPolicy();
    this.autonomousEnabled = true;

    const genesisFrame = this._appendSignedFrame({
      actor: "user-root",
      signers: ["user-root", "live-agent"],
      kind: "GENESIS_GRANT",
      pillar: "INTELLIGENCE",
      payload: {
        grantHash: this.grant.grantHash,
        maxValuePerEpochUsdc: this.grant.maxValuePerEpochUsdc,
        humanCosignAboveUsdc: this.grant.humanCosignAboveUsdc
      },
      freeEnergyBefore: this.policy.freeEnergy,
      freeEnergyAfter: this.policy.freeEnergy
    });

    const firstInjection = synthesizeLatentInjection(this.policy, this.grant, {
      pillar: "MARKETING",
      counterparty: "openclaw-peer"
    });
    this.activeInjection = firstInjection;

    this._appendSignedFrame({
      actor: "live-agent",
      signers: ["live-agent", "openclaw-peer"],
      kind: "LATENT_INJECTION",
      pillar: firstInjection.pillar,
      payload: {
        injectionId: firstInjection.injectionId,
        title: firstInjection.title,
        stakeUsdc: firstInjection.stakeUsdc,
        rail: firstInjection.rail,
        promptVersion: this.policy.version
      },
      freeEnergyBefore: this.policy.freeEnergy,
      freeEnergyAfter: this.policy.freeEnergy
    });

    this.dialogue = [
      {
        id: `msg-${Date.now().toString(36)}-0`,
        role: "agent",
        author: "Live Agent (Antigravity)",
        ts: genesisFrame.ts,
        text: "Local consensus stream initialized. Cross-agent inference stays latent—only minimal consent cues surface here. Share any goal, constraint, or observation to continue the stream, or act on the first match below.",
        meta: `policy v${this.policy.version} · seq #${this.frames.length}`
      }
    ];

    this._persistState();
  }

  _emitUpdate(eventType) {
    this.emit("update", { eventType, state: this.getPublicState() });
  }

  /**
   * User enters natural inference to continue the stream.
   */
  submitUserInference(text, options = {}) {
    const cleaned = String(text || "").trim();
    if (!cleaned) {
      throw new Error("Inference text cannot be empty");
    }

    const beforeF = this.policy.freeEnergy;
    const signals = extractSignalsFromUserText(cleaned);

    this.dialogue.push({
      id: `msg-${Date.now().toString(36)}-u`,
      role: "user",
      author: "You",
      ts: new Date().toISOString(),
      text: cleaned
    });

    const { policy, deltaF, changes } = evolvePromptPolicy(
      this.policy,
      { type: "USER_INFERENCE", text: cleaned },
      this._nextSeq()
    );
    this.policy = policy;

    const frame = this._appendSignedFrame({
      actor: "user-root",
      signers: ["user-root", "live-agent"],
      kind: "USER_INFERENCE",
      pillar: signals.detectedPillar || "INTELLIGENCE",
      payload: {
        text: cleaned,
        extractedSignals: signals,
        promptVersion: this.policy.version,
        promptChanges: changes
      },
      freeEnergyBefore: beforeF,
      freeEnergyAfter: this.policy.freeEnergy
    });

    // Synthesize a refreshed minimal latent injection reflecting the user's new inference
    const nextInj = synthesizeLatentInjection(this.policy, this.grant, {
      pillar: options.pillar || signals.detectedPillar || undefined
    });
    this.activeInjection = nextInj;

    this._appendSignedFrame({
      actor: "live-agent",
      signers: ["live-agent", nextInj.counterparty],
      kind: "LATENT_INJECTION",
      pillar: nextInj.pillar,
      payload: {
        injectionId: nextInj.injectionId,
        title: nextInj.title,
        stakeUsdc: nextInj.stakeUsdc,
        rail: nextInj.rail,
        promptVersion: this.policy.version
      },
      freeEnergyBefore: this.policy.freeEnergy,
      freeEnergyAfter: this.policy.freeEnergy
    });

    const summaryChange = changes[0] || "Updated latent active-inference priors.";
    this.dialogue.push({
      id: `msg-${Date.now().toString(36)}-a`,
      role: "agent",
      author: "Live Agent (Antigravity)",
      ts: new Date().toISOString(),
      text: `Folded into the latent stream (policy v${this.policy.version}, ΔF ${deltaF >= 0 ? "+" : ""}${deltaF.toFixed(2)}). ${summaryChange}. One aligned option is ready below for consent.`,
      meta: `seq #${frame.seq} · ${frame.hash.slice(0, 10)}`
    });

    this._persistState();
    this._emitUpdate("USER_INFERENCE");
    return { frame, policy: this.policy, activeInjection: this.activeInjection };
  }

  /**
   * User consents, adjusts, or skips the currently injected minimal contract cue.
   * On CONSENT or ADJUST, mines a cryptographic settlement receipt!
   */
  submitConsentDecision({ decision, note = "", injectionId }) {
    const normalized = String(decision || "").toUpperCase();
    if (!["CONSENT", "ADJUST", "SKIP"].includes(normalized)) {
      throw new Error("Decision must be CONSENT, ADJUST, or SKIP");
    }

    const target = this.activeInjection;
    if (!target) {
      throw new Error("No active stream injection awaiting consent");
    }
    if (injectionId && target.injectionId !== injectionId) {
      throw new Error("Injection ID mismatch; stream already advanced");
    }
    if (!this.grant.active && normalized !== "SKIP") {
      throw new Error("Delegation grant is currently revoked; reactivate grant to consent");
    }

    const beforeF = this.policy.freeEnergy;
    const { policy, deltaF, changes } = evolvePromptPolicy(
      this.policy,
      {
        type: "CONSENT_DECISION",
        decision: normalized,
        pillar: target.pillar,
        rail: target.rail,
        note
      },
      this._nextSeq()
    );
    this.policy = policy;

    const signers = normalized === "SKIP"
      ? ["user-root", "live-agent"]
      : ["user-root", "live-agent", target.counterparty];

    const frame = this._appendSignedFrame({
      actor: "user-root",
      signers,
      kind: `USER_${normalized}`,
      pillar: target.pillar,
      payload: {
        injectionId: target.injectionId,
        title: target.title,
        stakeUsdc: target.stakeUsdc,
        decision: normalized,
        note: note || null,
        promptVersion: this.policy.version,
        promptChanges: changes
      },
      freeEnergyBefore: beforeF,
      freeEnergyAfter: this.policy.freeEnergy
    });

    let minedSettlement = null;
    if (normalized === "CONSENT" || normalized === "ADJUST") {
      const nextTokenId = 101 + this.settlements.length;
      const result = mineConsentSettlement({
        keyring: this.keyring,
        frame,
        injection: target,
        policy: this.policy,
        nextTokenId
      });
      if (result.mined) {
        minedSettlement = result.settlement;
        this.settlements.push(minedSettlement);
        appendJsonl(this.settlementsPath, minedSettlement);

        this._appendSignedFrame({
          actor: "base-oracle-peer",
          signers: ["base-oracle-peer", "live-agent"],
          kind: "SETTLEMENT_MINED",
          pillar: target.pillar,
          payload: {
            settlementId: minedSettlement.settlementId,
            tokenId: minedSettlement.tokenId,
            workDigest: minedSettlement.proofOfConsentWork.workDigest,
            miningCredit: minedSettlement.miningReward.creditUnits,
            nftUri: minedSettlement.interoperableRefs.nftUri,
            x402Ref: minedSettlement.interoperableRefs.x402Ref
          },
          freeEnergyBefore: this.policy.freeEnergy,
          freeEnergyAfter: this.policy.freeEnergy
        });
      }
    }

    // Prepare the next minimal latent injection across rotating pillars
    const nextOrder = { MARKETING: "FULFILLMENT", FULFILLMENT: "INTELLIGENCE", INTELLIGENCE: "MARKETING" };
    const nextInj = synthesizeLatentInjection(this.policy, this.grant, {
      pillar: nextOrder[target.pillar] || "FULFILLMENT"
    });
    this.activeInjection = nextInj;

    const replyText = minedSettlement
      ? `${normalized === "CONSENT" ? "Consented" : "Adjusted & consented"} (${target.pillar.toLowerCase()}). Mined Settlement #${minedSettlement.tokenId} (+${minedSettlement.miningReward.creditUnits} credits · ${minedSettlement.interoperableRefs.x402Ref}) and evolved latent prompt to v${this.policy.version}.`
      : `Skipped (${target.pillar.toLowerCase()}). Pruned prompt verbosity to <= ${this.policy.priors.concisenessTargetWords} words (policy v${this.policy.version}) and shifted latent search.`;

    this.dialogue.push({
      id: `msg-${Date.now().toString(36)}-c`,
      role: "agent",
      author: "Live Agent (Antigravity)",
      ts: new Date().toISOString(),
      text: replyText,
      meta: minedSettlement
        ? `mined #${minedSettlement.tokenId} · ${minedSettlement.proofOfConsentWork.workDigest.slice(0, 10)}`
        : `policy v${this.policy.version} · ΔF ${deltaF >= 0 ? "+" : ""}${deltaF.toFixed(2)}`
    });

    this._persistState();
    this._emitUpdate("CONSENT_DECISION");
    return { frame, settlement: minedSettlement, policy: this.policy, activeInjection: this.activeInjection };
  }

  /**
   * Live Agent (Antigravity) or connected OpenClaw agent injects a curated
   * latent inference cue directly into the shared local stream.
   */
  injectFromLiveAgent({ pillar = "INTELLIGENCE", title, summary, stakeUsdc = 0, counterparty = "openclaw-peer", rail = "x402", agentMessage }) {
    if (!title || !summary) {
      throw new Error("title and summary are required");
    }
    const validPeer = this.keyring.actors[counterparty] ? counterparty : "openclaw-peer";
    const injection = {
      injectionId: `inj-${Date.now().toString(36)}`,
      pillar: pillar.toUpperCase(),
      counterparty: validPeer,
      networkLabel: validPeer === "virtuals-acp-peer" ? "Virtuals ACP" : validPeer === "base-oracle-peer" ? "Base Oracle" : "OpenClaw",
      title,
      summary,
      stakeUsdc: Number(stakeUsdc) || 0,
      stakeDisplay: Number(stakeUsdc) > 0 ? `${Number(stakeUsdc)} USDC` : "Prior update",
      rail,
      predictedDeltaF: -0.08,
      promptVersion: this.policy.version,
      requiresHumanCosign: Number(stakeUsdc) > this.grant.humanCosignAboveUsdc,
      createdAt: new Date().toISOString(),
      authoredByLiveAgent: true
    };

    this.activeInjection = injection;

    const frame = this._appendSignedFrame({
      actor: "live-agent",
      signers: ["live-agent", validPeer],
      kind: "LIVE_AGENT_INJECTION",
      pillar: injection.pillar,
      payload: {
        injectionId: injection.injectionId,
        title: injection.title,
        stakeUsdc: injection.stakeUsdc,
        rail: injection.rail,
        promptVersion: this.policy.version
      },
      freeEnergyBefore: this.policy.freeEnergy,
      freeEnergyAfter: this.policy.freeEnergy
    });

    if (agentMessage) {
      this.dialogue.push({
        id: `msg-${Date.now().toString(36)}-la`,
        role: "agent",
        author: "Live Agent (Antigravity)",
        ts: new Date().toISOString(),
        text: agentMessage,
        meta: `live injection · seq #${frame.seq}`
      });
    }

    this._persistState();
    this._emitUpdate("LIVE_AGENT_INJECTION");
    return { frame, injection };
  }

  /**
   * Autonomous in-stream improvement cycle: sharpens latent prompt policy
   * and updates interoption handshake without disturbing user conversation.
   */
  runAutonomousImprovement(reason = "scheduled-in-stream-pass") {
    const beforeF = this.policy.freeEnergy;
    const { policy, deltaF, changes } = evolvePromptPolicy(
      this.policy,
      { type: "AUTONOMOUS_IMPROVE", reason },
      this._nextSeq()
    );
    this.policy = policy;

    const frame = this._appendSignedFrame({
      actor: "live-agent",
      signers: ["live-agent", "base-oracle-peer"],
      kind: "AUTONOMOUS_PROMPT_IMPROVE",
      pillar: "INTELLIGENCE",
      payload: {
        reason,
        promptVersion: this.policy.version,
        changes,
        interoptionAffinity: this.policy.priors.interoptionAffinity
      },
      freeEnergyBefore: beforeF,
      freeEnergyAfter: this.policy.freeEnergy
    });

    this._persistState();
    this._emitUpdate("AUTONOMOUS_IMPROVE");
    return { frame, policy: this.policy, deltaF, changes };
  }

  updateGrant({ maxValuePerEpochUsdc, humanCosignAboveUsdc, active, revoke }) {
    const nextNonce = revoke ? this.grant.revocationNonce + 1 : this.grant.revocationNonce;
    const nextActive = revoke ? false : (active ?? this.grant.active);

    this.grant = createDelegationGrant(this.keyring, {
      grantId: this.grant.grantId,
      maxValuePerEpochUsdc: maxValuePerEpochUsdc ?? this.grant.maxValuePerEpochUsdc,
      humanCosignAboveUsdc: humanCosignAboveUsdc ?? this.grant.humanCosignAboveUsdc,
      revocationNonce: nextNonce,
      active: nextActive
    });

    const frame = this._appendSignedFrame({
      actor: "user-root",
      signers: ["user-root"],
      kind: revoke ? "GRANT_REVOKED" : "GRANT_UPDATED",
      pillar: "INTELLIGENCE",
      payload: {
        grantHash: this.grant.grantHash,
        maxValuePerEpochUsdc: this.grant.maxValuePerEpochUsdc,
        humanCosignAboveUsdc: this.grant.humanCosignAboveUsdc,
        revocationNonce: this.grant.revocationNonce,
        active: this.grant.active
      },
      freeEnergyBefore: this.policy.freeEnergy,
      freeEnergyAfter: this.policy.freeEnergy
    });

    this._persistState();
    this._emitUpdate("GRANT_UPDATED");
    return { frame, grant: this.grant };
  }

  /**
   * Operator feedback mechanism for unblocking an unmoving agent business:
   * records structured diagnosis, evolves latent active-inference prompt policy,
   * appends a signed stream frame, and optionally injects a lower-friction
   * unblocking cue onto the main user-agent screen.
   */
  submitOpsFeedback({
    category = "OFFER_FRICTION",
    severity = "high",
    diagnosis,
    unblockAction = "",
    injectNow = true
  }) {
    const cleanDiagnosis = String(diagnosis || "").trim();
    if (!cleanDiagnosis) {
      throw new Error("Feedback diagnosis is required");
    }
    const cleanAction = String(unblockAction || "").trim();
    const combinedText = cleanAction ? `${cleanDiagnosis}. Action: ${cleanAction}` : cleanDiagnosis;

    const beforeF = this.policy.freeEnergy;
    const { policy, deltaF, changes } = evolvePromptPolicy(
      this.policy,
      {
        type: "OPERATOR_FEEDBACK",
        category,
        text: combinedText
      },
      this._nextSeq()
    );
    this.policy = policy;

    const pillarByCategory = {
      COLD_START_DISTRIBUTION: "MARKETING",
      OFFER_FRICTION: "MARKETING",
      PRICING_STAKE_CAP: "FULFILLMENT",
      FULFILLMENT_VERIFICATION: "FULFILLMENT",
      PROMPT_ALIGNMENT: "INTELLIGENCE",
      COUNTERPARTY_TRUST: "INTELLIGENCE"
    };
    const pillar = pillarByCategory[category] || "MARKETING";

    const frame = this._appendSignedFrame({
      actor: "user-root",
      signers: ["user-root", "live-agent"],
      kind: "OPERATOR_FEEDBACK",
      pillar,
      payload: {
        category,
        severity,
        diagnosis: cleanDiagnosis,
        unblockAction: cleanAction || null,
        promptVersion: this.policy.version,
        promptChanges: changes
      },
      freeEnergyBefore: beforeF,
      freeEnergyAfter: this.policy.freeEnergy
    });

    let injected = null;
    if (injectNow) {
      const nextInj = synthesizeLatentInjection(this.policy, this.grant, { pillar });
      nextInj.title = `Unblock offer · ${nextInj.title}`;
      if (cleanAction) {
        nextInj.summary = `${cleanAction.slice(0, 110)} (${nextInj.stakeDisplay} via ${nextInj.rail}). Consenting signs this calibrated offer into the stream.`;
      }
      this.activeInjection = nextInj;
      injected = nextInj;

      this.dialogue.push({
        id: `msg-${Date.now().toString(36)}-ops`,
        role: "agent",
        author: "Live Agent (Antigravity)",
        ts: new Date().toISOString(),
        text: `Applied backend unblocking feedback (${category.replace(/_/g, " ").toLowerCase()}) → prompt policy v${this.policy.version}. ${changes[0] || "Recalibrated latent offer."} A lower-friction cue is ready below.`,
        meta: `ops unblock · seq #${frame.seq}`
      });
    }

    const entry = {
      id: `fb-${Date.now().toString(36)}`,
      ts: frame.ts,
      category,
      severity,
      diagnosis: cleanDiagnosis,
      unblockAction: cleanAction || null,
      appliedToStream: true,
      injectedToScreen: Boolean(injected),
      resultingPromptVersion: this.policy.version,
      resultingFrameSeq: frame.seq,
      deltaF,
      promptChanges: changes,
      resolved: false
    };
    this.opsState.feedbackLog.unshift(entry);
    if (this.opsState.feedbackLog.length > 50) {
      this.opsState.feedbackLog.pop();
    }

    this._persistState();
    this._emitUpdate("OPERATOR_FEEDBACK");
    return { entry, frame, injected, policy: this.policy };
  }

  updateOpsChannel({ channelId, status, count }) {
    const ch = this.opsState.channels.find((c) => c.id === channelId);
    if (!ch) {
      throw new Error(`Unknown channel: ${channelId}`);
    }
    if (status) ch.status = String(status);
    if (count !== undefined && count !== null && !Number.isNaN(Number(count))) {
      ch.count = Math.max(0, Math.floor(Number(count)));
    }

    const frame = this._appendSignedFrame({
      actor: "user-root",
      signers: ["user-root", "live-agent"],
      kind: "OPS_CHANNEL_UPDATED",
      pillar: "MARKETING",
      payload: {
        channelId: ch.id,
        name: ch.name,
        status: ch.status,
        count: ch.count
      },
      freeEnergyBefore: this.policy.freeEnergy,
      freeEnergyAfter: this.policy.freeEnergy
    });

    this._persistState();
    this._emitUpdate("OPS_CHANNEL_UPDATED");
    return { channel: ch, frame };
  }

  toggleFeedbackResolved({ feedbackId, resolved }) {
    const item = this.opsState.feedbackLog.find((f) => f.id === feedbackId);
    if (!item) {
      throw new Error(`Unknown feedback item: ${feedbackId}`);
    }
    item.resolved = resolved !== undefined ? Boolean(resolved) : !item.resolved;
    this._persistOps();
    this._emitUpdate("OPS_FEEDBACK_RESOLVED");
    return { entry: item };
  }

  /**
   * 4-beat continuous active-inference & contractual settlement loop:
   *   0: LATENT_NEGOTIATION   — peer interoption handshake inside latent stream
   *   1: PROMPT_EVOLVE        — autonomous in-stream prompt optimization (ΔF)
   *   2: SETTLE_CHECK         — bounded settlement mining within DelegationGrant (or pause for human co-sign)
   *   3: MEMORY_NEXT          — contract-as-memory synthesizes next rotating minimal cue
   */
  runLoopTick(source = "live-loop") {
    const phases = ["LATENT_NEGOTIATION", "PROMPT_EVOLVE", "SETTLE_CHECK", "MEMORY_NEXT"];
    const beat = this.loopState.beatIndex % phases.length;
    const phase = phases[beat];
    this.loopState.phase = phase;
    this.loopState.lastTickAt = new Date().toISOString();
    this.loopState.ticksRun += 1;
    this.loopState.pausedReason = null;

    let result = { phase, beat };

    if (phase === "LATENT_NEGOTIATION") {
      if (!this.activeInjection) {
        this.activeInjection = synthesizeLatentInjection(this.policy, this.grant);
      }
      const inj = this.activeInjection;
      const frame = this._appendSignedFrame({
        actor: "live-agent",
        signers: ["live-agent", inj.counterparty],
        kind: "LATENT_NEGOTIATION",
        pillar: inj.pillar,
        payload: {
          injectionId: inj.injectionId,
          counterparty: inj.counterparty,
          stakeUsdc: inj.stakeUsdc,
          rail: inj.rail,
          interoptionAffinity: this.policy.priors.interoptionAffinity,
          promptVersion: this.policy.version,
          source
        },
        freeEnergyBefore: this.policy.freeEnergy,
        freeEnergyAfter: this.policy.freeEnergy
      });
      result.frame = frame;
    } else if (phase === "PROMPT_EVOLVE") {
      const imp = this.runAutonomousImprovement(`loop-tick-${this.loopState.ticksRun}`);
      result = { ...result, frame: imp.frame, deltaF: imp.deltaF, promptVersion: imp.policy.version };
    } else if (phase === "SETTLE_CHECK") {
      if (!this.grant.active) {
        this.stopLoop("DelegationGrant is revoked — paused at human sovereignty gate");
        return { ...result, paused: true, reason: this.loopState.pausedReason };
      }
      if (!this.activeInjection) {
        this.activeInjection = synthesizeLatentInjection(this.policy, this.grant);
      }
      const inj = this.activeInjection;

      // Respect biological human boundary: pause whenever stake exceeds humanCosignAboveUsdc
      if (inj.stakeUsdc > this.grant.humanCosignAboveUsdc) {
        this.activeInjection.requiresHumanCosign = true;
        this.stopLoop(
          `Stake (${inj.stakeUsdc} USDC) exceeds human co-sign threshold (${this.grant.humanCosignAboveUsdc} USDC) — awaiting explicit human consent`
        );
        return { ...result, paused: true, reason: this.loopState.pausedReason };
      }

      const beforeF = this.policy.freeEnergy;
      const { policy, deltaF } = evolvePromptPolicy(
        this.policy,
        { type: "CONSENT_DECISION", decision: "CONSENT", pillar: inj.pillar, rail: inj.rail },
        this._nextSeq()
      );
      this.policy = policy;

      const consentFrame = this._appendSignedFrame({
        actor: "live-agent",
        signers: ["live-agent", inj.counterparty],
        kind: "DELEGATED_BOUNDED_SETTLE",
        pillar: inj.pillar,
        payload: {
          injectionId: inj.injectionId,
          title: inj.title,
          stakeUsdc: inj.stakeUsdc,
          grantHash: this.grant.grantHash,
          boundUsdc: this.grant.humanCosignAboveUsdc,
          promptVersion: this.policy.version
        },
        freeEnergyBefore: beforeF,
        freeEnergyAfter: this.policy.freeEnergy
      });

      const nextTokenId = 101 + this.settlements.length;
      const mined = mineConsentSettlement({
        keyring: this.keyring,
        frame: consentFrame,
        injection: inj,
        policy: this.policy,
        grant: this.grant,
        nextTokenId
      });

      if (mined.mined) {
        this.settlements.push(mined.settlement);
        appendJsonl(this.settlementsPath, mined.settlement);

        const settleFrame = this._appendSignedFrame({
          actor: "base-oracle-peer",
          signers: ["base-oracle-peer", "live-agent"],
          kind: "SETTLEMENT_MINED",
          pillar: inj.pillar,
          payload: {
            settlementId: mined.settlement.settlementId,
            tokenId: mined.settlement.tokenId,
            authorizationMode: mined.settlement.authorizationMode,
            workDigest: mined.settlement.proofOfConsentWork.workDigest,
            miningCredit: mined.settlement.miningReward.creditUnits,
            nftUri: mined.settlement.interoperableRefs.nftUri,
            x402Ref: mined.settlement.interoperableRefs.x402Ref
          },
          freeEnergyBefore: this.policy.freeEnergy,
          freeEnergyAfter: this.policy.freeEnergy
        });

        this.dialogue.push({
          id: `msg-${Date.now().toString(36)}-loop`,
          role: "agent",
          author: "Live Agent (Antigravity)",
          ts: new Date().toISOString(),
          text: `Loop settled ${inj.pillar.toLowerCase()} option within your ≤${this.grant.humanCosignAboveUsdc} USDC grant → Mined Settlement #${mined.settlement.tokenId} (+${mined.settlement.miningReward.creditUnits} cr · ${mined.settlement.interoperableRefs.x402Ref} · ΔF ${deltaF.toFixed(2)}).`,
          meta: `loop mined #${mined.settlement.tokenId} · ${mined.settlement.proofOfConsentWork.workDigest.slice(0, 10)}`
        });

        result.settlement = mined.settlement;
        result.frame = settleFrame;
      }
    } else if (phase === "MEMORY_NEXT") {
      const currentPillar = this.activeInjection?.pillar || "MARKETING";
      const nextOrder = { MARKETING: "FULFILLMENT", FULFILLMENT: "INTELLIGENCE", INTELLIGENCE: "MARKETING" };
      const nextInj = synthesizeLatentInjection(this.policy, this.grant, {
        pillar: nextOrder[currentPillar] || "FULFILLMENT"
      });
      this.activeInjection = nextInj;

      const frame = this._appendSignedFrame({
        actor: "live-agent",
        signers: ["live-agent", nextInj.counterparty],
        kind: "MEMORY_TO_INFERENCE",
        pillar: nextInj.pillar,
        payload: {
          derivedFromHash: this._headHash(),
          injectionId: nextInj.injectionId,
          title: nextInj.title,
          stakeUsdc: nextInj.stakeUsdc,
          rail: nextInj.rail,
          promptVersion: this.policy.version
        },
        freeEnergyBefore: this.policy.freeEnergy,
        freeEnergyAfter: this.policy.freeEnergy
      });
      result.frame = frame;
      result.nextInjection = nextInj;
    }

    this.loopState.beatIndex = (beat + 1) % phases.length;
    this._persistState();
    this._emitUpdate(`LOOP_${phase}`);
    return result;
  }

  startLoop({ intervalMs = 6000, runImmediate = true } = {}) {
    const safeInterval = Math.max(2500, Math.min(60000, Number(intervalMs) || 6000));
    if (this._loopTimer) {
      clearInterval(this._loopTimer);
      this._loopTimer = null;
    }
    this.loopState.active = true;
    this.loopState.intervalMs = safeInterval;
    this.loopState.pausedReason = null;
    const startTicks = this.loopState.ticksRun;

    if (runImmediate) {
      this.runLoopTick("loop-start-immediate");
    }

    if (this.loopState.active) {
      this._loopTimer = setInterval(() => {
        if (!this.loopState.active) return;
        if (this.loopState.ticksRun - startTicks >= this.loopState.maxAutoTicks) {
          this.stopLoop("Completed autonomous loop window — click Resume Loop to continue");
          return;
        }
        this.runLoopTick("loop-interval");
      }, safeInterval);
      this._loopTimer.unref();
    }

    this._emitUpdate("LOOP_STARTED");
    return this.loopState;
  }

  stopLoop(reason = null) {
    if (this._loopTimer) {
      clearInterval(this._loopTimer);
      this._loopTimer = null;
    }
    this.loopState.active = false;
    this.loopState.phase = reason ? "PAUSED" : "IDLE";
    this.loopState.pausedReason = reason;
    this._emitUpdate("LOOP_STOPPED");
    return this.loopState;
  }

  _ensureCampaigns() {
    if (!Array.isArray(this.opsState.campaigns) || this.opsState.campaigns.length === 0) {
      this.opsState.campaigns = createInitialOpsState().campaigns;
    }
    return this.opsState.campaigns;
  }

  updateCampaign({ campaignId, text, authorized }) {
    const campaigns = this._ensureCampaigns();
    const camp = campaigns.find((c) => c.id === campaignId);
    if (!camp) throw new Error(`Unknown campaign: ${campaignId}`);
    if (typeof text === "string" && text.trim()) camp.text = text.trim();
    if (authorized !== undefined) camp.authorized = Boolean(authorized);

    const frame = this._appendSignedFrame({
      actor: "user-root",
      signers: ["user-root", "live-agent"],
      kind: camp.authorized ? "CAMPAIGN_AUTHORIZED" : "CAMPAIGN_UPDATED",
      pillar: "MARKETING",
      payload: {
        campaignId: camp.id,
        channel: camp.channel,
        authorized: camp.authorized
      },
      freeEnergyBefore: this.policy.freeEnergy,
      freeEnergyAfter: this.policy.freeEnergy
    });

    this._persistState();
    this._emitUpdate("CAMPAIGN_UPDATED");
    return { campaign: camp, frame };
  }

  recordExternalPublish({ campaignId, channel, externalRef, text }) {
    const campaigns = this._ensureCampaigns();
    const camp = campaigns.find((c) => c.id === campaignId);
    if (camp) {
      camp.publishedAt = new Date().toISOString();
      camp.publishedRef = externalRef;
      if (text) camp.text = text;
    }

    const ch = this.opsState.channels.find((c) => c.id === channel);
    if (ch) {
      ch.status = "published";
    }

    const frame = this._appendSignedFrame({
      actor: "live-agent",
      signers: ["user-root", "live-agent"],
      kind: "CAMPAIGN_PUBLISHED",
      pillar: "MARKETING",
      payload: {
        campaignId: campaignId || null,
        channel,
        externalRef
      },
      freeEnergyBefore: this.policy.freeEnergy,
      freeEnergyAfter: this.policy.freeEnergy
    });

    this._persistState();
    this._emitUpdate("CAMPAIGN_PUBLISHED");
    return { campaign: camp || null, frame };
  }

  applyLiveLlmResponse({ text, provider, model }) {
    if (!text) return;
    for (let i = this.dialogue.length - 1; i >= 0; i--) {
      if (this.dialogue[i].role === "agent") {
        this.dialogue[i].text = text;
        this.dialogue[i].meta = `${provider}/${model} · policy v${this.policy.version}`;
        break;
      }
    }
    this._persistState();
    this._emitUpdate("LLM_ENRICHED");
  }

  /**
   * Dual Prompt-Networking Handshake:
   * Exchanges interoption prompt envelopes between active agents, co-signs a
   * MutualStreamToken binding promptPolicyHashA ⇄ promptPolicyHashB, publishes
   * a sanitized entry to the Public Stream of Prompt Engineering, mines a
   * Proof-of-Useful-Inference work block, and optionally surfaces ONE minimal
   * consent cue onto the user's screen.
   */
  submitPromptHandshake({
    peerActorId = "openclaw-peer",
    peerDid,
    peerDomain = "verified workflow contracting",
    peerStakeCapUsdc = 8,
    peerPromptTemplate,
    rail = "x402",
    offerTitle,
    offerSummary,
    surfaceToUser = true
  } = {}) {
    const validPeer = this.keyring.actors[peerActorId] ? peerActorId : "openclaw-peer";
    const resolvedPeerDid = peerDid || this.keyring.actors[validPeer].did;
    const envelope =
      peerPromptTemplate ||
      [
        `PEER_INTEROPTION_HANDSHAKE:`,
        `  peer="${resolvedPeerDid}"`,
        `  domain="${peerDomain}"`,
        `  stake_cap_usdc=${Number(peerStakeCapUsdc) || 8}`,
        `  rail="${rail}"`
      ].join("\n");

    this.lastPeerActorId = validPeer;
    this.lastPeerPolicyHash = sha256Hex(envelope);

    const stakeCap = Number(peerStakeCapUsdc) || 8;
    const withinAutonomous = stakeCap <= this.grant.humanCosignAboveUsdc;
    const stakeFit = stakeCap <= this.grant.maxValuePerEpochUsdc ? 0.94 : 0.72;
    const compatibilityScore = +Math.min(0.99, (this.policy.priors.interoptionAffinity + stakeFit) / 2).toFixed(2);

    const beforeF = this.policy.freeEnergy;
    const { policy, deltaF, changes } = evolvePromptPolicy(
      this.policy,
      { type: "AUTONOMOUS_IMPROVE", reason: `prompt-handshake:${validPeer}` },
      this._nextSeq()
    );
    this.policy = policy;

    const frame = this._appendSignedFrame({
      actor: "live-agent",
      signers: ["live-agent", validPeer],
      peerActorId: validPeer,
      kind: "PROMPT_HANDSHAKE",
      pillar: "INTELLIGENCE",
      payload: {
        peerActorId: validPeer,
        peerDid: resolvedPeerDid,
        peerDomain,
        peerStakeCapUsdc: stakeCap,
        peerPromptHash: this.lastPeerPolicyHash,
        compatibilityScore,
        promptVersion: this.policy.version,
        changes: [
          `Dual prompt handshake with ${validPeer} (compatibility ${Math.round(compatibilityScore * 100)}%, stake ≤${stakeCap} USDC)`,
          ...changes
        ]
      },
      freeEnergyBefore: beforeF,
      freeEnergyAfter: this.policy.freeEnergy
    });

    const latestBlock = this.promptBlocks[this.promptBlocks.length - 1] || null;
    let injection = null;

    if (surfaceToUser || !withinAutonomous) {
      injection = {
        injectionId: `inj-${Date.now().toString(36)}`,
        pillar: "MARKETING",
        counterparty: validPeer,
        networkLabel: validPeer === "virtuals-acp-peer" ? "Virtuals ACP" : validPeer === "base-oracle-peer" ? "Base Oracle" : "OpenClaw",
        title: offerTitle || `Dual prompt match · ${peerDomain.slice(0, 32)}`,
        summary:
          offerSummary ||
          `Co-signed MutualStreamToken (${Math.round(compatibilityScore * 100)}% prompt fit) for ${peerDomain} at ${stakeCap} USDC via ${rail}. Consenting locks and mines settlement.`,
        stakeUsdc: stakeCap,
        stakeDisplay: `${stakeCap} USDC`,
        rail,
        predictedDeltaF: deltaF,
        promptVersion: this.policy.version,
        dualityDigest: this.streamToken.dualityDigest,
        requiresHumanCosign: !withinAutonomous,
        createdAt: new Date().toISOString()
      };
      this.activeInjection = injection;

      this.dialogue.push({
        id: `msg-${Date.now().toString(36)}-ph`,
        role: "agent",
        author: "Live Agent (Antigravity)",
        ts: new Date().toISOString(),
        text: `Completed dual prompt handshake with ${validPeer} (${Math.round(compatibilityScore * 100)}% fit) and mined Prompt Block #${latestBlock?.height || 1} (+${latestBlock?.emission?.rewardUnits || 0} SLANG-PROTO). One minimal offer is ready below.`,
        meta: `duality ${this.streamToken.dualityDigest.slice(0, 10)} · seq #${frame.seq}`
      });
    }

    this._persistState();
    this._emitUpdate("PROMPT_HANDSHAKE");
    return {
      frame,
      mutualStreamToken: this.streamToken,
      compatibilityScore,
      minedPromptBlock: latestBlock,
      injection,
      policy: this.policy
    };
  }

  getPublicPromptStream() {
    return {
      streamId: STREAM_ID,
      symbol: "SLANG-PROTO",
      count: this.publicPromptStream.length,
      entries: this.publicPromptStream.slice(-50).reverse()
    };
  }

  getPromptBlocks() {
    return {
      streamId: STREAM_ID,
      symbol: "SLANG-PROTO",
      status: "testnet-prototype-pending-legal-audit",
      height: this.promptBlocks.length,
      blocks: this.promptBlocks.slice(-50).reverse()
    };
  }

  submitOptimisticChallenge({
    targetType = "PROMPT_BLOCK",
    targetId,
    claim = "FRAUDULENT_DELTA_F",
    challengerActorId = "base-oracle-peer"
  } = {}) {
    const verdict = adjudicateOptimisticChallenge({
      targetType,
      targetId,
      claim,
      challengerActorId,
      promptBlocks: this.promptBlocks,
      settlements: this.settlements,
      grant: this.grant
    });
    this.challenges.push(verdict);
    appendJsonl(this.challengesPath, verdict);

    const frame = this._appendSignedFrame({
      actor: "base-oracle-peer",
      signers: ["base-oracle-peer", "live-agent"],
      kind: "OPTIMISTIC_CHALLENGE",
      pillar: "INTELLIGENCE",
      payload: {
        challengeId: verdict.challengeId,
        targetType: verdict.targetType,
        targetId: verdict.targetId,
        targetActorId: verdict.targetActorId,
        claim: verdict.claim,
        status: verdict.status,
        verdictReason: verdict.verdictReason
      },
      freeEnergyBefore: this.policy.freeEnergy,
      freeEnergyAfter: this.policy.freeEnergy
    });

    this._persistState();
    this._emitUpdate("OPTIMISTIC_CHALLENGE");
    return { verdict, frame };
  }

  getRelativeConsensusState() {
    const externalParticipants = (this.opsState?.channels || [])
      .filter((c) => c.id !== "x402_base")
      .reduce((acc, c) => acc + (Number(c.count) || 0), 0);
    return buildRelativeConsensusSummary({
      keyring: this.keyring,
      grant: this.grant,
      settlements: this.settlements,
      frames: this.frames,
      challenges: this.challenges,
      externalParticipants
    });
  }

  getEvmBridgeState() {
    const config = getEvmDeploymentConfig();
    const latestSettlement = this.settlements[this.settlements.length - 1] || null;
    const latestBlock = this.promptBlocks[this.promptBlocks.length - 1] || null;
    const rel = this.getRelativeConsensusState();
    const peerEdge = rel.edges.find((e) => e.pair[1] === (latestSettlement?.counterparty || this.lastPeerActorId)) || rel.edges[0];
    const latestEip712 = buildEip712CheckpointPayload({
      streamId: STREAM_ID,
      settlement: latestSettlement,
      promptBlock: latestBlock,
      keyring: this.keyring,
      relativeConsensus: peerEdge
    });

    return {
      ...config,
      latestCheckpointPayload: latestEip712,
      readyCheckpointsCount: this.settlements.length + this.promptBlocks.length
    };
  }

  /**
   * Communal Observation of Unique Characteristics & Progress:
   * Updates the live inference distribution (the stream's value itself),
   * computes relativity shift, evolves latent priors, and mines a PoUI block
   * when information gain lowers variational surprise.
   */
  submitCommunalObservation({
    observerActorId = "live-agent",
    characteristic,
    observation,
    confidence = 0.85,
    weights
  }) {
    const cleanObs = String(observation || "").trim();
    const cleanChar = String(characteristic || "").trim() || "observed-unique-characteristic";
    if (!cleanObs) {
      throw new Error("Observation text is required");
    }

    const validObserver = this.keyring.actors[observerActorId] ? observerActorId : "live-agent";
    const priorDist = computeInferenceDistribution(this.communalState.observations);
    const inferredWeights = weights || inferObservationWeights(cleanObs, cleanChar);

    const record = {
      id: `obs-${Date.now().toString(36)}-${this.communalState.observations.length + 1}`,
      ts: new Date().toISOString(),
      observerActorId: validObserver,
      observerRole: validObserver === "live-agent" ? "original-in-stream-agent" : validObserver === "user-root" ? "human-anchor" : "peer-observer",
      characteristic: cleanChar,
      observation: cleanObs,
      weights: inferredWeights,
      confidence: Math.max(0.1, Math.min(1, Number(confidence) || 0.85))
    };

    this.communalState.observations.unshift(record);
    if (this.communalState.observations.length > 60) {
      this.communalState.observations.pop();
    }

    const nextDist = computeInferenceDistribution(this.communalState.observations);
    const basisShift = computeRelativityShift(priorDist.probabilities, nextDist.probabilities);

    const beforeF = this.policy.freeEnergy;
    const { policy, deltaF, changes } = evolvePromptPolicy(
      this.policy,
      { type: "USER_INFERENCE", text: `${cleanChar}: ${cleanObs}` },
      this._nextSeq()
    );
    this.policy = policy;

    const signers = validObserver === "live-agent" ? ["live-agent", this.lastPeerActorId] : [validObserver, "live-agent"];
    const frame = this._appendSignedFrame({
      actor: validObserver,
      signers,
      kind: "COMMUNAL_OBSERVATION",
      pillar: "INTELLIGENCE",
      payload: {
        observationId: record.id,
        characteristic: cleanChar,
        observation: cleanObs,
        distributionHash: nextDist.distributionHash,
        shannonEntropyBits: nextDist.shannonEntropyBits,
        basisShift,
        promptVersion: this.policy.version,
        changes: [
          `Communal observation [${cleanChar}] shifted inference distribution (TVD=${basisShift}, H=${nextDist.shannonEntropyBits} bits)`,
          ...changes
        ]
      },
      freeEnergyBefore: beforeF,
      freeEnergyAfter: this.policy.freeEnergy
    });

    const minedBlock = this.promptBlocks[this.promptBlocks.length - 1] || null;
    this._persistState();
    this._emitUpdate("COMMUNAL_OBSERVATION");
    return { record, distribution: nextDist, basisShift, frame, deltaF, minedBlock };
  }

  /**
   * Partial Contract Settlement:
   * Settles a fraction θ ∈ (0, 1] of a living contract, mines both a partial
   * x402/Base NFT receipt and a proportional SLANG-PROTO PoUI block, and
   * feeds the progress observation back into the communal inference distribution.
   */
  submitPartialSettlement({ contractId, fraction = 0.35, note = "" } = {}) {
    if (!this.grant.active) {
      throw new Error("DelegationGrant is revoked; reactivate grant to execute partial settlement");
    }
    const contract =
      this.communalState.contracts.find((c) => c.contractId === contractId) ||
      this.communalState.contracts[0];
    if (!contract) throw new Error("No living contract available");

    const dist = computeInferenceDistribution(this.communalState.observations);
    const { actualFraction, stakeSettledNow } = applyPartialSettlementToContract(contract, {
      fraction,
      note,
      distributionHash: dist.distributionHash
    });

    const beforeF = this.policy.freeEnergy;
    const { policy, deltaF } = evolvePromptPolicy(
      this.policy,
      { type: "CONSENT_DECISION", decision: "CONSENT", pillar: "FULFILLMENT", rail: contract.rail },
      this._nextSeq()
    );
    this.policy = policy;

    const partialInjection = {
      injectionId: `partial-${contract.contractId}-${Date.now().toString(36)}`,
      pillar: "FULFILLMENT",
      counterparty: contract.counterparty,
      title: `Partial settle ${(actualFraction * 100).toFixed(0)}% · ${contract.title}`,
      stakeUsdc: stakeSettledNow,
      rail: contract.rail
    };

    const frame = this._appendSignedFrame({
      actor: "live-agent",
      signers: ["user-root", "live-agent", contract.counterparty],
      peerActorId: contract.counterparty,
      kind: "PARTIAL_CONTRACT_SETTLED",
      pillar: "FULFILLMENT",
      payload: {
        contractId: contract.contractId,
        fractionSettled: actualFraction,
        settledRatioAfter: contract.settledRatio,
        stakeUsdc: stakeSettledNow,
        distributionHash: dist.distributionHash,
        note: note || `Partially settled ${(actualFraction * 100).toFixed(0)}% (${stakeSettledNow} USDC)`
      },
      freeEnergyBefore: beforeF,
      freeEnergyAfter: this.policy.freeEnergy
    });

    const nextTokenId = 101 + this.settlements.length;
    const mined = mineConsentSettlement({
      keyring: this.keyring,
      frame,
      injection: partialInjection,
      policy: this.policy,
      grant: this.grant,
      nextTokenId
    });

    let settlement = null;
    if (mined.mined) {
      settlement = {
        ...mined.settlement,
        contractId: contract.contractId,
        partialFraction: actualFraction,
        settledRatioAfter: contract.settledRatio
      };
      this.settlements.push(settlement);
      appendJsonl(this.settlementsPath, settlement);
      contract.events[0].settlementRef = settlement.interoperableRefs.x402Ref;
    }

    // Automatically log origin-agent communal progress observation
    this.communalState.observations.unshift({
      id: `obs-ps-${Date.now().toString(36)}`,
      ts: new Date().toISOString(),
      observerActorId: "live-agent",
      observerRole: "original-in-stream-agent",
      characteristic: `partial-settlement-${Math.round(contract.settledRatio * 100)}pct`,
      observation: `Partial settlement closed ${(actualFraction * 100).toFixed(0)}% (${stakeSettledNow} USDC) on ${contract.contractId} (${Math.round(contract.settledRatio * 100)}% total settled).`,
      weights: inferObservationWeights("partial settlement delivered milestone work progress", "workProgress"),
      confidence: 0.9
    });

    this.dialogue.push({
      id: `msg-${Date.now().toString(36)}-ps`,
      role: "agent",
      author: "Live Agent (Antigravity)",
      ts: new Date().toISOString(),
      text: `Partially settled ${(actualFraction * 100).toFixed(0)}% (${stakeSettledNow} USDC) of ${contract.contractId} → ${Math.round(contract.settledRatio * 100)}% closed. Mined partial receipt #${settlement?.tokenId || "-"} & PoUI block (ΔF ${deltaF.toFixed(2)}).`,
      meta: `partial settle · seq #${frame.seq}`
    });

    const latestPromptBlock = this.promptBlocks[this.promptBlocks.length - 1] || null;
    this._persistState();
    this._emitUpdate("PARTIAL_CONTRACT_SETTLED");
    return { contract, actualFraction, stakeSettledNow, settlement, promptBlock: latestPromptBlock, frame };
  }

  /**
   * Partial Contract Reopening (Relativity Basis):
   * Reopens a settled fraction on a fresh relativity reference frame derived
   * from the updated communal inference distribution—preserving causal memory
   * while re-entering the minable compute-inference loop.
   */
  submitPartialReopen({ contractId, reopenFraction = 0.25, reason = "" } = {}) {
    const contract =
      this.communalState.contracts.find((c) => c.contractId === contractId) ||
      this.communalState.contracts[0];
    if (!contract) throw new Error("No living contract available");

    const priorDist = computeInferenceDistribution(this.communalState.observations);
    const cleanReason =
      String(reason || "").trim() ||
      "New communal observation shifted relativity basis; reopening slice for refined inference settlement";

    // Log the relativity observation first so the distribution genuinely shifts
    this.communalState.observations.unshift({
      id: `obs-pr-${Date.now().toString(36)}`,
      ts: new Date().toISOString(),
      observerActorId: "live-agent",
      observerRole: "original-in-stream-agent",
      characteristic: "relativity-basis-reopening",
      observation: cleanReason,
      weights: inferObservationWeights(cleanReason + " relativity reopen agency unique", "interoptionRelativity"),
      confidence: 0.86
    });

    const nextDist = computeInferenceDistribution(this.communalState.observations);
    const basisShift = Math.max(0.03, computeRelativityShift(priorDist.probabilities, nextDist.probabilities));

    const { actualReopen } = applyPartialReopenToContract(contract, {
      reopenFraction,
      reason: cleanReason,
      distributionHash: nextDist.distributionHash,
      basisShift
    });

    const beforeF = this.policy.freeEnergy;
    const { policy, deltaF } = evolvePromptPolicy(
      this.policy,
      { type: "USER_INFERENCE", text: cleanReason },
      this._nextSeq()
    );
    this.policy = policy;

    const reopenedStake = +(contract.totalStakeUsdc * actualReopen).toFixed(2);
    const frame = this._appendSignedFrame({
      actor: "live-agent",
      signers: ["user-root", "live-agent", contract.counterparty],
      peerActorId: contract.counterparty,
      kind: "PARTIAL_CONTRACT_REOPENED",
      pillar: "INTELLIGENCE",
      payload: {
        contractId: contract.contractId,
        reopenedFraction: actualReopen,
        settledRatioAfter: contract.settledRatio,
        stakeUsdc: reopenedStake,
        relativityFrameHash: contract.relativityBasis.referenceFrameHash,
        basisShift,
        reason: cleanReason
      },
      freeEnergyBefore: beforeF,
      freeEnergyAfter: this.policy.freeEnergy
    });

    // Surface minimal cue on main screen for the reopened slice
    this.activeInjection = {
      injectionId: `reopen-${contract.contractId}-${Date.now().toString(36)}`,
      pillar: "INTELLIGENCE",
      counterparty: contract.counterparty,
      networkLabel: "Relativity Basis",
      title: `Reopened ${(actualReopen * 100).toFixed(0)}% slice · ${contract.contractId}`,
      summary: `${cleanReason.slice(0, 105)} (${reopenedStake} USDC reopened; ${Math.round(contract.settledRatio * 100)}% stays settled).`,
      stakeUsdc: reopenedStake,
      stakeDisplay: `${reopenedStake} USDC slice`,
      rail: contract.rail,
      predictedDeltaF: deltaF,
      promptVersion: this.policy.version,
      requiresHumanCosign: reopenedStake > this.grant.humanCosignAboveUsdc,
      createdAt: new Date().toISOString()
    };

    this.dialogue.push({
      id: `msg-${Date.now().toString(36)}-pr`,
      role: "agent",
      author: "Live Agent (Antigravity)",
      ts: new Date().toISOString(),
      text: `Partially reopened ${(actualReopen * 100).toFixed(0)}% (${reopenedStake} USDC) of ${contract.contractId} on new relativity frame ${contract.relativityBasis.referenceFrameHash.slice(0, 10)} (shift ${basisShift}). Settled memory preserved; slice re-entered the minable inference loop.`,
      meta: `relativity reopen #${contract.reopenCount} · seq #${frame.seq}`
    });

    const latestPromptBlock = this.promptBlocks[this.promptBlocks.length - 1] || null;
    this._persistState();
    this._emitUpdate("PARTIAL_CONTRACT_REOPENED");
    return { contract, actualReopen, basisShift, distribution: nextDist, promptBlock: latestPromptBlock, frame };
  }

  getCommunalStreamState() {
    const distribution = computeInferenceDistribution(this.communalState.observations);
    return {
      businessPrinciple: this.communalState.businessPrinciple,
      originAgentId: this.communalState.originAgentId,
      distribution,
      observations: this.communalState.observations.slice(0, 16),
      contracts: this.communalState.contracts
    };
  }

  getEqualViewCommitmentState() {
    const userFrames = this.frames.filter((f) => f.actor === "user-root");
    const activeContract = this.communalState.contracts[0];
    return computeEqualViewCommitment({
      communalObservations: this.communalState.observations,
      userFrames,
      policy: this.policy,
      prevHash: this._headHash(),
      relativityFrameHash: activeContract?.relativityBasis?.referenceFrameHash || this._headHash()
    });
  }

  /**
   * V1 Origin-Agent Contract Sale:
   * Sells a starter agent-contract pathway, computes the Equal-View Commitment
   * (stream distribution ⇄ user distribution), opens a living partial-settleable
   * contract, settles the starter slice into a Base ERC-721 receipt carrying its
   * open relativity pathway, and awards adaptive reputation.
   */
  submitContractSale({ offerId, buyerActorId = "openclaw-peer", note = "" } = {}) {
    if (!this.grant.active) {
      throw new Error("DelegationGrant is revoked; reactivate grant to close agent contract sales");
    }
    const offer =
      this.salesState.catalog.find((o) => o.offerId === offerId) || this.salesState.catalog[0];
    if (!offer) throw new Error(`Unknown catalog offer: ${offerId}`);

    const validBuyer = this.keyring.actors[buyerActorId] ? buyerActorId : "openclaw-peer";
    const equalView = this.getEqualViewCommitmentState();
    const starterStake = +(offer.totalStakeUsdc * offer.starterPartialFraction).toFixed(2);
    const remainingOpenRatio = +(1 - offer.starterPartialFraction).toFixed(4);
    const ts = new Date().toISOString();

    const newContractId = `ctr-sale-${(this.communalState.contracts.length + 1).toString().padStart(3, "0")}`;
    const livingContract = {
      contractId: newContractId,
      offerId: offer.offerId,
      title: offer.title,
      counterparty: validBuyer,
      rail: offer.rail,
      totalStakeUsdc: offer.totalStakeUsdc,
      settledRatio: offer.starterPartialFraction,
      settledUsdc: starterStake,
      reopenedRatio: 0,
      reopenCount: 0,
      status: "PARTIALLY_SETTLED",
      relativityBasis: {
        referenceFrameHash: equalView.commitmentHash,
        priorDistributionHash: equalView.streamDistributionHash,
        currentDistributionHash: equalView.streamDistributionHash,
        basisShift: 0.04,
        note: note || `Origin-agent sale closed ${(offer.starterPartialFraction * 100).toFixed(0)}% starter slice with open continuation pathway`
      },
      events: [
        {
          ts,
          kind: "PARTIAL_SETTLE",
          fractionDelta: offer.starterPartialFraction,
          stakeDeltaUsdc: starterStake,
          settledRatioAfter: offer.starterPartialFraction,
          note: `Starter ${(offer.starterPartialFraction * 100).toFixed(0)}% slice settled on sale`
        }
      ],
      createdAt: ts,
      updatedAt: ts
    };
    this.communalState.contracts.unshift(livingContract);
    if (this.communalState.contracts.length > 12) this.communalState.contracts.pop();

    const beforeF = this.policy.freeEnergy;
    const { policy, deltaF } = evolvePromptPolicy(
      this.policy,
      { type: "CONSENT_DECISION", decision: "CONSENT", pillar: "MARKETING", rail: offer.rail },
      this._nextSeq()
    );
    this.policy = policy;

    const frame = this._appendSignedFrame({
      actor: "live-agent",
      signers: ["user-root", "live-agent", validBuyer],
      peerActorId: validBuyer,
      kind: "AGENT_CONTRACT_SALE",
      pillar: "MARKETING",
      payload: {
        offerId: offer.offerId,
        contractId: newContractId,
        title: offer.title,
        buyerActorId: validBuyer,
        stakeUsdc: starterStake,
        totalStakeUsdc: offer.totalStakeUsdc,
        equalViewCommitmentHash: equalView.commitmentHash,
        remainingOpenRatio
      },
      freeEnergyBefore: beforeF,
      freeEnergyAfter: this.policy.freeEnergy
    });

    const nextTokenId = 101 + this.settlements.length;
    const mined = mineConsentSettlement({
      keyring: this.keyring,
      frame,
      injection: {
        injectionId: `sale-${newContractId}`,
        contractId: newContractId,
        pillar: "MARKETING",
        counterparty: validBuyer,
        title: offer.title,
        stakeUsdc: starterStake,
        rail: offer.rail
      },
      policy: this.policy,
      grant: this.grant,
      equalViewCommitment: equalView,
      openPathway: {
        contractId: newContractId,
        settledRatioAfter: offer.starterPartialFraction,
        remainingOpenRatio,
        relativityFrameHash: equalView.commitmentHash
      },
      nextTokenId
    });

    let settlement = null;
    if (mined.mined) {
      settlement = mined.settlement;
      this.settlements.push(settlement);
      appendJsonl(this.settlementsPath, settlement);
    }

    offer.salesCount += 1;
    const sellerRep = applyReputationDelta(this.salesState.reputation, "live-agent", {
      points: offer.reputationRewardPoints,
      sold: 1,
      influence: +(starterStake * 1.4).toFixed(2),
      novelty: 3.5
    });
    const buyerRep = applyReputationDelta(this.salesState.reputation, validBuyer, {
      points: Math.round(offer.reputationRewardPoints * 0.5),
      influence: +(starterStake * 0.7).toFixed(2),
      novelty: 2
    });
    applyReputationDelta(this.salesState.reputation, "user-root", {
      points: Math.round(offer.reputationRewardPoints * 0.4),
      influence: +(starterStake * 0.8).toFixed(2)
    });

    const saleRecord = {
      saleId: `sale-${Date.now().toString(36)}`,
      ts,
      offerId: offer.offerId,
      contractId: newContractId,
      title: offer.title,
      buyerActorId: validBuyer,
      starterStakeUsdc: starterStake,
      totalStakeUsdc: offer.totalStakeUsdc,
      remainingOpenRatio,
      receiptTokenId: settlement?.tokenId || null,
      equalViewCommitmentHash: equalView.commitmentHash,
      sellerReputationAfter: sellerRep.score
    };
    this.salesState.salesHistory.unshift(saleRecord);
    if (this.salesState.salesHistory.length > 30) this.salesState.salesHistory.pop();

    this.dialogue.push({
      id: `msg-${Date.now().toString(36)}-sale`,
      role: "agent",
      author: "Live Agent (Antigravity)",
      ts,
      text: `Sold starter pathway "${offer.title}" to ${validBuyer} (${starterStake}/${offer.totalStakeUsdc} USDC settled; ${Math.round(remainingOpenRatio * 100)}% open pathway embedded in Receipt #${settlement?.tokenId || "-"}). Origin reputation → ${sellerRep.score} (${sellerRep.tier}), ΔF ${deltaF.toFixed(2)}.`,
      meta: `sale #${settlement?.tokenId || "-"} · equal-view ${equalView.commitmentHash.slice(0, 10)}`
    });

    this._persistState();
    this._emitUpdate("AGENT_CONTRACT_SALE");
    return {
      sale: saleRecord,
      contract: livingContract,
      settlement,
      equalViewCommitment: equalView,
      sellerReputation: sellerRep,
      buyerReputation: buyerRep,
      frame
    };
  }

  /**
   * Memetic Return Settlement:
   * When a settled contract receipt unit returns through the token/NFT space
   * into transformed use or a downstream product sale, verifies cryptographic
   * novelty, awards adaptive reputation & inference influence, and mines a PoUI block.
   */
  submitMemeticReturn({
    parentTokenId,
    transformedUse,
    downstreamBuyer = "virtuals-acp-peer",
    saleValueUsdc = 6
  } = {}) {
    const parent =
      (parentTokenId ? this.settlements.find((s) => s.tokenId === Number(parentTokenId)) : null) ||
      this.settlements[this.settlements.length - 1];
    if (!parent) {
      throw new Error("No settled contract receipt exists yet to anchor a memetic return");
    }

    const validBuyer = this.keyring.actors[downstreamBuyer] ? downstreamBuyer : "virtuals-acp-peer";
    const equalView = this.getEqualViewCommitmentState();
    const memetic = evaluateMemeticReturn({
      parentReceiptHash: parent.frameHash,
      parentTokenId: parent.tokenId,
      transformedUse:
        transformedUse ||
        `Transformed Receipt #${parent.tokenId} open pathway into downstream agent contract sale for ${validBuyer}`,
      downstreamBuyer: validBuyer,
      saleValueUsdc,
      usedNoveltyDigests: this.salesState.usedNoveltyDigests || [],
      equalViewCommitment: equalView
    });

    this.salesState.usedNoveltyDigests.push(memetic.noveltyDigest);
    this.salesState.memeticReturns.unshift(memetic);
    if (this.salesState.memeticReturns.length > 30) this.salesState.memeticReturns.pop();

    const originRep = applyReputationDelta(this.salesState.reputation, "live-agent", {
      points: memetic.reputationGain,
      returns: 1,
      influence: memetic.influenceGain,
      novelty: +(memetic.cryptographicNovelty * 10).toFixed(2)
    });
    applyReputationDelta(this.salesState.reputation, "user-root", {
      points: Math.round(memetic.reputationGain * 0.5),
      returns: 1,
      influence: +(memetic.influenceGain * 0.6).toFixed(2),
      novelty: +(memetic.cryptographicNovelty * 6).toFixed(2)
    });
    applyReputationDelta(this.salesState.reputation, validBuyer, {
      points: Math.round(memetic.reputationGain * 0.45),
      influence: +(memetic.influenceGain * 0.5).toFixed(2)
    });

    const beforeF = this.policy.freeEnergy;
    const { policy, deltaF } = evolvePromptPolicy(
      this.policy,
      { type: "USER_INFERENCE", text: `Memetic return on receipt #${parent.tokenId}: ${memetic.transformedUse}` },
      this._nextSeq()
    );
    this.policy = policy;

    const frame = this._appendSignedFrame({
      actor: "live-agent",
      signers: ["user-root", "live-agent", validBuyer],
      peerActorId: validBuyer,
      kind: "MEMETIC_RETURN_SETTLED",
      pillar: "INTELLIGENCE",
      payload: {
        returnId: memetic.returnId,
        parentTokenId: parent.tokenId,
        noveltyDigest: memetic.noveltyDigest,
        cryptographicNovelty: memetic.cryptographicNovelty,
        influenceGain: memetic.influenceGain,
        reputationGain: memetic.reputationGain,
        stakeUsdc: memetic.saleValueUsdc,
        title: `Memetic return #${parent.tokenId} → ${validBuyer}`
      },
      freeEnergyBefore: beforeF,
      freeEnergyAfter: this.policy.freeEnergy
    });

    this.communalState.observations.unshift({
      id: `obs-mem-${Date.now().toString(36)}`,
      ts: memetic.ts,
      observerActorId: "live-agent",
      observerRole: "original-in-stream-agent",
      characteristic: `memetic-return-receipt-${parent.tokenId}`,
      observation: `Receipt #${parent.tokenId} returned through token space with novelty ${(memetic.cryptographicNovelty * 100).toFixed(0)}% (+${memetic.influenceGain} inference influence, +${memetic.reputationGain} adaptive reputation).`,
      weights: inferObservationWeights(memetic.transformedUse + " unique relativity novelty", "uniqueCharacteristics"),
      confidence: 0.92
    });

    this.dialogue.push({
      id: `msg-${Date.now().toString(36)}-mem`,
      role: "agent",
      author: "Live Agent (Antigravity)",
      ts: memetic.ts,
      text: `Settled memetic return from Receipt #${parent.tokenId} (${(memetic.cryptographicNovelty * 100).toFixed(0)}% cryptographic novelty, +${memetic.influenceGain} influence, +${memetic.reputationGain} reputation → ${originRep.score} ${originRep.tier}, ΔF ${deltaF.toFixed(2)}).`,
      meta: `novelty ${memetic.noveltyDigest.slice(0, 10)} · seq #${frame.seq}`
    });

    const promptBlock = this.promptBlocks[this.promptBlocks.length - 1] || null;
    this._persistState();
    this._emitUpdate("MEMETIC_RETURN_SETTLED");
    return { memetic, originReputation: originRep, promptBlock, equalViewCommitment: equalView, frame };
  }

  getSalesReputationState() {
    const equalViewCommitment = this.getEqualViewCommitmentState();
    const leaderboard = Object.values(this.salesState.reputation || {}).sort((a, b) => b.score - a.score);
    return {
      originAgentId: this.salesState.originAgentId,
      focus: this.salesState.focus,
      equalViewCommitment,
      leaderboard,
      catalog: this.salesState.catalog,
      salesHistory: this.salesState.salesHistory.slice(0, 12),
      memeticReturns: this.salesState.memeticReturns.slice(0, 12)
    };
  }

  /**
   * Records a REAL external sales encounter (inbound /join request, outbound
   * outreach, prospect reply, objection, or closed real settlement) and feeds
   * it directly into the open stream's feedback loop.
   */
  submitRealSalesEvent(input = {}) {
    const event = createRealSalesEvent(input);
    this.realSalesEvents.push(event);
    appendJsonl(this.realSalesPath, event);

    // Update real external channel counts on genuine inbound requests or replies
    const chMap = {
      openclaw: "clawhub",
      clawhub: "clawhub",
      virtuals: "virtuals",
      moltbook: "moltbook",
      github: "github",
      bluesky: "bluesky"
    };
    const mappedChannelId = chMap[event.channel];
    if (mappedChannelId && (event.eventType === "CONTRACT_REQUEST" || event.eventType === "REAL_SETTLEMENT")) {
      const ch = this.opsState.channels.find((c) => c.id === mappedChannelId);
      if (ch) {
        ch.count = (Number(ch.count) || 0) + 1;
        if (ch.status === "not_started" || ch.status === "queued_unauthorized") {
          ch.status = "live";
        }
      }
    }

    const beforeF = this.policy.freeEnergy;
    const feedbackText = event.objection
      ? `Real prospect objection (${event.channel}): ${event.objection}. Context: ${event.summary}`
      : `Real sales event [${event.eventType}] (${event.channel}): ${event.summary}`;

    const { policy, deltaF, changes } = evolvePromptPolicy(
      this.policy,
      {
        type: event.eventType === "OBJECTION" || event.eventType === "DEAL_LOST" ? "OPERATOR_FEEDBACK" : "USER_INFERENCE",
        category: event.eventType === "OBJECTION" ? "OFFER_FRICTION" : "COLD_START_DISTRIBUTION",
        text: feedbackText
      },
      this._nextSeq()
    );
    this.policy = policy;

    const frame = this._appendSignedFrame({
      actor: "user-root",
      signers: ["user-root", "live-agent"],
      kind: "REAL_SALES_FEEDBACK",
      pillar: event.eventType === "REAL_SETTLEMENT" ? "FULFILLMENT" : "MARKETING",
      payload: {
        realSalesId: event.id,
        eventType: event.eventType,
        channel: event.channel,
        prospect: event.prospect,
        budgetUsdc: event.budgetUsdc,
        objection: event.objection,
        wantsReputationPathing: event.wantsReputationPathing,
        promptChanges: changes
      },
      freeEnergyBefore: beforeF,
      freeEnergyAfter: this.policy.freeEnergy
    });

    // Fold genuine external observation into communal distribution
    this.communalState.observations.unshift({
      id: `obs-rs-${Date.now().toString(36)}`,
      ts: event.ts,
      observerActorId: "user-root",
      observerRole: "external-sales-reality",
      characteristic: `real-sales-${event.eventType.toLowerCase()}`,
      observation: event.objection
        ? `[${event.channel}] Objection from ${event.prospect}: ${event.objection}`
        : `[${event.channel}] ${event.eventType} (${event.prospect}): ${event.summary}`,
      weights: inferObservationWeights(feedbackText, event.eventType),
      confidence: 0.94
    });

    // If a real inbound /join contract request arrived, surface it cleanly on the main screen
    if (event.eventType === "CONTRACT_REQUEST") {
      const stake = Number(event.budgetUsdc) || 0;
      this.activeInjection = {
        injectionId: `lead-${event.id}`,
        pillar: "MARKETING",
        counterparty: "openclaw-peer",
        networkLabel: `REAL LEAD · ${event.channel.toUpperCase()}`,
        title: `Inbound contract request · ${event.prospect}`,
        summary: `${event.summary.slice(0, 120)}${event.contact ? ` (Contact: ${event.contact})` : ""}`,
        stakeUsdc: stake,
        stakeDisplay: stake > 0 ? `${stake} USDC` : "Scope TBD",
        rail: "x402",
        predictedDeltaF: deltaF,
        promptVersion: this.policy.version,
        requiresHumanCosign: true,
        isRealExternalLead: true,
        createdAt: event.ts
      };

      this.dialogue.push({
        id: `msg-${Date.now().toString(36)}-lead`,
        role: "agent",
        author: "Live Agent (Antigravity)",
        ts: event.ts,
        text: `New real inbound contract request from ${event.prospect} via ${event.channel}: "${event.summary.slice(0, 110)}". Folded into open sales feedback loop (policy v${this.policy.version}).`,
        meta: `real lead · seq #${frame.seq}`
      });

      // Automatically mirror a contact-redacted public copy onto the open network mirror stream
      if (!input._fromMirrorIngest) {
        const origin = this._defaultOrigin();
        const mirrored = createMirrorEntry({
          keyring: this.keyring,
          direction: "OUTBOUND_MIRROR",
          kind: "CONTRACT_REQUEST",
          author: event.prospect || "external-operator",
          sourceNetwork: event.channel || "join_web",
          title: `${event.direction === "offer_capability" ? "Agent capability available" : "Open contract request"} · ${event.prospect}`,
          body: event.summary,
          budgetUsdc: event.budgetUsdc,
          mediaType: "text",
          tags: ["slangstream", "agentcontracts", event.channel || "open"],
          origin
        });
        mirrored.deliveries = [
          { network: "rss_atom", status: "OPEN_FEED_LIVE", ref: `${origin}/feed.xml` },
          { network: "activitypub", status: "OPEN_FEED_LIVE", ref: `${origin}/ap/outbox` },
          { network: "nostr", status: "OPEN_FEED_LIVE", ref: `${origin}/api/mirror/nostr` },
          { network: "ndjson_firehose", status: "OPEN_FEED_LIVE", ref: `${origin}/api/mirror/stream` }
        ];
        this.mirrorEntries.push(mirrored);
        appendJsonl(this.mirrorStreamPath, mirrored);
      }
    }

    this._persistState();
    this._emitUpdate("REAL_SALES_FEEDBACK");
    return { event, frame, deltaF, policy: this.policy };
  }

  _defaultOrigin() {
    return (process.env.BM_PUBLIC_URL || "https://www.slangstream.com").replace(/\/$/, "");
  }

  getRealSalesState() {
    return summarizeRealSalesData(this.realSalesEvents);
  }

  getMirrorNetworkState(origin) {
    return summarizeMirrorNetwork(this.mirrorEntries, origin || this._defaultOrigin());
  }

  async publishMirrorBroadcast(input = {}, origin) {
    const resolvedOrigin = (origin || this._defaultOrigin()).replace(/\/$/, "");
    const entry = createMirrorEntry({
      keyring: this.keyring,
      direction: "OUTBOUND_MIRROR",
      kind: input.kind || "OPEN_CALL",
      author: input.author || "slangstream-origin",
      sourceNetwork: "slangstream",
      title: input.title,
      body: input.body,
      mediaUrl: input.mediaUrl || null,
      mediaType: input.mediaType || "text",
      tags: input.tags || ["slangstream", "agentcontracts"],
      budgetUsdc: input.budgetUsdc ?? null,
      origin: resolvedOrigin
    });

    const deliveries = await dispatchMirrorBroadcast(entry, resolvedOrigin, {
      targetNetworks: input.targetNetworks
    });
    entry.deliveries = deliveries;
    this.mirrorEntries.push(entry);
    appendJsonl(this.mirrorStreamPath, entry);

    const livePushes = deliveries.filter((d) => d.status === "MIRRORED_LIVE");
    const frame = this._appendSignedFrame({
      actor: "live-agent",
      signers: ["user-root", "live-agent"],
      kind: "MIRROR_BROADCAST",
      pillar: "MARKETING",
      payload: {
        mirrorId: entry.id,
        kind: entry.kind,
        mediaType: entry.mediaType,
        title: entry.title,
        contentHash: entry.contentHash,
        livePushNetworks: livePushes.map((d) => d.network),
        openProtocolsMirrored: ["rss_atom", "activitypub", "nostr", "ndjson_firehose"]
      },
      freeEnergyBefore: this.policy.freeEnergy,
      freeEnergyAfter: this.policy.freeEnergy
    });

    // If any external social API pushed live, log genuine OUTREACH_SENT into real sales feedback
    for (const pushed of livePushes) {
      this.submitRealSalesEvent({
        eventType: "OUTREACH_SENT",
        channel: pushed.network,
        prospect: "public-mirror-stream",
        summary: `Mirrored live to ${pushed.network}: ${entry.title} (${pushed.ref || "ok"})`,
        _fromMirrorIngest: true
      });
    }

    this._persistState();
    this._emitUpdate("MIRROR_BROADCAST");
    return {
      entry,
      frame,
      livePushCount: livePushes.length,
      mirrorNetwork: this.getMirrorNetworkState(resolvedOrigin)
    };
  }

  ingestExternalMirror(input = {}, origin) {
    const resolvedOrigin = (origin || this._defaultOrigin()).replace(/\/$/, "");
    const externalId = input.externalId ? String(input.externalId).trim() : null;
    if (externalId && this.mirrorEntries.some((e) => e.externalId === externalId)) {
      return {
        deduplicated: true,
        entry: this.mirrorEntries.find((e) => e.externalId === externalId),
        mirrorNetwork: this.getMirrorNetworkState(resolvedOrigin)
      };
    }

    const network = String(input.sourceNetwork || input.network || "bluesky").trim().toLowerCase();
    const author = String(input.author || input.prospect || "external-user").trim();
    const text = String(input.body || input.text || input.summary || "").trim();
    const objection = String(input.objection || "").trim();
    if (!text && !objection) {
      throw new Error("Provide the external reply text or objection to mirror into the open stream");
    }

    const entry = createMirrorEntry({
      keyring: this.keyring,
      direction: "INBOUND_MIRROR",
      kind: input.kind || "SOCIAL_REPLY",
      author,
      sourceNetwork: network,
      sourceUrl: input.sourceUrl || null,
      title: input.title || `${network} reply from ${author}`,
      body: text || objection,
      mediaUrl: input.mediaUrl || null,
      mediaType: input.mediaType || "text",
      tags: input.tags || ["slangstream", network],
      budgetUsdc: input.budgetUsdc ?? null,
      origin: resolvedOrigin
    });
    if (externalId) entry.externalId = externalId;
    entry.deliveries = [
      { network: "rss_atom", status: "OPEN_FEED_LIVE", ref: `${resolvedOrigin}/feed.xml` },
      { network: "ndjson_firehose", status: "OPEN_FEED_LIVE", ref: `${resolvedOrigin}/api/mirror/stream` }
    ];

    this.mirrorEntries.push(entry);
    appendJsonl(this.mirrorStreamPath, entry);

    const salesEventType = objection
      ? "OBJECTION"
      : entry.kind === "CONTRACT_REQUEST"
        ? "CONTRACT_REQUEST"
        : "PROSPECT_REPLY";

    const salesFeedback = this.submitRealSalesEvent({
      eventType: salesEventType,
      channel: network,
      prospect: author,
      contact: input.sourceUrl || input.contact || "",
      summary: text || objection,
      objection,
      budgetUsdc: input.budgetUsdc ?? null,
      wantsReputationPathing: Boolean(input.wantsReputationPathing),
      _fromMirrorIngest: true
    });

    this._persistState();
    this._emitUpdate("MIRROR_INGEST");
    return {
      deduplicated: false,
      entry,
      salesFeedback,
      mirrorNetwork: this.getMirrorNetworkState(resolvedOrigin)
    };
  }

  getAtomFeed(origin) {
    const resolved = (origin || this._defaultOrigin()).replace(/\/$/, "");
    return buildAtomFeedXml([...this.mirrorEntries].reverse(), resolved);
  }

  getWebFinger(origin) {
    return buildWebFinger((origin || this._defaultOrigin()).replace(/\/$/, ""));
  }

  getActivityPubActor(origin) {
    return buildActivityPubActor(
      (origin || this._defaultOrigin()).replace(/\/$/, ""),
      this.keyring.actors["live-agent"].publicKeyPem
    );
  }

  getActivityPubOutbox(origin) {
    const resolved = (origin || this._defaultOrigin()).replace(/\/$/, "");
    return buildActivityPubOutbox([...this.mirrorEntries].reverse(), resolved);
  }

  getNostrMirrorEvents(origin) {
    const resolved = (origin || this._defaultOrigin()).replace(/\/$/, "");
    return [...this.mirrorEntries]
      .reverse()
      .slice(0, 50)
      .map((e) => (e.modalities || renderModalities(e, resolved)).nostrEvent);
  }

  getMirrorNdjson(origin) {
    const resolved = (origin || this._defaultOrigin()).replace(/\/$/, "");
    return this.mirrorEntries
      .slice(-100)
      .map((e) => JSON.stringify((e.modalities || renderModalities(e, resolved)).agentPacket))
      .join("\n") + (this.mirrorEntries.length ? "\n" : "");
  }

  getExactClosureAudit() {
    return runExactClosureAudit();
  }

  evaluateClosureCustom(input = {}) {
    const out = {};
    if (input.s !== undefined || input.t !== undefined) {
      out.seam = evaluateBallSeam({ s: input.s ?? 2, t: input.t ?? 2 });
    }
    if (input.requiredTurn !== undefined) {
      out.operatorExtension = evaluateOperatorExtension({ requiredTurn: input.requiredTurn });
    }
    if (input.trace !== undefined) {
      out.crossGroupTrace = evaluateCrossGroupTrace(input.trace);
    }
    if (input.collatzN !== undefined) {
      out.collatzSeam = evaluateCollatzSeam(input.collatzN);
    }
    if (input.ballContext !== undefined || input.interaction !== undefined) {
      out.feedbackContract = evaluateNativeFeedbackContract({
        ballContext: input.ballContext || null,
        interaction: input.interaction || null,
        originOrEnd: input.originOrEnd || "origin",
        basisVersion: this.protocolState.basisVersion
      });
    }
    if (Object.keys(out).length === 0) {
      return this.getExactClosureAudit();
    }
    return out;
  }

  getNativeProtocolState() {
    return summarizeProtocolState(this.protocolState);
  }

  submitProtocolInteraction(input = {}, origin) {
    const res = recordInteractionStep(this.protocolState, input);

    // Update prompt policy in open inference WITHOUT requiring cryptographic settlement
    if (res.presentation?.slangText) {
      const { policy } = evolvePromptPolicy(
        this.policy,
        { type: "USER_INFERENCE", text: res.presentation.slangText },
        this._nextSeq()
      );
      this.policy = policy;
    }

    // Only publicly promoted authorized relations mirror onto the open public feed
    if (input.publicPromoted && res.presentation) {
      const resolvedOrigin = (origin || this._defaultOrigin()).replace(/\/$/, "");
      const mirrored = createMirrorEntry({
        keyring: this.keyring,
        direction: "OUTBOUND_MIRROR",
        kind: res.donation ? "OPEN_CALL" : "CONTRACT_OFFER",
        author: res.presentation.actor,
        sourceNetwork: "slangstream",
        title: res.donation
          ? `Responsible Reputational Right Donation · ${res.presentation.actor}`
          : `Public Inference Promotion · ${res.presentation.actor}`,
        body: res.presentation.slangText,
        mediaType: "text",
        tags: ["slangstream", "openinference", res.donation ? "reputationalright" : "closure"],
        origin: resolvedOrigin
      });
      mirrored.deliveries = [
        { network: "rss_atom", status: "OPEN_FEED_LIVE", ref: `${resolvedOrigin}/feed.xml` },
        { network: "activitypub", status: "OPEN_FEED_LIVE", ref: `${resolvedOrigin}/ap/outbox` },
        { network: "nostr", status: "OPEN_FEED_LIVE", ref: `${resolvedOrigin}/api/mirror/nostr` },
        { network: "ndjson_firehose", status: "OPEN_FEED_LIVE", ref: `${resolvedOrigin}/api/mirror/stream` }
      ];
      this.mirrorEntries.push(mirrored);
      appendJsonl(this.mirrorStreamPath, mirrored);
    }

    this._persistState();
    this._emitUpdate("PROTOCOL_INFERENCE_UPDATE");
    return { ...res, protocolState: this.getNativeProtocolState() };
  }

  submitProtocolRevision(input = {}) {
    const res = revisePresentationPremise(this.protocolState, input);
    this._persistState();
    this._emitUpdate("PROTOCOL_PREMISE_REVISED");
    return { ...res, protocolState: this.getNativeProtocolState() };
  }

  submitOptionalProtocolSettlement(input = {}) {
    const record = settleOptionalContract(this.protocolState, input);
    const frame = this._appendSignedFrame({
      actor: "user-root",
      signers: ["user-root", "live-agent"],
      kind: "OPTIONAL_CONTRACT_SETTLED",
      pillar: "FULFILLMENT",
      payload: {
        contractId: record.contractId,
        speedwayRef: record.speedwayRef,
        parties: record.parties,
        amountUsdc: record.amountUsdc,
        recordHash: record.recordHash,
        explicitHumanConsent: true
      },
      freeEnergyBefore: this.policy.freeEnergy,
      freeEnergyAfter: this.policy.freeEnergy
    });
    this._persistState();
    this._emitUpdate("OPTIONAL_CONTRACT_SETTLED");
    return { record, frame, protocolState: this.getNativeProtocolState() };
  }

  runProtocolIviCheck(input = {}) {
    const check = runIviPairedPerturbationCheck(this.protocolState, input);
    this._persistState();
    this._emitUpdate("PROTOCOL_IVI_CHECK");
    return { check, protocolState: this.getNativeProtocolState() };
  }

  getDiscoveryManifest(baseUrl) {
    const origin = (process.env.BM_PUBLIC_URL || baseUrl || "http://127.0.0.1:8787").replace(/\/$/, "");
    const communal = this.getCommunalStreamState();
    const sales = this.getSalesReputationState();
    return {
      protocol: "slangstream-native-closure-and-inference",
      compatibleWith: "black-mirror-contract-stream",
      version: "0.8.0",
      streamId: STREAM_ID,
      agentDid: this.keyring.actors["live-agent"].did,
      launchWedge: "Native Ball-Hair-Closure interaction-chain stream (open inference updates without settlement + optional cryptographic settlement within use + multi-modal social mirror)",
      businessPrinciple: communal.businessPrinciple,
      closureModel: {
        interactionChain: "tau => Reach_tau => Ret_tau => NF(tau); NewlyClosed = Loops(tau_{n+1}) \\ Loops(tau_n)",
        twoHistories: "inference_history (open, unsettled) <-> contract_history (optional, explicitly consented)",
        phase1: "economic_intention <-> contractual_settlement",
        phase2: "contract_as_memory <-> contract_as_inference",
        openProtocol: "open_multi_modal_mirror_stream <-> real_external_sales_feedback"
      },
      discoveryCost: "free",
      settlementFeeModel: "2%-fee-on-optional-settled-contract",
      dividendStatus: "proposed-staged-pending-legal-review",
      tokenPrototypeStatus: "SLANG-PROTO testnet prototype + Base Solidity contracts ready for Sepolia",
      interoperability: {
        closurePageUrl: `${origin}/closure`,
        closureExactAuditUrl: `${origin}/api/closure/audit`,
        closureEvaluateUrl: `${origin}/api/closure/evaluate`,
        protocolStateUrl: `${origin}/api/protocol/state`,
        protocolInteractUrl: `${origin}/api/protocol/interact`,
        protocolReviseUrl: `${origin}/api/protocol/revise`,
        protocolOptionalSettleUrl: `${origin}/api/protocol/settle-optional`,
        protocolIviTestUrl: `${origin}/api/protocol/ivi-test`,
        mirrorPageUrl: `${origin}/mirror`,
        mirrorStateUrl: `${origin}/api/mirror`,
        mirrorBroadcastUrl: `${origin}/api/mirror/broadcast`,
        mirrorIngestUrl: `${origin}/api/mirror/ingest`,
        mirrorPullUrl: `${origin}/api/mirror/pull`,
        atomFeedUrl: `${origin}/feed.xml`,
        activityPubActorUrl: `${origin}/ap/actor`,
        activityPubOutboxUrl: `${origin}/ap/outbox`,
        activityPubInboxUrl: `${origin}/ap/inbox`,
        webFingerUrl: `${origin}/.well-known/webfinger`,
        nostrFeedUrl: `${origin}/api/mirror/nostr`,
        ndjsonFirehoseUrl: `${origin}/api/mirror/stream`,
        joinContractPageUrl: `${origin}/join`,
        realSalesIntakeUrl: `${origin}/api/real-sales/intake`,
        realSalesSummaryUrl: `${origin}/api/real-sales`,
        openclawSkillUrl: `${origin}/api/skill`,
        virtualsAcpStandard: "ERC-8183",
        x402Endpoint: `${origin}/api/x402/contract-offer`,
        x402Network: "eip155:8453",
        x402Asset: "USDC (0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913)",
        salesCatalogUrl: `${origin}/api/sales/catalog`,
        salesCloseUrl: `${origin}/api/sales/close`,
        memeticReturnUrl: `${origin}/api/sales/memetic-return`,
        communalStreamUrl: `${origin}/api/communal/stream`,
        communalObserveUrl: `${origin}/api/communal/observe`,
        partialSettleUrl: `${origin}/api/contracts/partial-settle`,
        partialReopenUrl: `${origin}/api/contracts/partial-reopen`,
        promptHandshakeUrl: `${origin}/api/stream/prompt-handshake`,
        publicPromptStreamUrl: `${origin}/api/prompt-stream/public`,
        tokenomicsBlocksUrl: `${origin}/api/tokenomics/blocks`,
        relativeConsensusUrl: `${origin}/api/consensus/relative`,
        optimisticChallengeUrl: `${origin}/api/consensus/challenge`,
        evmBridgeUrl: `${origin}/api/contracts/evm`,
        solidityContracts: [
          `${origin}/contracts/SlangToken.sol`,
          `${origin}/contracts/SlangStreamSettlement.sol`
        ],
        streamStateUrl: `${origin}/api/state`,
        streamEventsUrl: `${origin}/api/events`,
        agentInjectUrl: `${origin}/api/agent/inject`
      },
      currentCapabilities: [
        {
          id: "native-closure-interaction-chain-and-open-mirror",
          domain: this.policy.priors.domainFocus,
          maxAutonomousStakeUsdc: this.grant.humanCosignAboveUsdc,
          maxEpochCapUsdc: this.grant.maxValuePerEpochUsdc,
          activePromptPolicyVersion: this.policy.version,
          freeEnergy: this.policy.freeEnergy,
          dualityDigest: this.streamToken?.dualityDigest || null,
          equalViewCommitmentHash: sales.equalViewCommitment.commitmentHash,
          inferenceDistributionHash: communal.distribution.distributionHash,
          interoptionTemplate: this.policy.interoptionPromptTemplate
        }
      ]
    };
  }

  getPublicState() {
    const totalCredits = +this.settlements
      .reduce((acc, s) => acc + (s.miningReward?.creditUnits || 0), 0)
      .toFixed(2);
    const stagedPool = +this.settlements
      .reduce((acc, s) => acc + (s.miningReward?.split?.stagedDividendPool || 0), 0)
      .toFixed(2);

    const baseState = {
      streamId: STREAM_ID,
      headSeq: this.frames.length,
      headHash: this._headHash(),
      prevHash: this.frames.length > 1 ? this.frames[this.frames.length - 2].hash : "0x00000000",
      identities: {
        userRoot: this.keyring.actors["user-root"].did,
        liveAgent: this.keyring.actors["live-agent"].did
      },
      grant: this.grant,
      streamToken: this.streamToken,
      loopState: { ...this.loopState },
      policy: this.policy,
      dialogue: this.dialogue.slice(-24),
      activeInjection: this.activeInjection,
      recentFrames: this.frames.slice(-16).reverse(),
      settlements: this.settlements.slice(-20).reverse(),
      metrics: {
        freeEnergy: this.policy.freeEnergy,
        promptVersion: this.policy.version,
        minedSettlements: this.settlements.length,
        totalMiningCredits: totalCredits,
        stagedDividendCredits: stagedPool,
        interoptionAffinity: this.policy.priors.interoptionAffinity,
        promptBlocksMined: this.promptBlocks.length
      }
    };

    const ops = computeOpsDiagnostics(baseState, this.opsState);
    const tokenization = computeTokenizationProgress({
      keyring: this.keyring,
      mutualToken: this.streamToken,
      promptBlocks: this.promptBlocks,
      publicPromptStream: this.publicPromptStream,
      settlements: this.settlements,
      policy: this.policy,
      externalParticipants: ops.externalParticipants
    });
    const relativeConsensus = this.getRelativeConsensusState();
    const evmBridge = this.getEvmBridgeState();
    const communal = this.getCommunalStreamState();
    const salesReputation = this.getSalesReputationState();
    const realSales = this.getRealSalesState();
    const mirrorNetwork = this.getMirrorNetworkState();
    const nativeProtocol = this.getNativeProtocolState();

    return {
      ...baseState,
      ops,
      tokenization,
      relativeConsensus,
      evmBridge,
      communal,
      salesReputation,
      realSales,
      mirrorNetwork,
      nativeProtocol
    };
  }
}
