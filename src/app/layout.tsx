import type { Metadata, Viewport } from "next";
import { Fredoka, Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import ContextProvider from "@/context";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });
// Display font for titles, HUD and words: rounded and very legible (replaces the old pixel font).
const display = Fredoka({ variable: "--font-pixel", subsets: ["latin"], weight: ["500", "600", "700"] });

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? "https://ai-arcade-bitkub-chain.vercel.app";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: "Word Chain Arena",
  description: "Word-chain duel vs an AI boss. Results recorded on KUB Chain.",
  applicationName: "Word Chain Arena",
  appleWebApp: { capable: true, title: "WordChain", statusBarStyle: "black-translucent" },
  icons: { icon: "/icon-192.png", apple: "/apple-touch-icon.png" },
  openGraph: { title: "Word Chain Arena", description: "Beat the Lexicon Golem. Own your words on KUB Chain.", images: ["/og.png"] },
  twitter: { card: "summary_large_image", images: ["/og.png"] },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#141433",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} ${display.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col">
        <ContextProvider>{children}</ContextProvider>
      </body>
    </html>
  );
}
