<p align="center">
  <img src="docs/images/banner.webp" alt="TraceBlood: something broke, it tells you what and why" width="100%">
</p>

<p align="center">
  <a href="https://github.com/ayoub-bahadda/TraceBlood/actions/workflows/ci.yml"><img src="https://github.com/ayoub-bahadda/TraceBlood/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-Apache--2.0-dc1f3a" alt="License: Apache-2.0"></a>
  <a href="https://blood-lang.org"><img src="https://img.shields.io/badge/written%20in-Blood%200.0.21-dc1f3a" alt="Written in Blood 0.0.21"></a>
  <img src="https://img.shields.io/badge/status-early-6b6866" alt="Status: early">
</p>

TraceBlood watches your Python services and your AI calls. When something gets slow or fails, it names the cause and
shows why it thinks so. It is one program with nothing else to run, and the data stays on your machine.

- **Names the cause.** "payments 2.3.1 is broken. it replaced 2.3.0 just before", with the evidence and what was ruled out.
- **Shows what AI costs.** Spending, tokens, speed, budgets and failures by person, team, key and model, on dashboards you can edit.
- **Opens every AI call.** Cached tokens, the split of the cost, time to the first word, and the tools used with it.
- **Needs no code changes.** One command in front of the one that starts your app. LiteLLM connects from the page, with an address and a key.
- **Keeps no prompts.** Questions, answers, API keys and passwords are removed before anything is written.

> [!WARNING]
> **Early.** Don't rely on it for anything that matters yet. It listens on this machine only and has no users or
> passwords. It is written in [Blood](https://blood-lang.org), which is itself pre-alpha.

[![The film: red blood cells queue behind a clot. "then one gets stuck."](docs/images/film.webp)](https://github.com/ayoub-bahadda/TraceBlood/releases/download/v0.1.0/traceblood-film.mp4)

<p align="center"><a href="https://github.com/ayoub-bahadda/TraceBlood/releases/download/v0.1.0/traceblood-film.mp4">The film</a>, 29 seconds with music. Written in Blood too, with <a href="https://github.com/anomalyco/bloodshot">Bloodshot</a>.</p>

## Quick start

macOS on Apple silicon, or Linux from about 2022 on:

```sh
curl -fsSL https://raw.githubusercontent.com/ayoub-bahadda/TraceBlood/main/install.sh | sh
traceblood
```

This opens <http://localhost:4318>. There, **connect** adds a LiteLLM by its address and a key. To watch a Python app,
start it with TraceBlood in front:

```sh
traceblood run -- python app.py
```

`traceblood login on` starts it at every login. To build it yourself, see [Contributing](CONTRIBUTING.md).

![A slow database: the map shows the clot, and the page says why](docs/images/incident.webp)

No app at hand? Use [`examples/app.py`](examples/app.py). `run` works with Python 3.10 or newer. The first time, it
fetches OpenTelemetry into `~/.traceblood/python`; your app and its packages are not changed. If tracing can't
start, the app starts without it. Any program that sends OpenTelemetry traces over HTTP (protobuf) works too.

## AI usage with LiteLLM

![The AI usage dashboard: cost, calls, tokens, failures, by model and person](docs/images/dashboard.webp)

**Anywhere:** open **connect**, paste the address and a key that may read spend logs. TraceBlood reads the last 30 days,
then new calls every ten seconds, and goes on by itself after a restart.

**On the same machine**, LiteLLM can also send its calls, and then TraceBlood can say why the gateway got slow. Add
`callbacks: ["otel"]` under `litellm_settings`, and start it with:

```sh
OTEL_EXPORTER=http/protobuf OTEL_ENDPOINT=http://127.0.0.1:4318/v1/traces litellm --config config.yaml
```

[docs/litellm.md](docs/litellm.md) has the details: a key that can only read, what is shown for a call, and what is stored.

## How it finds a cause

Every request is split into the time each service spent *itself*, not waiting for others, and every failure is followed
to the place it began. The last 30 seconds are compared with the 15 minutes before, each kind of request only with
itself. The place whose own time or failures grew is the cause, if it explains enough of the change. If nothing does,
TraceBlood says so.

There is no language model and no chance in it. The same requests give the same answer.

## Measured

On an Apple M5, 25 December 2026. Repeat it with `make score`, `make crash`, `make load` and `make many`.

| What | Result |
|---|---|
| Faults named correctly | 12 of 12 runs of 7 kinds, 5 to 7 s after each began. One kind is harmless and must raise no alarm |
| Killed while receiving | macOS: 31 times, 50,442 acknowledged spans. Linux: 11 times, 77,776. None lost, none doubled |
| Load | 5,000 small spans a second for 30 s: all accepted, half within 5 ms, 99% within 151 ms, 48 MB of memory |
| Dashboards | A question over 200,000 calls takes 6 to 22 ms, with 126 MB of memory |
| Agreement with LiteLLM | 495 calls: count, failures, cost and tokens equal its own log exactly |

> [!NOTE]
> Read the first line with care. We wrote both the faults and the engine, and fixed the engine twice after it blamed
> the wrong service. Faults it has never seen will be harder.

## What it can't do yet

- Store logs, or send alerts anywhere. You see an incident when you look.
- Serve a team. There are no users, no passwords and no encryption; it answers this machine only.
- Separate two causes at the same time. It shows the one that hurts more.
- Judge quiet services. It needs 20 earlier requests of a kind before it can call one unusual.
- Know a price LiteLLM doesn't know. Such calls are counted and shown as having no known price.

## Documentation

| | |
|---|---|
| [Guide](docs/guide.md) | The whole application: setup, use, how it works, security and limits |
| [LiteLLM](docs/litellm.md) | Connecting a gateway, and what is stored |
| [Demo](docs/demo.md) | A small shop you can break, and a LiteLLM that costs nothing |
| [Decisions](docs/decisions.md) | What was chosen, and why |
| [Plan](docs/plan.md) | Where this is going |
| [Contributing](CONTRIBUTING.md) | How to build, test and change it |
| [Security](SECURITY.md) | What it protects, and how to report a problem |

## Credits and license

The map of vessels grew from an idea in Blood Code by @decocereus. Licensed under [Apache-2.0](LICENSE).
