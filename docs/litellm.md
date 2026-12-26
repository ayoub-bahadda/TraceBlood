# LiteLLM

There are two ways to connect a gateway. Use one of them for each gateway, or its calls count twice.

## It runs on this machine: it sends its calls

In LiteLLM's `config.yaml`:

```yaml
litellm_settings:
  callbacks: ["otel"]
```

```sh
OTEL_EXPORTER=http/protobuf OTEL_ENDPOINT=http://127.0.0.1:4318/v1/traces litellm --config config.yaml
```

In Docker, write `host.docker.internal` instead of `127.0.0.1`. This way also shows whole requests, so TraceBlood can
say why the gateway got slow.

## It runs elsewhere: TraceBlood asks for them

TraceBlood listens on this machine only, so a gateway in the cloud can't reach it. It asks the gateway's spend log
instead: once for the last days, then every ten seconds. The gateway needs a database.

```sh
export LITELLM_KEY=sk-…
traceblood connect --litellm https://your-gateway.example.com
```

The key is read from the environment, is never written down, and is only sent over HTTPS or to this machine.

### A key that can only read

Don't use the master key. Make a user with the role `proxy_admin_viewer`, and a key for that user which may
open nothing but the spend log and has no budget to spend:

```sh
curl "$GATEWAY/user/new" -H "Authorization: Bearer $MASTER" -H 'Content-Type: application/json' \
  -d '{"user_id": "traceblood-viewer", "user_role": "proxy_admin_viewer", "auto_create_key": false}'
curl "$GATEWAY/key/generate" -H "Authorization: Bearer $MASTER" -H 'Content-Type: application/json' \
  -d '{"user_id": "traceblood-viewer", "key_alias": "traceblood-readonly", "models": ["no-default-models"], "max_budget": 0, "allowed_routes": ["/spend/logs/v2"]}'
```

On a Mac, [`lab/my-gateway.sh`](../lab/my-gateway.sh) keeps the key in the keychain and starts everything.

## What a call shows

Open **requests**, then a call:

- tokens in and out, how many came from the cache, and how many were spent thinking
- what each part cost
- the person, team, key and program that asked
- time to the first word, retries, other models tried, and the whole error if it failed
- the tools LiteLLM ran for the same question, on one time line with the call

Not every version of LiteLLM reports all of this. What is missing is left out.

## What is stored

Everything above, in `~/.traceblood/data`, for 7 days unless `--keep` says otherwise. **Not** stored: questions, answers, and
keys. The names of people, teams and keys are kept, because dashboards are about them. Error messages are kept, so
text that a provider repeats in an error is too.

A cost LiteLLM doesn't know is shown as unknown, not as zero.

## From anything else

AI calls can also come as OpenTelemetry traces that follow the `gen_ai` conventions, or as JSON to `POST /api/calls`.
