#!/usr/bin/env bash
# Everything from the raw data to ../data, logging to logs/. Fetching Wikipedia
# takes about two hours, as it limits how fast it can be read; the rest about three
# hours on 4 CPUs. The v1_ scripts made the first version and its comparison
# with PPMI + SVD; they aren't needed to rebuild the page.
set -euo pipefail
cd "$(dirname "$0")"; mkdir -p logs
PY=${PYTHON:-python3}
for step in 01_prepare.py 02_fetch_wiki.py 02b_fetch_characters.py 02d_fetch_sources.py 02e_fetch_rest.py 02c_parse_plots.py 03_combine.py 03b_characters.py 03c_read_plots.py "04_tune.py before" 04_tune.py 05_steady.py 06_train.py "06b_layers.py try" "06b_layers.py pick" "06b_layers.py final" 07_muppet.py 08_export.py 09_words.py 07b_details.py "07c_blend.py val" "07c_blend.py test" 08b_details.py 10_expected.py; do
  echo "== $step ($(date -u +%H:%M:%S))"
  $PY -u $step 2>&1 | tee "logs/${step// /_}.log"
done
