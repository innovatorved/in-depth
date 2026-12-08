# Security Policy

## Supported Versions

`in-depth` (the In-Depth Engineering Series) is deployed continuously from the `main` branch to `https://in-depth.vedgupta.in`. Security fixes are applied directly to `main`.

## Architecture & Threat Surface

- The platform is a static client-side site with **no server-side database, user accounts, or secret credentials**.
- Interactive labs execute client-side inside sandboxed browser environments (`@innovatorved/code-lab` Web Workers, SQLite 3 WASM, PostgreSQL 18 via PGlite, and the browser Linux runtime).
- Strict response headers (`Content-Security-Policy`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`, `Referrer-Policy`, `Permissions-Policy`, and `Strict-Transport-Security`) are enforced via `_headers`.

## Reporting a Vulnerability

If you discover a security issue (such as an XSS vector in lesson/simulator rendering, CSP bypass, or sandbox escape):

1. **Please do not open a public GitHub issue.**
2. Report it privately via [GitHub Private Vulnerability Reporting](https://github.com/innovatorved/in-depth/security/advisories/new).
3. Include a minimal reproduction URL or payload and expected vs. actual behavior.

We aim to acknowledge reports within 72 hours and publish a fix promptly.
