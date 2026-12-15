// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;
import "forge-std/Test.sol";
import "../src/ArenaShop.sol";

/// Tether-style token: no bool returns, approve needs 0 first.
contract OldUSDT {
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;
    function decimals() external pure returns (uint8) { return 6; }
    function mint(address to, uint256 a) external { balanceOf[to] += a; }
    function approve(address s, uint256 a) external { require(a == 0 || allowance[msg.sender][s] == 0); allowance[msg.sender][s] = a; }
    function transferFrom(address f, address t, uint256 a) external {
        require(allowance[f][msg.sender] >= a && balanceOf[f] >= a);
        allowance[f][msg.sender] -= a; balanceOf[f] -= a; balanceOf[t] += a;
    }
}

contract ArenaShopTest is Test {
    OldUSDT t; ArenaShop shop; address p = address(0xBEEF); address tr = address(0xCAFE);
    function setUp() public { t = new OldUSDT(); shop = new ArenaShop(address(t), tr); t.mint(p, 1e6); }
    function testPriceFromDecimals() public view { assertEq(shop.price(), 100000); }
    function testBuy() public {
        vm.startPrank(p); t.approve(address(shop), 100000); shop.buyPass();
        assertTrue(shop.hasPass(p)); assertEq(t.balanceOf(tr), 100000); assertEq(shop.sold(), 1);
        vm.expectRevert(ArenaShop.AlreadyOwned.selector); shop.buyPass();
    }
    function testNoApproveFails() public { vm.prank(p); vm.expectRevert(ArenaShop.TransferFailed.selector); shop.buyPass(); assertFalse(shop.hasPass(p)); }
}
