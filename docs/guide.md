# TraceBlood: application and solution guide

TraceBlood shows what your AI calls cost and who makes them, and names the cause when a service gets slow or fails.
This guide covers the problem, the solution, how to set it up, how to use it, how it works inside, and what it can't do.

Version 0.1.0, early. For one person on one machine.

## 1. In short

**The problem.** Teams call AI models from many apps. The bill comes as one amount, so nobody sees which person, team or
app spent it. And when an answer is slow or fails, it is unclear whether the model, a tool, a database or the app is at fault.

**The solution.** One program that collects every AI call and every request, stores them on your machine, and answers
three questions:

| Question | Where |
|---|---|
| What is broken, and why? | **Now**: a live map of the services, with the cause marked and explained |
| What does AI cost, and who uses it? | **Dashboards**: cost, tokens, speed, budgets and failures |
| What happened in this one request? | **Requests**: every step or call, with its details |

**What makes it different**

- Apps don't need code changes.
- Questions sent to a model and its answers are not stored.
- The cause is found by fixed rules, not by a language model. The same data gives the same answer.
- There is no database or other service to install next to it.

## 2. The solution at a glance

![Architecture: apps and LiteLLM on the left, TraceBlood in the middle, its three pages on the right](images/architecture.svg)

LiteLLM is a gateway: apps call it, and it calls Claude, Gemini, GPT and others. Every call through it is recorded in the
same way, so connecting the gateway covers all apps and models behind it. A call that goes straight to a provider,
around LiteLLM, is only seen if the app making it is watched too.

**Example.** An app builder such as Retool uses LiteLLM for its AI. Once TraceBlood is connected to that LiteLLM, each AI
step shows its model, tokens, cost and duration, and the tools LiteLLM ran for it. Nothing changes in the app builder.

## 3. Install

You need macOS on Apple silicon, or Linux from about 2022 on.

```sh
curl -fsSL https://raw.githubusercontent.com/ayoub-bahadda/TraceBlood/main/install.sh | sh
traceblood
```

The program goes to `~/.local/bin`. The same command updates it. [Contributing](../CONTRIBUTING.md) says how to build it
yourself.

This opens <http://localhost:4318>. The page stays empty until something is connected. If it is already running, the
same command only opens the page.

## 4. Connect your data

Use one way per source. A gateway connected in two ways would have its calls counted twice.

### LiteLLM on the same machine

It sends its calls. In LiteLLM's `config.yaml`:

```yaml
litellm_settings:
  callbacks: ["otel"]
```

Then start it with:

```sh
OTEL_EXPORTER=http/protobuf \
OTEL_ENDPOINT=http://127.0.0.1:4318/v1/traces \
litellm --config config.yaml
```

If LiteLLM runs in Docker, write `host.docker.internal` instead of `127.0.0.1`.

### LiteLLM in the cloud

Open **connect**, paste the gateway's address and a key, and press the button. TraceBlood fetches the last 30 days, then
new calls every ten seconds. The list below the form shows whether it works, and what is wrong if not. After a restart it
goes on by itself from where it stopped. The gateway needs its database.

Use a key that can only read the spend log, not the master key. [The LiteLLM guide](litellm.md) shows how to make one.

### A Python app

Put TraceBlood in front of the usual command. It needs Python 3.10 or newer, and TraceBlood running:

```sh
traceblood run -- python app.py
traceblood run --name shop -- python -m uvicorn app:app
```

The first time, it downloads OpenTelemetry into `~/.traceblood/python`. The app and its packages are not changed. If
tracing can't start, the app starts without it.

AI calls are seen when the app uses the libraries of OpenAI or Anthropic. Google Gemini, OpenAI Agents and LangChain are
set up the same way but not tested yet. The cost of these calls is not known; LiteLLM is the only source that reports it.

### Anything else

Any program that sends OpenTelemetry traces over HTTP as protobuf works; use the address
`http://127.0.0.1:4318/v1/traces`. AI calls can also be sent as JSON, see [the API](#8-api).

## 5. Use it

### Now

![An incident: the database is marked as the cause, with the reasons below](images/incident.webp)

Everything that is linked is drawn here. Each service, database and AI provider is an organ, and the vessels between them
are calls. For a gateway whose calls are fetched, the map goes from who called it to the provider, the model, and the tools it ran.

Choose the time, from **live** to 30 days, and one service or all of them. Without a choice, it is the shortest time with
something in it. Click an organ for its calls, average time, errors and cost, and a link to them. Up to six callers, models and
tools of a gateway are shown by name, and the rest are added up. Requests are counted by whole hours, except in live.

When requests get worse:

- the **cause** and the way to it turn bright red
- the headline says what happened, for example "sqlite is answering slowly. web is waiting for it."
- **why** lists the evidence, and **ruled out** what it is not
- the requests that show the problem can be opened

Earlier incidents stay listed. Causes are only named for whole requests. A list of calls fetched from a gateway shows where
calls failed, not why the gateway got slow.

### Dashboards

![The AI usage dashboard](images/dashboard.webp)

Two are built in: **AI usage** and **Requests**. The period goes from 15 minutes to 30 days. Click a name, such as a
person or a model, to see only that.

Press **edit** to add, move, resize or remove panels, then **save**. A panel is made of these choices:

| Choice | Options |
|---|---|
| About | AI calls, requests |
| Show as | lines, stacked bars, one number, ranking, list of calls |
| Measure | number, cost, tokens, tokens in, tokens out, failures, share that failed, usual time (median), slow time (95%), budget used |
| Split by | model, provider, person, team, API key, service, request, error, result |
| Only where | any of these fields has a certain value |

Cost, tokens, budgets, models, providers, people, teams and keys exist for AI calls only.

### Requests

For a **request**, you see each step on a time line: which service, how long, and where it failed. For an **AI call**:

- tokens in and out, and how many came from the cache
- what each part cost
- the person, team, API key and program
- the provider, the time to the first word, retries, and the whole error if it failed
- the tools LiteLLM ran for the same question, on the same time line

LiteLLM versions differ in what they report. What is missing is left out.

### Common questions

| You want to know | Do this |
|---|---|
| Who spends the most? | AI usage, panel **who spends** |
| Which calls cost the most? | Requests, **most expensive** |
| Is a key close to its budget? | AI usage, panel **API keys, budget used** |
| Why do calls fail? | AI usage, panel **why calls fail**, then open one |
| Was it the model or a tool? | Open the call and compare the bars |

> **"Not set" as a person** means the gateway wasn't told who asked. Give each person or team their own LiteLLM key, or
> have the app send the `user` field with each call.

## 6. How it finds a cause

1. Every request is split into the time each service spent on *its own* work, not counting time spent waiting for others.
2. Every failure is followed to the place where it began.
3. The last 30 seconds are compared with the 15 minutes before, each kind of request only with itself.
4. The place whose own time or failures grew the most is the cause, if it explains at least 40% of the change. From 70%
   the answer is marked as highly certain.
5. If no place explains enough, TraceBlood says so and names none.

**When is it an incident?**

| | Condition |
|---|---|
| Enough data | at least 8 requests of a kind now, and 20 before |
| Slow | the 95% time is at least 50 ms and 1.5 times higher than before |
| Failing | at least 3 failures, and a failure share at least 5 points higher than before |

It also recognizes a service that calls another far too often, a new version that broke something, and a provider that
refuses calls. The same trouble returning within a minute counts as the same incident.

## 7. Data and security

**What is stored:** times, durations, services, models, tokens, costs, error messages, database statements, tool names,
and the names of people, teams and API keys.

**What is removed before storing:** questions and answers, tool inputs and results, API keys, query strings in web
addresses, and any field whose name suggests a password, cookie or other secret.

> **Check this before using real data.** Error messages and database statements are kept and can contain personal data.
> Names of people are kept too, so treat the data folder as personal data.

| Topic | How it works |
|---|---|
| Place | `~/.traceblood/data`, on your machine. Not encrypted by TraceBlood |
| Time kept | 30 days, or what `--keep` says |
| Crash safety | "Received" is only answered once the data is on disk |
| Access | Only from this machine, at `127.0.0.1`. Pages from other websites are refused |
| Users | None. Whoever can use the machine can read the data |
| Gateway key | In `gateways.json` in the data folder. Only your user can read it, and it is not encrypted. Sent only to that gateway, over HTTPS or on this machine |

Don't put TraceBlood behind a public address: it has no login. To delete everything, stop it and remove the data folder.

## 8. API

The pages use this API, and scripts on the same machine can too. Times in queries are Unix milliseconds.

| Request | Purpose |
|---|---|
| `POST /v1/traces` | Receive OpenTelemetry traces (protobuf, gzip allowed, up to 16 MiB) |
| `POST /api/calls` | Receive AI calls as JSON |
| `GET /api/calls?id=…` | One AI call with its details and tools |
| `GET /api/state` | The map, the open incident and earlier ones |
| `GET /api/traces?service=…&only=failed` | Latest requests; `only` can be `failed` or `slow` |
| `GET /api/traces/{id}` | One request with its steps |
| `GET /api/query?source=calls&measure=cost&by=model&from=…&to=…` | What a panel shows. Filter with `is=field:value` |
| `GET /api/records?source=calls&from=…&to=…&limit=…` | Single calls or requests |
| `GET`, `POST /api/gateways`, `DELETE /api/gateways/{name}` | Connected gateways, without their keys |
| `GET /api/flow?from=…&to=…&service=…` | Who called whom in that time |
| `GET /api/sources` | What is connected, and when it last sent something |
| `GET`, `PUT /api/dashboards`, `DELETE /api/dashboards/{id}` | Saved dashboards |

In queries, costs are in billionths of a dollar, durations in microseconds, and shares in hundredths of a percent.

Sending one call as JSON. `at` and `took` are in **nanoseconds**, and `cost` in billionths of a dollar:

```sh
curl http://127.0.0.1:4318/api/calls -H 'Content-Type: application/json' -d '[{
  "trace": "my-script", "id": "call-1", "at": 1798250000000000000, "took": 900000000,
  "service": "my-script", "model": "claude-sonnet-4-5", "provider": "anthropic", "user": "lea",
  "input": 1200, "output": 300, "cost": 8100000, "priced": true
}]'
```

Set `priced` to `true` when the cost is known. Without it, the call is counted as having no known price.

## 9. Commands

| Command | Option | Meaning | Default |
|---|---|---|---|
| no command | | Start, and open the page | |
| `serve` | `--port` | Port to listen on | 4318 |
| | `--data` | Data folder | `~/.traceblood/data` |
| | `--keep` | Days to keep data | 30 |
| | `--now` | Seconds that count as now | 30 |
| | `--before` | Seconds before that which count as normal | 900 |
| `run` | `--name` | Name of the service | name of the folder |
| | `--version` | Version of the service | from git |
| | `--to` | Where TraceBlood listens | `http://127.0.0.1:4318` |
| `login on` | those of `serve` | Start now and at every login. `login off` ends it | |
| `connect` | `--litellm` | Address of the gateway | required |
| | `--name` | What to call the gateway | `litellm` |
| | `--to` | Where TraceBlood listens | `http://127.0.0.1:4318` |

`connect` does the same as the page of that name, for scripts. It takes the key from the variable `LITELLM_KEY`.

## 10. When something is wrong

| What you see | What to do |
|---|---|
| "can't start … is port 4318 in use?" | Another program uses the port. Choose another with `--port` |
| "another traceblood is using …" | It already runs. Stop it, or give this one its own `--data` |
| "LiteLLM refused the key" | The key may not read spend logs. Make one as in [the LiteLLM guide](litellm.md) |
| "there is no spend log at this address" | The address is wrong, or this LiteLLM has no database |
| "can't reach it" | Check the network and the address. It keeps trying |
| No calls appear | Look at the **connect** page: it lists each source and when it last sent something |
| Calls appear twice | The gateway is connected in both ways. Keep one |
| Calls have no known price | LiteLLM has no price for that model. Add one in LiteLLM |
| No alarm although something failed | There was too little traffic to compare with, or the computer was asleep |

## 11. How well it works

Measured on an Apple M5 on 25 December 2026.

| Test | Result |
|---|---|
| Naming the cause of faults | right in 12 of 12 runs, 5 to 7 s after each fault began |
| Killed while receiving data | 31 times, 50,442 steps confirmed as received: none lost, none doubled |
| Load | 5,000 steps a second for 30 s, all accepted, with 48 MB of memory |
| Dashboards | a question over 200,000 calls takes 6 to 22 ms |
| Compared with LiteLLM's own log | the same count, failures, cost and tokens over 495 calls |

Read the first line with care: the faults were written by the same people as the program. Unknown ones will be harder.

## 12. Limits, and what a team would need

**What it can't do today**

- Send alerts. You see an incident when you look.
- Store logs.
- Show two causes at the same time. It shows the one that hurts more.
- Judge services with little traffic.
- Run on several machines, or hold more than 200,000 AI calls in its dashboards. Older ones drop out of the charts.

**Before a team can use it**

| Needed | Why |
|---|---|
| Login and roles | Today, everyone who reaches it sees everything |
| HTTPS and a server | It only answers its own machine |
| Alerts, for example to Slack or by email | Nobody watches a page all day |
| Backups | The data is on one disk |
| A decision on personal data | Usage per person is shown by name |

None of this is built. [The plan](plan.md) says where the project is going.

## 13. For developers

TraceBlood is written in Blood, with plain JavaScript for its pages and a little C to start programs. Everything is
compiled into one file.

| Part | Job |
|---|---|
| `src/span.blood` | Reads OpenTelemetry and removes what must not be stored |
| `src/trace.blood` | Sums up a request: who spent the time, where failures began |
| `src/cause.blood` | Finds the cause |
| `src/fact.blood` | Answers what dashboards ask |
| `src/flow.blood` | Draws who called whom over hours or days |
| `src/store.blood` | Keeps everything on disk |
| `src/connect.blood` | Fetches calls from LiteLLM |
| `src/gates.blood` | Remembers connected gateways and keeps asking them |
| `src/server.blood` | Web server and API |
| `ui/` | The pages |

`make check test build` checks, tests and builds it. [The demo guide](demo.md) has a small shop you can break on purpose,
[Contributing](../CONTRIBUTING.md) the rules for changes, and [Decisions](decisions.md) the reasons behind the design.

## 14. Words used here

| Word | Meaning |
|---|---|
| Trace | One request with all its steps, across services |
| Span, or step | One piece of work inside a trace, such as a database query |
| Token | The unit AI models count and charge by, a piece of a word |
| Gateway | A program between apps and AI providers. Here: LiteLLM |
| Spend log | LiteLLM's own list of calls and their cost |
| 95% time (p95) | 95 of 100 requests were at least this fast |
| OpenTelemetry (OTLP) | The common standard for sending traces |
