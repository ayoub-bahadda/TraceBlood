# Changelog

Follows [Keep a Changelog](https://keepachangelog.com). Nothing has been released yet.

## [Unreleased]

### Added
- `traceblood run` traces a Python app without changing it.
- `traceblood serve` keeps traces on disk and shows them as a live map, a list and a time line.
- Incidents that name the cause of slow and failing requests, with evidence, what was ruled out, and how sure it is.
- Dashboards with charts, rankings and lists that can be added, moved, resized and filtered.
- AI usage from LiteLLM, sent by it or fetched with `traceblood connect`.
- AI calls open with their tokens, cache, cost, timing and the tools used with them.

### Fixed
- Trouble that pauses for a moment is one incident, not several.
- AI calls fetched from a gateway were missing from the requests page.
