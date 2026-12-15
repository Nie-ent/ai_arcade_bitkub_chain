// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

/// @title WordChainArena
/// @notice On-chain referee for a solo word-chain duel against an AI boss.
///         startMatch() commits a seeded start letter; submitMatch() replays the whole
///         chain (player and boss words alternating) and checks the rules on-chain:
///         last letter -> first letter, no repeats, length bounds, a-z only.
///         Player words that nobody has played before become owned by that player.
///         Score and a top-10 leaderboard are stored on-chain.
contract WordChainArena {
    // ---- rules ----
    uint256 public constant MIN_LEN = 2;
    uint256 public constant MAX_LEN = 20;
    uint256 public constant MAX_WORDS = 60; // full chain (player + boss)
    uint256 public constant BOSS_HP = 10; // player words needed to defeat the boss
    uint256 public constant LEADERBOARD_SIZE = 10;
    uint256 public constant MATCH_TTL = 1 days;

    struct Match {
        address player;
        uint64 startedAt;
        bool finished;
        bytes32 seed;
        bytes1 startLetter;
        uint32 score;
        uint16 playerWords;
        bool won;
    }

    struct Entry {
        address player;
        uint32 score;
    }

    uint256 public matchCount;
    mapping(uint256 => Match) public matches;
    mapping(bytes32 => address) public wordOwner; // keccak256(word) => first player
    mapping(address => uint256) public wordsOwned;
    mapping(address => uint32) public bestScore;
    mapping(address => uint256) public activeMatch; // 0 = none
    Entry[] private _board;

    event MatchStarted(uint256 indexed matchId, address indexed player, bytes32 seed, bytes1 startLetter);
    event WordClaimed(uint256 indexed matchId, address indexed player, string word);
    event MatchSubmitted(
        uint256 indexed matchId, address indexed player, uint32 score, uint16 playerWords, bool won, uint16 newWords
    );

    error NotYourMatch();
    error AlreadyFinished();
    error MatchExpired();
    error TooManyWords();
    error EmptyChain();
    error BadLength(uint256 index);
    error BadChar(uint256 index);
    error BadStart();
    error BrokenChain(uint256 index);
    error Repeated(uint256 index);

    /// @notice Start a match. Seed mixes previous blockhash, sender, timestamp and a nonce.
    ///         (KUB Chain is PoA/istanbul: no PREVRANDAO, so this is "fair enough" game randomness,
    ///         not suitable for money.)
    function startMatch() external returns (uint256 matchId, bytes1 startLetter) {
        matchId = ++matchCount;
        bytes32 seed = keccak256(
            abi.encodePacked(blockhash(block.number - 1), msg.sender, block.timestamp, matchId, block.coinbase)
        );
        startLetter = _letterFromSeed(seed);
        matches[matchId] = Match({
            player: msg.sender,
            startedAt: uint64(block.timestamp),
            finished: false,
            seed: seed,
            startLetter: startLetter,
            score: 0,
            playerWords: 0,
            won: false
        });
        activeMatch[msg.sender] = matchId;
        emit MatchStarted(matchId, msg.sender, seed, startLetter);
    }

    /// @notice Submit the full chain. Even indices are player words, odd indices boss words.
    function submitMatch(uint256 matchId, string[] calldata chain) external returns (uint32 score) {
        Match storage m = matches[matchId];
        if (m.player != msg.sender) revert NotYourMatch();
        if (m.finished) revert AlreadyFinished();
        if (block.timestamp > m.startedAt + MATCH_TTL) revert MatchExpired();
        uint256 n = chain.length;
        if (n == 0) revert EmptyChain();
        if (n > MAX_WORDS) revert TooManyWords();

        bytes32[] memory hashes = new bytes32[](n);
        bytes1 prevLast;
        for (uint256 i = 0; i < n; i++) {
            bytes memory w = bytes(chain[i]);
            uint256 len = w.length;
            if (len < MIN_LEN || len > MAX_LEN) revert BadLength(i);
            for (uint256 j = 0; j < len; j++) {
                if (w[j] < 0x61 || w[j] > 0x7a) revert BadChar(i); // a-z
            }
            if (i == 0) {
                if (w[0] != m.startLetter) revert BadStart();
            } else if (w[0] != prevLast) {
                revert BrokenChain(i);
            }
            bytes32 h = keccak256(w);
            for (uint256 k = 0; k < i; k++) {
                if (hashes[k] == h) revert Repeated(i);
            }
            hashes[i] = h;
            prevLast = w[len - 1];
        }

        uint16 playerWords = uint16((n + 1) / 2);
        bool won = playerWords >= BOSS_HP;
        uint16 newWords;
        for (uint256 i = 0; i < n; i += 2) {
            if (wordOwner[hashes[i]] == address(0)) {
                wordOwner[hashes[i]] = msg.sender;
                newWords++;
                emit WordClaimed(matchId, msg.sender, chain[i]);
            }
        }
        wordsOwned[msg.sender] += newWords;

        score = uint32(playerWords) * 10 + uint32(newWords) * 5 + (won ? 100 : 0);
        m.finished = true;
        m.score = score;
        m.playerWords = playerWords;
        m.won = won;
        if (activeMatch[msg.sender] == matchId) activeMatch[msg.sender] = 0;

        if (score > bestScore[msg.sender]) {
            bestScore[msg.sender] = score;
            _updateBoard(msg.sender, score);
        }
        emit MatchSubmitted(matchId, msg.sender, score, playerWords, won, newWords);
    }

    function ownerOf(string calldata word) external view returns (address) {
        return wordOwner[keccak256(bytes(word))];
    }

    function leaderboard() external view returns (Entry[] memory) {
        return _board;
    }

    function _letterFromSeed(bytes32 seed) internal pure returns (bytes1) {
        // common starting letters only (no q, x, z, j, k, v, y, u)
        bytes memory letters = "abcdefghilmnoprstw";
        return letters[uint256(seed) % letters.length];
    }

    function _updateBoard(address player, uint32 score) internal {
        uint256 len = _board.length;
        // remove existing entry for player
        for (uint256 i = 0; i < len; i++) {
            if (_board[i].player == player) {
                for (uint256 j = i; j + 1 < len; j++) {
                    _board[j] = _board[j + 1];
                }
                _board.pop();
                len--;
                break;
            }
        }
        if (len == LEADERBOARD_SIZE && score <= _board[len - 1].score) return;
        if (len < LEADERBOARD_SIZE) {
            _board.push(Entry(player, score));
            len++;
        } else {
            _board[len - 1] = Entry(player, score);
        }
        // bubble up (insertion)
        uint256 p = len - 1;
        while (p > 0 && _board[p - 1].score < _board[p].score) {
            Entry memory tmp = _board[p - 1];
            _board[p - 1] = _board[p];
            _board[p] = tmp;
            p--;
        }
    }
}
