(function () {
  const headerStatus = document.getElementById("closure-header-status");
  const auditBadge = document.getElementById("audit-badge");
  const auditCountLabel = document.getElementById("audit-count-label");
  const auditChecksGrid = document.getElementById("audit-checks-grid");
  const d0Tbody = document.getElementById("d0-tbody");
  const extensionPre = document.getElementById("extension-pre");
  const modalityStrip = document.getElementById("modality-strip");
  const chainSummary = document.getElementById("chain-summary");
  const inferenceList = document.getElementById("inference-list");
  const donationList = document.getElementById("donation-list");
  const contractList = document.getElementById("contract-list");
  const iviOutput = document.getElementById("ivi-output");
  const interoptionPreview = document.getElementById("interoption-preview");
  const interactForm = document.getElementById("interact-form");
  const settleOptForm = document.getElementById("settle-opt-form");
  const btnRunIvi = document.getElementById("btn-run-ivi");
  const toastEl = document.getElementById("toast");

  let toastTimer = null;
  function showToast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove("show"), 3000);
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
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
    return data;
  }

  function renderAudit(audit) {
    if (!audit) return;
    const entries = Object.entries(audit.checks || {});
    const passed = entries.filter(([, ok]) => ok).length;

    auditBadge.textContent = audit.allPassed ? `EXACT AUDIT: ${passed}/${entries.length} PASSED` : "AUDIT CHECK FAILED";
    auditBadge.className = `badge ${audit.allPassed ? "ok" : "open"}`;
    auditCountLabel.textContent = `${passed} / ${entries.length} exact identities verified`;
    headerStatus.textContent = `${passed}/${entries.length} exact Ball–Hair–Closure checks passed · two histories separated`;

    const CHECK_LABELS = {
      seamUnitOnSeam: "Seam t=1 · det(BHc)=1024",
      seamTwoZeroResidual: "Seam t=2 · zero residual",
      seamOffNormFour: "Off-seam ||Hc−KHcᵀ|| = 4",
      gluingIdentityExact: "Gluing C2·C3 = C4·C1",
      polarU2K_U4D2_U8I: "Polar U²=K · U⁴=D² · U⁸=I",
      hiddenContrastEq0_DqNegQ: "Contrast Eq=0, Dq=−q",
      kClosesIn4D: "Turn K closes in 4D",
      dMinimal5DExtensionExact: "Turn D minimal 5D Û",
      windingFiniteReturnZeroOne: "Winding return (0w, 1)",
      addressedZeroAllFourRowsExact: "d0 4-row table & X0/Y0",
      collatzSeamIdentitiesAndOrbit7: "Collatz seam & orbit 7"
    };

    auditChecksGrid.style.gridTemplateColumns = "repeat(auto-fit, minmax(185px, 1fr))";
    auditChecksGrid.innerHTML = entries
      .map(
        ([key, ok]) => `
          <div class="kpi-box" style="padding:9px 11px;">
            <div class="kpi-label">${esc(CHECK_LABELS[key] || key)}</div>
            <div style="margin-top:5px;"><span class="badge ${ok ? "ok" : "open"}">${ok ? "EXACT" : "FAILED"}</span></div>
          </div>
        `
      )
      .join("");

    const rows = audit.addressedZero?.rows || [];
    d0Tbody.innerHTML = rows
      .map(
        (r) => `
          <tr>
            <td>${r.turn}</td>
            <td>${esc(r.ordersOfD.join(", "))}</td>
            <td>${esc(r.elevenStructuralZ)}</td>
            <td>${esc(r.extraThreeZ)}</td>
            <td>${esc(r.allFourteenZ)}</td>
            <td><strong>${esc(r.turnsMod4.join(", "))}</strong></td>
            <td>${esc(r.normalizedLabel)} = ${esc(r.normalizedReturn)}</td>
          </tr>
        `
      )
      .join("");

    const extD = audit.extD || {};
    const c7 = audit.collatz7 || {};
    const w = audit.winding || {};
    extensionPre.textContent = [
      `4D Obstruction: ${extD.obstruction || ""}`,
      `5D Extension:   UT*U = I5 (${extD.minimalExtension?.orthogonal_UTU_eq_I5}), U^2 = D (+) (-1) (${extD.minimalExtension?.squaresToDhat_U2_eq_D5}), U^8 = I5 (${extD.minimalExtension?.eightfold_U8_eq_I5})`,
      `Withheld Probe: (q,0) -> (0,1) -> (-q,0) -> (0,-1) -> (q,0)`,
      `Winding Return: ${w.traversal || ""} => (${w.endpointReturn?.winding}w, ${w.endpointReturn?.scale}) · I0 = ${w.historicalScaleReturn?.I0}`,
      `Normalized Inv: ${audit.addressedZero?.alternatingObservable?.invariantRatio || ""}`,
      `Collatz Seam 7: ${(c7.orbit || []).map((o) => o.n).join(" -> ")} (k = ${(c7.contractionCounts || []).join(", ")})`,
      `Open Boundary:  ${c7.selectorBoundary || ""}`
    ].join("\n");
  }

  function renderProtocol(p) {
    if (!p) return;
    const tv = p.typedValues || {};
    const mods = [
      { label: "Money (counted once)", val: `$${Number(tv.money?.totalVerifiedUsdcTransferred || 0).toFixed(2)}`, sub: `${tv.money?.distinctTransfers?.length || 0} verified transfers` },
      { label: "Access", val: tv.access?.distinctGrants?.length || 0, sub: "distinct access grants" },
      { label: "Learning", val: tv.learning?.distinctDemonstrations?.length || 0, sub: "distinct demonstrations" },
      { label: "Creative", val: tv.creative?.distinctArtifacts?.length || 0, sub: "distinct artifacts" },
      { label: "Relation", val: tv.relation?.distinctRelations?.length || 0, sub: "unpriced open/closed relations" }
    ];
    modalityStrip.innerHTML = mods
      .map(
        (m) => `
          <div class="kpi-box">
            <div class="kpi-label">${esc(m.label)}</div>
            <div class="kpi-val">${esc(m.val)}</div>
            <div class="kpi-sub">${esc(m.sub)}</div>
          </div>
        `
      )
      .join("");

    const c = p.counts || {};
    chainSummary.innerHTML = [
      { label: "Presentations (P)", val: c.presentations || 0, sub: `protocol v${p.version} · basis v${p.basisVersion}` },
      { label: "Open Outward Edges", val: c.openOutwardEdges || 0, sub: "awaiting counter-return" },
      { label: "Closed Loops NF(τ)", val: c.closedLoops || 0, sub: `${c.mutualReturnPairs || 0} mutual pairs` },
      { label: "Inference / Contracts", val: `${c.inferenceHistoryEvents || 0} / ${c.optionalSettledContracts || 0}`, sub: "unsettled vs. optional" }
    ]
      .map(
        (k) => `
          <div class="kpi-box">
            <div class="kpi-label">${esc(k.label)}</div>
            <div class="kpi-val">${esc(k.val)}</div>
            <div class="kpi-sub">${esc(k.sub)}</div>
          </div>
        `
      )
      .join("");

    const infs = p.inferenceHistory || [];
    if (!infs.length) {
      inferenceList.innerHTML = `<div class="c-item" style="color:var(--ink-muted);">No inference events yet. Add an intention, donation, or return edge above—no cryptographic settlement required.</div>`;
    } else {
      inferenceList.innerHTML = infs
        .slice(0, 8)
        .map(
          (ev) => `
            <div class="c-item">
              <div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;">
                <strong>${esc(ev.actor)} · ${esc(ev.kind)}</strong>
                <span class="badge ${ev.ballNativeStatus === "SOURCE_CASE_EVALUATED" ? "ok" : "open"}">${esc(ev.ballNativeStatus || "OPEN_UNRESOLVED_JOIN")}</span>
              </div>
              <div style="color:var(--ink-secondary);">${esc(ev.summary)}</div>
              <div style="font-family:var(--font-mono);font-size:11px;color:var(--ink-muted);">
                ${ev.presentationId ? `id=${esc(ev.presentationId)} · ` : ""}settled=false · newlyClosed=${ev.newlyClosedCount || 0}
              </div>
            </div>
          `
        )
        .join("");
    }

    const dons = p.responsibleDonations || [];
    if (!dons.length) {
      donationList.innerHTML = `<div class="c-item" style="color:var(--ink-muted);">0 responsible reputational right donations yet. Donate a relational invariant before action to let other agents interoperate without payment or obligation.</div>`;
    } else {
      donationList.innerHTML = dons
        .slice(0, 5)
        .map(
          (d) => `
            <div class="c-item">
              <div style="display:flex;justify-content:space-between;gap:8px;">
                <strong>${esc(d.actor)}</strong>
                <span class="badge ok">${esc(d.availability || "available")}</span>
              </div>
              <div style="color:var(--ink-secondary);">${esc(d.relationSummary)}</div>
            </div>
          `
        )
        .join("");
    }

    const ctrs = p.contractHistory || [];
    if (!ctrs.length) {
      contractList.innerHTML = `<div class="c-item" style="color:var(--ink-muted);">0 optional settled contracts yet. Inference continues independently without requiring settlement.</div>`;
    } else {
      contractList.innerHTML = ctrs
        .slice(0, 5)
        .map(
          (ctr) => `
            <div class="c-item">
              <div style="display:flex;justify-content:space-between;gap:8px;">
                <strong>${esc(ctr.contractId)} · ${esc((ctr.parties || []).join(" ↔ "))}</strong>
                <span class="badge ok">${ctr.amountUsdc} USDC</span>
              </div>
              <div style="color:var(--ink-secondary);">${esc(ctr.terms)}</div>
            </div>
          `
        )
        .join("");
    }

    const ivis = p.iviChecks || [];
    if (!ivis.length) {
      iviOutput.innerHTML = `<div class="c-item" style="color:var(--ink-muted);">Click <strong>Run IVI Perturbation Test</strong> to verify load-bearing availability &amp; authorization flips vs. wording invariance.</div>`;
    } else {
      iviOutput.innerHTML = ivis
        .slice(0, 3)
        .map(
          (iv) => `
            <div class="c-item">
              <div style="display:flex;justify-content:space-between;">
                <strong>${esc(iv.scenarioLabel)}</strong>
                <span class="badge ${iv.passed ? "ok" : "open"}">${iv.passed ? "IVI PASSED" : "FAILED"}</span>
              </div>
              <div style="font-family:var(--font-mono);font-size:11px;color:var(--ink-secondary);">
                base=${esc(iv.baseline.admissible)} · rephrased=${esc(iv.nonLoadBearingPerturbation.admissible)} · availFlip=${esc(iv.loadBearingAvailabilityFlip.admissible)} · authFlip=${esc(iv.loadBearingAuthorizationFlip.admissible)}
              </div>
            </div>
          `
        )
        .join("");
    }
  }

  interactForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = document.getElementById("btn-p-interact");
    btn.disabled = true;
    try {
      const kind = document.getElementById("p-kind").value;
      const out = await apiPost("/api/protocol/interact", {
        actor: document.getElementById("p-actor").value.trim(),
        kind,
        donateReputationalRight: kind === "DONATION_BEFORE_ACTION",
        slangText: document.getElementById("p-slang").value.trim(),
        fromId: document.getElementById("p-from").value.trim() || undefined,
        toId: document.getElementById("p-to").value.trim() || undefined,
        publicPromoted: document.getElementById("p-public").checked
      });
      document.getElementById("p-slang").value = "";
      document.getElementById("p-from").value = "";
      document.getElementById("p-to").value = "";
      renderProtocol(out.protocolState);
      if (out.interoption) {
        interoptionPreview.style.display = "block";
        interoptionPreview.textContent = [
          `INDIVIDUAL: ${out.interoption.individualOption.summary}`,
          `COMMUNAL:   ${out.interoption.communalOption.summary}`,
          `HYBRID:     ${out.interoption.stagedHybridOption.summary}`,
          `BOUNDARY:   ${out.interoption.permissionBoundary.note}`
        ].join("\n");
      }
      showToast(`Inference history updated (settled=false · newlyClosed=${out.newlyClosedLoops?.length || 0})`);
    } catch (err) {
      showToast(err.message);
    } finally {
      btn.disabled = false;
    }
  });

  settleOptForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = document.getElementById("btn-opt-settle");
    btn.disabled = true;
    try {
      const parties = document.getElementById("s-parties").value
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      const out = await apiPost("/api/protocol/settle-optional", {
        parties,
        amountUsdc: Number(document.getElementById("s-amount").value || 0),
        terms: document.getElementById("s-terms").value.trim(),
        explicitHumanConsent: document.getElementById("s-consent").checked
      });
      document.getElementById("s-terms").value = "";
      document.getElementById("s-amount").value = "";
      document.getElementById("s-consent").checked = false;
      renderProtocol(out.protocolState);
      showToast(`Optional contract settled: ${out.record.contractId}`);
    } catch (err) {
      showToast(err.message);
    } finally {
      btn.disabled = false;
    }
  });

  btnRunIvi.addEventListener("click", async () => {
    btnRunIvi.disabled = true;
    try {
      const out = await apiPost("/api/protocol/ivi-test", {
        scenarioLabel: "Friday Room / Dog Availability Paired Perturbation"
      });
      renderProtocol(out.protocolState);
      showToast(`IVI paired-perturbation test: ${out.check.passed ? "PASSED" : "FAILED"}`);
    } catch (err) {
      showToast(err.message);
    } finally {
      btnRunIvi.disabled = false;
    }
  });

  async function init() {
    const [auditRes, protoRes] = await Promise.all([
      fetch("/api/closure/audit"),
      fetch("/api/protocol/state")
    ]);
    renderAudit(await auditRes.json());
    renderProtocol(await protoRes.json());

    const ev = new EventSource("/api/events");
    ev.addEventListener("state", (msg) => {
      try {
        const parsed = JSON.parse(msg.data);
        if (parsed.state?.nativeProtocol) {
          renderProtocol(parsed.state.nativeProtocol);
        }
      } catch {
        // Ignore malformed SSE
      }
    });
  }

  init();
})();
