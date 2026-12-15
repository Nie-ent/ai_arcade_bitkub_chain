"use client";

import { useEffect, useRef, useState } from "react";
import { useAccount, usePublicClient, useSwitchChain, useChainId, useWriteContract } from "wagmi";
import { formatUnits, parseAbi } from "viem";
import { SHOP_ADDRESS, USDT_ADDRESS } from "@/config/contracts";
import { TARGET_CHAIN, explorerTx } from "@/lib/useArena";

const erc20 = parseAbi([
  "function balanceOf(address) view returns (uint256)",
  "function allowance(address,address) view returns (uint256)",
  "function decimals() view returns (uint8)",
  "function approve(address,uint256)", // USDT on KUB returns no bool
]);
const shopAbi = parseAbi(["function price() view returns (uint256)", "function hasPass(address) view returns (bool)", "function buyPass()"]);

/** Buy the Golden Archmage pass with 0.01 USDT on KUB: check balance → approve → pay → wait → unlock. */
export function UsdtPass({ owned, onUnlock }: { owned: boolean; onUnlock: () => void }) {
  const cid = TARGET_CHAIN.id as number;
  const shop = SHOP_ADDRESS[cid];
  const usdt = USDT_ADDRESS[cid];
  const { address } = useAccount();
  const chainId = useChainId();
  const pc = usePublicClient({ chainId: cid });
  const { switchChainAsync } = useSwitchChain();
  const { writeContractAsync } = useWriteContract();
  const [info, setInfo] = useState<{ price: bigint; dec: number; bal: bigint; has: boolean } | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [tx, setTx] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const unlockRef = useRef(onUnlock);
  useEffect(() => {
    unlockRef.current = onUnlock;
  });

  useEffect(() => {
    if (!shop || !usdt || !pc || !address) return;
    let live = true;
    (async () => {
      const [price, dec, bal, has] = await Promise.all([
        pc.readContract({ address: shop, abi: shopAbi, functionName: "price" }),
        pc.readContract({ address: usdt, abi: erc20, functionName: "decimals" }),
        pc.readContract({ address: usdt, abi: erc20, functionName: "balanceOf", args: [address] }),
        pc.readContract({ address: shop, abi: shopAbi, functionName: "hasPass", args: [address] }),
      ]);
      if (!live) return;
      setInfo({ price, dec, bal, has });
      if (has) unlockRef.current(); // owned on-chain: restore on this device (no-op if already owned)
    })().catch(() => {});
    return () => {
      live = false;
    };
  }, [shop, usdt, pc, address]);

  if (!shop || !usdt) return null;
  const fmt = (v: bigint) => (info ? formatUnits(v, info.dec) : "…");

  const buy = async () => {
    if (!pc || !address || !info) return;
    setTx(null);
    setBusy(true);
    try {
      if (chainId !== cid) {
        setStatus("Switching to KUB Chain…");
        await switchChainAsync({ chainId: cid });
      }
      setStatus("Checking your USDT balance…");
      const bal = await pc.readContract({ address: usdt, abi: erc20, functionName: "balanceOf", args: [address] });
      if (bal < info.price) throw new Error(`You need ${fmt(info.price)} USDT on KUB (you have ${fmt(bal)})`);
      const gas = { type: "legacy" as const, gasPrice: await pc.getGasPrice(), chainId: cid };
      const allowance = await pc.readContract({ address: usdt, abi: erc20, functionName: "allowance", args: [address, shop] });
      if (allowance < info.price) {
        if (allowance > BigInt(0)) {
          setStatus("Resetting old approval (1/3)…");
          const h0 = await writeContractAsync({ address: usdt, abi: erc20, functionName: "approve", args: [shop, BigInt(0)], ...gas });
          await pc.waitForTransactionReceipt({ hash: h0 });
        }
        setStatus(`Approve ${fmt(info.price)} USDT in your wallet…`);
        const h1 = await writeContractAsync({ address: usdt, abi: erc20, functionName: "approve", args: [shop, info.price], ...gas });
        setStatus("Waiting for approval to confirm…");
        await pc.waitForTransactionReceipt({ hash: h1 });
      }
      setStatus("Confirm the payment in your wallet…");
      const h2 = await writeContractAsync({ address: shop, abi: shopAbi, functionName: "buyPass", ...gas });
      setStatus("Waiting for payment to confirm…");
      const r = await pc.waitForTransactionReceipt({ hash: h2 });
      if (r.status !== "success") throw new Error("Payment reverted");
      setTx(h2);
      setStatus(null);
      setInfo({ ...info, has: true, bal: bal - info.price });
      onUnlock();
    } catch (e) {
      setStatus((e as { shortMessage?: string }).shortMessage ?? (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="pixel-panel border-yellow-300/60 p-4">
      <div className="flex items-center gap-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/assets/mage-golden.png" alt="" className="pixel h-14 w-14" />
        <div className="flex-1">
          <div className="font-pixel text-lg text-yellow-300">GOLDEN ARCHMAGE PASS</div>
          <div className="text-xs text-white/70">Cosmetic outfit, paid once with USDT on KUB Chain. Stays tied to your wallet.</div>
        </div>
      </div>
      {owned || info?.has ? (
        <p className="mt-3 text-center font-bold text-yellow-300">✓ Owned. Equip it in the wardrobe.</p>
      ) : !address ? (
        <div className="mt-3 flex flex-col items-center gap-1 text-sm text-white/70">
          Connect a wallet to buy with USDT
          <appkit-button size="sm" balance="hide" />
        </div>
      ) : (
        <>
          <button onClick={buy} disabled={busy || !info} className="pixel-btn mt-3 w-full bg-yellow-300 py-3 font-pixel text-lg text-black disabled:opacity-50">
            BUY · {info ? fmt(info.price) : "0.01"} USDT
          </button>
          <p className="mt-1 text-center text-[11px] text-white/50">Your USDT: {info ? fmt(info.bal) : "…"} · steps: approve → pay → unlock</p>
        </>
      )}
      {status && <p className="mt-2 text-center text-sm text-cyan-200">{status}</p>}
      {tx && (
        <a href={explorerTx(cid, tx)} target="_blank" rel="noreferrer" className="mt-2 block text-center text-sm text-cyan-300 underline">
          View payment on KubScan ↗
        </a>
      )}
    </div>
  );
}
