#!/bin/sh
# TraceBlood with the calls of a LiteLLM elsewhere. The key comes from the Mac's keychain:
#   security add-generic-password -a traceblood -s traceblood-litellm -w
#   lab/my-gateway.sh https://your-gateway.example.com [port] [days]
set -eu
gate=${1:?say where LiteLLM is, https://…} port=${2:-4318} days=${3:-30}
bin=$(dirname "$0")/../build/traceblood
LITELLM_KEY=$(security find-generic-password -a traceblood -s traceblood-litellm -w)
export LITELLM_KEY
trap 'trap - TERM; kill 0' EXIT INT TERM
"$bin" serve --port "$port" --keep 90 &
sleep 1
# In the background with `wait`, or a signal would only be noticed once it ends.
# The first fetch gives up when the network does, so it is tried again.
(until "$bin" connect --litellm "$gate" --to "http://127.0.0.1:$port" --days "$days"; do sleep 5; done) &
wait
