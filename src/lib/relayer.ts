import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { createWalletClient, http, keccak256, toHex, parseEventLogs } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { abi, arenaAddress, chain, publicClient } from "@/lib/server-chain";

const rawKey = (process.env.RELAYER_PRIVATE_KEY ?? "").trim();
const pk = rawKey ? ((rawKey.startsWith("0x") ? rawKey : `0x${rawKey}`) as `0x${string}`) : null;
export const relayerEnabled = !!(pk && arenaAddress);

const secret = process.env.TICKET_SECRET || rawKey || "dev-only-secret";
const b64 = (s: string) => Buffer.from(s).toString("base64url");
const sign = (s: string) => createHmac("sha256", secret).update(s).digest("base64url");

export type Ticket = { pid: string; letter: string; ts: number };

export function signPayload(obj: unknown): string {
  const body = b64(JSON.stringify(obj));
  return `${body}.${sign(body)}`;
}

export function readPayload<T>(token: string): T | null {
  const [body, mac] = token.split(".");
  if (!body || !mac) return null;
  const want = Buffer.from(sign(body));
  const got = Buffer.from(mac);
  if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
  try {
    return JSON.parse(Buffer.from(body, "base64url").toString()) as T;
  } catch {
    return null;
  }
}

export function issueTicket(t: Ticket): string {
  const body = b64(JSON.stringify(t));
  return `${body}.${sign(body)}`;
}

export function readTicket(ticket: string, maxAgeMs = 2 * 60 * 60 * 1000): Ticket | null {
  const [body, mac] = ticket.split(".");
  if (!body || !mac) return null;
  const want = Buffer.from(sign(body));
  const got = Buffer.from(mac);
  if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
  const t = JSON.parse(Buffer.from(body, "base64url").toString()) as Ticket;
  if (Date.now() - t.ts > maxAgeMs) return null;
  return t;
}

/** Player key for non-wallet players. Never collides with an address key (contract rejects <= uint160). */
export const playerKey = (pid: string) => keccak256(toHex(`wca:${pid}`));

export async function recordMatch(pid: string, name: string, letter: string, words: string[]) {
  if (!pk || !arenaAddress) throw new Error("Relayer not configured");
  const account = privateKeyToAccount(pk);
  const wallet = createWalletClient({ account, chain, transport: http(process.env.KUB_RPC_URL || undefined) });
  // KUB: no EIP-1559 -> legacy tx with explicit gasPrice from the chain
  const gasPrice = await publicClient.getGasPrice();
  const hash = await wallet.writeContract({
    address: arenaAddress,
    abi,
    functionName: "recordMatchFor",
    args: [playerKey(pid), name.slice(0, 24), toHex(letter, { size: 1 }), words],
    type: "legacy",
    gasPrice,
    chain,
  });
  const receipt = await publicClient.waitForTransactionReceipt({ hash, timeout: 60_000 });
  if (receipt.status !== "success") throw new Error(`reverted: ${hash}`);
  const [ev] = parseEventLogs({ abi, logs: receipt.logs, eventName: "MatchSubmitted" }) as unknown as {
    args: { matchId: bigint; score: number; playerWords: number; won: boolean; newWords: number };
  }[];
  return {
    hash,
    matchId: ev ? ev.args.matchId.toString() : null,
    score: ev ? Number(ev.args.score) : null,
    newWords: ev ? Number(ev.args.newWords) : null,
    won: ev?.args.won ?? null,
  };
}
