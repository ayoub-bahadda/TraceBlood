# TraceBlood

**Something broke. It tells you what, and why.**

TraceBlood follows requests through your Python services, learns what is normal, and names the cause when
that changes. One program, nothing else to run. Your data stays on your machine.

> [!WARNING]
> Early. Don't use it for anything that matters yet. It listens only on this machine, has no users or
> passwords, and is written in [Blood](https://blood-lang.org), which is itself pre-alpha.

## Try it

You need the Blood toolchain (0.0.21) and a C compiler.

```sh
make build
build/traceblood serve            # then open http://localhost:4318
build/traceblood run -- python app.py
```

`run` attaches OpenTelemetry to the app without changing the app or its packages. The first run fetches
OpenTelemetry into `~/.traceblood/python`. If anything about tracing goes wrong, the app starts without it.
Any other program that sends OpenTelemetry traces over HTTP (protobuf) works too.

### With the demo shop

Six small services, and faults you can switch on:

```sh
build/traceblood serve --now 15 --before 120
lab/shop/shop.sh                          # in a second terminal; wait two minutes
touch /tmp/shop-faults/slow-database      # in a third; rm it to repair the shop
```

Also: `slow-code`, `loop`, `rate-limit`, `bad-deploy`, `crash`, and `busy`, which is harmless.

## How it finds a cause

Every request is split into the time each service spent *itself*, not waiting for others, and every failure
is followed to the place it began. Requests of the last 30 seconds are compared with those of the 15 minutes
before, each kind only with itself. The place whose own time or failures grew is the cause, if it explains
enough of the change. If not, TraceBlood says that it doesn't know.

There is no model and no chance in it: the same requests give the same answer, with its reasons.

## What was measured

On an Apple M5, 25 December 2026. Repeat it with `make score`, `make crash` and `make load`.

| | |
|---|---|
| Faults named correctly | 12 of 12 runs of 7 kinds, 5 to 7 s after each began. One kind is harmless and must raise no alarm |
| Killed while receiving | macOS: 31 times, 50,442 acknowledged spans. Linux: 11 times, 77,776. 0 lost, 0 doubled |
| Load | 5,000 small spans a second for 30 s: all accepted, half within 5 ms, 99% within 151 ms, 48 MB of memory |
| Program size | 2.2 MB |

**Read the first line with care.** We wrote both the faults and the engine, and fixed the engine twice after it
blamed the wrong service. Faults it has never seen will be harder.

## What it can't do yet

- Logs, AI cost, alerts, and history beyond the last 20 minutes on screen. Older requests are kept for 7 days
  and can be opened by address.
- Tell you that a service stopped if nothing calls it any more.
- Separate two causes at the same time. It shows the one that hurts more.
- Python only for `run`, version 3.10 or newer.

## What it stores

Traces, in `~/.traceblood/data`. Prompts, model answers, query strings and anything named like a password are
removed before writing. Database statements are kept, so values written directly into SQL are too.

See [PLAN.md](PLAN.md) for where this is going and [docs/decisions.md](docs/decisions.md) for why it is built
this way. Apache-2.0.
