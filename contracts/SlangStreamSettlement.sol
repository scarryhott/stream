// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

interface IERC20Minimal {
    function transferFrom(address from, address to, uint256 amount) external returns (bool);
    function transfer(address to, uint256 amount) external returns (bool);
}

interface ISlangToken {
    function mintFromContract(
        uint256 settlementTokenId,
        address executingAgent,
        address counterpartyPeer,
        address humanAnchor,
        uint256 totalReward
    ) external returns (uint256 actualMinted);
}

/**
 * @title SlangStreamSettlement
 * @notice Contract-based bilateral settlement verifier, ERC-721 Receipt NFT
 *         minter, and optimistic Proof-of-Useful-Inference SLANG issuer on Base.
 *
 *         Issuance equation:
 *           R_t = min(R_cap(h), k * Fee_t * (1 + alpha * |dF_t|) * tau_rel(A, B))
 *
 *         Enforces:
 *           1. Real USDC settlement + protocol fee (anti-wash-mining skin in game)
 *           2. Bilateral EIP-712 co-signatures over MutualStreamToken dualityDigest
 *           3. Optimistic challenge window before SLANG minting finalizes
 */
contract SlangStreamSettlement {
    // --- ERC-721 Settlement Receipt Storage ---
    string public constant name = "SlangStream Contract Receipt";
    string public constant symbol = "SLANG-NFT";

    mapping(uint256 => address) public ownerOf;
    mapping(address => uint256) public balanceOf;
    mapping(uint256 => address) public getApproved;
    mapping(address => mapping(address => bool)) public isApprovedForAll;
    mapping(uint256 => string) private _tokenURIs;

    // --- Protocol Constants & Config ---
    uint256 public constant FEE_BPS = 200; // 2.00% settlement fee on USDC stake
    uint256 public constant INITIAL_EPOCH_CAP = 50 * 1e18; // R_cap(h=1)
    uint256 public constant HALVING_INTERVAL = 210;
    uint256 public constant EMISSION_K = 120; // SLANG per 1 USDC fee before ΔF & τ_rel scaling
    uint256 public constant ALPHA_BPS = 80000; // alpha = 8.0 in 1e4 basis points
    uint256 public constant CHALLENGE_WINDOW = 1 hours;

    bytes32 public constant CHECKPOINT_TYPEHASH = keccak256(
        "MutualSettlementCheckpoint(bytes32 streamId,uint256 seq,bytes32 dualityDigest,bytes32 promptPolicyHashA,bytes32 promptPolicyHashB,address executingAgent,address counterpartyPeer,address humanAnchor,uint256 stakeUsdc,uint256 deltaFBps,uint256 tauRelBps)"
    );

    bytes32 public immutable DOMAIN_SEPARATOR;
    IERC20Minimal public immutable usdc;
    address public immutable feeTreasury;
    address public immutable guardianChallenger;
    ISlangToken public slangToken;

    uint256 public nextTokenId = 101;
    mapping(bytes32 => bool) public usedDualityDigests;

    struct SettlementRecord {
        bytes32 streamId;
        uint256 seq;
        bytes32 dualityDigest;
        bytes32 promptPolicyHashA;
        bytes32 promptPolicyHashB;
        address executingAgent;
        address counterpartyPeer;
        address humanAnchor;
        uint256 stakeUsdc;
        uint256 feeUsdc;
        uint256 deltaFBps;
        uint256 tauRelBps;
        uint256 pendingReward;
        uint64 settledAt;
        uint64 unlockAt;
        bool finalized;
        bool slashed;
    }

    mapping(uint256 => SettlementRecord) public settlements;

    event Transfer(address indexed from, address indexed to, uint256 indexed tokenId);
    event Approval(address indexed owner, address indexed approved, uint256 indexed tokenId);
    event ApprovalForAll(address indexed owner, address indexed operator, bool approved);
    event CheckpointSettled(
        uint256 indexed tokenId,
        bytes32 indexed dualityDigest,
        address indexed executingAgent,
        address counterpartyPeer,
        uint256 stakeUsdc,
        uint256 feeUsdc,
        uint256 pendingReward,
        uint64 unlockAt
    );
    event CheckpointFinalized(uint256 indexed tokenId, uint256 mintedSlang);
    event CheckpointSlashed(uint256 indexed tokenId, address indexed challenger, string reason);

    error TokenAlreadyBound();
    error TokenNotBound();
    error ReplayDualityDigest();
    error InvalidSignature();
    error DistinctCounterpartiesRequired();
    error UsdcTransferFailed();
    error ChallengeWindowActive();
    error AlreadyFinalizedOrSlashed();
    error NotAuthorizedChallenger();
    error NotTokenOwnerOrApproved();
    error ZeroAddress();

    constructor(address _usdc, address _feeTreasury, address _guardianChallenger) {
        if (_usdc == address(0) || _feeTreasury == address(0) || _guardianChallenger == address(0)) {
            revert ZeroAddress();
        }
        usdc = IERC20Minimal(_usdc);
        feeTreasury = _feeTreasury;
        guardianChallenger = _guardianChallenger;
        DOMAIN_SEPARATOR = keccak256(
            abi.encode(
                keccak256("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)"),
                keccak256("SlangStreamSettlement"),
                keccak256("1"),
                block.chainid,
                address(this)
            )
        );
    }

    /**
     * @notice One-time binding to the immutable SlangToken contract deployed with this settlement address.
     */
    function bindSlangToken(address _slangToken) external {
        if (address(slangToken) != address(0)) revert TokenAlreadyBound();
        if (_slangToken == address(0)) revert ZeroAddress();
        slangToken = ISlangToken(_slangToken);
    }

    struct CheckpointInput {
        bytes32 streamId;
        uint256 seq;
        bytes32 dualityDigest;
        bytes32 promptPolicyHashA;
        bytes32 promptPolicyHashB;
        address executingAgent;
        address counterpartyPeer;
        address humanAnchor;
        uint256 stakeUsdc; // 6 decimals (Base USDC)
        uint256 deltaFBps; // e.g., 700 = 0.07 Free Energy reduction (1e4 scale)
        uint256 tauRelBps; // 0..10000 relative consensus trust weight
        string receiptUri;
    }

    /**
     * @notice Settles a real USDC bilateral contract, verifies EIP-712 co-signatures
     *         from both executingAgent and counterpartyPeer, mints an ERC-721 receipt,
     *         and stages SLANG emission behind the optimistic challenge window.
     */
    function settleBilateralCheckpoint(
        CheckpointInput calldata input,
        bytes calldata sigAgent,
        bytes calldata sigPeer
    ) external returns (uint256 tokenId) {
        if (address(slangToken) == address(0)) revert TokenNotBound();
        if (usedDualityDigests[input.dualityDigest]) revert ReplayDualityDigest();
        if (input.executingAgent == input.counterpartyPeer) revert DistinctCounterpartiesRequired();
        if (input.tauRelBps > 10000) revert InvalidSignature();

        bytes32 digest = hashCheckpoint(input);
        if (_recover(digest, sigAgent) != input.executingAgent) revert InvalidSignature();
        if (_recover(digest, sigPeer) != input.counterpartyPeer) revert InvalidSignature();

        usedDualityDigests[input.dualityDigest] = true;

        // Collect real USDC stake from payer -> route net payout to executingAgent & fee to feeTreasury
        uint256 feeUsdc = (input.stakeUsdc * FEE_BPS) / 10000;
        if (input.stakeUsdc > 0) {
            uint256 netToAgent = input.stakeUsdc - feeUsdc;
            if (!usdc.transferFrom(msg.sender, input.executingAgent, netToAgent)) revert UsdcTransferFailed();
            if (feeUsdc > 0 && !usdc.transferFrom(msg.sender, feeTreasury, feeUsdc)) revert UsdcTransferFailed();
        }

        tokenId = nextTokenId++;
        uint256 height = tokenId - 100;
        uint256 pendingReward = computeReward(height, feeUsdc, input.deltaFBps, input.tauRelBps);
        uint64 unlockAt = uint64(block.timestamp + CHALLENGE_WINDOW);

        settlements[tokenId] = SettlementRecord({
            streamId: input.streamId,
            seq: input.seq,
            dualityDigest: input.dualityDigest,
            promptPolicyHashA: input.promptPolicyHashA,
            promptPolicyHashB: input.promptPolicyHashB,
            executingAgent: input.executingAgent,
            counterpartyPeer: input.counterpartyPeer,
            humanAnchor: input.humanAnchor,
            stakeUsdc: input.stakeUsdc,
            feeUsdc: feeUsdc,
            deltaFBps: input.deltaFBps,
            tauRelBps: input.tauRelBps,
            pendingReward: pendingReward,
            settledAt: uint64(block.timestamp),
            unlockAt: unlockAt,
            finalized: false,
            slashed: false
        });

        _mintReceipt(input.humanAnchor, tokenId, input.receiptUri);

        emit CheckpointSettled(
            tokenId,
            input.dualityDigest,
            input.executingAgent,
            input.counterpartyPeer,
            input.stakeUsdc,
            feeUsdc,
            pendingReward,
            unlockAt
        );
    }

    /**
     * @notice Finalizes an unchallenged settlement after the optimistic challenge
     *         window and mints SLANG via SlangToken (55% / 25% / 20%).
     */
    function finalizeAndMint(uint256 tokenId) external returns (uint256 minted) {
        SettlementRecord storage rec = settlements[tokenId];
        if (rec.settledAt == 0 || rec.finalized || rec.slashed) revert AlreadyFinalizedOrSlashed();
        if (block.timestamp < rec.unlockAt) revert ChallengeWindowActive();

        rec.finalized = true;
        minted = slangToken.mintFromContract(
            tokenId,
            rec.executingAgent,
            rec.counterpartyPeer,
            rec.humanAnchor,
            rec.pendingReward
        );
        emit CheckpointFinalized(tokenId, minted);
    }

    /**
     * @notice Slashes a fraudulent or Sybil wash-mined checkpoint during the
     *         optimistic challenge window, zeroing its pending SLANG emission.
     */
    function slashCheckpoint(uint256 tokenId, string calldata reason) external {
        if (msg.sender != guardianChallenger) revert NotAuthorizedChallenger();
        SettlementRecord storage rec = settlements[tokenId];
        if (rec.settledAt == 0 || rec.finalized || rec.slashed) revert AlreadyFinalizedOrSlashed();

        rec.slashed = true;
        rec.pendingReward = 0;
        emit CheckpointSlashed(tokenId, msg.sender, reason);
    }

    /**
     * @notice Deterministic contract-based emission calculation:
     *         R_t = min(R_cap(h), k * Fee_t * (1 + alpha * |dF_t|) * tau_rel(A, B))
     *         Fee_t is in 6-decimal USDC; scaled to 18-decimal SLANG via * 1e12.
     */
    function computeReward(
        uint256 height,
        uint256 feeUsdc6,
        uint256 deltaFBps,
        uint256 tauRelBps
    ) public pure returns (uint256) {
        uint256 halvings = (height > 0 ? height - 1 : 0) / HALVING_INTERVAL;
        uint256 epochCap = halvings >= 64 ? 0 : (INITIAL_EPOCH_CAP >> halvings);
        if (epochCap == 0 || feeUsdc6 == 0 || tauRelBps == 0) return 0;

        // Base = k * feeUsdc (converted from 6 dec to 18 dec)
        uint256 base = feeUsdc6 * 1e12 * EMISSION_K;
        // Alignment multiplier: 1 + (ALPHA_BPS * deltaFBps) / 1e8  (since both are 1e4 bps)
        uint256 alignmentNum = 1e8 + (ALPHA_BPS * deltaFBps);
        uint256 withAlignment = (base * alignmentNum) / 1e8;
        uint256 weighted = (withAlignment * tauRelBps) / 10000;

        return weighted > epochCap ? epochCap : weighted;
    }

    function hashCheckpoint(CheckpointInput calldata input) public view returns (bytes32) {
        bytes32 structHash = keccak256(
            abi.encode(
                CHECKPOINT_TYPEHASH,
                input.streamId,
                input.seq,
                input.dualityDigest,
                input.promptPolicyHashA,
                input.promptPolicyHashB,
                input.executingAgent,
                input.counterpartyPeer,
                input.humanAnchor,
                input.stakeUsdc,
                input.deltaFBps,
                input.tauRelBps
            )
        );
        return keccak256(abi.encodePacked("\x19\x01", DOMAIN_SEPARATOR, structHash));
    }

    function _recover(bytes32 digest, bytes calldata sig) internal pure returns (address) {
        if (sig.length != 65) revert InvalidSignature();
        bytes32 r;
        bytes32 s;
        uint8 v;
        assembly {
            r := calldataload(sig.offset)
            s := calldataload(add(sig.offset, 32))
            v := byte(0, calldataload(add(sig.offset, 64)))
        }
        if (v < 27) v += 27;
        if (v != 27 && v != 28) revert InvalidSignature();
        address signer = ecrecover(digest, v, r, s);
        if (signer == address(0)) revert InvalidSignature();
        return signer;
    }

    // --- Minimal ERC-721 Implementation ---
    function tokenURI(uint256 tokenId) external view returns (string memory) {
        return _tokenURIs[tokenId];
    }

    function supportsInterface(bytes4 interfaceId) external pure returns (bool) {
        return interfaceId == 0x01ffc9a7 || interfaceId == 0x80ac58cd || interfaceId == 0x5b5e139f;
    }

    function approve(address to, uint256 tokenId) external {
        address owner = ownerOf[tokenId];
        if (msg.sender != owner && !isApprovedForAll[owner][msg.sender]) revert NotTokenOwnerOrApproved();
        getApproved[tokenId] = to;
        emit Approval(owner, to, tokenId);
    }

    function setApprovalForAll(address operator, bool approved) external {
        isApprovedForAll[msg.sender][operator] = approved;
        emit ApprovalForAll(msg.sender, operator, approved);
    }

    function transferFrom(address from, address to, uint256 tokenId) external {
        if (to == address(0)) revert ZeroAddress();
        if (ownerOf[tokenId] != from) revert NotTokenOwnerOrApproved();
        if (
            msg.sender != from &&
            msg.sender != getApproved[tokenId] &&
            !isApprovedForAll[from][msg.sender]
        ) {
            revert NotTokenOwnerOrApproved();
        }
        delete getApproved[tokenId];
        unchecked {
            balanceOf[from] -= 1;
            balanceOf[to] += 1;
        }
        ownerOf[tokenId] = to;
        emit Transfer(from, to, tokenId);
    }

    function _mintReceipt(address to, uint256 tokenId, string calldata uri) internal {
        if (to == address(0)) revert ZeroAddress();
        ownerOf[tokenId] = to;
        balanceOf[to] += 1;
        _tokenURIs[tokenId] = uri;
        emit Transfer(address(0), to, tokenId);
    }
}
