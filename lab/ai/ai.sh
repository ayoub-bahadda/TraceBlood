#!/bin/sh
# A LiteLLM with pretend models and people using it. Sends to the TraceBlood on this computer.
# Needs uv and Docker (for LiteLLM's database). Stop with Ctrl-C.
set -eu
cd "$(dirname "$0")"
to=${TRACEBLOOD:-http://127.0.0.1:4318}
[ -x .venv/bin/litellm ] || { uv venv -q -p 3.12 .venv; VIRTUAL_ENV=$PWD/.venv uv pip install -q 'litellm[proxy,extra-proxy]==1.113.2' opentelemetry-sdk opentelemetry-exporter-otlp-proto-http; }
PATH=$PWD/.venv/bin:$PATH
schema=$(find .venv/lib -path '*litellm/proxy/schema.prisma' | head -1)
[ -f .venv/ready ] || { prisma generate --schema "$schema" > /dev/null; touch .venv/ready; }
docker rm -f traceblood-ai-db > /dev/null 2>&1 || true
docker run -d --rm --name traceblood-ai-db -e POSTGRES_PASSWORD=x -p 127.0.0.1:55432:5432 postgres:16-alpine > /dev/null
trap 'trap - TERM; kill 0; docker rm -f traceblood-ai-db > /dev/null 2>&1' EXIT INT TERM
.venv/bin/python provider.py &
sleep 4
DATABASE_URL=postgresql://postgres:x@127.0.0.1:55432/postgres OTEL_EXPORTER=http/protobuf OTEL_ENDPOINT=$to/v1/traces OTEL_SERVICE_NAME=litellm \
    litellm --config config.yaml --host 127.0.0.1 --port 4666 > /tmp/traceblood-ai.log 2>&1 &
python traffic.py
