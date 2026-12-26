# TraceBlood

**The flight recorder for software that AI helps build and run.**
When something breaks, it names the cause and shows the evidence, on data you own.

## Why this could matter

Code is increasingly written by agents, and products increasingly call models. Three things follow:
people debug code they didn't write, failures cross into model providers, and cost becomes a kind of
failure. Existing tools mostly show more charts. TraceBlood gives an answer you can check.

Four promises. A feature that serves none of them is not built.

1. **An answer, not a dashboard.** One incident, one ranked cause, the evidence, the alternatives,
   or "not enough evidence".
2. **Every claim can be checked.** Each piece of evidence is a query you can run yourself. Accuracy is
   measured on a public fault suite, and every release publishes its score, failures included.
3. **Your data stays yours.** Standard Iceberg tables in your own bucket. Uninstall TraceBlood and
   DuckDB, Spark or anything else still reads them.
4. **AI calls are part of the system.** A rate-limited model, a looping agent and a slow database
   compete in the same ranking, with their cost.

### Where it stands among others

| | Already offers | Our opening |
|---|---|---|
| Coroot | eBPF, service map, free community edition | Its AI root cause analysis is in the paid edition |
| OpenObserve | Object storage, LLM observability | Its automated investigation is documented under enterprise |
| SigNoz | OpenTelemetry-native traces, logs, metrics | Data lives in a database you operate |
| Langfuse | LLM traces and cost | Not a view of the whole system |

We don't win on breadth. We win if root cause is **open, explainable and measured**. Re-check this
table before the release; it is from public pages on 2026-12-25.

### Success, six months after the start
- A stranger goes from download to seeing a trace of their own Python app in under 10 minutes.
- On faults we never tuned on, the right cause ranks first in at least 80%, and healthy traffic
  spikes raise no incident.
- Three people we don't know run it for two weeks on something they care about.

## What was verified on 2026-12-25

On macOS with Blood 0.0.21, with throwaway code that is no longer in the repository.

| Claim | Result |
|---|---|
| An unmodified FastAPI app can be traced with one command | Yes, 10 spans over OTLP/HTTP, including a failing request |
| Blood can decode real OTLP traces | Yes, with its own `otel` package. A truncated body is refused, not a crash |
| Decoding is fast enough | 200,000 spans in 96 ms on one M5 core. Decoding only, not the whole pipeline |
| An S3 store we can develop against | RustFS: a second conditional write to the same key is refused, as commits need |

The same spike wrote to Iceberg through iceblood. We no longer use it, so **our own storage is unproven**.
Also not verified: Linux, crashes, concurrency, sustained load.

### Corrections to the first plan
- **MinIO is out.** Its repository is archived and its public Docker image is gone. RustFS (Apache-2.0)
  honours conditional writes, which commits rely on. SeaweedFS is the fallback.
- **Use `otel` and `kv`.** `otel` decodes traces. `kv` is a crash-safe store with a write-ahead log, so
  it can be both our log and our hot store. Don't write either.
- **`otel` has no logs.** We write that decoder on `proto`. It is our main protocol work.
- **iceblood is inspiration only.** We don't run it, depend on it or copy its code. We study its
  published design and write our own. See "Our own storage".

## Scope of v1

In: Python on Linux; traces, logs, AI calls; dashboards (added 25 December 2026); service map; root cause; one node; any S3-compatible store.

Out: metrics, other languages, eBPF, Kubernetes operator, multi-tenancy, clustering,
session replay, OTLP/gRPC. **Also out, and in the first plan: storing prompts and answers.** It is the
largest privacy risk and root cause doesn't need it. Revisit after release.

## Architecture

    Python app + OpenTelemetry   (attached by `traceblood run`)
      -> OTLP/HTTP -> ingest -> kv (durable, then acknowledged; serves recent data)
                                 -> our writer -> Parquet + Iceberg on S3     (from M3)
    CLI / UI / MCP -> query API -> kv (recent) + our reader (history)
    root cause     -> same query API -> incidents

One binary, `traceblood`, and nothing else to run. Until M3 everything lives in `kv` on local disk, so
seeing traces and explaining failures don't wait for the storage work.

### Our own storage

We need far less than a SQL engine. One writer, a few tables whose shape we control, a few questions.

| Piece | Blood has | We write |
|---|---|---|
| Durable store for recent data | `kv` | Key layout |
| Compression, checksums | `std.compress`, `std.crypto` | - |
| Parquet | A reader with limits (`parquet`) | A writer, and reading whole columns |
| Avro, for Iceberg's file lists | - | The small part Iceberg uses |
| Iceberg metadata | - | Append, replace files, expire snapshots |
| S3 | `http` | Request signing; get, put, multipart, list, delete |

**No SQL.** The query API answers fixed questions: a trace by ID, spans or logs by time and filter, words
in logs, totals per service. Anyone who wants SQL points DuckDB or Spark at the tables, which is what
open tables are for. Evidence therefore comes as our own query plus the SQL to check it elsewhere.

Ideas worth learning from iceblood, each to be measured before we adopt it:
- On object storage, round trips cost more than CPU. Ask for everything whose place is known at once.
- Decide what to skip before reading: by day, by file, then by row group.
- Read the columns that filter first, and the wide ones only for rows that survive.
- Files never change, so cache them freely and re-check only the pointer to the newest version.

**Judged by others.** DuckDB and PyIceberg read our tables in tests and must return the same rows. They
are test tools and never ship.

### Decisions
1. **Acknowledge only after a stable sync in `kv`.** When full, return 503 with `Retry-After`.
2. **A watermark splits recent from old.** Each span is served from exactly one side, chosen by its
   batch's commit state. That is what prevents double counting.
3. **Duplicates are removed before writing.** There is one writer, and `kv` keys spans by
   (trace_id, span_id), so a repeat overwrites itself. Each commit records its batch ID: after a crash,
   the writer looks for it and either finishes the clean-up or writes again. A repeat that arrives after
   its first copy was committed is caught by the index in 4.
4. **Finding a trace by ID needs help.** Tables are split by day, and an ID says nothing about its day.
   Keep a trace_id -> day index in `kv` and sort files by trace_id.
5. **Keep nanoseconds as integers** beside the timestamp column. Spans can last a few microseconds.
6. **Cost is computed when read,** from token counts and a price table with effective dates. A price
   correction fixes history. Missing price or tokens show as "unknown", never zero.
7. **`gen_ai.*` goes through one versioned mapping file.** The conventions are still in development.
8. **No LLM decides a cause.** The engine is deterministic: same data, same answer. An LLM may later
   explain an incident, never rank it.

### Tables
`spans`, `logs`, `ai_calls`, `deploys`, `incidents`, `prices`. Partitioned by day where they grow.
Schemas are agreed in M0 and M1, and changed only with approval.

### Root cause, in one paragraph
Build the call graph from spans. Compare each service and endpoint with its own recent past. From the
symptom, follow slow or failing calls to the deepest anomalous dependency. Rank candidates by who
changed first, position in the graph, a recent deploy, new error logs, and provider errors or limits.
Output the cause, confidence, evidence as queries, and what was ruled out.

**It has to beat a simple rule:** "blame the deepest service with errors, otherwise the slowest". If it
doesn't, the rule ships and the engine doesn't.

## Look

After blood-lang.org, with our own mark and artwork: near-black, one red, one monospace typeface, words
stamped in red. In the app, **bright red means the cause or the way to it** and nothing else.

The service map is a body, an idea taken from Blood Code by @decocereus, where a heart feeds the agents at
work. Ours shows health: your app is the heart, calls are vessels, requests are cells, and quiet parts are
dark. A fault looks like what it is. Something slow is a clot with cells piling up behind it, errors burst,
refused calls turn back, and healthy extra traffic only quickens the pulse. The numbers are always written
beside it, so nothing depends on colour or motion.

No fonts, scripts or trackers from other servers.

## Milestones

Changed: root cause moves from fourth to second, and object storage comes after it. It is the reason to exist and the least certain part,
so we learn early whether it works. Each milestone ends with a demo and a decision.

| | Build | Done when | If it fails |
|---|---|---|---|
| **M0 Prove** | The spike, on Linux, as tested code | See below | Stop, choose between options |
| **M1 See** | Launcher, ingest, durable store, trace waterfall | An unmodified FastAPI app shows traces with one command. `kill -9` at every write step loses no acknowledged span | Fix before going on |
| **M2 Explain** | Demo system, 8 faults, service map, first root cause engine | Beats the simple rule on 8 faults. 2 healthy spikes stay silent | Reconsider the project's promise |
| **M3 Keep** | Our Parquet, Iceberg and S3 code. Logs, search, links to traces, retention, compaction | A week of data stays queryable. DuckDB and PyIceberg read the same rows. `kill -9` at every commit step loses and doubles nothing. Logs feed the ranking | Plain Parquet files without Iceberg, or `kv` on local disk only |
| **M4 AI** | AI calls, agent runs, cost, read-only MCP server | Cost per model, team and feature matches a hand-calculated fixture. An agent run reads as one trace | Release without it |
| **M5 Trust** | 20+ faults, packages, docs, security review, benchmarks | The success criteria above | Publish the score anyway |

The MCP server is new. It lets a coding agent ask "what broke?" and get the same evidence a person
gets. Blood has an `mcp` package, and it reuses the query API.

The first plan's week numbers are dropped until M0 and M1 show the real pace.

**Status, 25 December 2026.** M1 and most of M2 work on macOS and Linux: launcher, ingest, durable store, waterfall,
service map, and a root cause engine that is right on all 7 kinds of our own faults. Open from M0: the storage
proof (task 7), the comparison with the official Collector (5) and an hour of sustained load (6). Open from M2:
comparing the engine with the simple rule, and faults written by someone else. From M4, AI calls and their cost
work, on dashboards of your own, for LiteLLM and anything that reports AI calls through OpenTelemetry.

## M0 tasks

M0 answers two questions: does ingest survive crashes, and can we write tables others can read?

1. Repository, pinned toolchain, CI on Linux, `docs/decisions.md`.
2. Repeat the decoding spike in a Linux container, arm64 and x86-64.
3. `POST /v1/traces` in Blood: size limit, gzip, correct OTLP replies.
4. Store in `kv`, then acknowledge. `kill -9` at every step; count lost and doubled spans.
5. Compare 1,000 stored spans with what the official Collector received, field by field.
6. Ten minutes at 1,000 spans/s. Record memory, disk use and delay until visible.
7. **The storage proof, throwaway code:** write one Parquet file from Blood, then one Iceberg table
   around it on RustFS. DuckDB and PyIceberg must read every row back unchanged.
8. Report results, including the bad ones. Propose the `spans` schema and a size for the storage work.

**Done when** 2-6 have recorded results with nothing lost or doubled in 4, and 7 has a clear yes or no.
A "no" in 7 doesn't stop M1 or M2.

## Assumptions still to test

| Assumption | Why it might be false | Tested in |
|---|---|---|
| `otel` keeps nested attribute values | Its value type has no maps, and `gen_ai` messages may use them | M0 |
| `kv` handles our write rate with stable syncs | A sync per batch can be slow on small disks | M0 |
| We can write Parquet and Iceberg that others accept | The formats are strict, and Blood has no writer to start from | M0 |
| Our reader finds an old trace in under a second | Several round trips to the store, and no engine to lean on | M3 |
| One commit a minute stays fast over days | Many small files; compaction must keep up | M3 |
| 80% is reachable without a model | Overlapping faults and missing spans | M2 |
| Launcher overhead is under 5% | Python instrumentation is not free | M1 |

## Risks

1. **Storage is now ours, and it can eat the project.** It is the largest piece of code and not the reason
   anyone will come. Limits: only the table shapes we need, no SQL, no work on speed without a
   measurement, and nothing before M2 is finished except the M0 proof.
2. **Grading our own exam.** Faults we write are faults we solve. Someone else writes the unseen ones,
   and we also run Coroot's public root cause benchmark, which is built on the OpenTelemetry Demo.
3. **A young language.** Blood released five versions in four days. Pin it; upgrade once per milestone, on a
   branch.
4. **Unaudited TLS and crypto.** Signing S3 requests uses Blood's own crypto, and HTTPS to the store its own
   TLS. Bind to localhost. Remote access goes through a standard reverse proxy. The README
   says so at the top.
5. **Telemetry holds secrets.** URLs, SQL and logs carry them. Redact known patterns before writing,
   from M1 on.
6. **One developer.** Every milestone from M1 on is useful by itself, so stopping early leaves something
   real.

## Repository

    package.blood        pinned toolchain and dependencies
    src/                 one namespace per area: run, ingest, store, query, cause, ai, cli
    pkg/                 parquet writer, avro, iceberg, s3: separate packages, usable by others
    ui/                  TypeScript, five screens, no framework unless one is needed
    site/                the public page. Its `style.css` is the look of the app too
    lab/                 demo services, fake model provider, faults, scoring
    docs/                decisions, plan and guides

## Rules

- Blood 0.0.21, the version the spike ran on, until an upgrade is tested. Read `blood guide` before
  writing; never guess syntax.
- Run `blood check` and `blood test` after every change. Small commits, each with its tests.
- Never claim something works without running it. Show the command and the result.
- Ask before adding a dependency, changing scope or changing a table.
- Publish hardware, method and unfavourable results with every number.
- Apache-2.0. Write our own code: learn from iceblood's documents, don't copy its source. If code from
  anywhere is ever copied, keep its notices.
