# In-Depth Engineering Series

An open-source, interactive computer science & systems engineering platform — **4 complete courses**, **741 deep-dive topics**, **78 guided from-scratch builds**, **64 incident & engineering challenges**, and **real browser-native runtimes** (PostgreSQL 18 WASM, SQLite WASM, a real Linux kernel, Node/TypeScript, and C++20) running statically in the browser with zero servers and zero signups.

**Live platform:** [https://in-depth.vedgupta.in](https://in-depth.vedgupta.in)  
**Repository:** [https://github.com/innovatorved/in-depth](https://github.com/innovatorved/in-depth)  
**License:** [MIT](LICENSE) (code, simulators, labs & tooling) · [CC BY 4.0](LICENSE) (curriculum prose, diagrams & exercises)

---

## Courses

| Course | Path | Scope & Interactive Runtimes |
|---|---|---|
| **System Design In Depth** | [`/system-design/`](https://in-depth.vedgupta.in/system-design/) | **201 topics · 20 builds · 12 SEV-1 incidents · 33 simulators** — Storage engines, Raft consensus, caching, queues, capacity workbench, architecture whiteboard & Code-Lab runtimes. |
| **DSA In Depth** | [`/dsa/`](https://in-depth.vedgupta.in/dsa/) | **180 topics · 22 builds · 18 challenges** — Algorithms, data structures, C++20 invariant traces, KaTeX proofs, graph/DP visualizers, and interactive multi-language coding labs. |
| **SQL & Database Internals** | [`/sql/`](https://in-depth.vedgupta.in/sql/) | **180 topics · 18 builds · 18 challenges** — Relational algebra, MVCC, query planners, B-Tree/WAL internals, **PostgreSQL 18 (PGlite WASM)** (`/sql/postgres/`) and **SQLite WASM + EXPLAIN** studio. |
| **Command Line In Depth** | [`/cmdline/`](https://in-depth.vedgupta.in/cmdline/) | **180 topics · 18 builds · 16 challenges** — POSIX shell internals, pipes, redirection, processes, signals, networking, stepped shell traces, and a **real Linux kernel** (`/cmdline/linux/`). |

Powered by [`@innovatorved/code-lab`](https://github.com/innovatorved/code-lab) (`v0.8.0`, [live Cloud IDE](https://code-lab.vedgupta.in/)) for browser-native Web Worker execution (Node.js, Bun, C++20 Clang/WASI, POSIX shell, and Linux VM).

---

## Highlights

- **Unified portal & cross-course search (`⌘K`)** — Instant search across all 741 topics and 78 build labs, unified light/dark Monochrome Ink & Charcoal design system, cross-course progress tracking, and JSON export/import.
- **Static & zero-backend** — Pre-rendered static HTML with client-side progressive enhancement; deployed to Cloudflare Pages with immutable media (741 narrated MP3 lessons + Linux EROFS image) served from Cloudflare R2 (`media.in-depth.vedgupta.in`).
- **Permissively open source** — Code under MIT, educational content under CC BY 4.0. No accounts, paywalls, or telemetry walls.

---

## Monorepo Architecture

```text
in-depth/
├── portal/            # Root landing portal (/) and unified 404
├── courses/
│   ├── system-design/ # Course data, simulators, landing, assets
│   ├── dsa/           # Course data, simulators, landing, assets
│   ├── sql/           # Course data, simulators, PG18 labs, landing, assets
│   └── cmdline/       # Course data, simulators, Linux image metadata, landing, assets
├── shared/            # Shared engine (JS), Monochrome design system (CSS), vendored runtimes
├── tools/             # Unified SSG build, vendor sync, search index, sitemap, validation
├── tests/             # Course & monorepo E2E / lab verification suites
└── dist/              # Generated static output deployed to Cloudflare Pages
```

---

## Running Locally

Requires Node.js 20+:

```bash
git clone https://github.com/innovatorved/in-depth.git
cd in-depth
npm install
npm run build
npm run dev
```

Then open `http://localhost:8000`.

### Maintainer Scripts

```bash
# Sync vendored runtimes (code-lab, KaTeX, PGlite, sql.js, CodeMirror 6)
npm run sync-vendor

# Full production build into dist/ (vendor sync, SSG, search index, sitemap, asset stamps)
npm run build

# Validate curriculum schema, rendered HTML, links, and asset stamps
npm test
npm run stamp:check
```

---

## Companion Project

- **[`@innovatorved/code-lab`](https://code-lab.vedgupta.in/)** ([GitHub](https://github.com/innovatorved/code-lab)) — Standalone browser IDE, POSIX shell, and WebAssembly runtime powering the build labs.

---

## License

- **Code, Simulators, Build Labs & Tooling:** [MIT License](LICENSE) © 2024–2026 [Ved Gupta](https://vedgupta.in).
- **Curriculum Prose, Diagrams & Educational Content:** [Creative Commons Attribution 4.0 International (CC BY 4.0)](LICENSE) © 2024–2026 [Ved Gupta](https://vedgupta.in).
