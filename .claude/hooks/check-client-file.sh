#!/usr/bin/env bash
# PostToolUse hook: after Claude edits a client TS/TSX file, run ESLint on that
# file and the FSD boundary check. Problems go back to Claude (exit 2).
set -uo pipefail

project_dir="${CLAUDE_PROJECT_DIR:-$(pwd)}"
file_path="$(jq -r '.tool_input.file_path // empty')"

case "$file_path" in
  "$project_dir"/client/src/*.ts | "$project_dir"/client/src/*.tsx) ;;
  *) exit 0 ;;
esac

if [ ! -f "$file_path" ]; then
  exit 0
fi

cd "$project_dir/client" || exit 0

problems=""
if ! eslint_output="$(./node_modules/.bin/eslint --max-warnings 0 "$file_path" 2>&1)"; then
  problems+="ESLint:\n${eslint_output}\n"
fi
if ! boundary_output="$(node scripts/check-boundaries.mjs 2>&1)"; then
  problems+="FSD boundaries (npm run check:architecture):\n${boundary_output}\n"
fi

if [ -n "$problems" ]; then
  printf '%b' "$problems" >&2
  exit 2
fi
exit 0
