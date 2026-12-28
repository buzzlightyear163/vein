#!/bin/sh
# Rebuilds public/vein.wasm from blood/miner.blood. Needs Blood 0.0.25+ and wasm-ld.
# Install Blood: curl -fsSL https://blood-lang.org/install.sh | sh
set -e
cd "$(dirname "$0")/../blood"
blood test
blood build vein_core.root -o ../public/vein.wasm --emit cdylib --target wasm32-unknown-unknown --release
ls -la ../public/vein.wasm
