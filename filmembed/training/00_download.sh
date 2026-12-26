#!/usr/bin/env bash
# Download MovieLens 32M into data/raw (gitignored) and verify every checksum:
# the zip against GroupLens's published MD5, then the files inside it.
set -euo pipefail
cd "$(dirname "$0")"
mkdir -p data/raw && cd data/raw
base=https://files.grouplens.org/datasets/movielens
curl -fsS --retry 4 -o ml-32m.zip.md5 "$base/ml-32m.zip.md5"
[ -f ml-32m.zip ] || curl -fS --retry 4 -C - -o ml-32m.zip.part "$base/ml-32m.zip"
[ -f ml-32m.zip ] || mv ml-32m.zip.part ml-32m.zip
want=$(grep -oE '[0-9a-f]{32}' ml-32m.zip.md5 | head -1)
got=$(md5sum ml-32m.zip | cut -d' ' -f1)
[ -n "$want" ] && [ "$want" = "$got" ] || { echo "MD5 mismatch: want $want, got $got" >&2; exit 1; }
echo "ml-32m.zip: OK ($got)"
unzip -qo ml-32m.zip
cd ml-32m && md5sum -c checksums.txt
