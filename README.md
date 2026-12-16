# Gowave docs

Documentation and landing page for [Gowave](https://github.com/aaaSaZaN/gowave), built with [Astro Starlight](https://starlight.astro.build). Russian is the default locale, English lives under `src/content/docs/en/`.

On entry at `/`, the site uses the first supported browser language (Russian or English) and falls back to Russian. A manual language choice takes precedence on future visits. Direct links to articles and `/en/` keep their language.

Use the Bun version in `package.json` and Node.js 22.23.4 or newer. Bun manages dependencies, scripts and tests; Astro runs on Node.js for compatibility with Pagefind's search index builder.

```bash
bun install --frozen-lockfile
bun run dev        # http://localhost:4321/
bun run lint
bun run typecheck
bun run test
bun run build      # static site in dist/, including the search index
bun run check:build # internal links, hero CTAs, install commands, assets and API coverage
bun run preview     # check the built site, including Pagefind search
```

`bun.lock` pins the dependency tree. Direct dependencies use exact versions. Astro and Starlight provide Markdown/MDX, navigation, localization and search. Images are SVGs served through Astro's passthrough image service; no direct Sharp dependency is needed. Astro still lists Sharp as an optional transitive dependency.

The home pages render the static 54-strand SVG frame at build time and progressively enhance it with a WebGL canvas renderer while visible, including during pointer movement. The cycle lasts 16.5 seconds. Below the hero, the landing pages reveal a subtle coordinate grid, ambient glows and full-width flowing wave contours with scroll parallax; on documentation pages and `/api/`, two smaller waves drift along the page edges.

The Web Animations API assembles the feature diagrams as they enter the viewport, while a WebGL glyph shader assembles code blocks across the landing page and docs. Hovering over a card or focusing it with the keyboard replays the diagram assembly. All motion respects the system preference for reduced motion.

[Astro ClientRouter](https://docs.astro.build/en/guides/view-transitions/) handles navigation between Starlight pages. Article changes preserve the header, search and sidebar while replacing the main panel and its table of contents. The standalone API reference uses regular navigation.

Geist and Geist Mono are bundled locally. The closing landing section displays the upcoming Try Gowave sandbox notice. Keep the command in `InstallCommand.astro` in sync with both quick start guides.

The API reference at `/api/` is rendered from `public/api/openapi.json` by local Astro components with a small browser search script. Press Cmd+K or Ctrl+K to focus the endpoint filter. Request and response schemas are displayed as expandable JSON. To update the contract, run `python3 scripts/sync_openapi.py /path/to/gowave` and rebuild the site.

Pushing to `main` publishes the site to GitHub Pages (`.github/workflows/deploy.yml`). In the repository settings set **Pages → Source** to **GitHub Actions**.

## Benchmark data

`src/data/benchmarks.json` (landing bars) and `src/data/benchmark-tables.json` (benchmarks page) are generated from benchmark results by `scripts/benchmark-data.py` (which takes an unpacked GitHub Actions artifact directory) or `scripts/site_data.py`, which also copies the SVG charts into `public/benchmarks/`. Update the text on the benchmarks pages when the numbers change.
