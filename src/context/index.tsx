"use client";

import { wagmiAdapter, projectId, networks } from "@/config/wagmi";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createAppKit } from "@reown/appkit/react";
import React, { type ReactNode } from "react";
import { WagmiProvider, type Config } from "wagmi";

const queryClient = new QueryClient();

const metadata = {
  name: "WordChain Arena",
  description: "Word-chain duel vs an AI boss on KUB Chain",
  url: typeof window !== "undefined" ? window.location.origin : "https://localhost:3000",
  icons: ["/icon-192.png"],
};

createAppKit({
  adapters: [wagmiAdapter],
  projectId,
  networks,
  defaultNetwork: networks[0],
  metadata,
  features: { analytics: false, email: false, socials: false },
  themeMode: "dark",
});

export default function ContextProvider({ children }: { children: ReactNode }) {
  return (
    <WagmiProvider config={wagmiAdapter.wagmiConfig as Config}>
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    </WagmiProvider>
  );
}
