# Contributing

Thanks for helping. Keep changes small, with one topic per pull request.

## Setup

You need a C compiler, and [Blood](https://blood-lang.org) at the version pinned in `package.blood`. Then:

```sh
git clone https://github.com/ayoub-bahadda/TraceBlood.git
cd TraceBlood
make check test build
```

`make linux` does the same for Linux, in Docker. CI runs it on every pull request.

## Where things are

| | |
|---|---|
| `src/span.blood` | Reads OpenTelemetry, and removes what must not be stored |
| `src/trace.blood` | Sums up a request: who spent the time, where failures began |
| `src/cause.blood` | Finds the cause. Pure: no clock, no disk, no chance |
| `src/fact.blood` | Answers what dashboards ask |
| `src/store.blood` | Everything on disk |
| `src/connect.blood` | Asks LiteLLM for its calls |
| `src/gates.blood` | Remembers the gateways, and keeps asking them |
| `src/server.blood` | The web server and its API |
| `ui/`, `site/` | The app's pages and the website. They share `site/style.css` and `site/organ.js` |
| `lab/` | Demo services, faults and measurements |

## Ground rules

- **Never guess Blood's syntax.** Run `blood guide`.
- **An answer needs a test.** A change to `cause.blood` comes with the case that made it necessary, and `make score` still passes.
- **Acknowledge only what is on disk.** After a change to `store.blood`, run `make crash`.
- **No text people wrote is stored.** New attributes are dropped unless they are known to be harmless.
- **Bright red means the cause,** or the way to it, and nothing else.
- **Claims come with the way to repeat them,** including the results that don't look good.
- **`src/assets.blood` is generated.** Change `ui/` or `site/`, run `make build`, and commit both.
- **Ask first** before adding a dependency.

Add a line under `Unreleased` in `CHANGELOG.md` for anything a user would notice.

## Commits

[Conventional Commits](https://www.conventionalcommits.org): `feat:`, `fix:`, `perf:`, `docs:`, `refactor:`, `test:`, `ci:`, `chore:`.
