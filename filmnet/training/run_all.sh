#!/usr/bin/env bash
# Everything from the raw data to ../data, logging to logs/. Fetching Wikipedia
# takes about two hours, as it limits how fast it can be read; the rest about 45
# minutes on 4 CPUs. The v1_ scripts made the first version and its comparison
# with PPMI + SVD; they aren't needed to rebuild the page.
set -euo pipefail
cd "$(dirname "$0")"; mkdir -p logs
PY=${PYTHON:-python3}
for step in 01_prepare.py 02_fetch_wiki.py 03_combine.py "04_tune.py before" 04_tune.py 05_steady.py 06_train.py 07_muppet.py 08_export.py 09_words.py; do
  echo "== $step ($(date -u +%H:%M:%S))"
  $PY -u $step 2>&1 | tee "logs/${step// /_}.log"
done
