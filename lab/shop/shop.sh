#!/bin/sh
# Starts the demo shop under TraceBlood and keeps customers coming. Ctrl-C stops everything.
#   lab/shop/shop.sh            then, in another terminal, for example:
#   touch /tmp/shop-faults/slow-database      and rm it again
# Faults: slow-database slow-code loop rate-limit bad-deploy crash busy
set -u
cd "$(dirname "$0")"
bin=${TRACEBLOOD:-../../build/traceblood}
export SHOP_FAULTS=${SHOP_FAULTS:-/tmp/shop-faults} SHOP_BASE=${SHOP_BASE:-9100}
to=${TRACEBLOOD_URL:-http://127.0.0.1:4318}
rm -rf "$SHOP_FAULTS" && mkdir -p "$SHOP_FAULTS"
if [ ! -x .venv/bin/python ]; then
    echo "making a Python environment for the shop"
    if command -v uv >/dev/null; then uv venv -q .venv && uv pip install -q --python .venv/bin/python fastapi uvicorn httpx
    else python3 -m venv .venv && .venv/bin/pip install -q fastapi uvicorn httpx; fi || exit 1
fi
start() { # role port version
    SHOP_VERSION=$3 "$bin" run --name "$1" --version "$3" --to "$to" -- .venv/bin/python service.py "$1" "$2" &
    eval "pid_$1=$!"
}
trap 'trap - INT TERM EXIT; kill $(jobs -p) 2>/dev/null; wait 2>/dev/null; exit 0' INT TERM EXIT
i=0
for role in web checkout stock payments assistant model; do start $role $((SHOP_BASE + i)) 2.3.0; i=$((i + 1)); done
sleep "${SHOP_WARMUP:-4}"
echo "the shop is open"
version=2.3.0 crashed=
while :; do
    want=2.3.0; [ -e "$SHOP_FAULTS/bad-deploy" ] && want=2.3.1
    if [ $want != $version ]; then # a deploy: stop the old one, start the new one
        kill "$pid_payments"; wait "$pid_payments" 2>/dev/null; start payments $((SHOP_BASE + 3)) $want; version=$want
    fi
    if [ -e "$SHOP_FAULTS/crash" ] && [ -z "$crashed" ]; then kill -9 "$pid_stock"; wait "$pid_stock" 2>/dev/null; crashed=1; fi
    if [ ! -e "$SHOP_FAULTS/crash" ] && [ "$crashed" ]; then start stock $((SHOP_BASE + 2)) 2.3.0; crashed=; fi
    n=1; [ -e "$SHOP_FAULTS/busy" ] && n=4
    while [ $n -gt 0 ]; do
        curl -s -m 20 -o /dev/null "http://127.0.0.1:$SHOP_BASE/checkout" &
        curl -s -m 20 -o /dev/null "http://127.0.0.1:$SHOP_BASE/help" &
        n=$((n - 1))
    done
    sleep 0.4
done
