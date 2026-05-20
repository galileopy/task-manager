#!/usr/bin/env bash
set -euo pipefail

CMD="${1:-}"

case "$CMD" in
  start)
    echo "started_at: $(date -u +%Y-%m-%dT%H:%M:%SZ)" > start.txt
    ;;
  end)
    REASON="${2:-completed}"
    case "$REASON" in
      completed|time_cap|blocked) ;;
      *) echo "invalid reason: $REASON (use completed|time_cap|blocked)" >&2; exit 1 ;;
    esac
    {
      echo "ended_at: $(date -u +%Y-%m-%dT%H:%M:%SZ)"
      echo "end_reason: $REASON"
    } > end.txt
    ;;
  *)
    echo "usage: ./track.sh start | end [completed|time_cap|blocked]" >&2
    exit 1
    ;;
esac
