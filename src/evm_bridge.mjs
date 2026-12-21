import { sha256Hex } from "./crypto.mjs";

/**
 * Base L2 EVM Checkpoint & EIP-712 Bridge for SlangStream.
 *
 * Bridges the live off-chain duality stream directly to SlangStreamSettlement.sol
 * and SlangToken.sol on Base Sepolia (eip155:84532) or Base Mainnet (eip155:8453).
 */

const DEFAULT_BASE_SEPOLIA_CHAIN_ID = 84532;
const BASE_MAINNET_USDC = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
const BASE_SEPOLIA_USDC = "0x036CbD53842c5426634e7929541eC2318f3dCF7e";

function didToDeterministicEvmAddress(did) {
  const hash = sha256Hex(String(did || "slangstream"));
  return "0x" + hash.slice(26, 66);
}

export function getEvmDeploymentConfig() {
  const chainId = Number(process.env.BASE_CHAIN_ID || DEFAULT_BASE_SEPOLIA_CHAIN_ID);
  const isMainnet = chainId === 8453;
  return {
    network: isMainnet ? "base-mainnet" : "base-sepolia",
    caip2: `eip155:${chainId}`,
    chainId,
    usdcAddress: isMainnet ? BASE_MAINNET_USDC : BASE_SEPOLIA_USDC,
    settlementContract: process.env.BASE_SETTLEMENT_CONTRACT || null,
    slangTokenContract: process.env.BASE_SLANG_TOKEN_CONTRACT || null,
    deployedOnChain: Boolean(process.env.BASE_SETTLEMENT_CONTRACT && process.env.BASE_SLANG_TOKEN_CONTRACT),
    soliditySources: [
      "contracts/SlangToken.sol",
      "contracts/SlangStreamSettlement.sol"
    ],
    keyMethods: [
      "settleBilateralCheckpoint(CheckpointInput, bytes sigAgent, bytes sigPeer) -> uint256 tokenId",
      "finalizeAndMint(uint256 tokenId) -> uint256 mintedSlang",
      "slashCheckpoint(uint256 tokenId, string reason)",
      "computeReward(uint256 height, uint256 feeUsdc6, uint256 deltaFBps, uint256 tauRelBps) -> uint256"
    ]
  };
}

/**
 * Constructs a ready-to-sign EIP-712 MutualSettlementCheckpoint typed payload
 * matching SlangStreamSettlement.sol's CHECKPOINT_TYPEHASH exactly.
 */
export function buildEip712CheckpointPayload({
  streamId,
  settlement,
  promptBlock,
  keyring,
  relativeConsensus
}) {
  const cfg = getEvmDeploymentConfig();
  const peerId = settlement?.counterparty || "openclaw-peer";
  const executingAgent = didToDeterministicEvmAddress(keyring?.actors?.["live-agent"]?.did);
  const counterpartyPeer = didToDeterministicEvmAddress(keyring?.actors?.[peerId]?.did || peerId);
  const humanAnchor = didToDeterministicEvmAddress(keyring?.actors?.["user-root"]?.did);

  const stakeUsdc = settlement?.stakeUsdc ?? 0;
  const stakeUsdc6 = String(Math.round(Number(stakeUsdc) * 1_000_000));
  const deltaF = promptBlock?.surpriseReduction ?? settlement?.surpriseReduction ?? 0.04;
  const deltaFBps = Math.round(Math.max(0, Number(deltaF)) * 10000);
  const tauRelBps = relativeConsensus?.tauRelBps ?? promptBlock?.relativeConsensus?.tauRelBps ?? 7200;

  const message = {
    streamId: sha256Hex(streamId),
    seq: String(settlement?.frameSeq ?? promptBlock?.streamSeq ?? 1),
    dualityDigest: promptBlock?.dualityDigest || settlement?.frameHash || sha256Hex("genesis"),
    promptPolicyHashA: promptBlock?.promptPolicyHashA || sha256Hex("policy-a"),
    promptPolicyHashB: promptBlock?.promptPolicyHashB || sha256Hex("policy-b"),
    executingAgent,
    counterpartyPeer,
    humanAnchor,
    stakeUsdc: stakeUsdc6,
    deltaFBps: String(deltaFBps),
    tauRelBps: String(tauRelBps)
  };

  return {
    domain: {
      name: "SlangStreamSettlement",
      version: "1",
      chainId: cfg.chainId,
      verifyingContract: cfg.settlementContract || "0x0000000000000000000000000000000000008453"
    },
    primaryType: "MutualSettlementCheckpoint",
    types: {
      MutualSettlementCheckpoint: [
        { name: "streamId", type: "bytes32" },
        { name: "seq", type: "uint256" },
        { name: "dualityDigest", type: "bytes32" },
        { name: "promptPolicyHashA", type: "bytes32" },
        { name: "promptPolicyHashB", type: "bytes32" },
        { name: "executingAgent", type: "address" },
        { name: "counterpartyPeer", type: "address" },
        { name: "humanAnchor", type: "address" },
        { name: "stakeUsdc", type: "uint256" },
        { name: "deltaFBps", type: "uint256" },
        { name: "tauRelBps", type: "uint256" }
      ]
    },
    message
  };
}
