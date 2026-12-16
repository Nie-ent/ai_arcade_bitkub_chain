// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Test} from "forge-std/Test.sol";
import {WordChainArena} from "../src/WordChainArena.sol";

contract WordChainArenaTest is Test {
    WordChainArena arena;
    address alice = address(0xA11CE);
    address bob = address(0xB0B);

    function setUp() public {
        arena = new WordChainArena();
        vm.roll(100);
        vm.warp(1_700_000_000);
    }

    // word i: <first> + 2-letter unique code (from salt) + "e"  -> next starts with 'e'
    function _word(bytes1 first, uint256 salt) internal pure returns (string memory) {
        bytes memory w = new bytes(4);
        w[0] = first;
        w[1] = bytes1(uint8(0x61 + (salt / 26) % 26));
        w[2] = bytes1(uint8(0x61 + salt % 26));
        w[3] = "e";
        return string(w);
    }

    function _chain(bytes1 start, uint256 n, uint256 saltBase) internal view returns (string[] memory c) {
        c = new string[](n);
        for (uint256 i = 0; i < n; i++) {
            c[i] = _word(i == 0 ? start : arena.nextLetterOf(c[i - 1]), saltBase + i);
        }
    }

    /// A word starting with `first` whose rolled next letter is `next`.
    function _wordTo(bytes1 first, bytes1 next, uint256 salt) internal view returns (string memory w) {
        for (uint256 s = salt; ; s++) {
            w = _word(first, s);
            if (arena.nextLetterOf(w) == next) return w;
        }
    }

    function _owner(string memory w) internal view returns (address o) {
        (o,) = arena.ownerOf(w);
    }

    function _start(address who) internal returns (uint256 id, bytes1 letter) {
        vm.prank(who);
        (id, letter) = arena.startMatch();
    }

    function test_StartMatchSeedsLetter() public {
        (uint256 id, bytes1 letter) = _start(alice);
        assertEq(id, 1);
        (bytes32 p,, bool fin, bytes32 seed, bytes1 stored,,,) = arena.matches(id);
        assertEq(p, arena.keyOf(alice));
        assertFalse(fin);
        assertTrue(seed != bytes32(0));
        assertEq(stored, letter);
        assertTrue(letter >= 0x61 && letter <= 0x7a);
    }

    function test_SubmitValidChainScoresAndClaims() public {
        (uint256 id, bytes1 letter) = _start(alice);
        string[] memory c = _chain(letter, 5, 0); // 3 player words, 2 boss
        vm.prank(alice);
        uint32 score = arena.submitMatch(id, c);
        assertEq(score, 3 * 10 + 3 * 5);
        assertEq(_owner(c[0]), alice);
        assertEq(_owner(c[1]), address(0)); // boss word not claimed
        assertEq(arena.wordsOwned(arena.keyOf(alice)), 3);
        assertEq(arena.bestScore(arena.keyOf(alice)), score);
    }

    function _damage(string[] memory c) internal view returns (uint256 d) {
        uint256 k;
        for (uint256 i = 0; i < c.length; i += 2) {
            if (k >= 4 && (k - 4 + 1) % 3 == 0) d += arena.damageOf(bytes(c[i]).length, keccak256(bytes(c[i])), k);
            k++;
        }
    }

    function test_WinAfterFourMobsAndMiniBoss() public {
        (uint256 id, bytes1 letter) = _start(alice);
        string[] memory c = _chain(letter, 25, 0); // 13 player words: 4 mobs + 3 armor-break hits (>= 4 dmg)
        assertGe(_damage(c), 4);
        vm.prank(alice);
        arena.submitMatch(id, c);
        (,,,,,, uint16 pw, bool won) = arena.matches(id);
        assertEq(pw, 13);
        assertTrue(won);
    }

    function test_NotWonBeforeMiniBossFalls() public {
        (uint256 id, bytes1 letter) = _start(alice);
        string[] memory c = _chain(letter, 11, 0); // 6 player words: 4 mobs + 2 charge, no hit yet
        assertEq(_damage(c), 0);
        vm.prank(alice);
        arena.submitMatch(id, c);
        (,,,,,,, bool won) = arena.matches(id);
        assertFalse(won);
    }

    event StageReached(uint256 indexed matchId, bytes32 indexed player, uint8 stage, uint8 miniBossDamage);

    function test_StageReachedEvent() public {
        (uint256 id, bytes1 letter) = _start(alice);
        string[] memory c = _chain(letter, 5, 0); // 3 player words -> stage 4
        vm.expectEmit(true, true, false, true);
        emit StageReached(id, arena.keyOf(alice), 4, 0);
        vm.prank(alice);
        arena.submitMatch(id, c);
    }

    function test_DamageRules() public view {
        assertEq(arena.damageOf(7, bytes32(uint256(1)), 0), 2); // long word crit
        assertEq(arena.damageOf(4, bytes32(uint256(1)), 0), 1); // normal
        assertEq(arena.damageOf(4, bytes32(uint256(5)), 0), 2); // lucky (last byte % 5 == 0)
        assertEq(arena.damageOf(4, bytes32(uint256(1)), 4), 2); // 5th word combo +1
        assertEq(arena.damageOf(8, bytes32(uint256(1)), 9), 3); // crit + combo
    }

    function test_NextLetterMatchesPool() public view {
        bytes1 l = arena.nextLetterOf("apple");
        bool inPool;
        bytes memory pool = arena.LETTER_POOL();
        for (uint256 i = 0; i < pool.length; i++) if (pool[i] == l) inPool = true;
        assertTrue(inPool);
    }

    function test_FewWordsCanWinWithCrits() public {
        (uint256 id, bytes1 letter) = _start(alice);
        // long words (>=7 letters) only: 4 mobs + 6 words -> hits on word 7 (crit 2) and word 10 (crit+combo 3)
        string[] memory c = new string[](19);
        for (uint256 i = 0; i < 19; i++) {
            bytes memory w = bytes(_word(i == 0 ? letter : arena.nextLetterOf(c[i - 1]), 300 + i));
            c[i] = string(abi.encodePacked(w[0], w[1], w[2], "xxxx", "e"));
        }
        assertGe(_damage(c), 4);
        vm.prank(alice);
        arena.submitMatch(id, c);
        (,,,,,,, bool won) = arena.matches(id);
        assertTrue(won);
    }

    function test_SetName() public {
        vm.prank(alice);
        arena.setName("Alice");
        assertEq(arena.nameOf(arena.keyOf(alice)), "Alice");
    }

    function test_FirstPlayerOwnsWord() public {
        (uint256 a, bytes1 la) = _start(alice);
        string[] memory ca = _chain(la, 3, 7); // ca[2] is an 'e...' player word owned by alice
        vm.prank(alice);
        arena.submitMatch(a, ca);
        assertEq(_owner(ca[2]), alice);

        vm.roll(200);
        (uint256 b, bytes1 lb) = _start(bob);
        string[] memory cb = new string[](3);
        cb[0] = _word(lb, 900);
        cb[1] = _wordTo(arena.nextLetterOf(cb[0]), bytes(ca[2])[0], 901);
        cb[2] = ca[2]; // already owned by alice
        vm.prank(bob);
        uint32 s = arena.submitMatch(b, cb);
        assertEq(s, 2 * 10 + 1 * 5); // only cb[0] is new
        assertEq(_owner(ca[2]), alice);
        assertEq(_owner(cb[0]), bob);
    }

    function test_RevertBrokenChain() public {
        (uint256 id, bytes1 letter) = _start(alice);
        string[] memory c = _chain(letter, 3, 0);
        c[2] = arena.nextLetterOf(c[1]) == "z" ? "aaa" : "zzz"; // z is never rolled
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(WordChainArena.BrokenChain.selector, 2));
        arena.submitMatch(id, c);
    }

    function test_RevertRepeat() public {
        (uint256 id, bytes1 letter) = _start(alice);
        string[] memory c = _chain(letter, 4, 0);
        c[2] = _wordTo(arena.nextLetterOf(c[1]), bytes(c[1])[0], 50);
        c[3] = c[1];
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(WordChainArena.Repeated.selector, 3));
        arena.submitMatch(id, c);
    }

    function test_RevertBadStart() public {
        (uint256 id, bytes1 letter) = _start(alice);
        bytes1 wrong = letter == "a" ? bytes1("b") : bytes1("a");
        string[] memory c = _chain(wrong, 1, 0);
        vm.prank(alice);
        vm.expectRevert(WordChainArena.BadStart.selector);
        arena.submitMatch(id, c);
    }

    function test_RevertBadLengthAndChar() public {
        (uint256 id, bytes1 letter) = _start(alice);
        string[] memory c = new string[](1);
        c[0] = string(abi.encodePacked(letter));
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(WordChainArena.BadLength.selector, 0));
        arena.submitMatch(id, c);

        c[0] = string(abi.encodePacked(letter, "A", "e"));
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(WordChainArena.BadChar.selector, 0));
        arena.submitMatch(id, c);
    }

    function test_RevertNotOwnerAndDouble() public {
        (uint256 id, bytes1 letter) = _start(alice);
        string[] memory c = _chain(letter, 1, 0);
        vm.prank(bob);
        vm.expectRevert(WordChainArena.NotYourMatch.selector);
        arena.submitMatch(id, c);
        vm.prank(alice);
        arena.submitMatch(id, c);
        vm.prank(alice);
        vm.expectRevert(WordChainArena.AlreadyFinished.selector);
        arena.submitMatch(id, c);
    }

    function test_RevertExpired() public {
        (uint256 id, bytes1 letter) = _start(alice);
        vm.warp(block.timestamp + 1 days + 1);
        vm.prank(alice);
        vm.expectRevert(WordChainArena.MatchExpired.selector);
        arena.submitMatch(id, _chain(letter, 1, 0));
    }

    function test_LeaderboardSortedAndCapped() public {
        for (uint256 p = 1; p <= 12; p++) {
            address who = address(uint160(0x1000 + p));
            vm.roll(1000 + p);
            (uint256 id, bytes1 letter) = _start(who);
            string[] memory c = _chain(letter, 2 * p - 1, p * 100); // p player words
            vm.prank(who);
            arena.submitMatch(id, c);
        }
        WordChainArena.Entry[] memory b = arena.leaderboard();
        assertEq(b.length, 10);
        for (uint256 i = 1; i < b.length; i++) {
            assertGe(b[i - 1].score, b[i].score);
        }
        assertEq(b[0].player, arena.keyOf(address(uint160(0x1000 + 12))));
    }

    function test_BestScoreUpdatesBoardEntry() public {
        (uint256 a, bytes1 l1) = _start(alice);
        string[] memory c1 = _chain(l1, 1, 0);
        vm.prank(alice);
        arena.submitMatch(a, c1);
        vm.roll(300);
        (uint256 b, bytes1 l2) = _start(alice);
        string[] memory c2 = _chain(l2, 5, 500);
        vm.prank(alice);
        arena.submitMatch(b, c2);
        WordChainArena.Entry[] memory board = arena.leaderboard();
        assertEq(board.length, 1);
        assertEq(board[0].score, arena.bestScore(arena.keyOf(alice)));
    }

    // ---- v2: relayed guests ----
    bytes32 constant GUEST = keccak256("guest:abc");

    function test_RelayerPlaysForGuestAndLinksWallet() public {
        string[] memory c = _chain("t", 5, 40);
        (, uint32 score) = arena.recordMatchFor(GUEST, "Guest-1234", "t", c); // test contract is relayer
        assertEq(score, 3 * 10 + 3 * 5);
        assertEq(arena.bestScore(GUEST), score);
        assertEq(arena.nameOf(GUEST), "Guest-1234");
        (address w, bytes32 k) = arena.ownerOf(c[0]);
        assertEq(k, GUEST);
        assertEq(w, address(0));
        arena.linkWallet(GUEST, bob);
        (w,) = arena.ownerOf(c[0]);
        assertEq(w, bob);
    }

    function test_OnlyRelayer() public {
        string[] memory c = _chain("t", 1, 0);
        vm.startPrank(alice);
        vm.expectRevert(WordChainArena.NotRelayer.selector);
        arena.recordMatchFor(GUEST, "x", "t", c);
        vm.expectRevert(WordChainArena.NotRelayer.selector);
        arena.linkWallet(GUEST, alice);
        vm.expectRevert(WordChainArena.NotOwner.selector);
        arena.setRelayer(alice);
        vm.stopPrank();
    }

    function test_RelayerCannotImpersonateWalletPlayers() public {
        bytes32 aliceKey = arena.keyOf(alice);
        string[] memory c = _chain("t", 1, 0);
        vm.expectRevert(WordChainArena.BadPlayer.selector);
        arena.recordMatchFor(aliceKey, "x", "t", c);
    }

    function test_RelayedChainStillChecked() public {
        string[] memory c = _chain("t", 3, 0);
        c[2] = "zzz";
        vm.expectRevert(abi.encodeWithSelector(WordChainArena.BrokenChain.selector, 2));
        arena.recordMatchFor(GUEST, "g", "t", c);
        string[] memory d = _chain("t", 1, 0);
        vm.expectRevert(WordChainArena.BadStart.selector);
        arena.recordMatchFor(GUEST, "g", "a", d);
    }

    function test_GuestMatchCannotUseWalletSubmit() public {
        string[] memory c = _chain("t", 1, 0);
        (uint256 id,) = arena.recordMatchFor(GUEST, "g", "t", c);
        vm.prank(alice);
        vm.expectRevert(WordChainArena.NotYourMatch.selector);
        arena.submitMatch(id, c);
    }
}
