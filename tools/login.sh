# Makes TraceBlood start at login, or stops that. $1 is on or off, $2 the program. What follows are options of `serve`.
say() { echo "traceblood: $*" >&2; }
what=$1 bin=$2
shift 2
if [ "$(uname)" = Darwin ]; then
    # TRACEBLOOD_LABEL is for trying this out next to a real one.
    label=${TRACEBLOOD_LABEL:-dev.traceblood}
    file=$HOME/Library/LaunchAgents/$label.plist
    launchctl bootout "gui/$(id -u)/$label" 2>/dev/null
    if [ "$what" = off ]; then rm -f "$file"; say "it no longer starts at login, and is stopped"; exit 0; fi
    xml() { printf '<string>%s</string>' "$(printf %s "$1" | sed 's/&/\&amp;/g; s/</\&lt;/g; s/>/\&gt;/g')"; }
    mkdir -p "${file%/*}" "$HOME/.traceblood" || exit 1
    {
        echo '<?xml version="1.0" encoding="UTF-8"?><!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd"><plist version="1.0"><dict>'
        echo "<key>Label</key>$(xml "$label")<key>ProgramArguments</key><array>$(xml "$bin")$(xml serve)$(for a in "$@"; do xml "$a"; done)</array>"
        echo "<key>RunAtLoad</key><true/><key>KeepAlive</key><true/><key>ThrottleInterval</key><integer>10</integer><key>StandardErrorPath</key>$(xml "$HOME/.traceblood/log")</dict></plist>"
    } > "$file" || exit 1
    # Leaving takes a moment, and until then the new one is refused.
    for i in 1 2 3 4 5 6 7 8 9 10; do launchctl bootstrap "gui/$(id -u)" "$file" 2>/dev/null && ok=1 && break; sleep 1; done
    [ "${ok:-}" ] || { say "macOS did not accept it: $file"; exit 1; }
elif command -v systemctl >/dev/null && systemctl --user show-environment >/dev/null 2>&1; then
    file=${XDG_CONFIG_HOME:-$HOME/.config}/systemd/user/traceblood.service
    if [ "$what" = off ]; then systemctl --user disable --now traceblood 2>/dev/null; rm -f "$file"; systemctl --user daemon-reload; say "it no longer starts at login, and is stopped"; exit 0; fi
    # systemd reads quotes, backslashes, % and $ in its own way.
    unit() { printf ' "%s"' "$(printf %s "$1" | sed 's/[\\"]/\\&/g; s/%/%%/g; s/\$/$$/g')"; }
    mkdir -p "${file%/*}" || exit 1
    printf '[Unit]\nDescription=TraceBlood\n\n[Service]\nExecStart=%s\nRestart=always\nRestartSec=10\n\n[Install]\nWantedBy=default.target\n' "$(unit "$bin")$(unit serve)$(for a in "$@"; do unit "$a"; done)" > "$file" || exit 1
    systemctl --user daemon-reload && systemctl --user enable traceblood 2>/dev/null && systemctl --user restart traceblood || { say "systemd did not accept it: $file"; exit 1; }
else
    say "this system has neither launchd nor systemd for users, so start \"$bin serve\" your own way"
    exit 1
fi
say "done. it starts now and at every login, and again if it stops"
