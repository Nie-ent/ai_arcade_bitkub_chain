"use client";

import { useCallback } from "react";
import { useAccount, useChainId, usePublicClient, useSwitchChain, useWriteContract } from "wagmi";
import { parseEventLogs, type Abi } from "viem";
import { ARENA_ADDRESS, wordChainArenaAbi } from "@/config/contracts";
import { networks } from "@/config/wagmi";

const abi = wordChainArenaAbi as Abi;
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
    async (functionName: "startMatch" | "submitMatch", args: readonly unknown[]) => {
      if (!arena || !publicClient) throw new Error("Contract not deployed on this network");
      await ensureChain();
      const gasPrice = await publicClient.getGasPrice();
      const hash = await writeContractAsync({
        address: arena,
        abi,
        functionName,
        args,
        chainId: TARGET_CHAIN.id as number,
        type: "legacy",
        gasPrice,
      });
      const receipt = await publicClient.waitForTransactionReceipt({ hash });
      if (receipt.status !== "success") throw new Error(`Transaction reverted: ${hash}`);
      return { hash, receipt };
    },
    [arena, publicClient, ensureChain, writeContractAsync],
  );

  const startMatch = useCallback(async () => {
    const { hash, receipt } = await send("startMatch", []);
    const [ev] = parseEventLogs({ abi, logs: receipt.logs, eventName: "MatchStarted" }) as unknown as {
      args: { matchId: bigint; startLetter: `0x${string}` };
    }[];
    if (!ev) throw new Error("MatchStarted event not found");
    const letter = String.fromCharCode(parseInt(ev.args.startLetter.slice(2, 4), 16));
    return { hash, matchId: ev.args.matchId, letter };
  }, [send]);

  const submitMatch = useCallback(
    async (matchId: bigint, chain: string[]) => {
      const { hash, receipt } = await send("submitMatch", [matchId, chain]);
      const [ev] = parseEventLogs({ abi, logs: receipt.logs, eventName: "MatchSubmitted" }) as unknown as {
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
