# Contributing to In-Depth

Thank you for helping improve the **In-Depth Engineering Series**! Whether you are fixing a technical inaccuracy, improving a visualizer or simulator, refining a guided build lab, or improving accessibility, contributions are welcome across all four courses (`system-design`, `dsa`, `sql`, `cmdline`).

## Ways to Contribute

1. **Fix factual inaccuracies or typos** in `courses/<course>/data/`.
2. **Improve visualizers, simulators, or exercises** in `courses/<course>/js/` and `courses/<course>/css/`.
3. **Improve shared UI, design tokens, or portal pages** in `shared/` and `portal/`.
4. **Add primary-source citations** backed by academic papers, RFCs, official documentation, or engineering postmortems.

## Local Workflow

Requires [Bun](https://bun.sh) (and Node.js 20+ if running scripts directly).

1. Fork and clone the repository:
   ```bash
   git clone https://github.com/<your-username>/in-depth.git
   cd in-depth
   bun install
   ```
2. Build and preview locally:
   ```bash
   bun run build
   bun run dev
   # Open http://localhost:8000
   ```
3. Run quality gates before opening a pull request:
   ```bash
   bun run test
   bun run stamp:check
   ```

Both commands must pass with `0 errors` and `0 stale files`.

## UI & Accessibility Standards

- Use semantic design tokens from `shared/design-system/tokens.css` rather than hardcoding raw colors.
- Verify changes in both **Light (`#F7F7F5`)** and **Dark (`#0F0F10`)** themes on desktop and mobile widths.
- Keep interactive controls keyboard-accessible with clear labels.

## Licensing of Contributions

By submitting a pull request, you agree that your code contributions are licensed under the [MIT License](LICENSE) and your curriculum/documentation contributions are licensed under [CC BY 4.0](LICENSE).
