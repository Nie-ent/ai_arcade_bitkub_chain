// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;
import "forge-std/Test.sol";
import "../src/WordChainArena.sol";
contract ParityTest is Test {
    function test_Parity() public {
        WordChainArena a = new WordChainArena();
        assertEq(a.nextLetterOf("apple"), bytes1("h"));
        assertEq(a.nextLetterOf("golem"), bytes1("r"));
        assertEq(a.nextLetterOf("zebra"), bytes1("e"));
    }
}
