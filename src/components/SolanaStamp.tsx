"use client";

import { useState } from "react";

type Phantom = {
  isPhantom?: boolean;
  publicKey?: { toString(): string; toBytes(): Uint8Array };
  connect(): Promise<{ publicKey: { toString(): string } }>;
  signAndSendTransaction(tx: unknown): Promise<{ signature: string }>;
};
const MEMO = "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr";
const CLUSTER = "devnet";

/** Cross-chain stamp: writes the KUB match tx hash into a Solana devnet Memo tx, signed by the player's Phantom wallet. */
export function SolanaStamp({ kubTx, score }: { kubTx: string; score: number }) {
  const [state, setState] = useState<{ s: "idle" | "busy" | "done" | "err"; msg?: string; sig?: string }>({ s: "idle" });
  const stamp = async () => {
    const provider = (window as unknown as { phantom?: { solana?: Phantom } }).phantom?.solana;
    if (!provider?.isPhantom) {
      setState({ s: "err", msg: "Open the game in Phantom (or a browser with the Phantom extension) to stamp on Solana." });
      return;
    }
    setState({ s: "busy", msg: "Connect Phantom…" });
    try {
      const { Connection, PublicKey, Transaction, TransactionInstruction, clusterApiUrl } = await import("@solana/web3.js");
      const res = await provider.connect();
      const me = new PublicKey(res.publicKey.toString());
      const conn = new Connection(clusterApiUrl(CLUSTER), "confirmed");
      if ((await conn.getBalance(me)) < 10_000)
        throw new Error("Your Phantom has no devnet SOL. In Phantom turn on Testnet mode (Devnet), get free SOL at faucet.solana.com, then retry.");
      const memo = `WordChainArena KUB:96 tx ${kubTx} score ${score}`;
      const ix = new TransactionInstruction({ programId: new PublicKey(MEMO), keys: [{ pubkey: me, isSigner: true, isWritable: false }], data: new TextEncoder().encode(memo) as unknown as Buffer });
      const { blockhash, lastValidBlockHeight } = await conn.getLatestBlockhash();
      const tx = new Transaction({ feePayer: me, blockhash, lastValidBlockHeight }).add(ix);
      setState({ s: "busy", msg: "Approve in Phantom (Devnet)…" });
      const { signature } = await provider.signAndSendTransaction(tx);
      setState({ s: "busy", msg: "Confirming on Solana…" });
      await conn.confirmTransaction({ signature, blockhash, lastValidBlockHeight }, "confirmed");
      setState({ s: "done", sig: signature });
    } catch (e) {
      setState({ s: "err", msg: (e as Error).message });
    }
  };
  return (
    <div className="mt-2 border-t border-white/10 pt-2">
      {state.s === "done" ? (
        <a href={`https://explorer.solana.com/tx/${state.sig}?cluster=${CLUSTER}`} target="_blank" rel="noreferrer" className="text-xs font-bold text-[#c89bff] underline">
          ◎ Stamped on Solana {CLUSTER}: view memo ↗
        </a>
      ) : (
        <button onClick={stamp} disabled={state.s === "busy"} className="pixel-btn w-full bg-[#9945FF] py-2 text-sm font-bold text-white disabled:opacity-60">
          ◎ Stamp this win on Solana ({CLUSTER})
        </button>
      )}
      {state.msg && state.s !== "done" && <p className={`mt-1 text-xs ${state.s === "err" ? "text-red-300" : "text-white/70"}`}>{state.msg}</p>}
    </div>
  );
}
