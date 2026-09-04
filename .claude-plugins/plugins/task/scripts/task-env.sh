#!/bin/bash
#
# The one answer to "which Taskwarrior, and which store?" — sourced by every
# skill and bundled script in this plugin, so they cannot drift apart.
#
#   . "${CLAUDE_PLUGIN_ROOT}/scripts/task-env.sh"
#
# Sets TASK_CMD (the command to invoke) and, when the store is not Taskwarrior's
# default, exports TASKRC/TASKDATA so that command reads the same store the
# task-manager app does.
#
# COMMAND precedence, first match wins:
#   1. $GTD_TASK_CMD — the deliberate answer, set by /task:setup. May name an
#      alias-like wrapper rather than a binary.
#   2. $TASK_BIN — the binary the task-manager app was pointed at (its service
#      unit pins this), so a machine with Taskwarrior outside PATH still works.
#   3. `claude-tasks` if it resolves on PATH.
#   4. plain `task`.
#
# Each candidate must resolve to an executable FILE — an alias or shell function
# of that name is skipped, because a script cannot run one.
#
# STORE precedence mirrors @task-manager/mcp's config.mjs, so a skill and the
# app never read different stores:
#   1. $TASKRC / $TASKDATA — Taskwarrior's own variables win if already set.
#   2. $TASKS_ROOT — the app's deliberate answer; the store is $TASKS_ROOT/.taskrc
#      + $TASKS_ROOT/.task.
#   3. $XDG_DATA_HOME/tasks as the root, on the same layout.
#   4. Nothing exported — Taskwarrior falls back to its own defaults (~/.taskrc,
#      ~/.task), which is also what the app resolves from $HOME.
#
# Deliberately quiet and side-effect-free apart from those exports: sourcing this
# in a shell that is already correctly configured changes nothing.

# A candidate is only usable if it resolves to an executable FILE. `command -v`
# is not that test: for an alias or a shell function it succeeds and prints the
# definition, so a name like `claude-tasks` — which is an alias in most shells
# that have it, and is what gtd:init used to export as GTD_TASK_CMD — would be
# selected here and then fail as "command not found" in the non-interactive
# shell a skill actually runs in. Aliases are not inherited; executables are.
_task_runnable() {
  [ -n "${1:-}" ] || return 1
  case $1 in
    */*) [ -f "$1" ] && [ -x "$1" ] && return 0 || return 1 ;;
  esac
  _tr_path=$(command -v "$1" 2>/dev/null) || return 1
  case $_tr_path in
    /*) [ -x "$_tr_path" ] ;;
    *)  return 1 ;;   # alias, function or builtin — not runnable from a script
  esac
}

if _task_runnable "${GTD_TASK_CMD:-}"; then
  TASK_CMD="$GTD_TASK_CMD"
elif _task_runnable "${TASK_BIN:-}"; then
  TASK_CMD="$TASK_BIN"
elif _task_runnable claude-tasks; then
  TASK_CMD="claude-tasks"
else
  TASK_CMD="task"
fi
export TASK_CMD

# Say so when a configured command had to be skipped. Silence here would be the
# expensive kind: an alias that pointed Taskwarrior at a non-default store
# leaves no trace once it is dropped, and the fallback reads a DIFFERENT store
# while every command appears to succeed.
if [ -n "${GTD_TASK_CMD:-}" ] && [ "$TASK_CMD" != "$GTD_TASK_CMD" ]; then
  echo "task-env: GTD_TASK_CMD='$GTD_TASK_CMD' is not an executable (an alias or function?)," >&2
  echo "task-env: using '$TASK_CMD' instead. If that alias also set the store location," >&2
  echo "task-env: export TASKS_ROOT (or TASKRC/TASKDATA) so this reads the same store." >&2
fi

# Only derive a store root when Taskwarrior has not been told directly.
if [ -z "${TASKRC:-}" ] || [ -z "${TASKDATA:-}" ]; then
  _task_root=""
  if [ -n "${TASKS_ROOT:-}" ]; then
    _task_root="$TASKS_ROOT"
  elif [ -n "${XDG_DATA_HOME:-}" ]; then
    _task_root="$XDG_DATA_HOME/tasks"
  fi
  if [ -n "$_task_root" ]; then
    export TASKRC="${TASKRC:-$_task_root/.taskrc}"
    export TASKDATA="${TASKDATA:-$_task_root/.task}"
  fi
  unset _task_root
fi

# Report what was resolved — for /task:setup's verification step and for anyone
# debugging a skill that read the wrong store. Prints only when asked.
task_env_describe() {
  echo "task command: $TASK_CMD"
  echo "taskrc:       ${TASKRC:-(Taskwarrior default ~/.taskrc)}"
  echo "task data:    ${TASKDATA:-(Taskwarrior default ~/.task)}"
}
