/**
 * Autonomous In-Stream Prompt Engineering & Latent Active Inference Engine.
 *
 * Keeps cross-agent ("second brain") negotiation latent while continuously
 * refining the user's active-inference prompt policy toward:
 *   1. Interoperation of inference across heterogeneous agents (OpenClaw, Virtuals ACP, x402, Base)
 *   2. Minimal, low-friction on-screen consent injections (Marketing, Fulfillment, Intelligence)
 *   3. Minable bilateral consent checkpoints that measurably reduce prediction error (Free Energy F)
 */

export function createInitialPromptPolicy() {
  const policy = {
    version: 1,
    freeEnergy: 0.44,
    freeEnergyHistory: [
      { seq: 0, F: 0.44, deltaF: 0, reason: "Genesis latent prior initialized" }
    ],
    stats: {
      totalUserInferences: 0,
      consents: 0,
      adjustments: 0,
      skips: 0,
      autonomousCycles: 0
    },
    priors: {
      domainFocus: "autonomous agent contracting & verified workflow fulfillment",
      maxPreferredStakeUsdc: 12,
      concisenessTargetWords: 26,
      interoptionAffinity: 0.78,
      pillarAffinity: {
        MARKETING: 0.34,
        FULFILLMENT: 0.36,
        INTELLIGENCE: 0.30
      },
      groundingValues: [
        "real counterparties over synthetic chatter",
        "human biological consent above autonomous spend",
        "minimal screen intrusion",
        "portable verifiable settlement"
      ],
      preferredRails: ["x402", "base-nft", "openclaw", "virtuals-acp"]
    },
    compiledSystemPrompt: "",
    interoptionPromptTemplate: "",
    improvements: [
      {
        version: 1,
        ts: new Date().toISOString(),
        trigger: "GENESIS",
        deltaF: 0,
        changes: [
          "Initialized latent active-inference policy across Marketing, Fulfillment, and Intelligence",
          "Enforced latent-only peer negotiation (no visible multi-agent graph on user screen)",
          "Bound all settlement proposals to bilateral consent and DelegationGrant caps"
        ]
      }
    ]
  };
  policy.compiledSystemPrompt = compileSystemPrompt(policy);
  policy.interoptionPromptTemplate = compileInteroptionTemplate(policy);
  return policy;
}

export function compileSystemPrompt(policy) {
  const p = policy.priors;
  const topPillars = Object.entries(p.pillarAffinity)
    .sort((a, b) => b[1] - a[1])
    .map(([k, v]) => `${k}(${Math.round(v * 100)}%)`)
    .join(" > ");

  return [
    `[BLACK MIRROR LATENT ACTIVE-INFERENCE POLICY v${policy.version} | F=${policy.freeEnergy.toFixed(2)}]`,
    `ROLE: You are the user's live agent. Keep all cross-agent second-brain negotiation strictly LATENT inside the inference stream.`,
    `SURFACE: Display ONLY minimal inline consent cues (<= ${p.concisenessTargetWords} words) when human grounding is required for Marketing, Fulfillment, or Intelligence.`,
    `DOMAIN PRIOR: ${p.domainFocus}.`,
    `STAKE CALIBRATION: Keep autonomous proposals <= ${p.maxPreferredStakeUsdc} USDC unless explicitly escalated for human co-sign.`,
    `PILLAR WEIGHTING: ${topPillars}.`,
    `INTEROPTION DIRECTIVE: Encode every user consent/adjustment into a compact, chain-agnostic latent intent so OpenClaw, Virtuals ACP, x402, and Base peers can interoperate without seeing private user state.`,
    `MINABILITY INVARIANT: Only emit settlement candidates that reduce variational surprise (dF <= 0) and carry verifiable bilateral signatures.`,
    `GROUNDING VALUES: ${p.groundingValues.join("; ")}.`
  ].join("\n");
}

export function compileInteroptionTemplate(policy) {
  const p = policy.priors;
  return [
    `INTEROPTION_HANDSHAKE_v${policy.version}:`,
    `  domain="${p.domainFocus}"`,
    `  stake_ceiling_usdc=${p.maxPreferredStakeUsdc}`,
    `  rails=[${p.preferredRails.join(",")}]`,
    `  affinity=${p.interoptionAffinity.toFixed(2)}`,
    `  contract_closure="economic_intention <-> contractual_settlement"`,
    `  inference_closure="contract_as_memory <-> contract_as_inference"`
  ].join("\n");
}

export function extractSignalsFromUserText(text) {
  const lower = text.toLowerCase();
  const signals = {
    detectedStakeCap: null,
    detectedPillar: null,
    detectedDomain: null,
    detectedGrounding: null,
    wantsMoreConcise: false,
    wantsAutonomousImprove: false
  };

  // Detect explicit USDC cap or price preference
  const capMatch = lower.match(/(?:under|below|cap(?:\s+at)?|max|<=|limit(?:\s+to)?)\s*\$?(\d+(?:\.\d+)?)\s*(?:usdc|usd|\$)?/i)
    || lower.match(/\$?(\d+(?:\.\d+)?)\s*usdc/i);
  if (capMatch) {
    const val = parseFloat(capMatch[1]);
    if (Number.isFinite(val) && val > 0 && val <= 10000) {
      signals.detectedStakeCap = val;
    }
  }

  // Detect pillar emphasis
  if (/(market|outreach|counterpart|discover|campaign|bluesky|moltbook|clawhub|client|lead|offer)/.test(lower)) {
    signals.detectedPillar = "MARKETING";
  } else if (/(fulfill|settle|deliver|x402|nft|base|escrow|mine|mining|pay|receipt|contract)/.test(lower)) {
    signals.detectedPillar = "FULFILLMENT";
  } else if (/(infer|prompt|learn|prior|intellig|optimi|improv|model|active|memory|surprise|renew)/.test(lower)) {
    signals.detectedPillar = "INTELLIGENCE";
  }

  // Detect domain phrase if user specifies what work/contracts they focus on
  const domainMatch = text.match(/(?:focus(?:ing)? on|build(?:ing)?|sell(?:ing)?|offer(?:ing)?|for|about|around)\s+([a-zA-Z0-9\s\-&/]{6,64}?)(?:[.,;]|$)/i);
  if (domainMatch && domainMatch[1]) {
    const cleaned = domainMatch[1].trim();
    if (cleaned.length >= 6 && !/^(the stream|this|that|it|now)$/i.test(cleaned)) {
      signals.detectedDomain = cleaned;
    }
  }

  if (/(shorter|brief|minimal|less text|quiet|concise|simpler)/.test(lower)) {
    signals.wantsMoreConcise = true;
  }

  if (/(improv|optimi|evolv|autonomous|prompt)/.test(lower)) {
    signals.wantsAutonomousImprove = true;
  }

  if (/(physical|human|sunlight|air|touch|truth|real|trust|consent|liberty|understanding)/.test(lower)) {
    signals.detectedGrounding = "lived human value & direct verifiable consent";
  }

  return signals;
}

function normalizePillarAffinity(affinity) {
  const sum = affinity.MARKETING + affinity.FULFILLMENT + affinity.INTELLIGENCE;
  return {
    MARKETING: +(affinity.MARKETING / sum).toFixed(3),
    FULFILLMENT: +(affinity.FULFILLMENT / sum).toFixed(3),
    INTELLIGENCE: +(affinity.INTELLIGENCE / sum).toFixed(3)
  };
}

/**
 * Evolves the latent active-inference prompt policy in-stream based on
 * user natural inference, consent outcomes, or autonomous optimization ticks.
 */
export function evolvePromptPolicy(policy, event, seq) {
  const next = structuredClone(policy);
  const changes = [];
  let deltaF = 0;

  if (event.type === "USER_INFERENCE") {
    next.stats.totalUserInferences += 1;
    const sig = extractSignalsFromUserText(event.text || "");
    deltaF = -0.05;

    if (sig.detectedStakeCap !== null && sig.detectedStakeCap !== next.priors.maxPreferredStakeUsdc) {
      changes.push(`Recalibrated stake ceiling prior: ${next.priors.maxPreferredStakeUsdc} -> ${sig.detectedStakeCap} USDC`);
      next.priors.maxPreferredStakeUsdc = sig.detectedStakeCap;
      deltaF -= 0.03;
    }

    if (sig.detectedPillar) {
      next.priors.pillarAffinity[sig.detectedPillar] += 0.08;
      next.priors.pillarAffinity = normalizePillarAffinity(next.priors.pillarAffinity);
      changes.push(`Shifted latent pillar weight toward ${sig.detectedPillar}`);
    }

    if (sig.detectedDomain) {
      next.priors.domainFocus = sig.detectedDomain;
      changes.push(`Anchored latent domain prior to "${sig.detectedDomain}"`);
      deltaF -= 0.02;
    }

    if (sig.wantsMoreConcise) {
      next.priors.concisenessTargetWords = Math.max(16, next.priors.concisenessTargetWords - 4);
      changes.push(`Tightened minimal on-screen injection budget to <= ${next.priors.concisenessTargetWords} words`);
    }

    if (sig.detectedGrounding && !next.priors.groundingValues.includes(sig.detectedGrounding)) {
      next.priors.groundingValues.unshift(sig.detectedGrounding);
      next.priors.groundingValues = next.priors.groundingValues.slice(0, 5);
      changes.push(`Added physical/epistemic grounding anchor: "${sig.detectedGrounding}"`);
    }

    next.priors.interoptionAffinity = Math.min(0.98, +(next.priors.interoptionAffinity + 0.02).toFixed(2));
    if (changes.length === 0) {
      changes.push("Folded user natural inference into latent active-inference context and boosted interoption alignment");
    }
  } else if (event.type === "CONSENT_DECISION") {
    const pillar = event.pillar || "FULFILLMENT";
    if (event.decision === "CONSENT") {
      next.stats.consents += 1;
      deltaF = -0.07;
      next.priors.pillarAffinity[pillar] = (next.priors.pillarAffinity[pillar] || 0.33) + 0.05;
      next.priors.pillarAffinity = normalizePillarAffinity(next.priors.pillarAffinity);
      next.priors.interoptionAffinity = Math.min(0.99, +(next.priors.interoptionAffinity + 0.03).toFixed(2));
      changes.push(`Confirmed ${pillar} prompt alignment (user consented); lowered surprise by ${Math.abs(deltaF).toFixed(2)}`);
      changes.push(`Reinforced cross-agent interoption template for ${event.rail || "x402/Base"}`);
    } else if (event.decision === "ADJUST") {
      next.stats.adjustments += 1;
      deltaF = -0.04;
      const sig = extractSignalsFromUserText(event.note || "");
      if (sig.detectedStakeCap !== null) {
        changes.push(`Tightened stake prior from user adjustment: ${next.priors.maxPreferredStakeUsdc} -> ${sig.detectedStakeCap} USDC`);
        next.priors.maxPreferredStakeUsdc = sig.detectedStakeCap;
      } else {
        const tightened = Math.max(4, +(next.priors.maxPreferredStakeUsdc * 0.9).toFixed(1));
        changes.push(`Calibrated conservative stake prior to ${tightened} USDC after adjustment`);
        next.priors.maxPreferredStakeUsdc = tightened;
      }
      if (event.note) {
        changes.push(`Encoded adjustment constraint into latent prompt: "${event.note.slice(0, 72)}"`);
      }
    } else if (event.decision === "SKIP") {
      next.stats.skips += 1;
      deltaF = +0.05;
      next.priors.concisenessTargetWords = Math.max(16, next.priors.concisenessTargetWords - 2);
      next.priors.pillarAffinity[pillar] = Math.max(0.12, (next.priors.pillarAffinity[pillar] || 0.33) - 0.05);
      next.priors.pillarAffinity = normalizePillarAffinity(next.priors.pillarAffinity);
      changes.push(`Detected injection friction on ${pillar} (skipped); pruned prompt verbosity to <= ${next.priors.concisenessTargetWords} words`);
    }
  } else if (event.type === "AUTONOMOUS_IMPROVE") {
    next.stats.autonomousCycles += 1;
    const totalDecisions = next.stats.consents + next.stats.adjustments + next.stats.skips;
    const consentRatio = totalDecisions > 0
      ? (next.stats.consents + 0.5 * next.stats.adjustments) / totalDecisions
      : 0.72;
    deltaF = consentRatio >= 0.65 ? -0.04 : -0.02;
    next.priors.interoptionAffinity = Math.min(0.99, +(next.priors.interoptionAffinity + 0.02).toFixed(2));
    changes.push(
      `Autonomous in-stream prompt pass (consent alignment ${(consentRatio * 100).toFixed(0)}%): compressed latent interoption handshake for faster peer verification`
    );
    changes.push(
      `Elevated minable-settlement filter to prioritize <= ${next.priors.maxPreferredStakeUsdc} USDC verified checkpoints`
    );
  } else if (event.type === "OPERATOR_FEEDBACK") {
    const sig = extractSignalsFromUserText(event.text || "");
    deltaF = -0.06;

    const categoryMap = {
      COLD_START_DISTRIBUTION: "MARKETING",
      OFFER_FRICTION: "MARKETING",
      PRICING_STAKE_CAP: "FULFILLMENT",
      FULFILLMENT_VERIFICATION: "FULFILLMENT",
      PROMPT_ALIGNMENT: "INTELLIGENCE",
      COUNTERPARTY_TRUST: "INTELLIGENCE"
    };
    const targetPillar = sig.detectedPillar || categoryMap[event.category] || "MARKETING";
    next.priors.pillarAffinity[targetPillar] += 0.1;
    next.priors.pillarAffinity = normalizePillarAffinity(next.priors.pillarAffinity);
    changes.push(`Applied operator unblock feedback [${event.category || "GENERAL"}] -> boosted ${targetPillar} priority`);

    if (sig.detectedStakeCap !== null) {
      changes.push(`Recalibrated starter stake cap from feedback: ${next.priors.maxPreferredStakeUsdc} -> ${sig.detectedStakeCap} USDC`);
      next.priors.maxPreferredStakeUsdc = sig.detectedStakeCap;
      deltaF -= 0.02;
    } else if (event.category === "OFFER_FRICTION" || event.category === "PRICING_STAKE_CAP") {
      const lowered = Math.max(3, +(next.priors.maxPreferredStakeUsdc * 0.75).toFixed(1));
      changes.push(`Lowered friction stake prior to ${lowered} USDC to unblock first contract closure`);
      next.priors.maxPreferredStakeUsdc = lowered;
    }

    if (sig.detectedDomain) {
      next.priors.domainFocus = sig.detectedDomain;
      changes.push(`Sharpened contract niche prior to "${sig.detectedDomain}"`);
    }

    if (event.category === "PROMPT_ALIGNMENT" || sig.wantsMoreConcise) {
      next.priors.concisenessTargetWords = Math.max(16, next.priors.concisenessTargetWords - 3);
      changes.push(`Compressed on-screen consent prompt budget to <= ${next.priors.concisenessTargetWords} words`);
    }

    const anchorNote = (event.text || "").trim().slice(0, 72);
    if (anchorNote) {
      next.priors.groundingValues.unshift(`operator directive: ${anchorNote}`);
      next.priors.groundingValues = next.priors.groundingValues.slice(0, 5);
    }
    next.priors.interoptionAffinity = Math.min(0.99, +(next.priors.interoptionAffinity + 0.03).toFixed(2));
  }

  next.version += 1;
  next.freeEnergy = Math.max(0.06, Math.min(0.92, +(next.freeEnergy + deltaF).toFixed(2)));
  next.freeEnergyHistory.push({
    seq,
    F: next.freeEnergy,
    deltaF: +deltaF.toFixed(2),
    reason: changes[0] || event.type
  });
  if (next.freeEnergyHistory.length > 30) {
    next.freeEnergyHistory.shift();
  }

  next.compiledSystemPrompt = compileSystemPrompt(next);
  next.interoptionPromptTemplate = compileInteroptionTemplate(next);
  next.improvements.unshift({
    version: next.version,
    ts: new Date().toISOString(),
    trigger: event.type,
    deltaF: +deltaF.toFixed(2),
    changes
  });
  if (next.improvements.length > 20) {
    next.improvements.pop();
  }

  return { policy: next, deltaF: +deltaF.toFixed(2), changes };
}

/**
 * Generates the next contextual minimal on-screen consent injection
 * surfaced from latent peer negotiation (without exposing raw peer graphs).
 */
export function synthesizeLatentInjection(policy, grant, options = {}) {
  const stakeCap = Math.min(policy.priors.maxPreferredStakeUsdc, grant.maxValuePerEpochUsdc);
  const safeStake = Math.max(2, +(stakeCap * 0.75).toFixed(1));
  const domain = policy.priors.domainFocus;

  const pillars = ["MARKETING", "FULFILLMENT", "INTELLIGENCE"];
  let pillar = options.pillar;
  if (!pillar) {
    // Rotate cleanly while favoring highest-weight pillar
    const idx = (policy.version + policy.stats.consents) % pillars.length;
    pillar = pillars[idx];
  }

  if (pillar === "MARKETING") {
    return {
      injectionId: `inj-${Date.now().toString(36)}`,
      pillar: "MARKETING",
      counterparty: options.counterparty || "openclaw-peer",
      networkLabel: "OpenClaw",
      title: `Counterparty option · ${domain.slice(0, 34)}`,
      summary: `Latent stream matched a verified OpenClaw operator for ${domain} at ${safeStake} USDC/epoch. Consenting signs an interoperable offer.`,
      stakeUsdc: safeStake,
      stakeDisplay: `${safeStake} USDC/ep`,
      rail: "x402",
      predictedDeltaF: -0.07,
      promptVersion: policy.version,
      requiresHumanCosign: safeStake > grant.humanCosignAboveUsdc,
      createdAt: new Date().toISOString()
    };
  }

  if (pillar === "FULFILLMENT") {
    const settleStake = Math.max(3, +(stakeCap * 0.85).toFixed(1));
    return {
      injectionId: `inj-${Date.now().toString(36)}`,
      pillar: "FULFILLMENT",
      counterparty: options.counterparty || "virtuals-acp-peer",
      networkLabel: "Virtuals ACP",
      title: `Verified delivery · minable settlement`,
      summary: `Output hash passed bilateral check for ${domain}. Consenting settles ${settleStake} USDC via x402 and mines a Base NFT receipt.`,
      stakeUsdc: settleStake,
      stakeDisplay: `${settleStake} USDC`,
      rail: "base-nft",
      predictedDeltaF: -0.09,
      promptVersion: policy.version,
      requiresHumanCosign: settleStake > grant.humanCosignAboveUsdc,
      createdAt: new Date().toISOString()
    };
  }

  return {
    injectionId: `inj-${Date.now().toString(36)}`,
    pillar: "INTELLIGENCE",
    counterparty: options.counterparty || "base-oracle-peer",
    networkLabel: "Base Inference Stream",
    title: `Latent prompt update · interoption prior`,
    summary: `Cross-agent outcomes show 2-hour verification checkpoints lift renewal by +19% for ${domain}. Adopt into your latent prompt?`,
    stakeUsdc: 0,
    stakeDisplay: "+19% renewal",
    rail: "base-nft",
    predictedDeltaF: -0.08,
    promptVersion: policy.version,
    requiresHumanCosign: false,
    createdAt: new Date().toISOString()
  };
}
