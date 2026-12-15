import abi from "@/abi/WordChainArena.json";

export const wordChainArenaAbi = abi;

// Deployed WordChainArena addresses by chain id
export const ARENA_ADDRESS: Record<number, `0x${string}` | undefined> = {
  25925: "0x51cb701c961936Aff8363D79de8f7AD2Fa81c076", // KUB testnet v3 (stages), tx 0x18c535ce...b28a509 (v2: 0x83235d70...5304, v1: 0x87D17012...20Cc)
  96: undefined, // KUB mainnet: not deployed yet
};
