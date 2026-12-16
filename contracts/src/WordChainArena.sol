// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

/// @title WordChainArena
/// @notice On-chain referee for a solo word-chain duel against an AI boss.
///         startMatch() commits a seeded start letter; submitMatch() replays the whole
///         chain (player and boss words alternating) and checks the rules on-chain:
///         each word must start with the letter rolled by the previous word (nextLetterOf),
///         no repeats, length bounds, a-z only.
///         v4: random-looking next letter from keccak256(previous word) instead of its last letter.
///         Player words that nobody has played before become owned by that player.
///         Score and a top-10 leaderboard are stored on-chain.
///         v2: players are identified by a bytes32 key. Wallet players use their address as key;
///         guests / Google sign-ins are recorded by the game's relayer (gas paid by the game) and
///         can later link a wallet, which then owns every word they claimed.
contract WordChainArena {
    // ---- rules ----
    uint256 public constant MIN_LEN = 2;
    uint256 public constant MAX_LEN = 20;
    uint256 public constant MAX_WORDS = 60; // full chain (player + boss)
    uint256 public constant MOBS = 4; // stages 1-4: one valid word defeats each monster
    uint256 public constant MINI_HP = 4; // stage 5 mini-boss HP
    uint256 public constant MINI_EVERY = 3; // the armored mini-boss only takes a hit on every 3rd word
    uint256 public constant CRIT_LEN = 7; // words this long hit x2
    uint256 public constant COMBO_EVERY = 5; // every 5th word in a row deals +1
    uint256 public constant LEADERBOARD_SIZE = 10;
    uint256 public constant MATCH_TTL = 1 days;
    bytes public constant LETTER_POOL = "abcdefghilmnoprstw"; // must match rules.ts

    struct Match {
        bytes32 player;
        uint64 startedAt;
        bool finished;
        bytes32 seed;
        bytes1 startLetter;
        uint32 score;
        uint16 playerWords;
        bool won;
    }

    struct Entry {
        bytes32 player;
        uint32 score;
    }

    address public owner;
    address public relayer;
    mapping(bytes32 => address) public walletOf; // linked wallet for relayed players
    mapping(bytes32 => string) public nameOf;

    uint256 public matchCount;
    mapping(uint256 => Match) public matches;
    mapping(bytes32 => bytes32) public wordOwner; // keccak256(word) => first player's key
    mapping(bytes32 => uint256) public wordsOwned;
    mapping(bytes32 => uint32) public bestScore;
    Entry[] private _board;

    event MatchStarted(uint256 indexed matchId, bytes32 indexed player, bytes32 seed, bytes1 startLetter);
    event WordClaimed(uint256 indexed matchId, bytes32 indexed player, string word);
    event StageReached(uint256 indexed matchId, bytes32 indexed player, uint8 stage, uint8 miniBossDamage);
    event MatchSubmitted(
        uint256 indexed matchId, bytes32 indexed player, uint32 score, uint16 playerWords, bool won, uint16 newWords
    );
    event WalletLinked(bytes32 indexed player, address indexed wallet);
    event RelayerChanged(address relayer);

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
    error NotRelayer();
    error NotOwner();
    error BadPlayer();

    constructor() {
        owner = msg.sender;
        relayer = msg.sender;
    }

    function setRelayer(address r) external {
        if (msg.sender != owner) revert NotOwner();
        relayer = r;
        emit RelayerChanged(r);
    }

    function keyOf(address a) public pure returns (bytes32) {
        return bytes32(uint256(uint160(a)));
    }

    /// @notice Start a match. Seed mixes previous blockhash, sender, timestamp and a nonce.
    ///         (KUB Chain is PoA/istanbul: no PREVRANDAO, so this is "fair enough" game randomness,
    ///         not suitable for money.)
    function startMatch() external returns (uint256 matchId, bytes1 startLetter) {
        return _start(keyOf(msg.sender));
    }

    function _start(bytes32 player) internal returns (uint256 matchId, bytes1 startLetter) {
        matchId = ++matchCount;
        bytes32 seed = keccak256(
            abi.encodePacked(blockhash(block.number - 1), player, block.timestamp, matchId, block.coinbase)
        );
        startLetter = _letterFromSeed(seed);
        matches[matchId] = Match({
            player: player,
            startedAt: uint64(block.timestamp),
            finished: false,
            seed: seed,
            startLetter: startLetter,
            score: 0,
            playerWords: 0,
            won: false
        });
        emit MatchStarted(matchId, player, seed, startLetter);
    }

    /// @notice Submit the full chain. Even indices are player words, odd indices boss words.
    function submitMatch(uint256 matchId, string[] calldata chain) external returns (uint32 score) {
        if (matches[matchId].player != keyOf(msg.sender)) revert NotYourMatch();
        return _submit(matchId, chain);
    }

    /// @notice Relayer records a whole guest / signed-in match in one tx (game pays gas, no wait for the player).
    ///         The start letter comes from the game server (signed ticket); every chain rule is still checked here.
    function recordMatchFor(bytes32 player, string calldata name, bytes1 startLetter, string[] calldata chain)
        external
        returns (uint256 matchId, uint32 score)
    {
        if (msg.sender != relayer) revert NotRelayer();
        if (uint256(player) <= type(uint160).max) revert BadPlayer(); // wallet keys can't be impersonated
        if (startLetter < 0x61 || startLetter > 0x7a) revert BadStart();
        if (bytes(name).length > 0 && bytes(name).length <= 24) nameOf[player] = name;
        matchId = ++matchCount;
        matches[matchId] = Match({
            player: player,
            startedAt: uint64(block.timestamp),
            finished: false,
            seed: bytes32(0),
            startLetter: startLetter,
            score: 0,
            playerWords: 0,
            won: false
        });
        emit MatchStarted(matchId, player, bytes32(0), startLetter);
        score = _submit(matchId, chain);
    }

    /// @notice Link a wallet to a relayed player (relayer checks the player's session + wallet signature off-chain).
    function linkWallet(bytes32 player, address wallet) external {
        if (msg.sender != relayer) revert NotRelayer();
        walletOf[player] = wallet;
        emit WalletLinked(player, wallet);
    }

    function _submit(uint256 matchId, string[] calldata chain) internal returns (uint32 score) {
        Match storage m = matches[matchId];
        bytes32 player = m.player;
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
            prevLast = _nextLetter(h);
        }

        uint16 playerWords = uint16((n + 1) / 2);
        uint256 dmg = miniDamage(chain, hashes);
        bool won = dmg >= MINI_HP;
        uint16 newWords;
        for (uint256 i = 0; i < n; i += 2) {
            if (wordOwner[hashes[i]] == bytes32(0)) {
                wordOwner[hashes[i]] = player;
                newWords++;
                emit WordClaimed(matchId, player, chain[i]);
            }
        }
        wordsOwned[player] += newWords;

        score = uint32(playerWords) * 10 + uint32(newWords) * 5 + (won ? 100 : 0);
        m.finished = true;
        m.score = score;
        m.playerWords = playerWords;
        m.won = won;
        if (score > bestScore[player]) {
            bestScore[player] = score;
            _updateBoard(player, score);
        }
        emit MatchSubmitted(matchId, player, score, playerWords, won, newWords);
        _emitStage(matchId, player, playerWords, dmg);
    }

    /// @notice Owner of a word: the wallet (direct player or linked wallet) and the player key.
    /// @notice Deterministic damage of the k-th player word (0-based): crit x2 for long or "lucky" words
    ///         (keccak256(word) last byte % 5 == 0, ~20%), +1 combo bonus on every 5th word.
    function damageOf(uint256 len, bytes32 h, uint256 k) public pure returns (uint256 d) {
        d = (len >= CRIT_LEN || uint8(h[31]) % 5 == 0) ? 2 : 1;
        if ((k + 1) % COMBO_EVERY == 0) d += 1;
    }

    /// @dev Stage reached: 1..5 (5 = mini-boss), 6 = all stages cleared.
    function _emitStage(uint256 matchId, bytes32 player, uint16 playerWords, uint256 dmg) private {
        uint8 stage = dmg >= MINI_HP ? uint8(MOBS + 2) : uint8((playerWords < MOBS ? playerWords : MOBS) + 1);
        emit StageReached(matchId, player, stage, uint8(dmg > MINI_HP ? MINI_HP : dmg));
    }

    /// @notice Damage dealt to the stage-5 mini-boss: player words after the first MOBS, every MINI_EVERY-th one hits.
    function miniDamage(string[] calldata chain, bytes32[] memory hashes) internal pure returns (uint256 d) {
        uint256 k;
        for (uint256 i = 0; i < chain.length; i += 2) {
            if (k >= MOBS && (k - MOBS + 1) % MINI_EVERY == 0) d += damageOf(bytes(chain[i]).length, hashes[i], k);
            k++;
        }
    }

    /// @notice Wallet players set their own display name (guests get theirs via the relayer).
    function setName(string calldata name) external {
        if (bytes(name).length == 0 || bytes(name).length > 24) revert BadLength(0);
        nameOf[keyOf(msg.sender)] = name;
    }

    /// @notice The letter the word after `word` must start with.
    function nextLetterOf(string calldata word) external pure returns (bytes1) {
        return _nextLetter(keccak256(bytes(word)));
    }

    function _nextLetter(bytes32 h) internal pure returns (bytes1) {
        return LETTER_POOL[uint8(h[0]) % LETTER_POOL.length];
    }

    function ownerOf(string calldata word) external view returns (address wallet, bytes32 player) {
        player = wordOwner[keccak256(bytes(word))];
        wallet = uint256(player) <= type(uint160).max ? address(uint160(uint256(player))) : walletOf[player];
    }

    function leaderboard() external view returns (Entry[] memory) {
        return _board;
    }

    function _letterFromSeed(bytes32 seed) internal pure returns (bytes1) {
        // common starting letters only (no q, x, z, j, k, v, y, u)
        bytes memory letters = "abcdefghilmnoprstw";
        return letters[uint256(seed) % letters.length];
    }

    function _updateBoard(bytes32 player, uint32 score) internal {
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
