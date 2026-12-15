#!/usr/bin/env bash
# Stop hook: before Claude finishes a turn, run ESLint on changed client TS/TSX
# files (uncommitted, including untracked) and the FSD boundary check.
# Problems block the stop and go back to Claude (exit 2).
set -uo pipefail

project_dir="${CLAUDE_PROJECT_DIR:-$(pwd)}"
input="$(cat)"

# Claude is already continuing because of this hook: let it stop to avoid a
# loop on errors it could not fix. It has seen the report once.
if [ "$(printf '%s' "$input" | jq -r '.stop_hook_active // false')" = "true" ]; then
  exit 0
fi

cd "$project_dir" || exit 0

changed_files=()
while IFS= read -r path; do
  if [ -f "$path" ]; then
    changed_files+=("$project_dir/$path")
  fi
done < <(
  {
    git diff --name-only HEAD -- 'client/src'
    git ls-files --others --exclude-standard -- 'client/src'
  } | grep -E '\.tsx?$' | sort -u
)

if [ "${#changed_files[@]}" -eq 0 ]; then
  exit 0
fi

cd "$project_dir/client" || exit 0

problems=""
if ! eslint_output="$(./node_modules/.bin/eslint --max-warnings 0 "${changed_files[@]}" 2>&1)"; then
  problems+="ESLint:\n${eslint_output}\n"
fi
if ! boundary_output="$(node scripts/check-boundaries.mjs 2>&1)"; then
  problems+="FSD boundaries (npm run check:architecture):\n${boundary_output}\n"
fi

if [ -n "$problems" ]; then
  printf 'Fix these problems in the changed client files before finishing:\n%b' "$problems" >&2
  exit 2
fi
exit 0
