#!/usr/bin/env bash
# Posts the report on the PR, or updates the comment from an earlier commit.
set -euo pipefail

marker='<!-- clerk-setup-check -->'
body="$(mktemp)"
{
  echo "$marker"
  if [ -s "$REPORT_FILE" ]; then
    cat "$REPORT_FILE"
  else
    echo "⚠️ **Setup check couldn't finish.** Gauge didn't produce a report. The run shows why. Re-run it to try again."
  fi
  printf '\nCommit %s · [Run](%s)\n' "$COMMIT" "$RUN_URL"
} > "$body"

ids="$(gh api --paginate "$COMMENTS" \
  --jq ".[] | select(.user.login == \"github-actions[bot]\" and (.body | startswith(\"$marker\"))) | .id")"
if [ -n "$ids" ]; then
  gh api --method PATCH "${COMMENTS%/*/comments}/comments/${ids%%$'\n'*}" -F body=@"$body" --jq .html_url
else
  gh api "$COMMENTS" -F body=@"$body" --jq .html_url
fi
