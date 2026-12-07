#!/usr/bin/env bash
# Rebuild public/brand/kahatayn-profile.pdf (Arabic) and kahatayn-profile.en.pdf (English)
# from this folder (see README.ar.md). PROFILE_LANG=ar or en builds one edition only.
set -e
cd "$(dirname "$0")"
export PYTHONDONTWRITEBYTECODE=1
PW="${PW:-$(npm root -g)/playwright}"
for lang in ${PROFILE_LANG:-ar en}; do
  PROFILE_LANG=$lang python3 build.py
  PROFILE_LANG=$lang PW="$PW" node render.cjs
  rm -f profile.html
done
ls -l ../../public/brand/kahatayn-profile*.pdf
