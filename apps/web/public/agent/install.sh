#!/bin/bash
# Set up the kan command for an agent on this computer.
#
#   curl -fsSL SITE/agent/install.sh | bash -s -- SITE [options]
#
#   --code CODE     the one-time code from a setup message
#   --agent NAME    what to call this agent here (default: the site's name for
#                   it, or main)
#   --folder DIR    use it in DIR and below, instead of everywhere
#   --new-key       ask for a key even if this agent already has one
#
# The key comes from the code, from KAN_API_KEY, or is asked for without showing
# it. It is stored in ~/.config/kan/agents/NAME.env, readable only by you. Nothing is
# installed until the site has accepted it. Needs bash, curl and jq.

# All of it is one function, so a download cut short runs nothing.
main() {
  set -eu
  umask 077
  CFG="${KAN_HOME:-$HOME/.config/kan}"
  BIN="$HOME/.local/bin/kan"

  stop() {
    echo "Stopped: $*" >&2
    exit 1
  }

  SITE="${1:-}"
  SITE="${SITE%/}"
  [ $# -gt 0 ] && shift
  case "$SITE" in
    *[!A-Za-z0-9.:/_-]*) stop "that site address does not look right." ;;
    https://?*) ;;
    http://?*)
      # Only this computer may go without https.
      host="${SITE#http://}"
      host="${host%%/*}"
      case "${host%%:*}" in
        localhost | *.localhost | 127.0.0.1) ;;
        *) stop "the site's address must start with https://" ;;
      esac
      ;;
    *) stop "give the site's address first, starting with https://" ;;
  esac

  NAME=""
  CODE=""
  TOOL=""
  FOLDER=""
  NEW_KEY=no
  while [ $# -gt 0 ]; do
    case "$1" in
      --code) CODE="${2:-}"; [ -n "$CODE" ] || stop "--code needs the code."; shift 2 ;;
      --agent) NAME="${2:-}"; [ -n "$NAME" ] || stop "--agent needs a name."; shift 2 ;;
      --folder) FOLDER="${2:-}"; [ -n "$FOLDER" ] || stop "--folder needs a folder."; shift 2 ;;
      --new-key) NEW_KEY=yes; shift ;;
      *) stop "unknown option $1" ;;
    esac
  done
  case "$CODE" in
    *[!A-Za-z0-9_-]*) stop "that code does not look right. Copy the whole message again." ;;
  esac
  [ -n "$NAME$CODE" ] || NAME=main
  check_name() {
    case "$NAME" in
      "" | .* | *[!A-Za-z0-9._-]*) stop "an agent's name here can only have letters, numbers, dots, dashes and underscores." ;;
    esac
  }
  [ -z "$NAME" ] || check_name
  [ -z "$FOLDER" ] || [ -d "$FOLDER" ] || stop "$FOLDER is not a folder."

  for dep in curl jq; do
    command -v "$dep" >/dev/null 2>&1 || stop "$dep is missing. Install it, then run this again."
  done
  # Earlier copies of this command start with the same description.
  if [ -e "$BIN" ] && ! head -3 "$BIN" | grep -q 'kan: command-line client for'; then
    stop "$BIN already exists and is a different program."
  fi

  NEW="$(mktemp -d "${TMPDIR:-/tmp}/kan-install.XXXXXX")"
  trap 'rm -rf "$NEW"' EXIT
  for f in kan SKILL.md; do
    curl -fsS --max-time 60 -o "$NEW/$f" "$SITE/agent/$f" || stop "could not download $f from $SITE."
  done
  grep -q '^# kan-agent-command:' "$NEW/kan" && bash -n "$NEW/kan" || stop "$SITE did not send the kan command."

  if [ -n "$CODE" ]; then
    # What could go wrong here comes before the code is used up.
    mkdir -p "$HOME/.local/bin" "$CFG/agents" || stop "could not create $CFG."
    status="$(curl -sS --max-time 60 -o "$NEW/setup.json" -w '%{http_code}' \
      -H 'content-type: application/json' --data-binary "{\"code\":\"$CODE\"}" \
      "$SITE/api/v1/agent-setup")" || stop "could not reach $SITE. The code still works, so try again."
    [ "$status" = 200 ] || stop "$(jq -r '.message // "the code was refused."' "$NEW/setup.json" 2>/dev/null || echo "$SITE answered $status.")"
    KAN_API_KEY="$(jq -r '.key' "$NEW/setup.json")"
    TOOL="$(jq -r '.tool' "$NEW/setup.json")"
    [ -n "$NAME" ] || NAME="$(jq -r '.profile' "$NEW/setup.json")"
    check_name
    case "$TOOL" in *[!a-z-]*) TOOL="" ;; esac
  fi

  ENV="$CFG/agents/$NAME.env"
  if [ -n "${KAN_API_KEY:-}" ]; then
    KEY="$KAN_API_KEY"
  elif [ "$NEW_KEY" = no ] && [ -r "$ENV" ]; then
    echo "Keeping the key $NAME already has."
    KEY="$(sed -n 's/^KAN_API_KEY=//p' "$ENV")"
  else
    { : </dev/tty; } 2>/dev/null || stop "no key. Set KAN_API_KEY, or run this in a terminal."
    printf 'Paste the Kan key (it stays hidden), then press Return: ' >/dev/tty
    IFS= read -r -s KEY </dev/tty || true
    echo >/dev/tty
  fi
  unset KAN_API_KEY KAN_AGENT
  KEY="$(printf '%s' "$KEY" | tr -d '[:space:]')"
  case "$KEY" in
    *[!A-Za-z0-9_-]*) stop "that has characters a Kan key never has. Copy it again." ;;
    kan_?*) ;;
    *) stop "that is not a Kan key. It should start with kan_" ;;
  esac
  printf 'KAN_BASE_URL=%s\nKAN_API_KEY=%s\n' "$SITE" "$KEY" >"$NEW/key.env"
  [ -z "$TOOL" ] || printf 'KAN_TOOL=%s\n' "$TOOL" >>"$NEW/key.env"
  unset KEY

  try() { KAN_ENV_FILE="$NEW/key.env" bash "$NEW/kan" "$@"; }
  try api GET /users/me >"$NEW/me.json" 2>/dev/null ||
    stop "$SITE did not accept that key. Check it and your connection. Nothing was changed."
  try api GET /workspaces >"$NEW/ws.json" 2>/dev/null ||
    stop "could not list the workspaces. Nothing was changed."

  mkdir -p "$HOME/.local/bin" "$CFG/agents"
  chmod 700 "$CFG" "$CFG/agents"
  install -m 600 "$NEW/key.env" "$ENV"
  # Moved into place, so a copy that is running is never half written.
  install -m 755 "$NEW/kan" "$BIN.new.$$"
  mv -f "$BIN.new.$$" "$BIN"

  if [ -n "$FOLDER" ]; then
    KAN_HOME="$CFG" bash "$BIN" use "$NAME" "$FOLDER"
  else
    # One default for each tool, and whoever has it keeps it.
    holder=""
    if [ -r "$CFG/default" ]; then
      while IFS= read -r other; do
        [ "$(sed -n 's/^KAN_TOOL=//p' "$CFG/agents/$other.env" 2>/dev/null)" = "$TOOL" ] && holder="$other"
      done <"$CFG/default"
    fi
    if [ -z "$holder" ] || [ "$holder" = "$NAME" ]; then
      KAN_HOME="$CFG" bash "$BIN" use "$NAME"
    else
      echo "$holder stays the agent used by default. Use this one with \"kan --as $NAME\","
      echo "or for one folder and below: kan use $NAME FOLDER"
    fi
  fi

  for tool in .claude .codex; do
    [ -d "$HOME/$tool" ] || continue
    skill="$HOME/$tool/skills/kan"
    if [ -e "$skill/SKILL.md" ] && ! grep -q 'kan-agent' "$skill/SKILL.md"; then
      echo "Left your own $skill/SKILL.md as it is."
      continue
    fi
    mkdir -p "$skill"
    install -m 644 "$NEW/SKILL.md" "$skill/SKILL.md"
  done

  echo
  jq -r '"Installed. It acts as \(.name) <\(.email)>."' "$NEW/me.json"
  echo "Workspaces it can reach right now:"
  jq -r 'if (.results | length) == 0 then "  none yet" else .results[] | "  - \(.workspace.name) (\(.role))" end' "$NEW/ws.json"
  echo
  echo "Next: run \"kan start\" and follow what it says."
  case ":$PATH:" in
    *":$HOME/.local/bin:"*) ;;
    *) echo "~/.local/bin is not on this shell's PATH, so call it as ~/.local/bin/kan." ;;
  esac
}

main "$@"
