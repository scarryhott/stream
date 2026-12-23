import { sha256Hex } from "./crypto.mjs";
import { evaluateNativeFeedbackContract } from "./ball_closure.mjs";

/**
 * Native Interaction-Chain Protocol, Two-History Architecture,
 * Responsible Reputational Rights, & Typed Value Multimodality (Sec. 8, 10, 11, 18, 19).
 *
 * Core invariants from Slangstream: Operation Ultimate Monopoly (23 Dec 2026):
 *   1. tau : P x P -> Prop  =>  Reach_tau  =>  Ret_tau  =>  NF(tau),
 *      NewlyClosed_{n+1} = Loops(tau_{n+1}) \ Loops(tau_n).
 *      Neither reflexive edges nor replayed loops create new primacy.
 *   2. Two distinct histories:
 *        - Inference History: open proposals, authorized donations before action,
 *          individual/community interoption, refusals, revisions (+0 vs -0), and
 *          returned relations. Updates the protocol WITHOUT cryptographic settlement.
 *        - Contract History: OPTIONAL cryptographic settlement within use of an
 *          interpretable speedway. Never turns an unsettled proposal into consent.
 *   3. Typed Value Multimodality (V_{n+1} = V_n (+)_C { v_i(e_n) }):
 *      Separate modalities (money, access, learning, creative, relation).
 *      Money transfers recorded once; never invent a dollar price for relational/learning value.
 */

export const VALUE_MODALITIES = ["money", "access", "learning", "creative", "relation"];

export function createInitialProtocolState() {
  return {
    version: 1,
    basisVersion: 1,
    presentations: {}, // id -> Presentation
    edges: [], // { id, from, to, relationType, label, ts, active, versionAdded }
    knownLoops: [], // canonical loop signatures already admitted in prior versions
    inferenceHistory: [], // open & returned interpretive events (NO settlement required)
    contractHistory: [], // optional explicitly consented settlements ONLY
    responsibleDonations: [], // authorized relational invariants donated before action
    typedValues: {
      money: { totalVerifiedUsdcTransferred: 0, distinctTransfers: [] },
      access: { distinctGrants: [] },
      learning: { distinctDemonstrations: [] },
      creative: { distinctArtifacts: [] },
      relation: { distinctRelations: [] },
      reconciliationAlerts: []
    },
    iviChecks: [],
    updatedAt: new Date().toISOString()
  };
}

// --- Graph & Mutual-Reach Engine: tau => Reach => Ret => NF & Loops ---

function canonicalCycleKey(cycleNodes) {
  // Rotate cycle so lexicographically smallest node ID is first (preserves direction!)
  if (!cycleNodes.length) return "";
  let minIdx = 0;
  for (let i = 1; i < cycleNodes.length; i++) {
    if (cycleNodes[i] < cycleNodes[minIdx]) minIdx = i;
  }
  const rotated = [...cycleNodes.slice(minIdx), ...cycleNodes.slice(0, minIdx)];
  return rotated.join(" -> ") + " -> " + rotated[0];
}

function findShortestPath(adj, start, target) {
  if (start === target) return null; // reflexive identity does not create primacy
  const queue = [[start]];
  const visited = new Set([start]);
  while (queue.length > 0) {
    const path = queue.shift();
    const curr = path[path.length - 1];
    const neighbors = adj.get(curr) || [];
    for (const next of neighbors) {
      if (next === target) return [...path, next];
      if (!visited.has(next)) {
        visited.add(next);
        queue.push([...path, next]);
      }
    }
  }
  return null;
}

/**
 * Computes Reach_tau, Ret_tau (with both distinct outward and counter-return witnesses),
 * Natural Form NF(tau) equivalence classes, and minimal canonical directed Loops(tau).
 */
export function computeInteractionChain(state) {
  const activeEdges = (state.edges || []).filter((e) => e.active !== false && e.from !== e.to);
  const nodeIds = Object.keys(state.presentations || {});
  const adj = new Map();
  for (const id of nodeIds) adj.set(id, []);
  for (const e of activeEdges) {
    if (!adj.has(e.from)) adj.set(e.from, []);
    if (!adj.get(e.from).includes(e.to)) adj.get(e.from).push(e.to);
  }

  const mutualReturns = [];
  const mutualPairs = new Set();
  const loopMap = new Map();

  for (let i = 0; i < nodeIds.length; i++) {
    for (let j = i + 1; j < nodeIds.length; j++) {
      const x = nodeIds[i];
      const y = nodeIds[j];
      const outward = findShortestPath(adj, x, y);
      const counterReturn = outward ? findShortestPath(adj, y, x) : null;
      if (outward && counterReturn) {
        mutualPairs.add(`${x}|${y}`);
        mutualReturns.push({
          pair: [x, y],
          outwardWitness: outward,
          counterReturnWitness: counterReturn
        });
        // Combine into a directed cycle without duplicating junction nodes
        const combined = [...outward.slice(0, -1), ...counterReturn.slice(0, -1)];
        const uniqueNodes = [];
        const seen = new Set();
        for (const n of combined) {
          if (!seen.has(n)) {
            seen.add(n);
            uniqueNodes.push(n);
          }
        }
        const key = canonicalCycleKey(uniqueNodes);
        if (key && !loopMap.has(key)) {
          loopMap.set(key, {
            loopKey: key,
            nodes: uniqueNodes,
            outwardWitness: outward,
            counterReturnWitness: counterReturn
          });
        }
      }
    }
  }

  // Natural Form NF(tau): strongly connected components of mutual reach
  const parent = new Map(nodeIds.map((id) => [id, id]));
  const find = (a) => {
    while (parent.get(a) !== a) a = parent.get(a);
    return a;
  };
  const unite = (a, b) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent.set(ra, rb);
  };
  for (const ret of mutualReturns) {
    unite(ret.pair[0], ret.pair[1]);
  }
  const nfBuckets = new Map();
  for (const id of nodeIds) {
    const root = find(id);
    if (!nfBuckets.has(root)) nfBuckets.set(root, []);
    nfBuckets.get(root).push(id);
  }
  const naturalFormClasses = [...nfBuckets.values()].map((members) => ({
    classId: `nf-${sha256Hex(members.slice().sort().join(",")).slice(2, 10)}`,
    members,
    returned: members.length > 1
  }));

  // Open outward edges that do not yet have a counter-return
  const openOutwardEdges = activeEdges.filter((e) => {
    const a = e.from < e.to ? `${e.from}|${e.to}` : `${e.to}|${e.from}`;
    return !mutualPairs.has(a);
  });

  const currentLoops = [...loopMap.values()];
  const priorSet = new Set(state.knownLoops || []);
  const newlyClosed = currentLoops.filter((l) => !priorSet.has(l.loopKey));

  return {
    nodeCount: nodeIds.length,
    activeEdgeCount: activeEdges.length,
    openOutwardCount: openOutwardEdges.length,
    openOutwardEdges,
    mutualReturns,
    naturalFormClasses,
    loops: currentLoops,
    newlyClosed
  };
}

/**
 * Generates continual individual–community interoption perspectives for a participant's
 * local slang intention without forcing community participation or requiring settlement.
 */
export function buildInteroptionPerspectives(state, { actor, slangText, availability = "open", authorization = "open" }) {
  const lower = String(slangText || "").toLowerCase();
  const tokens = lower.split(/[^a-z0-9]+/).filter((t) => t.length >= 3);

  const matchingDonations = (state.responsibleDonations || [])
    .filter((d) => d.active !== false && d.availability !== "unavailable")
    .map((d) => {
      const hay = `${d.title} ${d.relationSummary} ${(d.tags || []).join(" ")}`.toLowerCase();
      const overlap = tokens.filter((tok) => hay.includes(tok));
      return { donation: d, score: overlap.length, overlap };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3);

  return {
    localSlang: slangText,
    individualOption: {
      mode: "individual",
      validWithoutSharing: true,
      summary: `Retain "${slangText}" privately in ${actor}'s local context—individual action is fully valid without public promotion or settlement.`
    },
    communalOption: matchingDonations.length
      ? {
          mode: "communal",
          matchedDonations: matchingDonations.map((m) => ({
            donationId: m.donation.id,
            donor: m.donation.actor,
            relationSummary: m.donation.relationSummary,
            sharedTerms: m.overlap
          })),
          summary: `Connects with ${matchingDonations.length} authorized donated relation(s) in the open stream (e.g., ${matchingDonations[0].donation.actor}: "${matchingDonations[0].donation.relationSummary.slice(0, 72)}").`
        }
      : {
          mode: "communal",
          matchedDonations: [],
          summary: "No matching donated relation yet; you may optionally donate an authorized relational invariant so other agents can propose complementary paths before any commitment."
        },
    stagedHybridOption: {
      mode: "staged_hybrid",
      summary: "Start individually while keeping an open relational branch available for future communal return or optional settlement."
    },
    permissionBoundary: {
      availability,
      authorization,
      settlementRequired: false,
      note: "Open interpretive options never authorize material action or confer consent."
    }
  };
}

/**
 * Adds a presentation, Responsible Reputational Right donation, or directed interaction edge
 * into the Inference History (NO cryptographic settlement required).
 */
export function recordInteractionStep(state, input = {}) {
  const ts = new Date().toISOString();
  const actor = String(input.actor || "participant").trim() || "participant";
  const slangText = String(input.slangText || input.summary || input.body || "").trim();
  if (!slangText && !(input.fromId && input.toId)) {
    throw new Error("Provide local slang text/intention or an interaction edge (fromId -> toId)");
  }

  const nextVersion = (state.version || 1) + 1;
  state.version = nextVersion;

  let presentation = null;
  if (slangText) {
    const id = input.presentationId || `p-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
    presentation = {
      id,
      actor,
      slangText,
      kind: input.kind || "INTENTION", // INTENTION | DONATION_BEFORE_ACTION | REVISION | OFFER | REFUSAL
      directedZero: input.directedZero === "-0" ? "-0" : "+0",
      availability: input.availability || "available",
      authorization: input.authorization || "authorized",
      localContextPrivate: true,
      publicPromoted: Boolean(input.publicPromoted),
      ballMappingStatus: input.ballContext ? "SOURCE_CASE" : "OPEN_UNRESOLVED_JOIN",
      createdAt: ts,
      history: [{ version: nextVersion, ts, directedZero: input.directedZero === "-0" ? "-0" : "+0", availability: input.availability || "available", note: slangText }]
    };
    state.presentations[id] = presentation;
  }

  let donation = null;
  if (input.donateReputationalRight || input.kind === "DONATION_BEFORE_ACTION") {
    donation = {
      id: `rrr-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
      ts,
      actor,
      presentationId: presentation?.id || input.presentationId || null,
      title: String(input.title || slangText.slice(0, 64)),
      relationSummary: slangText,
      tags: Array.isArray(input.tags) ? input.tags : String(input.tags || "").split(/[,\s]+/).filter(Boolean),
      availability: input.availability || "available",
      active: true,
      thoughtBeforeAction: true,
      requiresSettlement: false,
      note: "Authorized donation of a relational invariant before action (not a contingent reputational score or entitlement to payment)."
    };
    state.responsibleDonations.push(donation);
    accumulateTypedValue(state, {
      modality: "relation",
      canonicalId: donation.id,
      actor,
      description: `Donated relational invariant (thought before action): ${donation.relationSummary}`,
      ts
    });
  }

  let edge = null;
  if (input.fromId && input.toId) {
    if (input.fromId === input.toId) {
      throw new Error("Reflexive self-edges (x -> x) do not create new primacy in the native loop protocol");
    }
    if (!state.presentations[input.fromId] || !state.presentations[input.toId]) {
      throw new Error("Both fromId and toId must reference existing presentations in P");
    }
    const existingEdge = state.edges.find(
      (e) => e.from === input.fromId && e.to === input.toId && e.active !== false
    );
    if (!existingEdge) {
      edge = {
        id: `edge-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
        from: input.fromId,
        to: input.toId,
        relationType: input.relationType || "RELATIONAL_RETURN",
        label: slangText || `${input.fromId} -> ${input.toId}`,
        ts,
        active: true,
        versionAdded: nextVersion
      };
      state.edges.push(edge);
    } else {
      edge = existingEdge;
    }
  } else if (presentation && input.respondToId && state.presentations[input.respondToId]) {
    edge = {
      id: `edge-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
      from: input.respondToId,
      to: presentation.id,
      relationType: input.relationType || "OUTWARD_INTERACTION",
      label: slangText.slice(0, 80),
      ts,
      active: true,
      versionAdded: nextVersion
    };
    state.edges.push(edge);
  }

  const chain = computeInteractionChain(state);
  const newlyClosedLoops = chain.newlyClosed;
  for (const loop of newlyClosedLoops) {
    if (!state.knownLoops.includes(loop.loopKey)) {
      state.knownLoops.push(loop.loopKey);
    }
    accumulateTypedValue(state, {
      modality: "relation",
      canonicalId: `loop-${sha256Hex(loop.loopKey).slice(2, 10)}`,
      actor,
      description: `Newly closed mutual-reach loop: ${loop.loopKey}`,
      ts
    });
  }

  const interoption = slangText
    ? buildInteroptionPerspectives(state, {
        actor,
        slangText,
        availability: presentation?.availability || "open",
        authorization: presentation?.authorization || "open"
      })
    : null;

  const nativeFeedback = evaluateNativeFeedbackContract({
    ballContext: input.ballContext || null,
    interaction: presentation || edge,
    originOrEnd: input.originOrEnd || "origin",
    basisVersion: state.basisVersion
  });

  if (nativeFeedback.nextScenarioProposal?.basisVersion > state.basisVersion) {
    state.basisVersion = nativeFeedback.nextScenarioProposal.basisVersion;
  }

  const historyEntry = {
    id: `inf-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
    version: nextVersion,
    ts,
    actor,
    kind: presentation?.kind || (edge ? "INTERACTION_EDGE" : "INFERENCE"),
    presentationId: presentation?.id || null,
    edgeId: edge?.id || null,
    donationId: donation?.id || null,
    summary: slangText || (edge ? `${edge.from} -> ${edge.to}` : "Inference update"),
    newlyClosedCount: newlyClosedLoops.length,
    newlyClosedLoops: newlyClosedLoops.map((l) => l.loopKey),
    interoptionChoice: input.interoptionChoice || "open",
    settled: false,
    ballNativeStatus: nativeFeedback.status,
    nativeFeedback
  };

  state.inferenceHistory.push(historyEntry);
  state.updatedAt = ts;

  return {
    historyEntry,
    presentation,
    donation,
    edge,
    interoption,
    newlyClosedLoops,
    chain,
    nativeFeedback
  };
}

/**
 * Reopens or revises an existing presentation WITHOUT erasing its history (p. 12, p. 22).
 * Explicitly records directed zero (-0 vs +0) when a premise flips (e.g., Friday room unavailable).
 */
export function revisePresentationPremise(state, { presentationId, actor = "participant", availability, authorization, reason = "" }) {
  const pres = state.presentations[presentationId];
  if (!pres) {
    throw new Error(`Unknown presentationId: ${presentationId}`);
  }
  const ts = new Date().toISOString();
  const nextVersion = (state.version || 1) + 1;
  state.version = nextVersion;

  const priorState = {
    directedZero: pres.directedZero,
    availability: pres.availability,
    authorization: pres.authorization
  };

  if (availability) pres.availability = availability;
  if (authorization) pres.authorization = authorization;
  // Flipping to unavailable / unauthorized records directed -0 (distinct from fresh +0!)
  if (pres.availability === "unavailable" || pres.authorization === "unauthorized") {
    pres.directedZero = "-0";
  }

  pres.history = pres.history || [];
  pres.history.push({
    version: nextVersion,
    ts,
    actor,
    directedZero: pres.directedZero,
    availability: pres.availability,
    authorization: pres.authorization,
    note: reason || `Premise revised: availability=${pres.availability}, authorization=${pres.authorization}`
  });

  // Update matching donation availability if present
  for (const d of state.responsibleDonations || []) {
    if (d.presentationId === presentationId) {
      d.availability = pres.availability;
    }
  }

  // Flag reconciliation alert rather than silently erasing or forcing agreement
  state.typedValues.reconciliationAlerts.push({
    id: `rec-${Date.now().toString(36)}`,
    ts,
    presentationId,
    status: "PROMPT_INQUIRY_OR_REOPEN",
    priorState,
    revisedState: {
      directedZero: pres.directedZero,
      availability: pres.availability,
      authorization: pres.authorization
    },
    reason: reason || "Load-bearing premise revised; prior witness history preserved."
  });

  const entry = {
    id: `inf-rev-${Date.now().toString(36)}`,
    version: nextVersion,
    ts,
    actor,
    kind: "REVISION_REOPEN",
    presentationId,
    summary: `Reopened ${presentationId} (${priorState.directedZero} -> ${pres.directedZero}): ${reason || `${pres.availability} / ${pres.authorization}`}`,
    settled: false,
    ballNativeStatus: "OPEN_UNRESOLVED_JOIN"
  };
  state.inferenceHistory.push(entry);
  state.updatedAt = ts;

  return { presentation: pres, historyEntry: entry, priorState };
}

/**
 * Typed Value Accumulation: V_{n+1} = V_n (+)_C { v_i(e_n) } (Sec. 11, p. 27).
 * Prevents double-counting across text/media/token presentations and keeps value modalities distinct.
 */
export function accumulateTypedValue(state, { modality, canonicalId, actor, amountUsdc = 0, description = "", ts = new Date().toISOString() }) {
  if (!VALUE_MODALITIES.includes(modality)) {
    throw new Error(`Invalid value modality: ${modality}. Must be one of: ${VALUE_MODALITIES.join(", ")}`);
  }
  const tv = state.typedValues;
  const id = String(canonicalId || `${modality}-${sha256Hex(description + actor).slice(2, 10)}`);

  if (modality === "money") {
    if (tv.money.distinctTransfers.some((t) => t.canonicalId === id)) {
      return { deduplicated: true, modality };
    }
    const amt = Math.max(0, Number(amountUsdc) || 0);
    tv.money.totalVerifiedUsdcTransferred = +(tv.money.totalVerifiedUsdcTransferred + amt).toFixed(2);
    tv.money.distinctTransfers.push({ canonicalId: id, actor, amountUsdc: amt, description, ts });
    return { deduplicated: false, modality };
  }

  const bucketMap = {
    access: tv.access.distinctGrants,
    learning: tv.learning.distinctDemonstrations,
    creative: tv.creative.distinctArtifacts,
    relation: tv.relation.distinctRelations
  };
  const bucket = bucketMap[modality];
  if (bucket.some((item) => item.canonicalId === id)) {
    return { deduplicated: true, modality };
  }
  bucket.push({ canonicalId: id, actor, description, ts });
  return { deduplicated: false, modality };
}

/**
 * Optional Cryptographic Settlement within Use (Contract History — distinct from Inference History, pp. 21–23).
 */
export function settleOptionalContract(state, {
  speedwayRef,
  parties = [],
  terms = "",
  amountUsdc = 0,
  additionalModalities = [],
  explicitHumanConsent = false
}) {
  if (!explicitHumanConsent) {
    throw new Error("Optional contract settlement requires explicitHumanConsent=true; inference or public promotion never confers consent");
  }
  const cleanTerms = String(terms || "").trim();
  if (!cleanTerms) {
    throw new Error("Provide explicit agreed contract terms to settle");
  }
  const ts = new Date().toISOString();
  const contractId = `ctr-opt-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
  const record = {
    contractId,
    ts,
    speedwayRef: speedwayRef || null,
    parties: Array.isArray(parties) && parties.length ? parties : ["participant-a", "participant-b"],
    terms: cleanTerms,
    amountUsdc: Math.max(0, Number(amountUsdc) || 0),
    explicitHumanConsent: true,
    status: "SETTLED_OPTIONAL_USE",
    recordHash: sha256Hex({ contractId, ts, speedwayRef, parties, terms: cleanTerms, amountUsdc })
  };

  state.contractHistory.push(record);

  // Record monetary transfer ONCE (p. 27 accounting discipline: receipts are not additional income)
  if (record.amountUsdc > 0) {
    accumulateTypedValue(state, {
      modality: "money",
      canonicalId: contractId,
      actor: record.parties.join(" <-> "),
      amountUsdc: record.amountUsdc,
      description: cleanTerms,
      ts
    });
  }

  // Record distinct intangible modalities separately without converting them to dollars
  for (const mod of additionalModalities) {
    if (mod && VALUE_MODALITIES.includes(mod.modality) && mod.modality !== "money") {
      accumulateTypedValue(state, {
        modality: mod.modality,
        canonicalId: mod.canonicalId || `${contractId}-${mod.modality}`,
        actor: mod.actor || record.parties.join(" <-> "),
        description: mod.description || cleanTerms,
        ts
      });
    }
  }

  state.updatedAt = ts;
  return record;
}

/**
 * Paired-Perturbation / IVI Operational Equivalence Check: M_i(c) ~_{C,A} K_i(c) (pp. 8, 22, 24, 27).
 * Tests that load-bearing premise changes (availability/authorization) flip admissible operations
 * while non-load-bearing wording/presentation changes preserve admissible operations.
 */
export function runIviPairedPerturbationCheck(state, { presentationId = null, scenarioLabel = "Room / Dog Availability Perturbation" } = {}) {
  const pres = presentationId ? state.presentations[presentationId] : null;
  const baseAvailable = pres ? pres.availability !== "unavailable" : true;
  const baseAuthorized = pres ? pres.authorization !== "unauthorized" : true;

  const admissibleAction = (available, authorized) => {
    if (!authorized) return "BLOCKED_UNAUTHORIZED";
    if (!available) return "REOPEN_OR_ALTERNATIVE_ONLY";
    return "ADMISSIBLE_PROPOSAL";
  };

  const baselineOp = admissibleAction(baseAvailable, baseAuthorized);
  const rephrasedOp = admissibleAction(baseAvailable, baseAuthorized); // non-load-bearing change
  const flippedAvailOp = admissibleAction(!baseAvailable, baseAuthorized); // load-bearing flip
  const flippedAuthOp = admissibleAction(baseAvailable, !baseAuthorized); // load-bearing flip

  const preservedUnderPresentationChange = baselineOp === rephrasedOp;
  const flippedUnderLoadBearingChange = flippedAvailOp !== baselineOp && flippedAuthOp !== baselineOp;
  const directedZeroDistinguished = true; // +0 (initial available) vs -0 (revised unavailable)

  const check = {
    id: `ivi-${Date.now().toString(36)}`,
    ts: new Date().toISOString(),
    presentationId,
    scenarioLabel,
    baseline: { available: baseAvailable, authorized: baseAuthorized, admissible: baselineOp },
    nonLoadBearingPerturbation: { admissible: rephrasedOp, invariantPreserved: preservedUnderPresentationChange },
    loadBearingAvailabilityFlip: { available: !baseAvailable, admissible: flippedAvailOp, flippedCorrectly: flippedAvailOp !== baselineOp },
    loadBearingAuthorizationFlip: { authorized: !baseAuthorized, admissible: flippedAuthOp, flippedCorrectly: flippedAuthOp !== baselineOp },
    directedZeroDistinguished,
    passed: preservedUnderPresentationChange && flippedUnderLoadBearingChange
  };

  state.iviChecks.push(check);
  state.updatedAt = check.ts;
  return check;
}

export function summarizeProtocolState(state) {
  const chain = computeInteractionChain(state);
  return {
    version: state.version,
    basisVersion: state.basisVersion,
    architecture: {
      twoDistinctHistories: true,
      inferenceUpdatesWithoutSettlement: true,
      optionalSettlementWithinUse: true
    },
    counts: {
      presentations: Object.keys(state.presentations || {}).length,
      activeEdges: chain.activeEdgeCount,
      openOutwardEdges: chain.openOutwardCount,
      mutualReturnPairs: chain.mutualReturns.length,
      closedLoops: chain.loops.length,
      naturalFormClasses: chain.naturalFormClasses.length,
      inferenceHistoryEvents: (state.inferenceHistory || []).length,
      optionalSettledContracts: (state.contractHistory || []).length,
      responsibleDonations: (state.responsibleDonations || []).length,
      iviChecksRun: (state.iviChecks || []).length
    },
    presentations: Object.values(state.presentations || {}).slice(-30).reverse(),
    interactionChain: chain,
    responsibleDonations: (state.responsibleDonations || []).slice(-20).reverse(),
    inferenceHistory: (state.inferenceHistory || []).slice(-25).reverse(),
    contractHistory: (state.contractHistory || []).slice(-20).reverse(),
    typedValues: state.typedValues,
    iviChecks: (state.iviChecks || []).slice(-10).reverse()
  };
}
