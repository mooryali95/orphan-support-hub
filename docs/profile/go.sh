#!/usr/bin/env bash
# Rebuild public/brand/kahatayn-profile.pdf from this folder (see README.ar.md).
set -e
cd "$(dirname "$0")"
python3 build.py
PW="${PW:-$(npm root -g)/playwright}" node render.cjs
rm -f profile.html
ls -l ../../public/brand/kahatayn-profile.pdf
