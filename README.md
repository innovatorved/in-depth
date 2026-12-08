# In-Depth

Open-source interactive guides for computer science and systems engineering, hosted at [in-depth.vedgupta.in](https://in-depth.vedgupta.in/).

## Courses

- [System Design](https://in-depth.vedgupta.in/system-design/) - 201 topics, 20 builds, 12 incident challenges, and architecture simulators.
- [Data Structures & Algorithms](https://in-depth.vedgupta.in/dsa/) - 180 topics, 22 builds, 18 challenges, visualizers, and C++20/JS coding labs.
- [SQL & Database Internals](https://in-depth.vedgupta.in/sql/) - 180 topics, 18 builds, 18 challenges, SQLite WASM playground, and PostgreSQL 18 (PGlite) labs.
- [Command Line](https://in-depth.vedgupta.in/cmdline/) - 180 topics, 18 builds, 16 challenges, shell traces, and a browser Linux environment.

The browser sandboxes are powered by [@innovatorved/code-lab](https://github.com/innovatorved/code-lab).

## Repository Layout

```text
portal/     Root landing page and 404 page
courses/    Course content, simulators, and assets (system-design, dsa, sql, cmdline)
shared/     Shared client scripts, styles, design tokens, and vendored runtimes
tools/      Static site generator, asset stamping, search index, and validation scripts
tests/      Test suites
dist/       Build output (generated)
```

## Local Development

Requires Node.js 20 or later.

```bash
git clone https://github.com/innovatorved/in-depth.git
cd in-depth
npm install
npm run build
npm run dev
```

Open `http://localhost:8000` in your browser.

### Scripts

- `npm run build` - Sync vendored packages and build the static site into `dist/`.
- `npm run dev` - Serve `dist/` locally on port 8000.
- `npm test` - Validate course data and prerendered HTML output.
- `npm run stamp:check` - Verify asset cache-busting hashes are up to date.

## License

Code and tooling are licensed under the [MIT License](LICENSE). Educational prose and diagrams are licensed under [CC BY 4.0](LICENSE).
