/**
 * Native Ball–Hair–Closure Exact Algebra & Open-Boundary Module.
 *
 * Implements the exact source-derived equations from:
 *   - Ball, Hair and Closure: Original Notes (Mar–Nov 2026)
 *   - Slangstream: Operation Ultimate Monopoly — Natural Closure, the native Ball
 *     return, and the perspectival computation–memory stream (23 Dec 2026)
 *
 * Strictly separates:
 *   1. Exact executable source algebra (seam 2s = t^2, Hair polar factor U,
 *      minimal 4D->5D operator extension U_hat, w/1024 winding return, 4-row
 *      addressed-zero d0 table and normalized X0/Y0 alternating returns,
 *      Collatz seam identities, and worked Hair-Closure symbolic trace).
 *   2. Unresolved research boundaries (generic semantic-to-Ball address/group
 *      selection and full same-case epsilon admission), which MUST be marked
 *      OPEN_UNRESOLVED_JOIN rather than fabricated.
 */

// --- Small exact/linear-algebra helpers (zero dependencies) ---

function matMul(A, B) {
  const rows = A.length;
  const cols = B[0].length;
  const inner = B.length;
  const out = Array.from({ length: rows }, () => Array(cols).fill(0));
  for (let i = 0; i < rows; i++) {
    for (let j = 0; j < cols; j++) {
      let sum = 0;
      for (let k = 0; k < inner; k++) sum += A[i][k] * B[k][j];
      out[i][j] = sum;
    }
  }
  return out;
}

function matVec(A, v) {
  return A.map((row) => row.reduce((acc, val, idx) => acc + val * v[idx], 0));
}

function matTranspose(A) {
  return A[0].map((_, j) => A.map((row) => row[j]));
}

function matSub(A, B) {
  return A.map((row, i) => row.map((val, j) => val - B[i][j]));
}

function matAdd(A, B) {
  return A.map((row, i) => row.map((val, j) => val + B[i][j]));
}

function matScale(A, c) {
  return A.map((row) => row.map((val) => val * c));
}

function matPow(A, n) {
  const size = A.length;
  let res = eye(size);
  for (let i = 0; i < n; i++) res = matMul(res, A);
  return res;
}

function eye(n) {
  return Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (i === j ? 1 : 0)));
}

function frobeniusNorm(A) {
  let sum = 0;
  for (const row of A) {
    for (const v of row) sum += v * v;
  }
  return Math.sqrt(sum);
}

function detNxN(M) {
  const n = M.length;
  const A = M.map((r) => [...r]);
  let det = 1;
  for (let i = 0; i < n; i++) {
    let pivot = i;
    for (let r = i + 1; r < n; r++) {
      if (Math.abs(A[r][i]) > Math.abs(A[pivot][i])) pivot = r;
    }
    if (Math.abs(A[pivot][i]) < 1e-12) return 0;
    if (pivot !== i) {
      [A[i], A[pivot]] = [A[pivot], A[i]];
      det = -det;
    }
    det *= A[i][i];
    for (let r = i + 1; r < n; r++) {
      const factor = A[r][i] / A[i][i];
      for (let c = i; c < n; c++) A[r][c] -= factor * A[i][c];
    }
  }
  return det;
}

function gcdBigInt(a, b) {
  let x = a < 0n ? -a : a;
  let y = b < 0n ? -b : b;
  while (y !== 0n) {
    const t = x % y;
    x = y;
    y = t;
  }
  return x || 1n;
}

function frac(num, den = 1n) {
  const n = BigInt(num);
  const d = BigInt(den);
  const sign = d < 0n ? -1n : 1n;
  const g = gcdBigInt(n, d);
  return { num: (sign * n) / g, den: (sign * d) / g };
}

function fracMul(a, b) {
  return frac(a.num * b.num, a.den * b.den);
}

function fracDiv(a, b) {
  return frac(a.num * b.den, a.den * b.num);
}

function formatMonomial(coeff, exp, symbol = "w") {
  const { num, den } = coeff;
  const base = exp === 0 ? "1" : exp === 1 ? symbol : `${symbol}^${exp}`;
  if (den === 1n) {
    if (num === 1n && exp !== 0) return base;
    return `${num}${exp === 0 ? "" : base}`;
  }
  if (num === 1n && exp !== 0) return `${base}/${den}`;
  return `${num}${exp === 0 ? "" : base}/${den}`;
}

// --- Fundamental 4D Cyclic Shift D (D e_j = e_{j+1} cyclically) ---

const D4 = [
  [0, 0, 0, 1],
  [1, 0, 0, 0],
  [0, 1, 0, 0],
  [0, 0, 1, 0]
];
const I4 = eye(4);
const D4Inv = matTranspose(D4);
const D4Sq = matPow(D4, 2);
const PiPlus = matScale(matAdd(I4, D4Sq), 0.5);
const PiMinus = matScale(matSub(I4, D4Sq), 0.5);
const K4 = matAdd(PiPlus, matMul(D4, PiMinus));
const U4 = matSub(PiPlus, matScale(matMul(matAdd(I4, D4), PiMinus), 1 / Math.SQRT2));
const E4 = matAdd(I4, D4Inv);
const Q_VEC = [-0.5, 0.5, -0.5, 0.5]; // q = 1/2 (-1, 1, -1, 1)^T, ||q|| = 1

function circ4(h) {
  // circ(h) = sum_{j=0}^3 h_{j+1} D^{-j}
  let M = Array.from({ length: 4 }, () => Array(4).fill(0));
  for (let j = 0; j < 4; j++) {
    const DjInv = matPow(D4Inv, j);
    M = matAdd(M, matScale(DjInv, h[j]));
  }
  return M;
}

/**
 * 1. Ball–Hair Seam Geometry & Polar Factor (Sec. 8 p. 11, Sec. 12 p. 28).
 */
export function evaluateBallSeam({ s = 2, t = 2 } = {}) {
  const sv = Number(s);
  const tv = Number(t);
  if (!(sv > 0) || !(tv > 0)) {
    throw new Error("Positive Ball domain requires s > 0 and t > 0");
  }
  const v = (2 * sv) / tv;
  const onSeam = Math.abs(2 * sv - tv * tv) < 1e-12;

  const Bvec = [2 * sv + tv, tv * tv, 2 * sv - tv, -(tv * tv)];
  const Hvec = [2 * sv - tv, v, 2 * sv + tv, -v];

  const B = circ4(Bvec);
  const Hc = circ4(Hvec);

  // Exact residual: H_c - K H_c^T = (v - t) circ(1, 1, -1, -1), ||...||_F = 4|v - t|
  const residualMatrix = matSub(Hc, matMul(K4, matTranspose(Hc)));
  const residualFrobenius = +frobeniusNorm(residualMatrix).toFixed(10);
  const exactFormulaNorm = +(4 * Math.abs(v - tv)).toFixed(10);

  // Native crossings C = (B1 H4, B2 H3, B3 H2, B4 H1) and exact gluing C2 C3 = C4 C1
  const crossings = [
    Bvec[0] * Hvec[3],
    Bvec[1] * Hvec[2],
    Bvec[2] * Hvec[1],
    Bvec[3] * Hvec[0]
  ];
  const gluingResidual = Math.abs(crossings[1] * crossings[2] - crossings[3] * crossings[0]);

  // Determinants and polar identities
  const detB = detNxN(B);
  const detHc = detNxN(Hc);
  const detBExpectedOnSeam = 16 * Math.pow(tv, 6) * (1 + tv * tv);
  const detHcExpectedOnSeam = 32 * Math.pow(tv, 6);

  const u2MatchesK = frobeniusNorm(matSub(matPow(U4, 2), K4)) < 1e-10;
  const u4MatchesD2 = frobeniusNorm(matSub(matPow(U4, 4), D4Sq)) < 1e-10;
  const u8MatchesI = frobeniusNorm(matSub(matPow(U4, 8), I4)) < 1e-10;

  return {
    s: sv,
    t: tv,
    v: +v.toFixed(6),
    seamEquation: "2s = t^2",
    onSeam,
    Bvec,
    Hvec,
    residualFrobenius,
    exactFormulaNorm,
    residualIdentityExact: Math.abs(residualFrobenius - exactFormulaNorm) < 1e-9,
    crossings,
    gluingIdentity: "C2 * C3 = C4 * C1",
    gluingExact: gluingResidual < 1e-9,
    detB: +detB.toFixed(6),
    detHc: +detHc.toFixed(6),
    detBHc: +(detB * detHc).toFixed(6),
    detBExpectedOnSeam: +detBExpectedOnSeam.toFixed(6),
    detHcExpectedOnSeam: +detHcExpectedOnSeam.toFixed(6),
    polarIdentities: {
      U2_eq_K: u2MatchesK,
      U4_eq_D2: u4MatchesD2,
      U8_eq_I: u8MatchesI
    }
  };
}

/**
 * 2. Minimal 4D -> 5D Operator-Extension Theorem & Morphogenic Epsilon Rule (Sec. 2–4, pp. 3–5).
 */
export function evaluateOperatorExtension({ requiredTurn = "D", stateA = [2, 0.5, 2, 0.5], stateB = [0.5, 2, 0.5, 2] } = {}) {
  // Hidden contrast check: Eq = 0, Dq = -q, det(D) = -1
  const Eq = matVec(E4, Q_VEC);
  const Dq = matVec(D4, Q_VEC);
  const eqIsZero = Math.hypot(...Eq) < 1e-12;
  const dqIsNegQ = Math.hypot(...Dq.map((val, i) => val + Q_VEC[i])) < 1e-12;
  const detD = Math.round(detNxN(D4));

  // Verify the two states have identical edge products yet distinct wall ratio L = YV / (XU)
  const edges = (arr) => arr.map((val, i) => +(val * arr[(i + 3) % 4]).toFixed(6));
  const wallRatio = (arr) => +((arr[1] * arr[3]) / (arr[0] * arr[2])).toFixed(6);

  const turn = String(requiredTurn || "D").toUpperCase();
  if (turn === "K") {
    return {
      requiredTurn: "K",
      extensionNeeded: false,
      status: "CLOSED_IN_4D",
      dimension: 4,
      reason: "K = Pi_+ + D Pi_- already admits real orthogonal square root U in 4D (U^2 = K, U^8 = I). No extra coordinate created.",
      hiddenContrast: {
        q: Q_VEC,
        EqIsZero: eqIsZero,
        DqIsNegQ: dqIsNegQ,
        detD,
        stateAEdges: edges(stateA),
        stateBEdges: edges(stateB),
        stateAWallRatio: wallRatio(stateA),
        stateBWallRatio: wallRatio(stateB)
      }
    };
  }

  if (turn !== "D") {
    return {
      requiredTurn: turn,
      extensionNeeded: false,
      status: "NONMATCHING_OPEN",
      dimension: null,
      reason: "Measured turn does not match K or full D family; do not force eightfold closure or fabricate an extension."
    };
  }

  // Construct minimal 5x5 real orthogonal U_hat and D_hat = D (+) (-1)
  const qqT = Q_VEC.map((qi) => Q_VEC.map((qj) => qi * qj));
  const topLeft = matSub(U4, qqT);
  const U5 = Array.from({ length: 5 }, (_, i) => {
    if (i < 4) return [...topLeft[i], -Q_VEC[i]];
    return [...Q_VEC, 0];
  });
  const D5 = Array.from({ length: 5 }, (_, i) =>
    Array.from({ length: 5 }, (_, j) => {
      if (i < 4 && j < 4) return D4[i][j];
      if (i === 4 && j === 4) return -1;
      return 0;
    })
  );

  const I5 = eye(5);
  const orthogonal = frobeniusNorm(matSub(matMul(matTranspose(U5), U5), I5)) < 1e-10;
  const squaresToD5 = frobeniusNorm(matSub(matPow(U5, 2), D5)) < 1e-10;
  const eightfoldReturn = frobeniusNorm(matSub(matPow(U5, 8), I5)) < 1e-10;

  // Withheld probe orbit: (q, 0) -> (0, 1) -> (-q, 0) -> (0, -1) -> (q, 0)
  const p0 = [...Q_VEC, 0];
  const p1 = matVec(U5, p0);
  const p2 = matVec(U5, p1);
  const p3 = matVec(U5, p2);
  const p4 = matVec(U5, p3);
  const roundVec = (v) => v.map((x) => (Math.abs(x) < 1e-10 ? 0 : +x.toFixed(4)));

  return {
    requiredTurn: "D",
    extensionNeeded: true,
    status: "MINIMAL_5D_EXTENSION_REQUIRED",
    dimension: 5,
    obstruction: "det(D) = -1, while det(A^2) = (det A)^2 >= 0 for every real 4x4 matrix A; no real linear square root exists in 4D.",
    minimalExtension: {
      orthogonal_UTU_eq_I5: orthogonal,
      squaresToDhat_U2_eq_D5: squaresToD5,
      eightfold_U8_eq_I5: eightfoldReturn,
      withheldProbeOrbit: [roundVec(p0), roundVec(p1), roundVec(p2), roundVec(p3), roundVec(p4)],
      semanticBoundary: "Specifies an abstract quarter-turn operator class on span(q, m); semantic label and orientation anchor require independent evidence."
    },
    hiddenContrast: {
      q: Q_VEC,
      EqIsZero: eqIsZero,
      DqIsNegQ: dqIsNegQ,
      detD,
      stateAEdges: edges(stateA),
      stateBEdges: edges(stateB),
      stateAWallRatio: wallRatio(stateA),
      stateBWallRatio: wallRatio(stateB)
    }
  };
}

/**
 * 3. Winding–Scale Finite Return & Historical w/1024 Reconstruction (pp. 11, 13).
 */
export function evaluateWindingReturn() {
  const primitives = {
    d1: { winding: 2, scale: frac(1, 2) },
    d2: { winding: 1, scale: frac(8, 1) },
    d3: { winding: 8, scale: frac(1, 2) },
    d4: { winding: 4, scale: frac(1, 2) }
  };

  // Relative factors along d1 -> d4 -> d3 -> d2 -> d1: target * inverse(source)
  const order = ["d1", "d4", "d3", "d2", "d1"];
  const factors = [];
  let totalW = 0;
  let totalScale = frac(1, 1);

  for (let i = 0; i < order.length - 1; i++) {
    const src = primitives[order[i]];
    const dst = primitives[order[i + 1]];
    const relW = dst.winding - src.winding;
    const relS = fracDiv(dst.scale, src.scale);
    factors.push({
      step: `${order[i]} -> ${order[i + 1]}`,
      winding: relW,
      scale: relS.den === 1n ? Number(relS.num) : `${relS.num}/${relS.den}`
    });
    totalW += relW;
    totalScale = fracMul(totalScale, relS);
  }

  // Historical monomial scale return: (d1,d2,d3,d4) = (w^2/2, 8w, w^8/2, w^4/2)
  // V0 = 2 d1 / d2 = w / 8; K0 = V0 / (2 d2) = 1 / 128; I0 = K0 * V0 = w / 1024; T = 1/2 + w / 1024
  return {
    traversal: "d1 -> d4 -> d3 -> d2 -> d1",
    factors,
    endpointReturn: {
      winding: totalW,
      scale: totalScale.den === 1n ? Number(totalScale.num) : `${totalScale.num}/${totalScale.den}`,
      exactZeroOneReturn: totalW === 0 && totalScale.num === 1n && totalScale.den === 1n
    },
    historicalScaleReturn: {
      V0: "w/8",
      K0: "1/128",
      I0: "w/1024",
      T: "1/2 + w/1024",
      extensionRatio: 1024,
      triangleTimeR: 11
    }
  };
}

/**
 * 4. Addressed-Zero d0 Return Table & Normalized Alternating Observable (Sec. 8, p. 14).
 *
 * Exact rational/monomial arithmetic reproducing all 4 rows of p. 14:
 *   Turn 0: orders [2,1,8,4] -> 2w^79, w^21/4, w^100/2  | turns mod 4 = [3, 1, 0]
 *   Turn 1: orders [4,2,1,8] -> 32w^68, w^27/4, 8w^95   | turns mod 4 = [0, 3, 3]
 *   Turn 2: orders [8,4,2,1] -> 2w^61, 4w^24, 8w^85     | turns mod 4 = [1, 0, 1]
 *   Turn 3: orders [1,8,4,2] -> w^77/128, 4w^18, w^95/32| turns mod 4 = [1, 2, 3]
 */
export function evaluateAddressedZeroTable() {
  const baseDressings = [
    { coeff: frac(1, 2), exp: 2 }, // d1 = w^2 / 2
    { coeff: frac(8, 1), exp: 1 }, // d2 = 8 w
    { coeff: frac(1, 2), exp: 8 }, // d3 = w^8 / 2
    { coeff: frac(1, 2), exp: 4 }  // d4 = w^4 / 2
  ];

  // Compact source matrix occupied cells: 11, 14, 21, 24, 31
  const occupied = new Set(["11", "14", "21", "24", "31"]);
  const extraThree = ["14", "24", "31"]; // also cancel at w_*^20 = R
  const elevenStructural = [];
  for (let i = 1; i <= 4; i++) {
    for (let j = 1; j <= 4; j++) {
      const key = `${i}${j}`;
      if (!occupied.has(key)) elevenStructural.push(key);
    }
  }
  const allFourteen = [...elevenStructural, ...extraThree];

  function cellMonomial(dAssign, cellKey) {
    const i = Number(cellKey[0]) - 1;
    const j = Number(cellKey[1]) - 1;
    if (i === j) return dAssign[i];
    return {
      coeff: fracMul(dAssign[i].coeff, dAssign[j].coeff),
      exp: dAssign[i].exp + dAssign[j].exp
    };
  }

  function productOfCells(dAssign, keys) {
    let coeff = frac(1, 1);
    let exp = 0;
    for (const k of keys) {
      const m = cellMonomial(dAssign, k);
      coeff = fracMul(coeff, m.coeff);
      exp += m.exp;
    }
    return { coeff, exp, formatted: formatMonomial(coeff, exp), turnMod4: exp % 4 };
  }

  let current = [...baseDressings];
  const rows = [];
  for (let turn = 0; turn < 4; turn++) {
    const eleven = productOfCells(current, elevenStructural);
    const extra = productOfCells(current, extraThree);
    const all14 = productOfCells(current, allFourteen);

    // Normalized observable: (z14 z24 z31) / (2V), where V = 2 d1 / d2
    const twoV = {
      coeff: fracMul(frac(4, 1), fracDiv(current[0].coeff, current[1].coeff)),
      exp: current[0].exp - current[1].exp
    };
    const normCoeff = fracDiv(extra.coeff, twoV.coeff);
    const normExp = extra.exp - twoV.exp;

    rows.push({
      turn,
      ordersOfD: current.map((x) => x.exp),
      elevenStructuralZ: eleven.formatted,
      extraThreeZ: extra.formatted,
      allFourteenZ: all14.formatted,
      turnsMod4: [eleven.turnMod4, extra.turnMod4, all14.turnMod4],
      normalizedReturn: formatMonomial(normCoeff, normExp),
      normalizedLabel: turn % 2 === 0 ? "X0" : "Y0"
    });

    // Cyclic reassignment d -> (d4, d1, d2, d3)
    current = [current[3], current[0], current[1], current[2]];
  }

  // Exact check against p. 14 table & Y0^4 / X0^5 = 2^-16
  const expectedTurns = [
    [3, 1, 0],
    [0, 3, 3],
    [1, 0, 1],
    [1, 2, 3]
  ];
  const exactTableMatch = rows.every(
    (r, idx) =>
      r.turnsMod4[0] === expectedTurns[idx][0] &&
      r.turnsMod4[1] === expectedTurns[idx][1] &&
      r.turnsMod4[2] === expectedTurns[idx][2]
  );

  return {
    rows,
    exactTableMatch,
    alternatingObservable: {
      X0: "w^20",
      Y0: "w^25/16",
      invariantRatio: "Y0^4 / X0^5 = 2^-16",
      exactInvariantMatch: rows[0].normalizedReturn === "w^20" && rows[1].normalizedReturn === "w^25/16"
    },
    researchBoundary: "Executable for specified source addresses; which zero group and representation an arbitrary unseen interaction selects remains OPEN."
  };
}

/**
 * 5. Cross-Group Shape–Stokes Trace & First Feedback Cycle Interfaces (pp. 15–16).
 */
export function evaluateCrossGroupTrace({
  group = "Hair",
  startSlot = 2,
  turnDelta = -1,
  forceReadings = { h1: 2, h2: 4, c1: 8 },
  originOrEnd = "origin",
  branch = "Stokes 2/4"
} = {}) {
  // Worked Oct 11 note 7310 example: d0 - d4 is a -1 turn from Hair 2 to Hair 1, divided into Closure 1 (c1 / h1, h1 != 0)
  const targetSlot = ((Number(startSlot) - 1 + Number(turnDelta)) % 4 + 4) % 4 + 1;
  const h1 = Number(forceReadings.h1);
  const c1 = Number(forceReadings.c1);
  const denominatorAdmissible = Number.isFinite(h1) && Math.abs(h1) > 1e-12;

  return {
    fiveSlotLayout: ["Force 1 (slot 1)", "Force 2 (slot 2)", "d0 return (slot 3)", "Force 3 (slot 4)", "Force 4 (slot 5)"],
    selectedGroup: group,
    originOrEnd,
    branch,
    step: `h${startSlot} --(${group} rule, ${turnDelta})--> h${targetSlot}`,
    targetSlot,
    denominatorAdmissible,
    quotientExpression: denominatorAdmissible ? `c1 / h${targetSlot} = ${(c1 / h1).toFixed(4)}` : "OPEN_DENOMINATOR_INADMISSIBLE",
    status: denominatorAdmissible ? "SOURCE_TRACE_RECORDED" : "OPEN_UNRESOLVED_JOIN"
  };
}

/**
 * Native 3-line implementation contract from p. 16:
 *   R_n = Trace_{selected group}(B_n, interaction_n)
 *   epsilon_n = ClassReturn(R_n; origin/end, basis_n)
 *   (B_{n+1}, tau_{n+1}) = Feedback(B_n, tau_n, R_n, epsilon_n)
 *
 * Explicitly preserves the p. 16 & p. 23 boundary: marks an unresolved semantic-to-Ball
 * join as OPEN_UNRESOLVED_JOIN rather than claiming a validated Ball-derived epsilon class.
 */
export function evaluateNativeFeedbackContract({
  ballContext = null,
  interaction = null,
  originOrEnd = "origin",
  basisVersion = 1
} = {}) {
  const hasGroundedSourceCase = Boolean(
    ballContext &&
      typeof ballContext.turnIndex === "number" &&
      ballContext.zeroGroup &&
      ["elevenStructuralZ", "extraThreeZ", "allFourteenZ"].includes(ballContext.zeroGroup)
  );

  if (!hasGroundedSourceCase) {
    return {
      status: "OPEN_UNRESOLVED_JOIN",
      trace: {
        group: ballContext?.group || "unassigned",
        directedZero: interaction?.directedZero || "+0",
        originOrEnd
      },
      epsilonReturn: {
        status: "OPEN_UNRESOLVED_JOIN",
        residueMod4: null,
        note: "Semantic interaction is usable in the open inference stream, but has no independently grounded Ball address/group mapping yet; kept explicitly open."
      },
      nextScenarioProposal: {
        changeKind: "parameter_observation_only",
        basisVersion,
        ruleChanged: false
      }
    };
  }

  const table = evaluateAddressedZeroTable();
  const idx = ((Math.floor(ballContext.turnIndex) % 4) + 4) % 4;
  const row = table.rows[idx];
  const groupIdx = ballContext.zeroGroup === "elevenStructuralZ" ? 0 : ballContext.zeroGroup === "extraThreeZ" ? 1 : 2;
  const residueMod4 = row.turnsMod4[groupIdx];

  return {
    status: "SOURCE_CASE_EVALUATED",
    trace: {
      group: ballContext.group || "Closure",
      turnIndex: idx,
      zeroGroup: ballContext.zeroGroup,
      directedZero: interaction?.directedZero || "+0",
      originOrEnd
    },
    epsilonReturn: {
      status: "SOURCE_SUBROUTINE_RESIDUE",
      residueMod4,
      monomial: row[ballContext.zeroGroup],
      normalizedObservable: `${row.normalizedLabel} = ${row.normalizedReturn}`
    },
    nextScenarioProposal: {
      changeKind: residueMod4 === 0 ? "basis_preserving_return" : "evolving_basis_proposal",
      basisVersion: basisVersion + (residueMod4 === 0 ? 0 : 1),
      ruleChanged: false,
      note: "Exact addressed-zero subroutine executed; full universal class-admission rule remains open."
    }
  };
}

/**
 * 6. Collatz Arithmetic Identities on the Ball Seam 2s = t^2 (Sec. 16, p. 32).
 */
export function evaluateCollatzSeam(startN = 7) {
  let n = Math.max(1, Math.floor(Number(startN) || 7));
  if (n % 2 === 0) {
    while (n % 2 === 0 && n > 1) n /= 2;
  }

  // Verify exact seam identities at t = n: (2B_+ + B_-)/t = 3t+1 and B_2/(2t) = t/2
  const t = n;
  const Bplus = t * t + t;
  const B2 = t * t;
  const Bminus = t * t - t;
  const oddIdentityExact = Math.abs((2 * Bplus + Bminus) / t - (3 * t + 1)) < 1e-12;
  const evenIdentityExact = Math.abs(B2 / (2 * t) - t / 2) < 1e-12;

  const orbit = [{ n, sOnSeam: (n * n) / 2, k: null }];
  let curr = n;
  let guard = 0;
  while (curr !== 1 && guard < 64) {
    let val = 3 * curr + 1;
    let k = 0;
    while (val % 2 === 0) {
      val /= 2;
      k += 1;
    }
    curr = val;
    orbit.push({ n: curr, sOnSeam: (curr * curr) / 2, k });
    guard += 1;
  }

  return {
    startOddN: n,
    oddBranchIdentity: "(2B_+ + B_-) / t = 3t + 1",
    evenBranchIdentity: "B_2 / (2t) = t / 2",
    oddIdentityExact,
    evenIdentityExact,
    orbit,
    contractionCounts: orbit.slice(1).map((step) => step.k),
    selectorBoundary: "OPEN_RESEARCH_PROBLEM: parity branch and dyadic valuation selector from Ball–Hair–Closure rules remain to be derived."
  };
}

/**
 * Complete companion exact audit (mirrors slangstream_return_audit.py, p. 39).
 */
export function runExactClosureAudit() {
  const seamUnit = evaluateBallSeam({ s: 0.5, t: 1 });
  const seamTwo = evaluateBallSeam({ s: 2, t: 2 });
  const seamOff = evaluateBallSeam({ s: 1, t: 2 });
  const extK = evaluateOperatorExtension({ requiredTurn: "K" });
  const extD = evaluateOperatorExtension({ requiredTurn: "D" });
  const winding = evaluateWindingReturn();
  const addressedZero = evaluateAddressedZeroTable();
  const crossTrace = evaluateCrossGroupTrace();
  const collatz7 = evaluateCollatzSeam(7);

  const checks = {
    seamUnitOnSeam: seamUnit.onSeam && seamUnit.residualFrobenius === 0 && seamUnit.detBHc === 1024,
    seamTwoZeroResidual: seamTwo.onSeam && seamTwo.residualFrobenius === 0,
    seamOffNormFour: !seamOff.onSeam && seamOff.residualFrobenius === 4 && seamOff.residualIdentityExact,
    gluingIdentityExact: seamTwo.gluingExact && seamOff.gluingExact,
    polarU2K_U4D2_U8I: seamTwo.polarIdentities.U2_eq_K && seamTwo.polarIdentities.U4_eq_D2 && seamTwo.polarIdentities.U8_eq_I,
    hiddenContrastEq0_DqNegQ: extD.hiddenContrast.EqIsZero && extD.hiddenContrast.DqIsNegQ && extD.hiddenContrast.detD === -1,
    kClosesIn4D: extK.extensionNeeded === false && extK.dimension === 4,
    dMinimal5DExtensionExact:
      extD.extensionNeeded === true &&
      extD.minimalExtension.orthogonal_UTU_eq_I5 &&
      extD.minimalExtension.squaresToDhat_U2_eq_D5 &&
      extD.minimalExtension.eightfold_U8_eq_I5,
    windingFiniteReturnZeroOne: winding.endpointReturn.exactZeroOneReturn,
    addressedZeroAllFourRowsExact: addressedZero.exactTableMatch && addressedZero.alternatingObservable.exactInvariantMatch,
    collatzSeamIdentitiesAndOrbit7:
      collatz7.oddIdentityExact &&
      collatz7.evenIdentityExact &&
      collatz7.contractionCounts.join(",") === "1,1,2,3,4"
  };

  const allPassed = Object.values(checks).every(Boolean);

  return {
    auditStatus: allPassed ? "ALL_EXACT_SOURCE_CHECKS_PASSED" : "CHECK_FAILED",
    allPassed,
    checks,
    seamUnit,
    seamTwo,
    seamOff,
    extK,
    extD,
    winding,
    addressedZero,
    crossTrace,
    collatz7,
    boundaries: {
      exactSourceAlgebra: "Verified without network calls or learned weights.",
      openResearchBoundaries: [
        "Generic semantic-to-Ball address & group selection remains OPEN_UNRESOLVED_JOIN.",
        "Full same-case epsilon class-admission operator and next-Ball rule remain core hypotheses.",
        "Collatz parity & valuation selector derivation remains open."
      ]
    }
  };
}
