#!/usr/bin/env bash
# Time every deploy step, in the deploy workflow's order, and append one row per step to a TSV.
#
#   ./scripts/time-gates.sh [out.tsv]     default out: build-times.tsv in the current directory
#
# Uses the same derived step list as verify-like-ci.sh, so a step added to the workflow is timed
# with no second edit. Records wall seconds and peak resident memory (macOS /usr/bin/time -l, or
# GNU time -v on Linux), so a gate that slows down shows up on the day it lands.
set -uo pipefail

WORKFLOW=".github/workflows/deploy.yml"
OUT="${1:-build-times.tsv}"
[ -f "$WORKFLOW" ] || { echo "Run this from the repository root."; exit 1; }

STEPFILE="$(mktemp)"; TFILE="$(mktemp)"
trap 'rm -f "$STEPFILE" "$TFILE"' EXIT
python3 scripts/lib/ci-steps.py "$WORKFLOW" > "$STEPFILE"
[ -f "$OUT" ] || printf 'date\tcommit\tstep\tseconds\tmax_rss_kb\tstatus\n' > "$OUT"
COMMIT="$(git rev-parse --short HEAD 2>/dev/null || echo unknown)"
STAMP="$(date -u +%Y-%m-%dT%H:%M:%SZ)"

while IFS=$'\t' read -r name cmd; do
  [ -z "${cmd:-}" ] && continue
  case "$cmd" in '|'*|git*|gh\ *) continue ;; esac
  case "$name" in *IndexNow*|*Commit*|*baseline*) continue ;; esac
  start=$(date +%s)
  if [ "$(uname)" = "Darwin" ]; then
    /usr/bin/time -l bash -c "$cmd" >/dev/null 2>"$TFILE"; status=$?
    rss=$(awk '/maximum resident set size/ {print int($1/1024)}' "$TFILE")
  else
    /usr/bin/time -v bash -c "$cmd" >/dev/null 2>"$TFILE"; status=$?
    rss=$(awk -F: '/Maximum resident set size/ {gsub(/ /,"",$2); print $2}' "$TFILE")
  fi
  secs=$(( $(date +%s) - start ))
  printf '%s\t%s\t%s\t%s\t%s\t%s\n' "$STAMP" "$COMMIT" "$name" "$secs" "${rss:-}" "$status" >> "$OUT"
  printf '  %-52s %5ss %s\n' "$name" "$secs" "$([ "$status" = 0 ] && echo ok || echo FAILED)"
  [ "$status" = 0 ] || exit 1
done < "$STEPFILE"
