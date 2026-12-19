import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

/**
 * Real Ed25519 key management and SHA-256 hash-chaining for the local
 * Black Mirror cryptographic consent stream.
 */
export function sha256Hex(input) {
  const payload = typeof input === "string" ? input : JSON.stringify(input);
  return "0x" + crypto.createHash("sha256").update(payload).digest("hex");
}

export function shortHex(hex, len = 10) {
  if (!hex) return "0x00000000";
  return hex.slice(0, len);
}

function generateActorKeypair(actorId, role) {
  const { publicKey, privateKey } = crypto.generateKeyPairSync("ed25519");
  const pubPem = publicKey.export({ type: "spki", format: "pem" }).toString();
  const privPem = privateKey.export({ type: "pkcs8", format: "pem" }).toString();
  const fingerprint = sha256Hex(pubPem).slice(2, 18);
  return {
    actorId,
    role,
    did: `did:bm:${actorId}:${fingerprint}`,
    publicKeyPem: pubPem,
    privateKeyPem: privPem
  };
}

export function loadOrCreateKeyring(keysPath) {
  fs.mkdirSync(path.dirname(keysPath), { recursive: true });
  if (fs.existsSync(keysPath)) {
    return JSON.parse(fs.readFileSync(keysPath, "utf8"));
  }
  const keyring = {
    createdAt: new Date().toISOString(),
    actors: {
      "user-root": generateActorKeypair("user-root", "human-anchor"),
      "live-agent": generateActorKeypair("live-agent", "user-agent"),
      "openclaw-peer": generateActorKeypair("openclaw-peer", "latent-peer"),
      "virtuals-acp-peer": generateActorKeypair("virtuals-acp-peer", "latent-peer"),
      "base-oracle-peer": generateActorKeypair("base-oracle-peer", "latent-verifier")
    }
  };
  fs.writeFileSync(keysPath, JSON.stringify(keyring, null, 2), "utf8");
  return keyring;
}

export function signDigest(keyring, actorId, digestHex) {
  const actor = keyring.actors[actorId];
  if (!actor) {
    throw new Error(`Unknown actor in keyring: ${actorId}`);
  }
  const keyObj = crypto.createPrivateKey(actor.privateKeyPem);
  const sig = crypto.sign(null, Buffer.from(digestHex, "utf8"), keyObj);
  return {
    actorId,
    did: actor.did,
    sig: sig.toString("base64url")
  };
}

export function verifySignature(keyring, signatureRecord, digestHex) {
  const actor = keyring.actors[signatureRecord.actorId];
  if (!actor) return false;
  const keyObj = crypto.createPublicKey(actor.publicKeyPem);
  return crypto.verify(
    null,
    Buffer.from(digestHex, "utf8"),
    keyObj,
    Buffer.from(signatureRecord.sig, "base64url")
  );
}

export function createDelegationGrant(keyring, overrides = {}) {
  const grant = {
    grantId: overrides.grantId || `grant-${Date.now().toString(36)}`,
    userDid: keyring.actors["user-root"].did,
    agentDid: keyring.actors["live-agent"].did,
    scopes: ["DISCOVER", "NEGOTIATE", "INFER", "PROMPT_EVOLVE", "SETTLE"],
    maxValuePerEpochUsdc: overrides.maxValuePerEpochUsdc ?? 25,
    humanCosignAboveUsdc: overrides.humanCosignAboveUsdc ?? 10,
    allowedRails: ["x402", "base-nft", "virtuals-acp", "openclaw"],
    revocationNonce: overrides.revocationNonce ?? 1,
    active: overrides.active ?? true,
    updatedAt: new Date().toISOString()
  };
  const grantHash = sha256Hex(grant);
  const signature = signDigest(keyring, "user-root", grantHash);
  return { ...grant, grantHash, signature };
}

export function mintMutualStreamToken(
  keyring,
  grant,
  {
    streamId,
    seq,
    headHash,
    promptPolicyHashA,
    promptPolicyHashB,
    peerActorId = "openclaw-peer"
  }
) {
  const validPeer = keyring.actors[peerActorId] ? peerActorId : "openclaw-peer";
  const tokenBody = {
    tokenType: "MUTUAL_STREAM_TOKEN_V1",
    grantId: grant.grantId,
    grantHash: grant.grantHash,
    streamId,
    seqWindow: [seq, seq + 8],
    lastCheckpointHash: headHash,
    promptPolicyHashA,
    promptPolicyHashB,
    dualityDigest: sha256Hex(`${streamId}|${seq}|${headHash}|${promptPolicyHashA}|${promptPolicyHashB}`),
    participants: [keyring.actors["live-agent"].did, keyring.actors[validPeer].did],
    revocationNonce: grant.revocationNonce,
    issuedAt: new Date().toISOString()
  };
  const tokenHash = sha256Hex(tokenBody);
  const signatures = [
    signDigest(keyring, "live-agent", tokenHash),
    signDigest(keyring, validPeer, tokenHash)
  ];
  return { ...tokenBody, tokenHash, signatures, sig: signatures[0] };
}

export function verifyMutualStreamToken(keyring, token) {
  if (!token || !Array.isArray(token.signatures) || token.signatures.length < 2) {
    return { valid: false, verifiedSigners: [] };
  }
  const verifiedSigners = token.signatures
    .filter((s) => verifySignature(keyring, s, token.tokenHash))
    .map((s) => s.actorId);
  const hasLiveAgent = verifiedSigners.includes("live-agent");
  const hasPeer = verifiedSigners.some((id) => id !== "live-agent");
  return { valid: hasLiveAgent && hasPeer, verifiedSigners };
}

export function mintStreamToken(keyring, grant, streamId, seq, headHash, extras = {}) {
  return mintMutualStreamToken(keyring, grant, {
    streamId,
    seq,
    headHash,
    promptPolicyHashA: extras.promptPolicyHashA || sha256Hex("genesis-policy-a"),
    promptPolicyHashB: extras.promptPolicyHashB || sha256Hex("genesis-policy-b"),
    peerActorId: extras.peerActorId || "openclaw-peer"
  });
}
