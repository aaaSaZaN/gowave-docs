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
const homePages = new Set(['index.html', 'en/index.html']);
const specialRoutes = new Set([...homePages, 'api/index.html']);
for (const [file, page] of pages) {
	assert(!page.hasTryLink, `${file}: unexpected external Try Gowave link`);
	// Splash pages (the two home pages and 404) have no article edge-wave backdrop.
	assert.equal(
		page.background,
		!homePages.has(file) && file !== '404.html',
		`${file}: unexpected background wave state`,
	);
	if (file !== 'api/index.html') assert(page.router, `${file}: missing client router`);
	if (specialRoutes.has(file)) continue;
	assert(page.docsHeading, `${file}: missing the shared documentation heading`);
	assert(!page.homeIntro, `${file}: unexpectedly renders the landing page intro`);
}

// Both landing pages must expose their logo, localized actions, dot-matrix fallback and summary metrics.
for (const prefix of ['', 'en/']) {
	const home = pages.get(`${prefix}index.html`);
	assert(home, `${prefix}index.html: missing landing page`);
	assert(home.ids.has('_top'), `${prefix}index.html: missing accessible heading`);
	for (const anchor of [
		'install',
		'migration',
		'home-workflow-title',
		prefix ? 'why-gowave' : 'почему-gowave',
	]) {
		assert(home.ids.has(anchor), `${prefix}index.html: missing original anchor #${anchor}`);
	}
	const intro = {
		parts: 0,
		actions: [] as string[],
		primaryActions: 0,
		elements: 0,
		wavePaths: 0,
		dots: 0,
		databaseChoices: 0,
		heroCommands: 0,
		metricValues: [] as string[],
		brands: '',
		commands: [] as string[],
	};
	const rewriter = new HTMLRewriter()
		.on('body *', {
			element() {
				intro.elements++;
			},
		})
		.on('[data-gowave-intro] .hero-logo svg path', {
			element() {
				intro.parts++;
			},
		})
		.on('[data-gowave-intro] .wave-art path[d]', {
			element(element) {
				intro.wavePaths++;
				intro.dots += element.getAttribute('d')?.match(/M/g)?.length ?? 0;
			},
		})
		.on('[data-install-terminal] input[name="database"]', {
			element() {
				intro.databaseChoices++;
			},
		})
		.on('.hero-brands', {
			text(chunk) {
				intro.brands += chunk.text;
			},
		})
		.on('[data-gowave-intro] #install [data-install-source]', {
			element() {
				intro.heroCommands++;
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
		.on('[data-gowave-intro] .hero-actions a.hero-cta[href]', {
			element(element) {
				intro.actions.push(element.getAttribute('href') ?? '');
				intro.primaryActions++;
			},
		})
		.on('[data-gowave-intro] .hero-actions a.hero-secondary[href]', {
			element(element) {
				intro.actions.push(element.getAttribute('href') ?? '');
			},
		})
		.on('.home-sheet .metric-value', {
			text(chunk) {
				if (chunk.text.trim()) intro.metricValues.push(chunk.text.trim());
			},
		});
	await rewriter.transform(new Response(Bun.file(`${directory}/${prefix}index.html`))).text();
	assert(intro.parts > 1, `${prefix}index.html: missing the Gowave hero logo paths`);
	assert.equal(intro.primaryActions, 1, `${prefix}index.html: expected one primary hero button`);
	// Local budget for both languages, including the static illustrations.
	assert(
		intro.elements < 600,
		`${prefix}index.html: landing page grew to ${intro.elements} elements`,
	);
	assert.equal(intro.wavePaths, 8);
	assert.equal(intro.databaseChoices, 0);
	assert(intro.dots > 100, `${prefix}index.html: incomplete static dot-matrix artwork`);
	const root = `${base}/${prefix}`;
	for (const path of [
		'install/installer/',
		'overview/comparison/',
		'benchmarks/',
		'migration/remnawave/',
		'migration/pasarguard/',
		'migration/3x-ui/',
	]) {
		assert(home.links.includes(root + path), `${prefix}index.html: missing link to ${path}`);
	}
	const experiment = prefix ? 'experimental-setup' : 'экспериментальная-установка';
	const experimentalLink = new URL(`${root}install/installer/#${experiment}`, site);
	for (const source of ['', 'overview/quick-start/']) {
		const page = pages.get(`${prefix}${source}index.html`);
		const url = new URL(root + source, site);
		assert(
			page?.links.some((link) => new URL(link, url).href === experimentalLink.href),
			`${url.pathname}: missing experimental setup link`,
		);
	}
	for (const label of [
		prefix ? 'Trusted by people who did not trust' : 'Нам доверяют те, кто не доверяет',
		'Google',
		'Microsoft',
		'OpenAI',
		'Anthropic',
	])
		assert(intro.brands.includes(label), `Missing ${label} on ${prefix}index.html`);
	assert.deepEqual(intro.actions, [`${root}overview/quick-start/`, `${root}migration/remnawave/`]);
	const guide = await Bun.file(`src/content/docs/${prefix}overview/quick-start.md`).text();
	const install = guide.match(/^```bash\n([^\n]+)\n```/m)?.[1];
	assert(install, 'Missing installation command in the quick start guide');
	assert.equal(intro.heroCommands, 1);
	assert.deepEqual(intro.commands, [Bun.escapeHTML(install)]);
	const expected = benchmarkData.groups.flatMap((group) => group.rows.map((row) => row.value));
	assert.deepEqual(
		intro.metricValues.map((value) => Number(value.replace(/[,\s]/g, ''))).sort((a, b) => a - b),
		expected.sort((a, b) => a - b),
		`${prefix}index.html: benchmark values differ from benchmarks.json`,
	);
	assert.equal(
		intro.metricValues[0],
		String(benchmarkData.groups.find((g) => g.unit.en === 'MiB')?.rows[0].value),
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
