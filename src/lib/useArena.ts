"use client";

import { useCallback } from "react";
import { useAccount, useChainId, usePublicClient, useSwitchChain, useWriteContract } from "wagmi";
import { parseAbi, parseEventLogs, type Abi } from "viem";
import { ARENA_ADDRESS, wordChainArenaAbi } from "@/config/contracts";
import { networks } from "@/config/wagmi";

const abi = wordChainArenaAbi as Abi;
// v1 (address-keyed) events, so the client also works against the first testnet deployment
const eventsAbi = [
  ...abi,
  ...parseAbi([
    "event MatchStarted(uint256 indexed matchId, address indexed player, bytes32 seed, bytes1 startLetter)",
    "event MatchSubmitted(uint256 indexed matchId, address indexed player, uint32 score, uint16 playerWords, bool won, uint16 newWords)",
  ]),
] as Abi;
export const TARGET_CHAIN = networks[0];

export function explorerTx(chainId: number, hash: string) {
  const n = networks.find((x) => x.id === chainId);
  const base = n?.blockExplorers?.default.url ?? "https://www.kubscan.com";
  return `${base.replace(/\/$/, "")}/tx/${hash}`;
}

export function useArena() {
  const { address, isConnected } = useAccount();
  const chainId = useChainId();
  const publicClient = usePublicClient({ chainId: TARGET_CHAIN.id as number });
  const { switchChainAsync } = useSwitchChain();
  const { writeContractAsync } = useWriteContract();
  const arena = ARENA_ADDRESS[TARGET_CHAIN.id as number];

  const ensureChain = useCallback(async () => {
    if (chainId !== TARGET_CHAIN.id) await switchChainAsync({ chainId: TARGET_CHAIN.id as number });
  }, [chainId, switchChainAsync]);

  // KUB Chain has no EIP-1559: always send legacy tx with an explicit gasPrice read from the chain.
  const send = useCallback(
    async (functionName: "startMatch" | "submitMatch", args: readonly unknown[], onStatus?: (s: string) => void) => {
      if (!arena || !publicClient) throw new Error("Contract not deployed on this network");
      onStatus?.("Switching to " + TARGET_CHAIN.name + "…");
      await ensureChain();
      onStatus?.("Reading gas price…");
      const gasPrice = await publicClient.getGasPrice();
      onStatus?.("Confirm the transaction in your wallet…");
      const hash = await writeContractAsync({
        address: arena,
        abi,
        functionName,
        args,
        chainId: TARGET_CHAIN.id as number,
        type: "legacy",
        gasPrice,
      });
      onStatus?.("Waiting for block confirmation…");
      const receipt = await publicClient.waitForTransactionReceipt({ hash, pollingInterval: 1500, timeout: 120_000 });
      if (receipt.status !== "success") throw new Error(`Transaction reverted: ${hash}`);
      return { hash, receipt };
    },
    [arena, publicClient, ensureChain, writeContractAsync],
  );

  const startMatch = useCallback(async (onStatus?: (s: string) => void) => {
    const { hash, receipt } = await send("startMatch", [], onStatus);
    const [ev] = parseEventLogs({ abi: eventsAbi, logs: receipt.logs, eventName: "MatchStarted" }) as unknown as {
      args: { matchId: bigint; startLetter: `0x${string}` };
    }[];
    if (!ev) throw new Error("MatchStarted event not found");
    const letter = String.fromCharCode(parseInt(ev.args.startLetter.slice(2, 4), 16));
    return { hash, matchId: ev.args.matchId, letter };
  }, [send]);

  const submitMatch = useCallback(
    async (matchId: bigint, chain: string[], onStatus?: (s: string) => void) => {
      const { hash, receipt } = await send("submitMatch", [matchId, chain], onStatus);
      const [ev] = parseEventLogs({ abi: eventsAbi, logs: receipt.logs, eventName: "MatchSubmitted" }) as unknown as {
        args: { score: number; playerWords: number; won: boolean; newWords: number };
      }[];
      return { hash, ...(ev?.args ?? {}) };
    },
    [send],
  );

  const leaderboard = useCallback(async () => {
    if (!arena || !publicClient) return [];
    return (await publicClient.readContract({ address: arena, abi, functionName: "leaderboard" })) as {
      player: `0x${string}`;
      score: number;
    }[];
  }, [arena, publicClient]);

  return { address, isConnected, chainId, arena, startMatch, submitMatch, leaderboard, targetChain: TARGET_CHAIN };
}
