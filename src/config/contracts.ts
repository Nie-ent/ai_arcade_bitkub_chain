import abi from "@/abi/WordChainArena.json";

export const wordChainArenaAbi = abi;

// Deployed WordChainArena addresses by chain id
export const ARENA_ADDRESS: Record<number, `0x${string}` | undefined> = {
  25925: "0x83235d70C8106c3db87bbd101C0C7a41b9e15304", // KUB testnet v2, tx 0xe03ac7c4...bc26f6d (v1: 0x87D17012...20Cc)
  96: undefined, // KUB mainnet: not deployed yet
};
