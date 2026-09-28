#!/bin/bash
#
# GTD aliases and helper functions for Taskwarrior.
# Source this from your shell rc — typically wired up by `/task:setup`:
#   source <plugin>/scripts/aliases.sh
#
# Everything here calls the plain `task` CLI against Taskwarrior's default store.

# ============================================================================
# CAPTURE — friction-free collection
# ============================================================================

# The capture text is deliberately unquoted, so every word reaches `task` as
# its own argument — and Taskwarrior lexes any word shaped `attr:value` as an
# attribute when it knows the name: `in fix the project:x bug` set the project
# and stored "fix the bug", with no error. `--` ends option parsing, so
# everything after it is text. It must come after the real attributes.

# Quick inbox capture: `in <description>`. (`in` is a bash reserved word, so
# this must be an alias rather than a function.)
alias in='task add +in --'

# Tickler: re-surfaces in inbox on the given wait date.
tickle() {
    local deadline="$1"
    shift
    task add +in +tick wait:"$deadline" -- "$@"
}
alias tick=tickle

# Quick "think about it tomorrow"
alias think='tickle +1d'

# ============================================================================
# PROCESS — clarify the inbox
# ============================================================================

alias inbox='task +in'

# Guided clarify (script lands with the /task:clarify skill in a later release).
alias process='process-inbox'

# Quick clarify shortcuts — pass a UUID after the alias.
alias next-action='task modify -in +next'
alias delegate='task modify -in +waiting'
alias someday='task modify -in +someday'

# ============================================================================
# ORGANIZE — view different lists
# ============================================================================

alias next='task +next'
alias waiting='task +waiting'
alias someday-list='task +someday'
alias projects='task projects'

alias @computer='task +@computer'
alias @office='task +@office'
alias @home='task +@home'
alias @phone='task +@phone'
alias @online='task +@online'
alias @errands='task +@errands'
alias @anywhere='task +@anywhere'

# ============================================================================
# REVIEW — snapshot (the full hygiene pass is the /task:review skill)
# ============================================================================

gtd-daily() {
    echo "=== GTD Daily Review ==="
    echo ""
    echo "1. Inbox items to process:"
    task +in count
    echo ""
    echo "2. Today's tasks:"
    task ready
    echo ""
    echo "3. Overdue tasks:"
    task +OVERDUE
    echo ""
    echo "Next: process inbox with 'process' or 'task in'"
}
alias daily=gtd-daily


stats() { task summary; echo ""; task burndown; }

# ============================================================================
# DO — execute
# ============================================================================

alias ready='task ready'

alias ctx-work='task context work'
alias ctx-home='task context home'
alias ctx-none='task context none'

# Mark a task done (UUID) and show the next 5 actions.
gtd-done() {
    task "$1" done
    echo ""
    echo "Next actions:"
    task next limit:5
}

alias start='task start'
alias stop='task stop'

# ============================================================================
# UTILITIES
# ============================================================================

gtd-overview() {
    echo "=== GTD Overview ==="
    echo ""
    printf "%-20s %3d\n" "Inbox:"         "$(task +in count)"
    printf "%-20s %3d\n" "Next Actions:"  "$(task +next count)"
    printf "%-20s %3d\n" "Waiting:"       "$(task +waiting count)"
    printf "%-20s %3d\n" "Someday/Maybe:" "$(task +someday count)"
    printf "%-20s %3d\n" "Projects:"      "$(task projects | wc -l | tr -d ' ')"
    echo ""
    echo "Context: $(task context show 2>/dev/null || echo 'none')"
    echo ""
    echo "Run 'daily' for daily review"
}
alias gtd=gtd-overview

gtd-help() {
    cat << 'EOF'
GTD Taskwarrior Aliases
=======================

CAPTURE:
  in <description>          - Add to inbox
  tick <date> <desc>        - Add tickler (future reminder)
  think <description>       - Think about tomorrow

PROCESS:
  inbox                     - View inbox
  process                   - Process inbox (guided)
  next-action <uuid>        - Mark as next action
  delegate <uuid>           - Mark as waiting/delegated
  someday <uuid>            - Move to someday/maybe

ORGANIZE:
  next                      - View next actions
  @computer, @office, etc.  - View by context
  waiting                   - View waiting list
  someday-list              - View someday/maybe
  projects                  - View all projects

REVIEW:
  daily                     - Inbox/ready/overdue snapshot
  stats                     - Show statistics

DO:
  ready                     - Show ready tasks
  ctx-work, ctx-home        - Set context
  gtd-done <uuid>           - Mark done and show next
  start <uuid>              - Start task
  stop <uuid>               - Stop task

UTILITIES:
  gtd                       - Show overview
  gtd-help                  - Show this help

Tasks are referenced by UUID (or short UUID). Never by integer ID.
EOF
}

# Inbox count for prompt customization (optional).
gtd-inbox-count() {
    local count
    count=$(task +in +PENDING count 2>/dev/null)
    if [ "${count:-0}" -gt 0 ]; then
        echo "[$count] "
    fi
}

# Bash-only: export functions so subshells inherit them. zsh interprets
# `export -f` as `typeset -gx -f`, which *prints* function bodies — so guard it.
if [ -n "${BASH_VERSION:-}" ]; then
    export -f tickle stats gtd-daily gtd-done gtd-overview gtd-help gtd-inbox-count
fi
