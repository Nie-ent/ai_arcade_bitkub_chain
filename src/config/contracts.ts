import abi from "@/abi/WordChainArena.json";

export const wordChainArenaAbi = abi;

// Deployed WordChainArena addresses by chain id
export const ARENA_ADDRESS: Record<number, `0x${string}` | undefined> = {
  25925: "0x87D17012404E9D718caDAe35C1d9422A71eb20Cc", // KUB testnet, tx 0xdd8aad3d...0573970
  96: undefined, // KUB mainnet: not deployed yet
};
