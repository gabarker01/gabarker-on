#!/usr/bin/env bash
# Training from start to finish, logging to logs/. About 40 minutes on 4 CPUs.
set -euo pipefail
cd "$(dirname "$0")"; mkdir -p logs
PY=${PYTHON:-python3}
for step in "01_prepare.py" "03_tune.py ppmi" "03_tune.py skipgram" "04_train.py" "05_muppet.py"; do
  echo "== $step ($(date -u +%H:%M:%S))"
  $PY -u $step 2>&1 | tee "logs/${step// /_}.log"
done
