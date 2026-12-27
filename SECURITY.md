# Security

## Reporting a problem

Please don't open a public issue. Use **Report a vulnerability** under the repository's *Security* tab.

## What to expect of it

TraceBlood is early software for one person on one machine.

- It listens on `127.0.0.1` only, and answers only pages from its own address. It has no users or passwords, so anyone
  who can use this machine can read what it stores. Don't put it behind a public proxy.
- Questions, answers, query strings, API keys and anything named like a password are removed before writing. Database
  statements and error messages are kept, and may contain values.
- The keys of connected gateways are in `gateways.json` in the data folder, readable by its owner only and not encrypted. The page
  never gets them back. They are not sent unencrypted to another machine. Use a key that can only read spend logs.
- Encryption comes from Blood's own TLS, which has not been audited.
- `run` downloads OpenTelemetry's Python packages from PyPI.
