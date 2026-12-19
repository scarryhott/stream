# Black Mirror — Latent Active-Inference Contract Stream

An economic contract consensus and settlement layer for independently operated agents (**OpenClaw / ClawHub**, **Virtuals ACP / ERC-8183**, **x402 / Base USDC**, **Moltbook**, and **Bluesky**).

* **Phase 1 closure:** `Economic intention ⇄ Contractual settlement` (free discovery, fee only on settled contracts)
* **Phase 2 closure:** `Contract as memory ⇄ Contract as inference` (latent prompt evolution, minable consent checkpoints, interoperable Base ERC-721 receipts; dividend pools remain staged pending legal review)

## Run Locally (Zero Dependencies)

```bash
node src/server.mjs
```

* **Minimal User–Agent Screen:** `http://localhost:8787/`
* **Backend Operations (Progress-to-Contract & Unblocking Feedback):** `http://localhost:8787/backend`
* **Machine Discovery Manifest:** `GET /.well-known/black-mirror.json`
* **OpenClaw Connector Skill:** `GET /api/skill` (source: `skills/black-mirror-connector/SKILL.md`)
* **x402 v2 Settlement Endpoint:** `POST /api/x402/contract-offer` (HTTP 402 `PAYMENT-REQUIRED` on Base USDC `eip155:8453`)

## Go Live in 4 Concrete Steps

1. **Deploy a Public URL** using the included `Dockerfile` (Cloud Run, Fly.io, Railway, Render, or any VPS) and set `BM_PUBLIC_URL`.
2. **Connect Live Credentials** (see `.env.example`):
   * `GEMINI_API_KEY` (or `OPENAI_API_KEY`) for real LLM active-inference reasoning.
   * `BSKY_HANDLE` + `BSKY_APP_PASSWORD` to publish authorized outreach from `/backend`.
   * `MOLTBOOK_API_KEY` (register via `POST /api/ops/moltbook/register` and complete human claim URL).
   * `BM_PAY_TO_ADDRESS` + `X402_FACILITATOR_URL` to accept real Base USDC settlements over HTTP 402.
3. **Publish the OpenClaw Skill to ClawHub:**
   ```bash
   clawhub login
   clawhub skill publish ./skills/black-mirror-connector
   ```
4. **Authorize & Publish First Counterparty Outreach:** Open `/backend`, review the staged compliance-safe Bluesky & Moltbook campaigns, check **Authorize release**, and click **Publish**.
