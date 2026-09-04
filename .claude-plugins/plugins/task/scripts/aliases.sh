#!/bin/bash
#
# GTD aliases and helper functions for Taskwarrior.
# Source this from your shell rc — typically wired up by `/task:setup`:
#   source <plugin>/scripts/aliases.sh
#
# All commands resolve the Taskwarrior binary via $TASK_CMD, in order:
#   1. $GTD_TASK_CMD env var (escape hatch for custom wrappers)
#   2. $TASK_BIN — the binary the task-manager app was pointed at
#   3. `claude-tasks` if available on PATH
#   4. plain `task` as a fallback
#
# The store follows $TASKRC/$TASKDATA, else $TASKS_ROOT — see task-env.sh, which
# this sources when it sits alongside (setup copies both onto $PATH).
#
# Aliases evaluate $TASK_CMD lazily at invocation, so changes to GTD_TASK_CMD
# take effect without re-sourcing this file.

_task_env_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
if [ -r "$_task_env_dir/task-env.sh" ]; then
    # Canonical resolution, shared with every skill in the plugin.
    . "$_task_env_dir/task-env.sh"
else
    # Standalone fallback — same precedence, kept in step with task-env.sh.
    # Each candidate must be an executable FILE: `command -v` also succeeds for
    # an alias or function, which a script cannot run (see task-env.sh).
    _runnable() { [ -n "${1:-}" ] || return 1; case $1 in */*) [ -x "$1" ];; *) p=$(command -v "$1" 2>/dev/null) || return 1; case $p in /*) [ -x "$p" ];; *) return 1;; esac;; esac; }
    if _runnable "${GTD_TASK_CMD:-}"; then TASK_CMD="$GTD_TASK_CMD"
    elif _runnable "${TASK_BIN:-}"; then TASK_CMD="$TASK_BIN"
    elif _runnable claude-tasks; then TASK_CMD="claude-tasks"
    else TASK_CMD="task"; fi
    if { [ -z "${TASKRC:-}" ] || [ -z "${TASKDATA:-}" ]; } && [ -n "${TASKS_ROOT:-}" ]; then
        export TASKRC="${TASKRC:-$TASKS_ROOT/.taskrc}"
        export TASKDATA="${TASKDATA:-$TASKS_ROOT/.task}"
    fi
fi
unset _task_env_dir
export TASK_CMD

# ============================================================================
# CAPTURE — friction-free collection
# ============================================================================

# Quick inbox capture: `in <description>`. (`in` is a bash reserved word, so
# this must be an alias rather than a function.)
alias in='"$TASK_CMD" add +in'

# Tickler: re-surfaces in inbox on the given wait date.
tickle() {
    local deadline="$1"
    shift
    "$TASK_CMD" add +in +tick wait:"$deadline" "$@"
}
alias tick=tickle

# Quick "think about it tomorrow"
alias think='tickle +1d'

# ============================================================================
# PROCESS — clarify the inbox
# ============================================================================

alias inbox='"$TASK_CMD" +in'

# Guided clarify (script lands with the /task:clarify skill in a later release).
alias process='process-inbox'

# Quick clarify shortcuts — pass a UUID after the alias.
alias next-action='"$TASK_CMD" modify -in +next'
alias delegate='"$TASK_CMD" modify -in +waiting'
alias someday='"$TASK_CMD" modify -in +someday'

# ============================================================================
# ORGANIZE — view different lists
# ============================================================================

alias next='"$TASK_CMD" +next'
alias waiting='"$TASK_CMD" +waiting'
alias someday-list='"$TASK_CMD" +someday'
alias projects='"$TASK_CMD" projects'

alias @computer='"$TASK_CMD" +@computer'
alias @office='"$TASK_CMD" +@office'
alias @home='"$TASK_CMD" +@home'
alias @phone='"$TASK_CMD" +@phone'
alias @online='"$TASK_CMD" +@online'
alias @errands='"$TASK_CMD" +@errands'
alias @anywhere='"$TASK_CMD" +@anywhere'

# ============================================================================
# REVIEW — snapshot (the full hygiene pass is the /task:review skill)
# ============================================================================

gtd-daily() {
    echo "=== GTD Daily Review ==="
    echo ""
    echo "1. Inbox items to process:"
    "$TASK_CMD" +in count
    echo ""
    echo "2. Today's tasks:"
    "$TASK_CMD" ready
    echo ""
    echo "3. Overdue tasks:"
    "$TASK_CMD" +OVERDUE
    echo ""
    echo "Next: process inbox with 'process' or '$TASK_CMD in'"
}
alias daily=gtd-daily


stats() { "$TASK_CMD" summary; echo ""; "$TASK_CMD" burndown; }

# ============================================================================
# DO — execute
# ============================================================================

alias ready='"$TASK_CMD" ready'

alias ctx-work='"$TASK_CMD" context work'
alias ctx-home='"$TASK_CMD" context home'
alias ctx-none='"$TASK_CMD" context none'

# Mark a task done (UUID) and show the next 5 actions.
gtd-done() {
    "$TASK_CMD" "$1" done
    echo ""
    echo "Next actions:"
    "$TASK_CMD" next limit:5
}

alias start='"$TASK_CMD" start'
alias stop='"$TASK_CMD" stop'

# ============================================================================
# UTILITIES
# ============================================================================

gtd-overview() {
    echo "=== GTD Overview ==="
    echo ""
    printf "%-20s %3d\n" "Inbox:"         "$("$TASK_CMD" +in count)"
    printf "%-20s %3d\n" "Next Actions:"  "$("$TASK_CMD" +next count)"
    printf "%-20s %3d\n" "Waiting:"       "$("$TASK_CMD" +waiting count)"
    printf "%-20s %3d\n" "Someday/Maybe:" "$("$TASK_CMD" +someday count)"
    printf "%-20s %3d\n" "Projects:"      "$("$TASK_CMD" projects | wc -l | tr -d ' ')"
    echo ""
    echo "Context: $("$TASK_CMD" context show 2>/dev/null || echo 'none')"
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
    count=$("$TASK_CMD" +in +PENDING count 2>/dev/null)
    if [ "${count:-0}" -gt 0 ]; then
        echo "[$count] "
    fi
}

# Bash-only: export functions so subshells inherit them. zsh interprets
# `export -f` as `typeset -gx -f`, which *prints* function bodies — so guard it.
if [ -n "${BASH_VERSION:-}" ]; then
    export -f tickle stats gtd-daily gtd-done gtd-overview gtd-help gtd-inbox-count
fi
