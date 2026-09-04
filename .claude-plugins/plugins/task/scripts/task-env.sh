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

if [ -n "${GTD_TASK_CMD:-}" ]; then
  TASK_CMD="$GTD_TASK_CMD"
elif [ -n "${TASK_BIN:-}" ]; then
  TASK_CMD="$TASK_BIN"
elif command -v claude-tasks >/dev/null 2>&1; then
  TASK_CMD="claude-tasks"
else
  TASK_CMD="task"
fi
export TASK_CMD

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
