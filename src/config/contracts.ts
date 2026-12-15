import abi from "@/abi/WordChainArena.json";

export const wordChainArenaAbi = abi;

// Deployed WordChainArena addresses by chain id
// USDT shop (Golden Archmage pass). USDT on KUB mainnet: 0x21CdC3706B8C7B1836Df0E533Dd884069521350B (organizer kit, 6 decimals)
export const USDT_ADDRESS: Record<number, `0x${string}` | undefined> = { 96: "0x21CdC3706B8C7B1836Df0E533Dd884069521350B" };
export const SHOP_ADDRESS: Record<number, `0x${string}` | undefined> = { 96: "0x659007Afc1706Be7515b71AA86Ba88F3A51fE302" }; // tx 0xbb939c95...7bbfd09

export const ARENA_ADDRESS: Record<number, `0x${string}` | undefined> = {
  25925: "0x51cb701c961936Aff8363D79de8f7AD2Fa81c076", // KUB testnet v3 (stages), tx 0x18c535ce...b28a509 (v2: 0x83235d70...5304, v1: 0x87D17012...20Cc)
  96: "0x87D17012404E9D718caDAe35C1d9422A71eb20Cc", // KUB mainnet v3 (stages), tx 0xf76fc868...6d9025c1
};
