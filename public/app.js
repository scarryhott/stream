(function () {
  let state = null;
  let activeTab = "prompt";
  let adjustOpen = false;
  let busy = false;

  const liveDot = document.getElementById("live-dot");
  const headerStatus = document.getElementById("header-status");
  const dialogueList = document.getElementById("dialogue-list");
  const injectionSlot = document.getElementById("injection-slot");
  const inferForm = document.getElementById("infer-form");
  const inferInput = document.getElementById("infer-input");
  const btnSendInfer = document.getElementById("btn-send-infer");
  const btnLoopToggle = document.getElementById("btn-loop-toggle");
  const btnDrawerImprove = document.getElementById("btn-drawer-improve");
  const footerChain = document.getElementById("footer-chain");
  const linkSettlements = document.getElementById("link-settlements");
  const linkPrompt = document.getElementById("link-prompt");
  const linkGrant = document.getElementById("link-grant");

  const drawer = document.getElementById("inspector-drawer");
  const backdrop = document.getElementById("drawer-backdrop");
  const btnOpenInspector = document.getElementById("btn-open-inspector");
  const btnCloseInspector = document.getElementById("btn-close-inspector");
  const tabBtns = document.querySelectorAll(".tab-btn");

  const mFe = document.getElementById("m-fe");
  const mVer = document.getElementById("m-ver");
  const mInter = document.getElementById("m-inter");
  const feSparkline = document.getElementById("fe-sparkline");
  const compiledPrompt = document.getElementById("compiled-prompt");
  const interoptionTemplate = document.getElementById("interoption-template");
  const improvementLog = document.getElementById("improvement-log");

  const mMined = document.getElementById("m-mined");
  const mCredits = document.getElementById("m-credits");
  const mStaged = document.getElementById("m-staged");
  const settlementList = document.getElementById("settlement-list");

  const grantForm = document.getElementById("grant-form");
  const grantMax = document.getElementById("grant-max");
  const grantCosign = document.getElementById("grant-cosign");
  const grantMeta = document.getElementById("grant-meta");
  const btnToggleRevoke = document.getElementById("btn-toggle-revoke");
  const identityBlock = document.getElementById("identity-block");
  const skillPreview = document.getElementById("skill-preview");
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

  function openDrawer(tab) {
    if (tab) switchTab(tab);
    drawer.classList.add("open");
    backdrop.classList.add("open");
  }

  function closeDrawer() {
    drawer.classList.remove("open");
    backdrop.classList.remove("open");
  }

  function switchTab(tab) {
    activeTab = tab;
    tabBtns.forEach((b) => b.classList.toggle("active", b.dataset.tab === tab));
    document.querySelectorAll(".drawer-panel").forEach((p) => {
      p.classList.toggle("active", p.id === `panel-${tab}`);
    });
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

  function renderSparkline(history) {
    if (!history || history.length < 2) {
      feSparkline.innerHTML = `<line x1="8" y1="32" x2="412" y2="32" stroke="hsl(32, 15%, 73%)" stroke-dasharray="4 4" />`;
      return;
    }
    const w = 420;
    const h = 64;
    const padX = 10;
    const padY = 8;
    const pts = history.map((pt, i) => {
      const x = padX + (i / (history.length - 1)) * (w - padX * 2);
      const norm = Math.max(0, Math.min(1, pt.F));
      const y = padY + (1 - norm) * (h - padY * 2);
      return [x.toFixed(1), y.toFixed(1)];
    });
    const polyline = pts.map((p) => p.join(",")).join(" ");
    const last = pts[pts.length - 1];
    feSparkline.innerHTML = `
      <polyline fill="none" stroke="hsl(30, 62%, 38%)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" points="${polyline}" />
      <circle cx="${last[0]}" cy="${last[1]}" r="3.5" fill="hsl(153, 36%, 30%)" />
    `;
  }

  function renderDialogue() {
    const turns = state.dialogue || [];
    dialogueList.innerHTML = turns
      .map((t) => {
        if (t.role === "user") {
          return `
            <article class="turn turn-user">
              <div class="turn-label">You</div>
              <div class="bubble-user">${esc(t.text)}</div>
            </article>
          `;
        }
        return `
          <article class="turn turn-agent">
            <div class="turn-label">
              <span>${esc(t.author || "Live Agent")}</span>
              ${t.meta ? `<span class="turn-meta">· ${esc(t.meta)}</span>` : ""}
            </div>
            <div class="bubble-agent">${esc(t.text)}</div>
          </article>
        `;
      })
      .join("");
  }

  function renderInjection() {
    const inj = state.activeInjection;
    if (!inj) {
      injectionSlot.innerHTML = "";
      return;
    }

    const revoked = !state.grant.active;
    const cosignHtml = inj.requiresHumanCosign
      ? `<div class="cosign-note">Stake (${esc(inj.stakeDisplay)}) exceeds autonomous co-sign threshold (${state.grant.humanCosignAboveUsdc} USDC) — explicit human root consent required.</div>`
      : "";

    injectionSlot.innerHTML = `
      <div class="injection-card" id="active-injection-card">
        <div class="injection-header">
          <div class="injection-tags">
            <span class="pillar-badge ${esc(inj.pillar)}">${esc(inj.pillar)}</span>
            <span class="injection-title">${esc(inj.title)}</span>
          </div>
          <span class="injection-stake">${esc(inj.stakeDisplay)} · ${esc(inj.networkLabel)}</span>
        </div>

        <p class="injection-summary">${esc(inj.summary)}</p>
        ${cosignHtml}

        <div class="injection-actions">
          <div class="action-buttons">
            <button id="btn-consent" type="button" class="btn btn-primary" ${revoked ? "disabled" : ""}>
              Consent &amp; Mine
            </button>
            <button id="btn-adjust-toggle" type="button" class="btn" ${revoked ? "disabled" : ""}>
              Adjust
            </button>
            <button id="btn-skip" type="button" class="btn btn-ghost">
              Skip
            </button>
          </div>
          <span class="injection-footnote">latent policy v${inj.promptVersion} · rail: ${esc(inj.rail)}</span>
        </div>

        <div id="adjust-row" class="adjust-row ${adjustOpen ? "" : "hidden"}">
          <input id="adjust-input" class="input-bordered" type="text" placeholder="e.g. Cap at 8 USDC and require 2-hour delivery proof" />
          <button id="btn-adjust-submit" type="button" class="btn btn-primary btn-sm">Sign Adjustment</button>
        </div>
      </div>
    `;

    document.getElementById("btn-consent").addEventListener("click", () => handleConsent("CONSENT"));
    document.getElementById("btn-skip").addEventListener("click", () => handleConsent("SKIP"));
    document.getElementById("btn-adjust-toggle").addEventListener("click", () => {
      adjustOpen = !adjustOpen;
      const row = document.getElementById("adjust-row");
      row.classList.toggle("hidden", !adjustOpen);
      if (adjustOpen) document.getElementById("adjust-input").focus();
    });
    document.getElementById("btn-adjust-submit").addEventListener("click", () => {
      const note = document.getElementById("adjust-input").value.trim();
      handleConsent("ADJUST", note);
    });
  }

  function renderInspector() {
    const m = state.metrics;
    const loop = state.loopState || { active: false, phase: "IDLE" };
    const loopLabel = loop.active ? `loop live (${loop.phase.toLowerCase().replace(/_/g, " ")})` : "local stream";
    headerStatus.textContent = `${loopLabel} · policy v${m.promptVersion} · F=${m.freeEnergy.toFixed(2)}`;
    if (btnLoopToggle) {
      btnLoopToggle.textContent = loop.active ? "Pause Loop" : "Stream Loop";
      btnLoopToggle.classList.toggle("btn-primary", loop.active);
    }
    footerChain.textContent = `seq #${state.headSeq} · ${state.prevHash.slice(0, 8)} → ${state.headHash.slice(0, 8)}`;
    linkSettlements.textContent = `${m.minedSettlements} mined settlement${m.minedSettlements === 1 ? "" : "s"}`;
    linkPrompt.textContent = `prompt v${m.promptVersion}`;
    linkGrant.textContent = state.grant.active
      ? `grant ≤${state.grant.maxValuePerEpochUsdc} USDC`
      : "grant revoked";

    // Tab 1: Prompt engine
    mFe.textContent = m.freeEnergy.toFixed(2);
    mVer.textContent = `v${m.promptVersion}`;
    mInter.textContent = `${Math.round(m.interoptionAffinity * 100)}%`;
    renderSparkline(state.policy.freeEnergyHistory);
    compiledPrompt.textContent = state.policy.compiledSystemPrompt;
    interoptionTemplate.textContent = state.policy.interoptionPromptTemplate;

    improvementLog.innerHTML = (state.policy.improvements || [])
      .slice(0, 8)
      .map(
        (imp) => `
          <div class="log-item">
            <div class="log-head">
              <span>v${imp.version} · ${esc(imp.trigger)}</span>
              <span>ΔF ${imp.deltaF >= 0 ? "+" : ""}${imp.deltaF.toFixed(2)}</span>
            </div>
            <ul class="log-changes">
              ${(imp.changes || []).map((c) => `<li>${esc(c)}</li>`).join("")}
            </ul>
          </div>
        `
      )
      .join("");

    // Tab 2: Settlements
    mMined.textContent = String(m.minedSettlements);
    mCredits.textContent = m.totalMiningCredits.toFixed(1);
    mStaged.textContent = m.stagedDividendCredits.toFixed(1);

    if (!state.settlements.length) {
      settlementList.innerHTML = `<div class="log-item" style="color:var(--ink-muted);">No mined settlements yet. Consent to a minimal injection on the main screen to mine the first verifiable consent checkpoint.</div>`;
    } else {
      settlementList.innerHTML = state.settlements
        .map(
          (s) => `
            <div class="log-item">
              <div class="log-head">
                <span style="color:var(--sage);font-weight:600;">Settlement #${s.tokenId} · ${esc(s.pillar)}</span>
                <span>+${s.miningReward.creditUnits} cr · ${s.stakeUsdc} USDC</span>
              </div>
              <div style="font-family:var(--font-mono);font-size:11.5px;color:var(--ink-secondary);">
                work: ${esc(s.proofOfConsentWork.workDigest.slice(0, 18))}… (nonce ${s.proofOfConsentWork.nonce})<br/>
                rail: ${esc(s.interoperableRefs.x402Ref)}<br/>
                nft: ${esc(s.interoperableRefs.nftUri)}<br/>
                signers: ${esc(s.verifiedSigners.join(", "))}
              </div>
              <details>
                <summary style="cursor:pointer;font-size:12px;color:var(--ink-secondary);">View Base ERC-721 Metadata JSON</summary>
                <pre class="code-block" style="margin-top:6px;">${esc(JSON.stringify(s.interoperableRefs.erc721Metadata, null, 2))}</pre>
              </details>
            </div>
          `
        )
        .join("");
    }

    // Tab 3: Grant & Identities
    if (document.activeElement !== grantMax) grantMax.value = state.grant.maxValuePerEpochUsdc;
    if (document.activeElement !== grantCosign) grantCosign.value = state.grant.humanCosignAboveUsdc;
    grantMeta.textContent = `nonce #${state.grant.revocationNonce} · ${state.grant.active ? "ACTIVE" : "REVOKED"}`;
    btnToggleRevoke.textContent = state.grant.active ? "Revoke Grant" : "Reactivate Grant";

    const tok = state.tokenization || {};
    identityBlock.textContent = [
      `stream_id:      ${state.streamId}`,
      `user_root:      ${state.identities.userRoot}`,
      `live_agent:     ${state.identities.liveAgent}`,
      `token_type:     ${state.streamToken.tokenType || "MUTUAL_STREAM_TOKEN_V1"}`,
      `co_signers:     ${(tok.mutualTokenCoSigners || []).join(" ⇄ ") || "live-agent"}`,
      `duality_digest: ${(state.streamToken.dualityDigest || "").slice(0, 22)}…`,
      `prompt_blocks:  #${tok.currentHeight || 0} (${(tok.totalSupplyMinted || 0).toFixed(2)} SLANG-PROTO)`
    ].join("\n");
  }

  function renderAll() {
    if (!state) return;
    renderDialogue();
    renderInjection();
    renderInspector();
  }

  async function handleConsent(decision, note = "") {
    if (busy || !state?.activeInjection) return;
    busy = true;
    try {
      const out = await apiPost("/api/user/consent", {
        decision,
        note,
        injectionId: state.activeInjection.injectionId
      });
      adjustOpen = false;
      state = out.state;
      renderAll();
      if (out.settlement) {
        showToast(`Mined Settlement #${out.settlement.tokenId} (+${out.settlement.miningReward.creditUnits} credits)`);
      } else {
        showToast(`Stream updated · prompt policy v${state.policy.version}`);
      }
      window.scrollTo({ top: document.body.scrollHeight, behavior: "smooth" });
    } catch (err) {
      showToast(err.message);
    } finally {
      busy = false;
    }
  }

  inferForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const text = inferInput.value.trim();
    if (!text || busy) return;
    busy = true;
    btnSendInfer.disabled = true;
    try {
      const out = await apiPost("/api/user/infer", { text });
      inferInput.value = "";
      adjustOpen = false;
      state = out.state;
      renderAll();
      showToast(`Latent prompt evolved to v${state.policy.version}`);
      window.scrollTo({ top: document.body.scrollHeight, behavior: "smooth" });
    } catch (err) {
      showToast(err.message);
    } finally {
      busy = false;
      btnSendInfer.disabled = false;
      inferInput.focus();
    }
  });

  async function triggerImprove() {
    if (busy) return;
    busy = true;
    try {
      const out = await apiPost("/api/stream/improve", { reason: "user-triggered-in-stream-pass" });
      state = out.state;
      renderAll();
      showToast(`Autonomous pass complete · policy v${state.policy.version} (F=${state.policy.freeEnergy.toFixed(2)})`);
    } catch (err) {
      showToast(err.message);
    } finally {
      busy = false;
    }
  }

  if (btnLoopToggle) {
    btnLoopToggle.addEventListener("click", async () => {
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
  }
  btnDrawerImprove.addEventListener("click", triggerImprove);

  grantForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    try {
      const out = await apiPost("/api/grant", {
        maxValuePerEpochUsdc: Number(grantMax.value),
        humanCosignAboveUsdc: Number(grantCosign.value),
        active: true
      });
      state = out.state;
      renderAll();
      showToast("Signed updated human DelegationGrant");
    } catch (err) {
      showToast(err.message);
    }
  });

  btnToggleRevoke.addEventListener("click", async () => {
    try {
      const revoking = state.grant.active;
      const out = await apiPost("/api/grant", revoking ? { revoke: true } : { active: true });
      state = out.state;
      renderAll();
      showToast(revoking ? "Delegation grant revoked immediately" : "Delegation grant reactivated");
    } catch (err) {
      showToast(err.message);
    }
  });

  btnOpenInspector.addEventListener("click", () => openDrawer(activeTab));
  btnCloseInspector.addEventListener("click", closeDrawer);
  backdrop.addEventListener("click", closeDrawer);
  linkSettlements.addEventListener("click", () => openDrawer("settlements"));
  linkPrompt.addEventListener("click", () => openDrawer("prompt"));
  linkGrant.addEventListener("click", () => openDrawer("grant"));
  tabBtns.forEach((b) => b.addEventListener("click", () => switchTab(b.dataset.tab)));

  async function bootstrap() {
    const res = await fetch("/api/state");
    state = await res.json();
    renderAll();

    // Load live OpenClaw skill doc for inspector tab
    try {
      const skillRes = await fetch("/api/skill");
      if (skillRes.ok) {
        skillPreview.textContent = await skillRes.text();
      }
    } catch {
      skillPreview.textContent = "Skill file unavailable.";
    }

    // Subscribe to real-time SSE updates (including live-agent CLI injections!)
    const ev = new EventSource("/api/events");
    ev.addEventListener("state", (msg) => {
      try {
        const parsed = JSON.parse(msg.data);
        if (parsed.state) {
          state = parsed.state;
          liveDot.classList.remove("offline");
          renderAll();
        }
      } catch {
        // Ignore malformed event
      }
    });
    ev.onerror = () => {
      liveDot.classList.add("offline");
      headerStatus.textContent = "reconnecting local stream…";
    };
  }

  bootstrap();
})();
