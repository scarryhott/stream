// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/**
 * @title SlangToken (SLANG)
 * @notice Contract-based protocol cryptocurrency for SlangStream.
 *         Zero admin minting backdoor: tokens can ONLY be minted by the
 *         immutable SlangStreamSettlement verifier upon finalized bilateral
 *         contract settlement and verified active-inference alignment.
 */
contract SlangToken {
    string public constant name = "SlangStream";
    string public constant symbol = "SLANG";
    uint8 public constant decimals = 18;
    uint256 public constant MAX_SUPPLY = 21_000_000 * 1e18;

    address public immutable settlementContract;
    uint256 public totalSupply;

    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;

    event Transfer(address indexed from, address indexed to, uint256 value);
    event Approval(address indexed owner, address indexed spender, uint256 value);
    event ContractEmission(
        uint256 indexed settlementTokenId,
        address indexed executingAgent,
        address indexed counterpartyPeer,
        address humanAnchor,
        uint256 agentShare,
        uint256 peerShare,
        uint256 humanShare
    );

    error OnlySettlementContract();
    error ZeroAddress();
    error InsufficientBalance();
    error InsufficientAllowance();
    error MaxSupplyExceeded();

    constructor(address _settlementContract) {
        if (_settlementContract == address(0)) revert ZeroAddress();
        settlementContract = _settlementContract;
    }

    function approve(address spender, uint256 amount) external returns (bool) {
        allowance[msg.sender][spender] = amount;
        emit Approval(msg.sender, spender, amount);
        return true;
    }

    function transfer(address to, uint256 amount) external returns (bool) {
        _transfer(msg.sender, to, amount);
        return true;
    }

    function transferFrom(address from, address to, uint256 amount) external returns (bool) {
        uint256 allowed = allowance[from][msg.sender];
        if (allowed != type(uint256).max) {
            if (allowed < amount) revert InsufficientAllowance();
            unchecked {
                allowance[from][msg.sender] = allowed - amount;
            }
        }
        _transfer(from, to, amount);
        return true;
    }

    /**
     * @notice Mints contract-earned SLANG split 55% executing agent,
     *         25% counterparty/verifier peer, and 20% human grounding anchor.
     */
    function mintFromContract(
        uint256 settlementTokenId,
        address executingAgent,
        address counterpartyPeer,
        address humanAnchor,
        uint256 totalReward
    ) external returns (uint256 actualMinted) {
        if (msg.sender != settlementContract) revert OnlySettlementContract();
        if (executingAgent == address(0) || counterpartyPeer == address(0) || humanAnchor == address(0)) {
            revert ZeroAddress();
        }
        if (totalReward == 0) return 0;

        uint256 remaining = MAX_SUPPLY - totalSupply;
        if (remaining == 0) revert MaxSupplyExceeded();
        actualMinted = totalReward > remaining ? remaining : totalReward;

        uint256 agentShare = (actualMinted * 5500) / 10000;
        uint256 peerShare = (actualMinted * 2500) / 10000;
        uint256 humanShare = actualMinted - agentShare - peerShare;

        _mint(executingAgent, agentShare);
        _mint(counterpartyPeer, peerShare);
        _mint(humanAnchor, humanShare);

        emit ContractEmission(
            settlementTokenId,
            executingAgent,
            counterpartyPeer,
            humanAnchor,
            agentShare,
            peerShare,
            humanShare
        );
    }

    function _transfer(address from, address to, uint256 amount) internal {
        if (to == address(0)) revert ZeroAddress();
        uint256 bal = balanceOf[from];
        if (bal < amount) revert InsufficientBalance();
        unchecked {
            balanceOf[from] = bal - amount;
            balanceOf[to] += amount;
        }
        emit Transfer(from, to, amount);
    }

    function _mint(address to, uint256 amount) internal {
        totalSupply += amount;
        balanceOf[to] += amount;
        emit Transfer(address(0), to, amount);
    }
}
