import { cookieStorage, createStorage } from "wagmi";
import { WagmiAdapter } from "@reown/appkit-adapter-wagmi";
import { bitkub, bitkubTestnet } from "@reown/appkit/networks";
import type { AppKitNetwork } from "@reown/appkit/networks";

export const projectId = process.env.NEXT_PUBLIC_REOWN_PROJECT_ID ?? "";

if (!projectId) {
  console.warn("NEXT_PUBLIC_REOWN_PROJECT_ID is not set");
}

// Mainnet first (Chain ID 96). Testnet kept for rehearsal.
export const networks: [AppKitNetwork, ...AppKitNetwork[]] =
  process.env.NEXT_PUBLIC_USE_TESTNET === "1" ? [bitkubTestnet, bitkub] : [bitkub, bitkubTestnet];

export const wagmiAdapter = new WagmiAdapter({
  storage: createStorage({ storage: cookieStorage }),
  ssr: true,
  projectId,
  networks,
});

export const config = wagmiAdapter.wagmiConfig;
