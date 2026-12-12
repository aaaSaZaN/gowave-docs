import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import config from '../astro.config.mjs';
import document from '../public/api/openapi.json';
import benchmarkData from '../src/data/benchmarks.json';
import { groupOperations } from '../src/lib/openapi';

const directory = resolve('dist');
const base = (config.base ?? '').replace(/\/$/, '');
const site = new URL(`${base}/`, config.site);
const files = new Set(await Array.fromAsync(new Bun.Glob('**/*').scan(directory)));
const pages = new Map<
	string,
	{
		ids: Set<string>;
		links: string[];
		operations: number;
		docsHeading: boolean;
		homeIntro: boolean;
	}
>();

for (const file of files) {
	if (!file.endsWith('.html')) continue;
	const page = {
		ids: new Set<string>(),
		links: [] as string[],
		operations: 0,
		docsHeading: false,
		homeIntro: false,
	};
	const rewriter = new HTMLRewriter()
		.on('[id]', {
			element(element) {
				const id = element.getAttribute('id');
				if (id) page.ids.add(id);
			},
		})
		.on(
			'a[href], link[rel="stylesheet"], link[rel="icon"], link[rel="preload"], link[rel="modulepreload"]',
			{
				element(element) {
					const href = element.getAttribute('href');
					if (href) page.links.push(href);
				},
			},
		)
		.on('script[src], img[src]', {
			element(element) {
				const src = element.getAttribute('src');
				if (src) page.links.push(src);
			},
		})
		.on('[data-operation]', {
			element() {
				page.operations++;
			},
		})
		.on('.docs-heading h1', {
			element() {
				page.docsHeading = true;
			},
		})
		.on('[data-gowave-intro]', {
			element() {
				page.homeIntro = true;
			},
		});
	await rewriter.transform(new Response(Bun.file(`${directory}/${file}`))).text();
	pages.set(file, page);
}

assert(pages.size > 0, 'Build contains no HTML pages');
assert(files.has('pagefind/pagefind.js'), 'Search index is missing');
const specialRoutes = new Set(['index.html', 'en/index.html', 'api/index.html']);
for (const [file, page] of pages) {
	if (specialRoutes.has(file)) continue;
	assert(page.docsHeading, `${file}: missing the shared documentation heading`);
	assert(!page.homeIntro, `${file}: unexpectedly renders the landing page intro`);
}

// Both landing pages must expose their logo, localized actions, and benchmark in the static HTML.
for (const prefix of ['', 'en/']) {
	const home = pages.get(`${prefix}index.html`);
	assert(home?.ids.has('_top'), `${prefix}index.html: missing accessible heading`);
	const intro = { parts: 0, actions: [] as string[], values: [] as string[], metrics: 0 };
	const rewriter = new HTMLRewriter()
		.on('[data-gowave-intro] .wordmark svg path', {
			element() {
				intro.parts++;
			},
		})
		.on('[data-gowave-intro] .hero-actions a[href]', {
			element(element) {
				intro.actions.push(element.getAttribute('href') ?? '');
			},
		})
		.on('.bench-home [data-home-metric]', {
			element() {
				intro.metrics++;
			},
		})
		.on('.bench-home [data-home-metric]:not([hidden]) .bench-value', {
			text(chunk) {
				if (chunk.text.trim()) intro.values.push(chunk.text.trim());
			},
		});
	await rewriter.transform(new Response(Bun.file(`${directory}/${prefix}index.html`))).text();
	assert(intro.parts > 1, `${prefix}index.html: missing the Gowave wordmark paths`);
	assert.deepEqual(intro.actions, [
		`${base}/${prefix}overview/quick-start/`,
		`${base}/${prefix}migration/remnawave/`,
	]);
	assert.equal(intro.metrics, benchmarkData.groups.length);
	const memory = benchmarkData.groups.find((group) => group.unit.en === 'MiB');
	assert(memory);
	assert.deepEqual(
		intro.values,
		memory.rows.map(({ value }) => String(value)),
	);
}

const api = pages.get('api/index.html');
assert(api, 'API reference is missing');
assert.equal(api.operations, groupOperations(document).flatMap((group) => group.operations).length);
assert(
	api.links.every((link) => new URL(link, site).origin === site.origin),
	'API reference loads an external resource',
);

let count = 0;
for (const [file, page] of pages) {
	const url = new URL(file.replace(/index\.html$/, ''), site);
	for (const link of page.links) {
		const target = new URL(link, url);
		if (target.origin !== site.origin) continue;
		assert(
			target.pathname.startsWith(site.pathname),
			`${file}: link outside deployment base: ${link}`,
		);
		let path = decodeURIComponent(target.pathname.slice(site.pathname.length));
		if (path === '' || path.endsWith('/')) path += 'index.html';
		else if (files.has(`${path}/index.html`)) path += '/index.html';
		assert(files.has(path), `${file}: missing target: ${link}`);
		const destination = pages.get(path);
		if (target.hash && destination) {
			assert(
				destination.ids.has(decodeURIComponent(target.hash.slice(1))),
				`${file}: missing anchor: ${link}`,
			);
		}
		count++;
	}
}
console.log(
	`Checked ${pages.size} HTML pages, ${count} local links and assets, ${api.operations} API operations and the search index.`,
);
