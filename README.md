# ai_arcade_bitkub_chain

**WordChain Arena**: a solo word-chain duel against an AI boss, built on KUB Chain (Chain ID 96) for the AI ARCADE hackathon.

- Next.js + TypeScript (Vercel), Reown AppKit + wagmi
- Contracts: Foundry (`contracts/`), solc 0.8.24, `evm_version = istanbul`, legacy tx with explicit gasPrice

## Dev
```bash
cp .env.example .env.local   # set NEXT_PUBLIC_REOWN_PROJECT_ID
npm run dev
```
