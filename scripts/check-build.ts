import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import config from '../astro.config.mjs';
import document from '../public/api/openapi.json';
import benchmarkData from '../src/data/benchmarks.json';
import { groupOperations } from '../src/lib/openapi';

const tryUrl = 'https://try.applonelabs.com/';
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
		background: boolean;
		router: boolean;
		hasTryLink: boolean;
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
		background: false,
		router: false,
		hasTryLink: false,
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
					if (element.tagName === 'a' && href === tryUrl) {
						page.hasTryLink = true;
						return;
					}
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
		.on('.expressive-code link[rel="stylesheet"]', {
			element() {
				assert.fail(`${file}: code block styles must be available at article swap`);
			},
		})
		.on('.docs-heading h1', {
			element() {
				page.docsHeading = true;
			},
		})
		.on('meta[name="astro-view-transitions-enabled"]', {
			element() {
				page.router = true;
			},
		})
		.on('.background-waves[aria-hidden="true"] svg path[d]', {
			element() {
				page.background = true;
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
	assert(!page.hasTryLink, `${file}: unexpected external Try Gowave link`);
	assert(page.background, `${file}: missing background wave artwork`);
	if (file !== 'api/index.html') assert(page.router, `${file}: missing client router`);
	if (specialRoutes.has(file)) continue;
	assert(page.docsHeading, `${file}: missing the shared documentation heading`);
	assert(!page.homeIntro, `${file}: unexpectedly renders the landing page intro`);
}

// Both landing pages must expose their logo, localized actions, and benchmark in the static HTML.
for (const prefix of ['', 'en/']) {
	const home = pages.get(`${prefix}index.html`);
	assert(home, `${prefix}index.html: missing landing page`);
	assert(home.ids.has('_top'), `${prefix}index.html: missing accessible heading`);
	for (const anchor of ['home-workflow-title', prefix ? 'why-gowave' : 'почему-gowave']) {
		assert(home.ids.has(anchor), `${prefix}index.html: missing original anchor #${anchor}`);
	}
	const intro = {
		parts: 0,
		actions: [] as string[],
		primaryActions: 0,
		values: [] as string[],
		metrics: 0,
		strands: 0,
		streams: 0,
		layers: 0,
		cylinders: 0,
		brands: '',
		commands: [] as string[],
		comingSoon: '',
	};
	const rewriter = new HTMLRewriter()
		.on('[data-gowave-intro] .hero-logo svg path', {
			element() {
				intro.parts++;
			},
		})
		.on('[data-gowave-intro] .wave-layer svg path[d]', {
			element() {
				intro.strands++;
			},
		})
		.on('[data-feature="api"] svg [data-stream]', {
			element() {
				intro.streams++;
			},
		})
		.on('[data-feature="file"] svg [data-layer]', {
			element() {
				intro.layers++;
			},
		})
		.on('[data-feature="server"] svg [data-cylinder]', {
			element() {
				intro.cylinders++;
			},
		})
		.on('.hero-brands', {
			text(chunk) {
				intro.brands += chunk.text;
			},
		})
		.on('[data-install-source]', {
			element() {
				intro.commands.push('');
			},
			text(chunk) {
				intro.commands[intro.commands.length - 1] += chunk.text;
			},
		})
		.on('.closing [data-try-soon]', {
			text(chunk) {
				intro.comingSoon += chunk.text;
			},
		})
		.on('[data-gowave-intro] .hero-actions a[href]', {
			element(element) {
				intro.actions.push(element.getAttribute('href') ?? '');
			},
		})
		.on('[data-gowave-intro] .hero-actions a.gw-button.primary', {
			element() {
				intro.primaryActions++;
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
	assert(intro.parts > 1, `${prefix}index.html: missing the Gowave hero logo paths`);
	assert(
		intro.comingSoon.includes('Try Gowave') &&
			intro.comingSoon.includes(prefix ? 'Coming soon' : 'Скоро'),
		`${prefix}index.html: missing Try Gowave coming-soon badge below the guides`,
	);
	assert.equal(intro.primaryActions, 1, `${prefix}index.html: expected one primary hero button`);
	assert.equal(intro.strands, 54, `${prefix}index.html: incomplete static wave artwork`);
	assert(
		intro.streams > 1 && intro.layers > 1 && intro.cylinders === 3,
		`${prefix}index.html: incomplete SVG diagrams`,
	);
	for (const label of [
		prefix ? 'Trusted by people who did not trust' : 'Нам доверяют те, кто не доверяет',
		'Google',
		'Microsoft',
		'OpenAI',
		'Anthropic',
	])
		assert(intro.brands.includes(label), `Missing ${label} on ${prefix}index.html`);
	assert.deepEqual(intro.actions, [`${base}/${prefix}overview/quick-start/`]);
	assert(home.links.includes(`${base}/${prefix}migration/remnawave/`));
	const guide = await Bun.file(`src/content/docs/${prefix}overview/quick-start.md`).text();
	const install = guide.match(/^```bash\n([^\n]+)\n```/m)?.[1];
	assert(install, 'Missing installation command in the quick start guide');
	assert.deepEqual(intro.commands, [Bun.escapeHTML(install), Bun.escapeHTML(install)]);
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
