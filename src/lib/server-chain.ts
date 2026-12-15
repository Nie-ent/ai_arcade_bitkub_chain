import "server-only";
import { createPublicClient, http, type Abi } from "viem";
import { bitkub, bitkubTestnet } from "viem/chains";
import { ARENA_ADDRESS, wordChainArenaAbi } from "@/config/contracts";

export const chain = process.env.NEXT_PUBLIC_USE_TESTNET === "1" ? bitkubTestnet : bitkub;
export const arenaAddress = (process.env.ARENA_ADDRESS_OVERRIDE as `0x${string}` | undefined) || ARENA_ADDRESS[chain.id];
export const abi = wordChainArenaAbi as Abi;
export const publicClient = createPublicClient({ chain, transport: http(process.env.KUB_RPC_URL || undefined, { retryCount: 3, timeout: 10_000 }) });
