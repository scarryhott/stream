(function () {
  let state = null;
  let busy = false;

  const movementPill = document.getElementById("movement-pill");
  const opsLiveDot = document.getElementById("ops-live-dot");
  const opsHeaderStatus = document.getElementById("ops-header-status");
  const opsHypothesis = document.getElementById("ops-hypothesis");
  const badgePhase1 = document.getElementById("badge-phase1");
  const badgePhase2 = document.getElementById("badge-phase2");
  const progressPercent = document.getElementById("progress-percent");
  const progressTelemetry = document.getElementById("progress-telemetry");
  const progressTrack = document.getElementById("progress-track");
  const progressFill = document.getElementById("progress-fill");
  const stageList = document.getElementById("stage-list");
  const blockerList = document.getElementById("blocker-list");
  const channelTbody = document.getElementById("channel-tbody");
  const externalCountLabel = document.getElementById("external-count-label");
  const feedbackLog = document.getElementById("feedback-log");
  const fbCountLabel = document.getElementById("fb-count-label");

  const feedbackForm = document.getElementById("feedback-form");
  const fbCategory = document.getElementById("fb-category");
  const fbSeverity = document.getElementById("fb-severity");
  const fbDiagnosis = document.getElementById("fb-diagnosis");
  const fbAction = document.getElementById("fb-action");
  const fbInject = document.getElementById("fb-inject");
  const btnSubmitFeedback = document.getElementById("btn-submit-feedback");
  const btnOpsImprove = document.getElementById("btn-ops-improve");
  const btnOpsLoopToggle = document.getElementById("btn-ops-loop-toggle");
  const btnOpsLoopStep = document.getElementById("btn-ops-loop-step");
  const loopPhaseBadge = document.getElementById("loop-phase-badge");
  const loopTicksBadge = document.getElementById("loop-ticks-badge");
  const loopSubtitle = document.getElementById("loop-subtitle");
  const loopFrameStream = document.getElementById("loop-frame-stream");
  const connectorStrip = document.getElementById("connector-strip");
  const campaignList = document.getElementById("campaign-list");
  const btnPromptHandshake = document.getElementById("btn-prompt-handshake");
  const tokPercent = document.getElementById("tok-percent");
  const tokTelemetry = document.getElementById("tok-telemetry");
  const tokFill = document.getElementById("tok-fill");
  const tokMilestones = document.getElementById("tok-milestones");
  const tokMutualBlock = document.getElementById("tok-mutual-block");
  const tokBlockList = document.getElementById("tok-block-list");
  const btnRunChallenge = document.getElementById("btn-run-challenge");
  const relEdgeList = document.getElementById("rel-edge-list");
  const evmCheckpointBlock = document.getElementById("evm-checkpoint-block");
  const challengeLog = document.getElementById("challenge-log");
  const commDistMeta = document.getElementById("comm-dist-meta");
  const commDistBars = document.getElementById("comm-dist-bars");
  const commTraits = document.getElementById("comm-traits");
  const livingContractsList = document.getElementById("living-contracts-list");
  const commObsList = document.getElementById("comm-obs-list");
  const observeForm = document.getElementById("observe-form");
  const obsTrait = document.getElementById("obs-trait");
  const obsText = document.getElementById("obs-text");
  const btnMemeticReturn = document.getElementById("btn-memetic-return");
  const salesCatalogGrid = document.getElementById("sales-catalog-grid");
  const equalViewBlock = document.getElementById("equal-view-block");
  const memeticReturnList = document.getElementById("memetic-return-list");
  const reputationBoard = document.getElementById("reputation-board");
  const realSalesKpis = document.getElementById("real-sales-kpis");
  const realSalesForm = document.getElementById("real-sales-form");
  const rsEventType = document.getElementById("rs-event-type");
  const rsChannel = document.getElementById("rs-channel");
  const rsProspect = document.getElementById("rs-prospect");
  const rsBudget = document.getElementById("rs-budget");
  const rsSummary = document.getElementById("rs-summary");
  const rsObjection = document.getElementById("rs-objection");
  const rsRepOptin = document.getElementById("rs-rep-optin");
  const realSalesRequests = document.getElementById("real-sales-requests");
  const realSalesObjections = document.getElementById("real-sales-objections");
  const toastEl = document.getElementById("toast");

  let toastTimer = null;
  function showToast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove("show"), 2600);
  }

  function esc(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  async function apiPost(url, body) {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body || {})
    });
    const raw = await res.text();
    let data = {};
    try {
      data = raw ? JSON.parse(raw) : {};
    } catch {
      data = { error: raw.slice(0, 140) || `Request failed (${res.status})` };
    }
    if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
    return data;
  }

  const CHANNEL_STATUSES = [
    ["not_started", "Not started"],
    ["ready_local", "Ready locally"],
    ["spec_ready", "Spec ready"],
    ["queued_unauthorized", "Queued (needs auth)"],
    ["local_active", "Active locally"],
    ["published", "Published"],
    ["live", "Live counterparties"]
  ];

  function renderAll() {
    if (!state || !state.ops) return;
    const ops = state.ops;
    const m = state.metrics;

    // Header & movement pill
    movementPill.textContent = ops.movementState;
    movementPill.className = `movement-pill ${ops.movementState}`;
    opsHeaderStatus.textContent = `seq #${state.headSeq} · ${ops.progressPercent}% to contract · policy v${m.promptVersion} · F=${m.freeEnergy.toFixed(2)}`;
    opsHypothesis.textContent = ops.businessHypothesis;

    // Closure badges & progress bar
    badgePhase1.textContent = ops.phase1ClosureReady
      ? `Phase 1: Closed (${m.minedSettlements} settled)`
      : "Phase 1: 0 settled contracts";
    badgePhase1.className = `closure-tag ${ops.phase1ClosureReady ? "ready" : ""}`;

    badgePhase2.textContent = ops.phase2ClosureReady
      ? "Phase 2: Active inference loop"
      : "Phase 2: Staged (needs ≥3 settled & F≤0.25)";
    badgePhase2.className = `closure-tag ${ops.phase2ClosureReady ? "ready" : ""}`;

    progressPercent.textContent = `${ops.progressPercent}%`;
    progressTelemetry.textContent = `seq #${state.headSeq} · policy v${m.promptVersion} · F=${m.freeEnergy.toFixed(2)} · ${m.minedSettlements} mined · ${ops.externalParticipants} external`;
    progressFill.style.width = `${ops.progressPercent}%`;
    progressTrack.setAttribute("aria-valuenow", String(ops.progressPercent));

    // Real-World Sales Data & Open-Stream Feedback Loop (strictly real-only)
    const rs = state.realSales;
    if (rs && realSalesKpis) {
      const c = rs.counts || {};
      const kpis = [
        { label: "Outreach Sent", val: c.outreachSent || 0, sub: rs.replyRatePercent !== null ? `${rs.replyRatePercent}% reply` : "real outbound" },
        { label: "Prospect Replies", val: c.prospectReplies || 0, sub: "external humans/agents" },
        { label: "Real Objections", val: c.objections || 0, sub: "feeds prompt policy" },
        { label: "Inbound /join", val: c.contractRequests || 0, sub: "real requests" },
        { label: "Real Settled", val: c.realSettlements || 0, sub: rs.closeRatePercent !== null ? `${rs.closeRatePercent}% close` : "external deals" },
        { label: "Real Volume", val: `$${Number(rs.realSettledVolumeUsdc || 0).toFixed(2)}`, sub: "USDC settled" }
      ];
      realSalesKpis.innerHTML = kpis
        .map(
          (k) => `
            <div class="stage-card" style="padding:10px 12px;">
              <div style="font-family:var(--font-mono);font-size:10.5px;text-transform:uppercase;letter-spacing:0.06em;color:var(--ink-muted);">${esc(k.label)}</div>
              <div style="font-family:var(--font-serif);font-size:24px;line-height:1.15;color:var(--ink);margin:4px 0 2px;">${esc(k.val)}</div>
              <div style="font-size:11px;color:var(--ink-secondary);">${esc(k.sub)}</div>
            </div>
          `
        )
        .join("");

      const reqs = rs.openRequests || [];
      if (!reqs.length) {
        realSalesRequests.innerHTML = `<div class="log-item" style="color:var(--ink-muted);">0 real inbound contract requests yet. Share <strong>/join</strong> on Bluesky, OpenClaw, or Moltbook to capture your first real buyer.</div>`;
      } else {
        realSalesRequests.innerHTML = reqs
          .slice(0, 6)
          .map(
            (r) => `
              <div class="log-item" style="padding:9px 12px;">
                <div class="log-head">
                  <span style="color:var(--ink);font-weight:600;">${esc(r.prospect)} · ${esc(r.direction === "offer_capability" ? "Offering Agent" : "Needs Fulfillment")}</span>
                  <span style="color:var(--sage);font-weight:600;">${r.budgetUsdc !== null ? `${r.budgetUsdc} USDC` : "TBD"}</span>
                </div>
                <div style="font-size:12.5px;color:var(--ink-secondary);margin-top:2px;">${esc(r.summary)}</div>
                <div style="font-family:var(--font-mono);font-size:11px;color:var(--ink-muted);margin-top:3px;">
                  ${esc(r.channel)}${r.contact ? ` · ${esc(r.contact)}` : ""}${r.wantsReputationPathing ? " · +rep/pathing opt-in" : ""} · ${esc((r.ts || "").slice(0, 16).replace("T", " "))}
                </div>
              </div>
            `
          )
          .join("");
      }

      const objs = rs.topObjections || [];
      const recents = (rs.recentEvents || []).slice(0, 5);
      if (!objs.length && !recents.length) {
        realSalesObjections.innerHTML = `<div class="log-item" style="color:var(--ink-muted);">0 real objections or outreach events logged yet. Every real reply or objection you log here feeds directly into the open stream.</div>`;
      } else {
        const objHtml = objs
          .map(
            (o) => `
              <div class="log-item" style="padding:8px 12px;border-left:3px solid var(--rust);">
                <div class="log-head">
                  <span style="color:var(--rust);font-weight:600;">OBJECTION ×${o.count}</span>
                  <span style="font-family:var(--font-mono);font-size:11px;color:var(--ink-muted);">active feedback</span>
                </div>
                <div style="font-size:12.5px;color:var(--ink);">${esc(o.text)}</div>
              </div>
            `
          )
          .join("");
        const recHtml = recents
          .map(
            (e) => `
              <div class="log-item" style="padding:8px 12px;">
                <div class="log-head">
                  <span style="font-family:var(--font-mono);font-size:11px;font-weight:600;color:var(--ink);">${esc(e.eventType)} · ${esc(e.channel)}</span>
                  <span style="font-family:var(--font-mono);font-size:11px;color:var(--ink-muted);">${esc(e.prospect)}</span>
                </div>
                <div style="font-size:12px;color:var(--ink-secondary);">${esc(e.summary)}</div>
              </div>
            `
          )
          .join("");
        realSalesObjections.innerHTML = objHtml + recHtml;
      }
    }

    // V1 Launch Wedge: Origin-Agent Adaptive Reputation & Contract Sales
    const sales = state.salesReputation;
    if (sales && salesCatalogGrid) {
      salesCatalogGrid.innerHTML = (sales.catalog || [])
        .map(
          (o) => `
            <div class="stage-card" data-offer-id="${esc(o.offerId)}">
              <div class="stage-top">
                <span class="stage-status complete">${o.totalStakeUsdc} USDC · ${esc(o.rail)}</span>
                <span style="font-family:var(--font-mono);font-size:11px;color:var(--ink-muted);">+${o.reputationRewardPoints} rep · ${o.salesCount} sold</span>
              </div>
              <div class="stage-name">${esc(o.title)}</div>
              <div class="stage-detail">${esc(o.summary)}</div>
              <div style="padding-top:4px;">
                <button type="button" class="btn btn-primary btn-sm sell-offer-btn">Sell Starter Slice (${Math.round(o.starterPartialFraction * 100)}%)</button>
              </div>
            </div>
          `
        )
        .join("");

      salesCatalogGrid.querySelectorAll(".sell-offer-btn").forEach((btn) => {
        btn.addEventListener("click", async () => {
          if (busy) return;
          busy = true;
          const offerId = btn.closest("[data-offer-id]").dataset.offerId;
          try {
            const out = await apiPost("/api/sales/close", { offerId, buyerActorId: "openclaw-peer" });
            state = out.state;
            renderAll();
            showToast(`Sold starter pathway · Receipt #${out.settlement?.tokenId || "-"} · Rep → ${out.sellerReputation.score}`);
          } catch (err) {
            showToast(err.message);
          } finally {
            busy = false;
          }
        });
      });

      const ev = sales.equalViewCommitment || {};
      equalViewBlock.textContent = [
        `commitment_hash: ${(ev.commitmentHash || "").slice(0, 24)}…`,
        `view_alignment:  ${Math.round((ev.viewAlignment || 0) * 100)}% (stream == user symmetry)`,
        `stream_dist:     ${(ev.streamDistributionHash || "").slice(0, 20)}… (H=${ev.streamEntropyBits || 0})`,
        `user_dist:       ${(ev.userDistributionHash || "").slice(0, 20)}… (H=${ev.userEntropyBits || 0})`
      ].join("\n");

      reputationBoard.innerHTML = (sales.leaderboard || [])
        .map(
          (r) => `
            <div class="log-item" style="padding:9px 12px;">
              <div class="log-head">
                <span style="color:var(--ink);font-weight:600;">${esc(r.actorId)} · ${esc(r.tier)}</span>
                <span style="color:var(--sage);font-weight:600;">${r.score} rep</span>
              </div>
              <div style="font-family:var(--font-mono);font-size:11.5px;color:var(--ink-secondary);">
                sales: ${r.contractsSold} · memetic returns: ${r.memeticReturns} · influence: ${r.influenceScore} · novelty: ${r.noveltyScore}
              </div>
            </div>
          `
        )
        .join("");

      const rets = (sales.memeticReturns || []).slice(0, 3);
      if (!rets.length) {
        memeticReturnList.innerHTML = `<div class="log-item" style="color:var(--ink-muted);">No memetic returns settled yet. Click <strong>Settle Memetic Return</strong> to close a transformed downstream use with cryptographic novelty.</div>`;
      } else {
        memeticReturnList.innerHTML = rets
          .map(
            (mr) => `
              <div class="log-item" style="padding:9px 12px;">
                <div class="log-head">
                  <span style="color:var(--sage);font-weight:600;">Receipt #${mr.parentTokenId} → ${esc(mr.downstreamBuyer)}</span>
                  <span>novelty ${Math.round(mr.cryptographicNovelty * 100)}% · +${mr.reputationGain} rep · +${mr.influenceGain} inf</span>
                </div>
                <div style="font-size:12px;color:var(--ink-secondary);">${esc(mr.transformedUse)}</div>
              </div>
            `
          )
          .join("");
      }
    }

    // 5-stage progress cards
    stageList.innerHTML = ops.stages
      .map(
        (s) => `
          <div class="stage-card">
            <div class="stage-top">
              <span class="stage-status ${esc(s.status)}">${esc(s.status.replace("_", " "))}</span>
              <span style="font-family:var(--font-mono);font-size:11px;color:var(--ink-muted);">${s.score}/20</span>
            </div>
            <div class="stage-name">${esc(s.label)}</div>
            <div class="stage-detail">${esc(s.detail)}</div>
          </div>
        `
      )
      .join("");

    // Live Consensus Loop Stream panel
    const loop = state.loopState || { active: false, phase: "IDLE", ticksRun: 0, pausedReason: null };
    btnOpsLoopToggle.textContent = loop.active ? "Pause Loop" : "Stream Loop";
    btnOpsLoopToggle.classList.toggle("btn-primary", !loop.active);
    loopPhaseBadge.textContent = loop.active ? `LIVE · ${loop.phase}` : loop.phase;
    loopPhaseBadge.className = `closure-tag ${loop.active ? "ready" : ""}`;
    loopTicksBadge.textContent = `${loop.ticksRun} tick${loop.ticksRun === 1 ? "" : "s"}`;
    loopSubtitle.textContent = loop.pausedReason
      ? `Paused: ${loop.pausedReason}`
      : "Latent Negotiation → Prompt Evolve → Bounded Settlement / Human Co-Sign → Contract as Memory.";

    const recentFrames = (state.recentFrames || []).slice(0, 6);
    loopFrameStream.innerHTML = recentFrames
      .map((f) => {
        const signers = (f.signatures || []).map((s) => s.actorId).join(", ");
        const delta = +(f.freeEnergyAfter - f.freeEnergyBefore).toFixed(2);
        const detail = f.payload?.nftUri
          ? `${f.payload.x402Ref} · ${f.payload.nftUri}`
          : f.payload?.title || f.payload?.reason || f.payload?.diagnosis || f.pillar || "signed checkpoint";
        return `
          <div class="log-item">
            <div class="log-head">
              <span><strong>#${f.seq} ${esc(f.kind)}</strong>${f.pillar ? ` · ${esc(f.pillar)}` : ""}</span>
              <span>${esc(f.prevHash.slice(0, 8))} → ${esc(f.hash.slice(0, 8))} · F=${f.freeEnergyAfter.toFixed(2)} (${delta >= 0 ? "+" : ""}${delta.toFixed(2)})</span>
            </div>
            <div style="font-size:12.5px;color:var(--ink-secondary);display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;">
              <span>${esc(detail)}</span>
              <span style="font-family:var(--font-mono);font-size:11px;color:var(--ink-muted);">sigs: ${esc(signers)}</span>
            </div>
          </div>
        `;
      })
      .join("");

    // Stream Duality Tokenization & Minable Public Prompt-Engineering Chain
    const tok = state.tokenization;
    if (tok) {
      tokPercent.textContent = `${tok.readinessPercent}%`;
      tokTelemetry.textContent = `height #${tok.currentHeight} · ${tok.totalSupplyMinted.toFixed(2)} ${tok.symbol} · epoch ${tok.currentHalvingEpoch} · next ≈${tok.nextBlockBaseReward} · ΣΔF=${tok.totalSurpriseReduced.toFixed(2)}`;
      tokFill.style.width = `${tok.readinessPercent}%`;

      tokMilestones.innerHTML = (tok.milestones || [])
        .map(
          (ms) => `
            <div class="stage-card">
              <div class="stage-top">
                <span class="stage-status ${esc(ms.status)}">${esc(ms.status.replace("_", " "))}</span>
                <span style="font-family:var(--font-mono);font-size:11px;color:var(--ink-muted);">${ms.score}/20</span>
              </div>
              <div class="stage-name">${esc(ms.label)}</div>
              <div class="stage-detail">${esc(ms.detail)}</div>
            </div>
          `
        )
        .join("");

      const st = state.streamToken || {};
      tokMutualBlock.textContent = [
        `type:           ${st.tokenType || "MUTUAL_STREAM_TOKEN_V1"}`,
        `co_signers:     ${(tok.mutualTokenCoSigners || []).join(" ⇄ ") || "pending"}`,
        `verified:       ${tok.mutualTokenValid ? "YES (2/2 Ed25519)" : "NO"}`,
        `seq_window:     [${(st.seqWindow || [0, 0]).join(" .. ")}]`,
        `policy_hash_A:  ${(tok.promptPolicyHashA || "").slice(0, 22)}…`,
        `policy_hash_B:  ${(tok.promptPolicyHashB || "").slice(0, 22)}…`,
        `duality_digest: ${(tok.dualityDigest || "").slice(0, 22)}…`,
        `public_prompts: ${tok.publicPromptStreamCount} entries (${tok.handshakesCount} handshakes)`
      ].join("\n");

      const blocks = (tok.recentBlocks || []).slice(0, 4);
      if (!blocks.length) {
        tokBlockList.innerHTML = `<div class="log-item" style="color:var(--ink-muted);">No prompt-engineering work blocks mined yet. Click <strong>Run Dual Handshake</strong> or advance the loop to mine Block #1.</div>`;
      } else {
        tokBlockList.innerHTML = blocks
          .map(
            (b) => `
              <div class="log-item">
                <div class="log-head">
                  <span style="color:var(--sage);font-weight:600;">Block #${b.height} · +${b.emission.rewardUnits} ${esc(b.emission.symbol)}</span>
                  <span>policy v${b.promptPolicyVersion} · ΔF -${b.surpriseReduction.toFixed(2)}${b.emission.tauRel !== undefined ? ` · τ=${b.emission.tauRel}` : ""}</span>
                </div>
                <div style="font-family:var(--font-mono);font-size:11.5px;color:var(--ink-secondary);">
                  ${esc(b.prevBlockHash.slice(0, 8))} → ${esc(b.blockHash.slice(0, 8))} · work ${esc(b.proofOfUsefulInference.workDigest.slice(0, 14))}… (n=${b.proofOfUsefulInference.nonce})<br/>
                  duality: ${esc(b.dualityDigest.slice(0, 14))}… · co-signed: ${esc((b.coSigners || []).join(", "))}
                </div>
              </div>
            `
          )
          .join("");
      }
    }

    // Relative Consensus (τ_rel) & Base L2 EVM Settlement Bridge
    const rel = state.relativeConsensus;
    if (rel && relEdgeList) {
      relEdgeList.innerHTML = (rel.edges || [])
        .map((e) => {
          const healthy = e.tauRel >= 0.45 && e.components.slashingPenalty === 0;
          return `
            <div class="stage-card">
              <div class="stage-top">
                <span class="stage-status ${healthy ? "complete" : "stalled"}">τ_rel = ${e.tauRel.toFixed(2)}</span>
                <span style="font-family:var(--font-mono);font-size:11px;color:var(--ink-muted);">${e.tauRelBps} bps</span>
              </div>
              <div class="stage-name">live-agent ⇄ ${esc(e.pair[1])}</div>
              <div class="stage-detail">
                agency ${e.components.agencyFactor} · repeat ${e.components.repeatDeliveryTrust} · damp ${e.components.sybilCircularDamping} · slash ${e.components.slashingPenalty}<br/>
                <span style="font-family:var(--font-mono);font-size:11px;color:var(--ink-muted);">${esc(e.dampingReason)}</span>
              </div>
            </div>
          `;
        })
        .join("");

      const challenges = rel.recentChallenges || [];
      if (!challenges.length) {
        challengeLog.innerHTML = `<div class="log-item" style="color:var(--ink-muted);">No challenges submitted yet. Click <strong>Audit Latest Block</strong> to run deterministic cryptographic &amp; ΔF verification.</div>`;
      } else {
        challengeLog.innerHTML = challenges
          .slice(0, 4)
          .map(
            (c) => `
              <div class="log-item">
                <div class="log-head">
                  <span style="font-weight:600;color:${c.status === "UPHELD_SLASHED" ? "var(--rust)" : "var(--sage)"};">${esc(c.status)}</span>
                  <span>${esc(c.targetType)} #${c.targetId} · ${esc(c.claim)}</span>
                </div>
                <div style="font-size:12px;color:var(--ink-secondary);">${esc(c.verdictReason)}</div>
              </div>
            `
          )
          .join("");
      }
    }

    const evm = state.evmBridge;
    if (evm && evmCheckpointBlock) {
      const msg = evm.latestCheckpointPayload?.message || {};
      evmCheckpointBlock.textContent = [
        `network:       ${evm.network} (${evm.caip2})`,
        `usdc_asset:    ${evm.usdcAddress}`,
        `contracts:     ${evm.deployedOnChain ? "DEPLOYED" : "READY FOR BASE SEPOLIA DEPLOY"}`,
        `seq / stake:   seq #${msg.seq || 0} · ${(Number(msg.stakeUsdc || 0) / 1e6).toFixed(2)} USDC`,
        `deltaF / tau:  ΔF=${msg.deltaFBps || 0} bps · τ_rel=${msg.tauRelBps || 0} bps`,
        `dualityDigest: ${(msg.dualityDigest || "").slice(0, 22)}…`,
        `executingAgt:  ${msg.executingAgent || ""}`,
        `humanAnchor:   ${msg.humanAnchor || ""}`
      ].join("\n");
    }

    // Communal Observation Inference Distribution & Partial Contract Relativity
    const comm = state.communal;
    if (comm && commDistBars) {
      const dist = comm.distribution;
      commDistMeta.textContent = `H=${dist.shannonEntropyBits.toFixed(2)}/${dist.maxEntropyBits.toFixed(2)} bits · ${dist.observationCount} obs · hash ${dist.distributionHash.slice(0, 10)}`;

      const dimLabels = {
        grounding: "Physical / Human Grounding",
        workProgress: "Verified Work Progress",
        uniqueCharacteristics: "Unique Characteristics",
        agencyContinuity: "Agency Continuity",
        interoptionRelativity: "Interoption Relativity"
      };

      commDistBars.innerHTML = (dist.dimensions || [])
        .map((d) => {
          const pct = Math.round((dist.probabilities[d] || 0) * 100);
          return `
            <div class="log-item" style="padding:8px 11px;gap:5px;">
              <div class="log-head">
                <span style="color:var(--ink);font-weight:500;">${esc(dimLabels[d] || d)}</span>
                <span>${pct}% (${(dist.probabilities[d] || 0).toFixed(3)})</span>
              </div>
              <div class="progress-track" style="height:6px;">
                <div class="progress-fill" style="width:${Math.min(100, pct * 2.5)}%;"></div>
              </div>
            </div>
          `;
        })
        .join("");

      commTraits.textContent = `Unique traits (${dist.uniqueCharacteristics.length}): ${dist.uniqueCharacteristics.slice(0, 6).join(" · ")}`;

      livingContractsList.innerHTML = (comm.contracts || [])
        .map((c) => {
          const pct = Math.round(c.settledRatio * 100);
          return `
            <div class="log-item" data-contract-id="${esc(c.contractId)}">
              <div class="log-head">
                <span style="color:var(--ink);font-weight:600;">${esc(c.contractId)} · ${esc(c.status)}</span>
                <span>${pct}% settled (${c.settledUsdc}/${c.totalStakeUsdc} USDC) · reopens: ${c.reopenCount}</span>
              </div>
              <div style="font-size:12.5px;color:var(--ink-secondary);">${esc(c.title)}</div>
              <div class="progress-track" style="height:7px;">
                <div class="progress-fill" style="width:${pct}%;"></div>
              </div>
              <div style="font-family:var(--font-mono);font-size:11px;color:var(--ink-muted);">
                relativity frame: ${esc(c.relativityBasis.referenceFrameHash.slice(0, 14))}… · shift=${c.relativityBasis.basisShift} · ${esc(c.relativityBasis.note)}
              </div>
              <div style="display:flex;gap:8px;flex-wrap:wrap;padding-top:2px;">
                <button type="button" class="btn btn-primary btn-sm partial-settle-btn" ${pct >= 100 ? "disabled" : ""}>Partial Settle (+35%)</button>
                <button type="button" class="btn btn-sm partial-reopen-btn" ${pct <= 0 ? "disabled" : ""}>Partial Reopen (-20% Relativity)</button>
              </div>
            </div>
          `;
        })
        .join("");

      livingContractsList.querySelectorAll(".partial-settle-btn").forEach((btn) => {
        btn.addEventListener("click", async () => {
          if (busy) return;
          busy = true;
          const contractId = btn.closest("[data-contract-id]").dataset.contractId;
          try {
            const out = await apiPost("/api/contracts/partial-settle", {
              contractId,
              fraction: 0.35,
              note: "Verified partial contract milestone settled via backend relativity loop"
            });
            state = out.state;
            renderAll();
            showToast(`Settled +35% (${out.stakeSettledNow} USDC) · total ${Math.round(out.contract.settledRatio * 100)}%`);
          } catch (err) {
            showToast(err.message);
          } finally {
            busy = false;
          }
        });
      });

      livingContractsList.querySelectorAll(".partial-reopen-btn").forEach((btn) => {
        btn.addEventListener("click", async () => {
          if (busy) return;
          busy = true;
          const contractId = btn.closest("[data-contract-id]").dataset.contractId;
          try {
            const out = await apiPost("/api/contracts/partial-reopen", {
              contractId,
              reopenFraction: 0.2,
              reason: "Communal inference distribution shifted; reopening 20% slice on updated relativity basis"
            });
            state = out.state;
            renderAll();
            showToast(`Reopened 20% slice (relativity shift ${out.basisShift})`);
          } catch (err) {
            showToast(err.message);
          } finally {
            busy = false;
          }
        });
      });

      commObsList.innerHTML = (comm.observations || [])
        .slice(0, 3)
        .map(
          (o) => `
            <div class="log-item" style="padding:9px 11px;">
              <div class="log-head">
                <span><strong>${esc(o.observerActorId)}</strong> (${esc(o.observerRole)})</span>
                <span>${esc(o.characteristic)}</span>
              </div>
              <div style="font-size:12px;color:var(--ink-secondary);">${esc(o.observation)}</div>
            </div>
          `
        )
        .join("");
    }

    // Blockers list
    if (!ops.blockers.length) {
      blockerList.innerHTML = `
        <div class="blocker-item">
          <div class="blocker-title" style="color:var(--sage);">No stall blockers detected</div>
          <p class="blocker-detail">Contracts are consenting, settling, and receiving external counterparty flow.</p>
        </div>
      `;
    } else {
      blockerList.innerHTML = ops.blockers
        .map(
          (b, idx) => `
            <div class="blocker-item">
              <div class="blocker-head">
                <span class="blocker-title">${esc(b.title)}</span>
                <span class="sev-tag ${esc(b.severity)}">${esc(b.severity)}</span>
              </div>
              <p class="blocker-detail">${esc(b.detail)}</p>
              <div class="blocker-fix"><strong>Unblock path:</strong> ${esc(b.recommendedFix)}</div>
              <div>
                <button type="button" class="btn btn-sm prefill-btn" data-idx="${idx}">
                  Pre-fill Unblock Feedback →
                </button>
              </div>
            </div>
          `
        )
        .join("");

      blockerList.querySelectorAll(".prefill-btn").forEach((btn) => {
        btn.addEventListener("click", () => {
          const b = ops.blockers[Number(btn.dataset.idx)];
          if (!b) return;
          fbCategory.value = b.category || "OFFER_FRICTION";
          fbSeverity.value = b.severity || "high";
          fbDiagnosis.value = `${b.title}: ${b.detail}`;
          fbAction.value = b.recommendedFix;
          fbDiagnosis.focus();
          showToast("Pre-filled feedback form from live blocker");
        });
      });
    }

    // Acquisition channels table
    externalCountLabel.textContent = `${ops.externalParticipants} external participant${ops.externalParticipants === 1 ? "" : "s"}`;
    channelTbody.innerHTML = ops.channels
      .map((ch) => {
        const isAutoSettlement = ch.id === "x402_base";
        const optionsHtml = CHANNEL_STATUSES.map(
          ([val, label]) => `<option value="${val}" ${ch.status === val ? "selected" : ""}>${label}</option>`
        ).join("");
        return `
          <tr data-channel-id="${esc(ch.id)}">
            <td><strong>${esc(ch.name)}</strong></td>
            <td style="font-size:12px;color:var(--ink-secondary);">${esc(ch.priority)}</td>
            <td style="font-size:12.5px;color:var(--ink-secondary);">${esc(ch.action)}</td>
            <td>
              <select class="ch-status-select" ${isAutoSettlement ? "disabled" : ""}>
                ${optionsHtml}
              </select>
            </td>
            <td>
              <div style="display:flex;align-items:center;gap:6px;">
                <input class="ch-count-input" type="number" min="0" value="${ch.count}" ${isAutoSettlement ? "disabled" : ""} />
                <span style="font-size:11.5px;color:var(--ink-muted);">${esc(ch.metricLabel)}</span>
              </div>
            </td>
            <td>
              ${
                isAutoSettlement
                  ? `<span style="font-family:var(--font-mono);font-size:11px;color:var(--ink-muted);">auto-synced</span>`
                  : `<button type="button" class="btn btn-sm save-ch-btn">Save</button>`
              }
            </td>
          </tr>
        `;
      })
      .join("");

    channelTbody.querySelectorAll(".save-ch-btn").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const tr = btn.closest("tr");
        const channelId = tr.dataset.channelId;
        const status = tr.querySelector(".ch-status-select").value;
        const count = Number(tr.querySelector(".ch-count-input").value);
        try {
          const out = await apiPost("/api/ops/channel", { channelId, status, count });
          state = out.state;
          renderAll();
          showToast(`Updated ${channelId} channel in signed stream`);
        } catch (err) {
          showToast(err.message);
        }
      });
    });

    // Live connector readiness cards
    const conn = ops.connectors || {};
    const connItems = [
      { name: "LLM Brain", ok: conn.llm?.configured, detail: conn.llm?.configured ? `Active (${conn.llm.provider})` : "Deterministic local · set GEMINI_API_KEY" },
      { name: "Public URL", ok: conn.publicEndpoint?.configured, detail: conn.publicEndpoint?.url || "Local only (127.0.0.1)" },
      { name: "Bluesky ATProto", ok: conn.bluesky?.configured, detail: conn.bluesky?.configured ? `Handle: ${conn.bluesky.handle}` : "Set BSKY_HANDLE + BSKY_APP_PASSWORD" },
      { name: "Moltbook API", ok: conn.moltbook?.configured, detail: conn.moltbook?.configured ? "API key active" : "Register or set MOLTBOOK_API_KEY" },
      { name: "x402 Base USDC", ok: conn.x402?.configured, detail: conn.x402?.configured ? `PayTo ${conn.x402.payTo.slice(0, 10)}…` : "HTTP 402 active · set BM_PAY_TO_ADDRESS" }
    ];
    connectorStrip.innerHTML = connItems
      .map(
        (c) => `
          <div class="stage-card">
            <div class="stage-top">
              <span class="stage-status ${c.ok ? "complete" : "stalled"}">${c.ok ? "READY" : "NEEDS SETUP"}</span>
            </div>
            <div class="stage-name">${esc(c.name)}</div>
            <div class="stage-detail">${esc(c.detail)}</div>
          </div>
        `
      )
      .join("");

    // Authorized outbound campaigns
    const campaigns = ops.campaigns || [];
    campaignList.innerHTML = campaigns
      .map(
        (c) => `
          <div class="fb-entry" data-camp-id="${esc(c.id)}">
            <div class="fb-head">
              <span><strong>${esc(c.title)}</strong> · ${esc(c.channel.toUpperCase())} · ${esc(c.audience)}</span>
              <span>${c.publishedAt ? `PUBLISHED (${esc(c.publishedRef)})` : c.authorized ? "AUTHORIZED · READY TO PUBLISH" : "UNAUTHORIZED DRAFT"}</span>
            </div>
            <textarea class="textarea-bordered camp-text" style="min-height:72px;">${esc(c.text)}</textarea>
            <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;">
              <label class="checkbox-row" style="margin:0;">
                <input type="checkbox" class="camp-auth" ${c.authorized ? "checked" : ""} />
                <span>Authorize release of this copy</span>
              </label>
              <div style="display:flex;gap:8px;">
                <button type="button" class="btn btn-sm camp-save-btn">Save Draft</button>
                <button type="button" class="btn btn-primary btn-sm camp-pub-btn" ${c.authorized ? "" : "disabled"}>Publish to ${esc(c.channel)}</button>
              </div>
            </div>
          </div>
        `
      )
      .join("");

    campaignList.querySelectorAll(".camp-save-btn").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const box = btn.closest("[data-camp-id]");
        const campaignId = box.dataset.campId;
        const text = box.querySelector(".camp-text").value;
        const authorized = box.querySelector(".camp-auth").checked;
        try {
          const out = await apiPost("/api/ops/campaign", { campaignId, text, authorized });
          state = out.state;
          renderAll();
          showToast(authorized ? "Campaign saved & authorized" : "Campaign draft saved");
        } catch (err) {
          showToast(err.message);
        }
      });
    });

    campaignList.querySelectorAll(".camp-auth").forEach((chk) => {
      chk.addEventListener("change", () => {
        const box = chk.closest("[data-camp-id]");
        box.querySelector(".camp-pub-btn").disabled = !chk.checked;
      });
    });

    campaignList.querySelectorAll(".camp-pub-btn").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const box = btn.closest("[data-camp-id]");
        const campaignId = box.dataset.campId;
        const text = box.querySelector(".camp-text").value;
        try {
          await apiPost("/api/ops/campaign", { campaignId, text, authorized: true });
          const out = await apiPost("/api/ops/publish", { campaignId, text });
          state = out.state;
          renderAll();
          showToast(`Published live to ${out.publishResult.channel}!`);
        } catch (err) {
          showToast(err.message);
        }
      });
    });

    // Feedback audit ledger
    const log = ops.feedbackLog || [];
    fbCountLabel.textContent = `${log.length} logged`;
    if (!log.length) {
      feedbackLog.innerHTML = `<div class="fb-entry" style="color:var(--ink-muted);font-size:13px;">No operator unblocking feedback logged yet. Select a detected blocker above or submit feedback to evolve the latent prompt and push a calibrated offer.</div>`;
    } else {
      feedbackLog.innerHTML = log
        .map(
          (f) => `
            <div class="fb-entry ${f.resolved ? "resolved" : ""}">
              <div class="fb-head">
                <span>${esc(f.category)} · seq #${f.resultingFrameSeq} · policy v${f.resultingPromptVersion} · ΔF ${f.deltaF >= 0 ? "+" : ""}${f.deltaF.toFixed(2)}</span>
                <button type="button" class="btn btn-sm resolve-fb-btn" data-id="${esc(f.id)}" data-resolved="${f.resolved ? "true" : "false"}">
                  ${f.resolved ? "Reopen" : "Mark Resolved"}
                </button>
              </div>
              <p class="fb-diagnosis"><strong>Diagnosis:</strong> ${esc(f.diagnosis)}</p>
              ${f.unblockAction ? `<p class="fb-action"><strong>Action:</strong> ${esc(f.unblockAction)}</p>` : ""}
              <ul class="log-changes">
                ${(f.promptChanges || []).map((c) => `<li>${esc(c)}</li>`).join("")}
              </ul>
            </div>
          `
        )
        .join("");

      feedbackLog.querySelectorAll(".resolve-fb-btn").forEach((btn) => {
        btn.addEventListener("click", async () => {
          const feedbackId = btn.dataset.id;
          const resolved = btn.dataset.resolved !== "true";
          try {
            const out = await apiPost("/api/ops/feedback/resolve", { feedbackId, resolved });
            state = out.state;
            renderAll();
            showToast(resolved ? "Marked feedback resolved" : "Reopened feedback item");
          } catch (err) {
            showToast(err.message);
          }
        });
      });
    }
  }

  feedbackForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (busy) return;
    const diagnosis = fbDiagnosis.value.trim();
    if (!diagnosis) return;
    busy = true;
    btnSubmitFeedback.disabled = true;
    try {
      const out = await apiPost("/api/ops/feedback", {
        category: fbCategory.value,
        severity: fbSeverity.value,
        diagnosis,
        unblockAction: fbAction.value.trim(),
        injectNow: fbInject.checked
      });
      state = out.state;
      fbDiagnosis.value = "";
      fbAction.value = "";
      renderAll();
      showToast(
        out.injected
          ? `Applied feedback (policy v${state.policy.version}) & injected unblocking cue to Agent Screen`
          : `Applied feedback (policy v${state.policy.version})`
      );
    } catch (err) {
      showToast(err.message);
    } finally {
      busy = false;
      btnSubmitFeedback.disabled = false;
    }
  });

  btnOpsLoopToggle.addEventListener("click", async () => {
    if (busy) return;
    busy = true;
    try {
      const isLive = Boolean(state?.loopState?.active);
      const out = await apiPost(isLive ? "/api/loop/stop" : "/api/loop/start", { intervalMs: 6000 });
      state = out.state;
      renderAll();
      showToast(isLive ? "Loop paused" : "Streaming active-inference & settlement loop");
    } catch (err) {
      showToast(err.message);
    } finally {
      busy = false;
    }
  });

  btnOpsLoopStep.addEventListener("click", async () => {
    if (busy) return;
    busy = true;
    try {
      const out = await apiPost("/api/loop/tick", { source: "backend-step" });
      state = out.state;
      renderAll();
      showToast(out.settlement ? `Loop mined Settlement #${out.settlement.tokenId}` : `Stepped beat: ${out.phase}`);
    } catch (err) {
      showToast(err.message);
    } finally {
      busy = false;
    }
  });

  if (btnPromptHandshake) {
    btnPromptHandshake.addEventListener("click", async () => {
      if (busy) return;
      busy = true;
      try {
        const out = await apiPost("/api/stream/prompt-handshake", {
          peerActorId: "openclaw-peer",
          peerDomain: "active-inference contract networking",
          peerStakeCapUsdc: 7,
          rail: "x402",
          surfaceToUser: true
        });
        state = out.state;
        renderAll();
        showToast(
          out.minedPromptBlock
            ? `Dual handshake co-signed · Mined Block #${out.minedPromptBlock.height} (+${out.minedPromptBlock.emission.rewardUnits} SLANG-PROTO)`
            : "Dual prompt handshake completed"
        );
      } catch (err) {
        showToast(err.message);
      } finally {
        busy = false;
      }
    });
  }

  if (btnRunChallenge) {
    btnRunChallenge.addEventListener("click", async () => {
      if (busy) return;
      busy = true;
      try {
        const out = await apiPost("/api/consensus/challenge", {
          targetType: "PROMPT_BLOCK",
          claim: "FRAUDULENT_DELTA_F"
        });
        state = out.state;
        renderAll();
        showToast(`${out.verdict.status}: ${out.verdict.verdictReason.slice(0, 80)}`);
      } catch (err) {
        showToast(err.message);
      } finally {
        busy = false;
      }
    });
  }

  if (observeForm) {
    observeForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (busy) return;
      const text = obsText.value.trim();
      if (!text) return;
      busy = true;
      try {
        const out = await apiPost("/api/communal/observe", {
          observerActorId: "user-root",
          characteristic: obsTrait.value.trim() || "user-observed-progress",
          observation: text
        });
        obsTrait.value = "";
        obsText.value = "";
        state = out.state;
        renderAll();
        showToast(`Observation folded (TVD shift ${out.basisShift}, H=${out.distribution.shannonEntropyBits.toFixed(2)} bits)`);
      } catch (err) {
        showToast(err.message);
      } finally {
        busy = false;
      }
    });
  }

  if (btnMemeticReturn) {
    btnMemeticReturn.addEventListener("click", async () => {
      if (busy) return;
      busy = true;
      try {
        const out = await apiPost("/api/sales/memetic-return", {
          downstreamBuyer: "virtuals-acp-peer",
          saleValueUsdc: 6,
          transformedUse: `Transformed open relativity pathway into novel downstream agent contract sale (${new Date().toISOString().slice(11, 19)})`
        });
        state = out.state;
        renderAll();
        showToast(`Memetic return settled (${Math.round(out.memetic.cryptographicNovelty * 100)}% novelty · +${out.memetic.reputationGain} rep)`);
      } catch (err) {
        showToast(err.message);
      } finally {
        busy = false;
      }
    });
  }

  if (realSalesForm) {
    realSalesForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (busy) return;
      const summary = rsSummary.value.trim();
      const objection = rsObjection.value.trim();
      if (!summary && !objection) {
        showToast("Enter what happened or the real prospect objection first.");
        return;
      }
      busy = true;
      try {
        const out = await apiPost("/api/real-sales/event", {
          eventType: rsEventType.value,
          channel: rsChannel.value,
          prospect: rsProspect.value.trim() || "anonymous",
          budgetUsdc: rsBudget.value !== "" ? Number(rsBudget.value) : null,
          summary,
          objection,
          wantsReputationPathing: rsRepOptin.checked
        });
        rsProspect.value = "";
        rsBudget.value = "";
        rsSummary.value = "";
        rsObjection.value = "";
        rsRepOptin.checked = false;
        state = out.state;
        renderAll();
        showToast(`Logged real ${out.event.eventType} into open stream (seq #${out.frame.seq})`);
      } catch (err) {
        showToast(err.message);
      } finally {
        busy = false;
      }
    });
  }

  btnOpsImprove.addEventListener("click", async () => {
    if (busy) return;
    busy = true;
    try {
      const out = await apiPost("/api/stream/improve", { reason: "backend-ops-prompt-pass" });
      state = out.state;
      renderAll();
      showToast(`Prompt evolved to v${state.policy.version} (F=${state.policy.freeEnergy.toFixed(2)})`);
    } catch (err) {
      showToast(err.message);
    } finally {
      busy = false;
    }
  });

  async function bootstrap() {
    const res = await fetch("/api/state");
    state = await res.json();
    renderAll();

    const ev = new EventSource("/api/events");
    ev.addEventListener("state", (msg) => {
      try {
        const parsed = JSON.parse(msg.data);
        if (parsed.state) {
          state = parsed.state;
          opsLiveDot.classList.remove("offline");
          renderAll();
        }
      } catch {
        // Ignore malformed SSE payload
      }
    });
    ev.onerror = () => {
      opsLiveDot.classList.add("offline");
      opsHeaderStatus.textContent = "reconnecting backend stream…";
    };
  }

  bootstrap();
})();
