#!/bin/bash
# Project guardrail: blocks shell commands this repo reserves for the user.
# Exit 0 = allow, Exit 2 = block (reason via stderr)
#
# Claude commits, pushes a feature branch and opens its pull request into dev; merging,
# approving and promoting stay the owner's (ADR-0070). GitHub's rulesets refuse a direct push to
# dev or main, but ask for no approval, so for a merge this file and the settings.json deny list
# are the only guard.
#
# The global hook (~/.claude/hooks/validate-bash.sh) already blocks npm publish,
# force-push, 'git reset --hard', 'git clean -f', DROP TABLE/DATABASE and broad
# 'rm -rf'. Do not re-implement those here.

INPUT=$(cat)
COMMAND=$(echo "$INPUT" | jq -r '.tool_input.command // empty')

if [ -z "$COMMAND" ]; then
  exit 0
fi

DIR=$(echo "$INPUT" | jq -r '.cwd // empty')
DIR="${DIR:-$CLAUDE_PROJECT_DIR}"

# The command word, at the start or after a separator, with the options that may precede the verb.
GIT='(^|\s|&&|\||;)git(\s+-[Cc]\s+\S+)*\s+'
GH_PR='(^|\s|&&|\||;)gh\s+pr(\s+(-R|--repo)(=|\s+)\S+)*\s+'

# --- Block: blanket staging ---
# Explicit paths only. A blanket add stages whatever happens to be untracked.
if echo "$COMMAND" | grep -qE 'git\s+add\s+(-A|--all|\.\s*$|\.\s*&&|"\."|'"'"'\.'"'"')'; then
  echo "Blocked: 'git add -A' / 'git add .' stages everything untracked. Add files explicitly." >&2
  exit 2
fi

# --- Block: git operations reserved for the user ---
# Backstop behind the settings.json deny list; catches chained and quoted forms.
if echo "$COMMAND" | grep -qE "${GIT}(merge|rebase|cherry-pick|revert)(\s|$)"; then
  echo "Blocked: merge/rebase/cherry-pick/revert are the user's to run. Surface the exact command instead (see .claude/rules/workflow.md)." >&2
  exit 2
fi

# --- Block: committing or pushing anywhere but a feature branch ---
if echo "$COMMAND" | grep -qE "${GIT}(commit|push)(\s|$)"; then
  TARGET=$(echo "$COMMAND" | grep -oE 'git\s+-C\s+\S+' | head -1 | sed -E 's/^git[[:space:]]+-C[[:space:]]+//' | tr -d "\"'")
  case "$TARGET" in
    "") TARGET="$DIR" ;;
    /*) ;;
    *) TARGET="$DIR/$TARGET" ;;
  esac
  BRANCH=$(git -C "$TARGET" rev-parse --abbrev-ref HEAD 2>/dev/null)
  if [ "$BRANCH" = "dev" ] || [ "$BRANCH" = "main" ]; then
    echo "Blocked: '$BRANCH' is checked out. Commit and push from a feature branch, and switch to it in a separate command first." >&2
    exit 2
  fi
fi

if echo "$COMMAND" | grep -oE "${GIT}push(\s[^;&|]*)?" |
  grep -qE "(\s|:|/heads/)[\"']?\+?(dev|main)[\"']?(\s|$)|\s(--all|--branches|--mirror|--delete|-d)(\s|$)"; then
  echo "Blocked: push only the feature branch you are on. 'dev' and 'main' change through a pull request." >&2
  exit 2
fi

# --- Block: PR and release operations reserved for the user ---
if echo "$COMMAND" | grep -qE "${GH_PR}(merge|close|ready)(\s|$)"; then
  echo "Blocked: merging, closing and marking a PR ready are the user's actions." >&2
  exit 2
fi

if echo "$COMMAND" | grep -qE "${GH_PR}review(\s[^;&|]*)?\s(--approve|-a)(\s|$)"; then
  echo "Blocked: approving a PR is the user's action." >&2
  exit 2
fi

if echo "$COMMAND" | grep -qE "${GH_PR}(create|edit)(\s[^;&|]*)?\s(--base|-B)[= ]*[\"']?main[\"']?(\s|$)"; then
  echo "Blocked: only a promotion targets 'main', and the user opens it. Use '--base dev'." >&2
  exit 2
fi

if echo "$COMMAND" | grep -qE '(^|\s|&&|\||;)gh\s+api(\s|$)' &&
  echo "$COMMAND" | grep -qE "/pulls/[^/[:space:]]+/merge|/merges(\s|\"|'|$)|mergePullRequest|PullRequestAutoMerge|event=[\"']?APPROVE([\"']|\s|$)"; then
  echo "Blocked: merging or approving through the API is the user's action." >&2
  exit 2
fi

# --- Block: Claude attribution in a commit, PR or issue ---
# Reads the message file too, since that is where the text normally is.
if echo "$COMMAND" | grep -qE "${GIT}commit(\s|$)|(^|\s|&&|\||;)gh\s+(pr|issue)\s+(create|edit|comment)(\s|$)"; then
  TEXT="$COMMAND"
  for FILE in $(echo "$COMMAND" | grep -oE '\s(-F|--file|--body-file)(=|\s*)\S+' | sed -E 's/^[[:space:]](-F|--file|--body-file)(=|[[:space:]]*)//' | tr -d "\"'"); do
    [ "${FILE#/}" = "$FILE" ] && FILE="$DIR/$FILE"
    [ -f "$FILE" ] && TEXT="$TEXT"$'\n'"$(cat "$FILE")"
  done
  if echo "$TEXT" | grep -qiE 'co-authored-by:.*(claude|anthropic)|claude-session:|generated (with|by) .*claude|claude\.ai/code/'; then
    echo "Blocked: no Claude attribution in a commit, PR or issue. Remove the line and run it again." >&2
    exit 2
  fi
fi

if echo "$COMMAND" | grep -qE '(^|\s|&&|\||;)gh\s+release\s+'; then
  echo "Blocked: releases are the user's action." >&2
  exit 2
fi

# --- Block: deploys ---
if echo "$COMMAND" | grep -qE '(^|\s|&&|\||;)(npx\s+)?vercel(\s|$)'; then
  echo "Blocked: the frontend is not hosted on Vercel. It deploys with lakira-backend's Compose stacks (ADR-0047), and a deploy is the user's action." >&2
  exit 2
fi

# --- Block: switching onto main ---
if echo "$COMMAND" | grep -qE 'git\s+(checkout|switch)\s+(main|origin/main)(\s|$)'; then
  echo "Blocked: work happens on 'dev' or a feature branch off it. Switching to main is the user's call." >&2
  exit 2
fi

exit 0
