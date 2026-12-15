// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

interface IERC20Meta {
    function decimals() external view returns (uint8);
}

/// @title ArenaShop - one USDT item for Word Chain Arena: the Golden Archmage pass (cosmetic only).
/// @notice Flow: check balance -> approve -> buyPass() -> wait for confirmation -> the game unlocks the outfit.
///         Works with old Tether-style tokens that return no bool (low-level call, checked like SafeERC20).
contract ArenaShop {
    address public immutable usdt;
    address public immutable treasury;
    uint256 public immutable price; // 0.01 USDT in token units, from decimals()
    mapping(address => bool) public hasPass;
    uint256 public sold;

    event PassBought(address indexed buyer, uint256 amount, uint256 indexed number);

    error AlreadyOwned();
    error TransferFailed();

    constructor(address usdt_, address treasury_) {
        usdt = usdt_;
        treasury = treasury_;
        price = 10 ** uint256(IERC20Meta(usdt_).decimals()) / 100;
    }

    function buyPass() external {
        if (hasPass[msg.sender]) revert AlreadyOwned();
        hasPass[msg.sender] = true;
        (bool ok, bytes memory ret) = usdt.call(abi.encodeWithSelector(0x23b872dd, msg.sender, treasury, price));
        if (!ok || (ret.length != 0 && !abi.decode(ret, (bool)))) revert TransferFailed();
        emit PassBought(msg.sender, price, ++sold);
    }
}
