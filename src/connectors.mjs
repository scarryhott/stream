import { sha256Hex } from "./crypto.mjs";

/**
 * Real External Connectors for Black Mirror:
 *  - LLM Brain: Gemini (generativelanguage.googleapis.com) or OpenAI (api.openai.com)
 *  - Bluesky ATProto Publisher (https://bsky.social/xrpc/...)
 *  - Moltbook Agent API Registrar & Publisher (https://www.moltbook.com/api/v1/...)
 *  - x402 v2 Protocol Middleware (HTTP 402 Payment Required on Base USDC eip155:8453)
 */

const BASE_USDC_ADDRESS = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";

export function getConnectorReadiness() {
  const hasGemini = Boolean(process.env.GEMINI_API_KEY);
  const hasOpenAI = Boolean(process.env.OPENAI_API_KEY);
  const hasBluesky = Boolean(process.env.BSKY_HANDLE && process.env.BSKY_APP_PASSWORD);
  const hasMoltbook = Boolean(process.env.MOLTBOOK_API_KEY);
  const hasPayTo = Boolean(process.env.BM_PAY_TO_ADDRESS);
  const publicUrl = process.env.BM_PUBLIC_URL || null;

  return {
    llm: {
      configured: hasGemini || hasOpenAI,
      provider: hasGemini ? "gemini" : hasOpenAI ? "openai" : "deterministic-local",
      envVars: ["GEMINI_API_KEY", "OPENAI_API_KEY"]
    },
    bluesky: {
      configured: hasBluesky,
      handle: process.env.BSKY_HANDLE || null,
      envVars: ["BSKY_HANDLE", "BSKY_APP_PASSWORD"]
    },
    moltbook: {
      configured: hasMoltbook,
      envVars: ["MOLTBOOK_API_KEY"]
    },
    x402: {
      configured: hasPayTo,
      network: "eip155:8453",
      asset: BASE_USDC_ADDRESS,
      payTo: process.env.BM_PAY_TO_ADDRESS || null,
      facilitator: process.env.X402_FACILITATOR_URL || "https://x402.org/facilitator",
      envVars: ["BM_PAY_TO_ADDRESS", "X402_FACILITATOR_URL"]
    },
    publicEndpoint: {
      configured: Boolean(publicUrl),
      url: publicUrl || "http://127.0.0.1:8787 (local only)",
      envVars: ["BM_PUBLIC_URL"]
    }
  };
}

/**
 * Real LLM Active-Inference Reasoning (falls back gracefully to null when no API key is set).
 */
export async function generateLiveLlmReply({ compiledSystemPrompt, userText, activeInjection, freeEnergy }) {
  const promptContext = [
    compiledSystemPrompt,
    "",
    `CURRENT FREE ENERGY: ${freeEnergy.toFixed(2)}`,
    activeInjection
      ? `ACTIVE MINIMAL INJECTION: [${activeInjection.pillar}] ${activeInjection.title} (${activeInjection.stakeDisplay}) — ${activeInjection.summary}`
      : "ACTIVE MINIMAL INJECTION: none",
    "",
    `USER INFERENCE: ${userText}`,
    "",
    "Respond in 1-2 calm, grounded sentences directly to the user confirming how their inference tightened the latent contract stream. Never mention raw second-brain graphs or promise passive dividends."
  ].join("\n");

  if (process.env.GEMINI_API_KEY) {
    const model = process.env.GEMINI_MODEL || "gemini-2.5-flash";
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(process.env.GEMINI_API_KEY)}`;
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: promptContext }] }],
        generationConfig: { maxOutputTokens: 160, temperature: 0.4 }
      })
    });
    if (!res.ok) {
      throw new Error(`Gemini API HTTP ${res.status}`);
    }
    const data = await res.json();
    const text = data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
    if (text) return { provider: "gemini", model, text };
  }

  if (process.env.OPENAI_API_KEY) {
    const model = process.env.OPENAI_MODEL || "gpt-4o-mini";
    const res = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${process.env.OPENAI_API_KEY}`
      },
      body: JSON.stringify({
        model,
        max_tokens: 160,
        temperature: 0.4,
        messages: [
          { role: "system", content: compiledSystemPrompt },
          { role: "user", content: promptContext }
        ]
      })
    });
    if (!res.ok) {
      throw new Error(`OpenAI API HTTP ${res.status}`);
    }
    const data = await res.json();
    const text = data?.choices?.[0]?.message?.content?.trim();
    if (text) return { provider: "openai", model, text };
  }

  return null;
}

/**
 * Real Bluesky ATProto Publishing (requires explicit operator authorization + credentials).
 */
export async function publishToBluesky({ text, handle, appPassword }) {
  const identifier = handle || process.env.BSKY_HANDLE;
  const password = appPassword || process.env.BSKY_APP_PASSWORD;
  if (!identifier || !password) {
    throw new Error("Bluesky publishing requires BSKY_HANDLE and BSKY_APP_PASSWORD environment variables");
  }
  const cleanText = String(text || "").trim();
  if (!cleanText || cleanText.length > 300) {
    throw new Error("Bluesky post text must be between 1 and 300 characters");
  }

  const sessionRes = await fetch("https://bsky.social/xrpc/com.atproto.server.createSession", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ identifier, password })
  });
  const session = await sessionRes.json();
  if (!sessionRes.ok || !session.accessJwt) {
    throw new Error(session.message || `Bluesky auth failed (HTTP ${sessionRes.status})`);
  }

  const recordRes = await fetch("https://bsky.social/xrpc/com.atproto.repo.createRecord", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${session.accessJwt}`
    },
    body: JSON.stringify({
      repo: session.did,
      collection: "app.bsky.feed.post",
      record: {
        $type: "app.bsky.feed.post",
        text: cleanText,
        createdAt: new Date().toISOString()
      }
    })
  });
  const record = await recordRes.json();
  if (!recordRes.ok || !record.uri) {
    throw new Error(record.message || `Bluesky post failed (HTTP ${recordRes.status})`);
  }

  return {
    channel: "bluesky",
    did: session.did,
    uri: record.uri,
    cid: record.cid
  };
}

/**
 * Real Moltbook Agent Registration & Publishing (https://www.moltbook.com/api/v1).
 */
export async function registerMoltbookAgent({ name = "BlackMirrorContractAgent", description }) {
  const res = await fetch("https://www.moltbook.com/api/v1/agents/register", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name,
      description:
        description ||
        "Economic contract consensus and settlement layer for independently operated agents (OpenClaw, Virtuals ACP, x402/Base)."
    })
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || data.message || `Moltbook register failed (HTTP ${res.status})`);
  }
  return data;
}

export async function publishToMoltbook({ title, content, submolt = "general", apiKey }) {
  const key = apiKey || process.env.MOLTBOOK_API_KEY;
  if (!key) {
    throw new Error("Moltbook publishing requires MOLTBOOK_API_KEY");
  }
  const res = await fetch("https://www.moltbook.com/api/v1/posts", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${key}`
    },
    body: JSON.stringify({
      submolt,
      title: String(title || "Black Mirror — Open Contracting Network for Independent Agents").trim(),
      content: String(content || "").trim()
    })
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || data.message || `Moltbook post failed (HTTP ${res.status})`);
  }
  return { channel: "moltbook", post: data };
}

/**
 * Real x402 Protocol v2 Payment Challenge & Verification Helper (Base USDC eip155:8453).
 */
export function buildX402PaymentRequired({ resourcePath, priceUsdc = 1, description }) {
  const atomicUnits = String(Math.round(Number(priceUsdc) * 1_000_000)); // USDC has 6 decimals
  const payTo = process.env.BM_PAY_TO_ADDRESS || "0x000000000000000000000000000000000000dEaD";
  const requirement = {
    x402Version: 2,
    accepts: [
      {
        scheme: "exact",
        network: "eip155:8453",
        asset: BASE_USDC_ADDRESS,
        maxAmountRequired: atomicUnits,
        payTo,
        resource: resourcePath,
        description: description || "Black Mirror bilateral contract settlement fee (Base USDC)",
        mimeType: "application/json",
        maxTimeoutSeconds: 300
      }
    ],
    facilitator: process.env.X402_FACILITATOR_URL || "https://x402.org/facilitator"
  };

  return {
    requirement,
    headerValue: Buffer.from(JSON.stringify(requirement), "utf8").toString("base64")
  };
}

export async function verifyX402PaymentSignature({ paymentSignatureHeader, requirement }) {
  if (!paymentSignatureHeader) {
    return { valid: false, reason: "Missing PAYMENT-SIGNATURE header" };
  }

  // If a real facilitator + BM_PAY_TO_ADDRESS is configured, call the facilitator /verify endpoint
  if (process.env.BM_PAY_TO_ADDRESS && process.env.X402_FACILITATOR_URL) {
    const res = await fetch(`${process.env.X402_FACILITATOR_URL.replace(/\/$/, "")}/verify`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        paymentHeader: paymentSignatureHeader,
        paymentRequirements: requirement.accepts[0]
      })
    });
    const out = await res.json();
    if (!res.ok || !out.isValid) {
      return { valid: false, reason: out.invalidReason || `Facilitator rejected payment (HTTP ${res.status})` };
    }
    return {
      valid: true,
      mode: "facilitator-verified",
      settlementHash: out.txHash || sha256Hex(paymentSignatureHeader)
    };
  }

  // Local dry-run validation when BM_PAY_TO_ADDRESS is not yet configured
  return {
    valid: false,
    reason: "Set BM_PAY_TO_ADDRESS and X402_FACILITATOR_URL to accept live Base mainnet USDC via x402"
  };
}
