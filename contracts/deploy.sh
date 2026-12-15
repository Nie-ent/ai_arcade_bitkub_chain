#!/usr/bin/env bash
# Usage: ./deploy.sh testnet|mainnet   (needs PRIVATE_KEY in contracts/.env)
set -euo pipefail
cd "$(dirname "$0")"
export PATH="$HOME/.foundry/bin:$PATH"
set -a; source .env; set +a
PRIVATE_KEY=$(printf %s "$PRIVATE_KEY" | tr -d '\r" ')
[[ "$PRIVATE_KEY" == 0x* ]] || PRIVATE_KEY="0x$PRIVATE_KEY"
case "${1:-}" in
  testnet) RPC=https://rpc-testnet.bitkubchain.io; CHAIN=25925 ;;
  mainnet) RPC=https://rpc.bitkubchain.io; CHAIN=96 ;;
  *) echo "usage: $0 testnet|mainnet"; exit 1 ;;
esac
GAS_PRICE=$(cast gas-price --rpc-url "$RPC")
echo "chain=$CHAIN gasPrice=$GAS_PRICE wei deployer=$(cast wallet address --private-key "$PRIVATE_KEY")"
echo "balance=$(cast balance "$(cast wallet address --private-key "$PRIVATE_KEY")" --rpc-url "$RPC" --ether) KUB"
forge create src/WordChainArena.sol:WordChainArena \
  --rpc-url "$RPC" --chain "$CHAIN" --private-key "$PRIVATE_KEY" \
  --legacy --gas-price "$GAS_PRICE" --broadcast
