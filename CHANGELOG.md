# Changelog

Follows [Keep a Changelog](https://keepachangelog.com).

## [Unreleased]

## [0.2.0] - 2026-12-28

### Added
- The first page draws the flow of everything that is linked, also of gateways whose calls are fetched: callers, gateway,
  providers, models and tools.
- It can show the last 24 hours, 7 days or 30 days, and a single service. Before, it was empty after 15 quiet minutes.

## [0.1.0] - 2026-12-27

The first release. Early: for one person on one machine, and not for anything that matters yet.

### Added
- `traceblood run` traces a Python app without changing it.
- `traceblood serve` keeps traces on disk and shows them as a live map, a list and a time line.
- Incidents that name the cause of slow and failing requests, with evidence, what was ruled out, and how sure it is.
- Dashboards with charts, rankings and lists that can be added, moved, resized and filtered.
- AI usage from LiteLLM, sent by it, or fetched after adding it on the connect page or with `traceblood connect`.
- `traceblood` alone starts it and opens the page.
- `traceblood login on` starts it at every login, on macOS and Linux with systemd.
- AI calls open with their tokens, cache, cost, timing and the tools used with them.

### Fixed
- Calls made with the OpenAI library in a Python app arrive as AI calls again. A newer helper package had broken its tracer.
- After the computer slept for more than 15 minutes, calls fetched from a gateway could be missing.
- Trouble that pauses for a moment is one incident, not several.
- AI calls fetched from a gateway were missing from the requests page.
