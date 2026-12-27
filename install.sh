#!/bin/sh
# Installs TraceBlood, or updates it:
#   curl -fsSL https://raw.githubusercontent.com/ayoub-bahadda/TraceBlood/main/install.sh | sh
# TRACEBLOOD_BIN is the folder for the program (~/.local/bin), TRACEBLOOD_VERSION a version other than the latest.
set -eu
say() { echo "traceblood: $*" >&2; }
die() { say "$*"; exit 1; }

# In a function, so a download that breaks off runs nothing.
main() {
    case "$(uname -s)-$(uname -m)" in
        Darwin-arm64) kind=macos-arm64 ;;
        Linux-x86_64) kind=linux-x86_64 ;;
        Linux-aarch64 | Linux-arm64) kind=linux-arm64 ;;
        *) die "there is no ready-built program for $(uname -s) on $(uname -m). see the README for building it" ;;
    esac
    from=${TRACEBLOOD_FROM:-https://github.com/ayoub-bahadda/TraceBlood/releases}
    if [ "${TRACEBLOOD_VERSION:-}" ]; then from=$from/download/v${TRACEBLOOD_VERSION#v}; else from=$from/latest/download; fi
    bin=${TRACEBLOOD_BIN:-$HOME/.local/bin}
    file=traceblood-$kind.tar.gz
    tmp=$(mktemp -d)
    trap 'rm -rf "$tmp"' EXIT
    curl -fsSL --retry 3 -o "$tmp/$file" "$from/$file" || die "can't download $from/$file"
    curl -fsSL --retry 3 -o "$tmp/sums" "$from/SHA256SUMS.txt" || die "can't download the checksums"
    want=$(awk -v f="$file" '$2 == f { print $1 }' "$tmp/sums")
    got=$( (sha256sum "$tmp/$file" 2>/dev/null || shasum -a 256 "$tmp/$file") | cut -d' ' -f1)
    [ "$want" ] && [ "$want" = "$got" ] || die "the download is damaged. nothing was installed"
    tar -xzf "$tmp/$file" -C "$tmp"
    "$tmp/traceblood" version >/dev/null 2>&1 || die "the program doesn't run on this system. nothing was installed"
    mkdir -p "$bin"
    # Moved into place, so a running one isn't written over.
    cp "$tmp/traceblood" "$bin/.traceblood.new" && mv -f "$bin/.traceblood.new" "$bin/traceblood"
    say "installed $("$bin/traceblood" version 2>&1) in $bin"
    case ":$PATH:" in
        *":$bin:"*) say "start it with: traceblood" ;;
        *) say "start it with: $bin/traceblood"
           say "to use the short name, add this to your shell's profile: export PATH=\"$bin:\$PATH\"" ;;
    esac
}
main
