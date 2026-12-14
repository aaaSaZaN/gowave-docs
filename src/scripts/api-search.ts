import { animate } from 'animejs';
import { matchesSearch } from '../lib/openapi';

const search = document.querySelector<HTMLInputElement>('#api-search');
const method = document.querySelector<HTMLSelectElement>('#api-method');
const reset = document.querySelector<HTMLButtonElement>('#api-reset');
const count = document.querySelector('#result-count');
const empty = document.querySelector<HTMLElement>('#no-results');
const operations = [...document.querySelectorAll<HTMLDetailsElement>('[data-operation]')];
const groups = [...document.querySelectorAll<HTMLElement>('[data-api-group]')];
const links = [...document.querySelectorAll<HTMLElement>('[data-nav-operation]')];
const navigation = [...document.querySelectorAll<HTMLDetailsElement>('[data-nav-group]')];

function filter() {
	const query = search?.value.trim() ?? '';
	const verb = method?.value ?? '';
	const visible = new Set<string>();
	for (const operation of operations) {
		operation.hidden =
			(verb !== '' && operation.dataset.method !== verb) ||
			!matchesSearch(operation.dataset.search ?? '', query);
		if (!operation.hidden) visible.add(operation.id);
	}
	for (const link of links) link.hidden = !visible.has(link.dataset.navOperation ?? '');
	for (const group of groups) {
		group.hidden = !group.querySelector('[data-operation]:not([hidden])');
	}
	for (const group of navigation) {
		const matches = group.querySelectorAll('[data-nav-operation]:not([hidden])').length;
		const badge = group.querySelector('[data-nav-count]');
		if (badge) badge.textContent = String(matches);
		group.hidden = matches === 0;
	}
	if (count) count.textContent = `${visible.size} ${visible.size === 1 ? 'endpoint' : 'endpoints'}`;
	if (empty) empty.hidden = visible.size > 0;
	if (reset) reset.hidden = !query && !verb;
}

function clearFilters() {
	if (search) search.value = '';
	if (method) method.value = '';
	filter();
}

let activeLink: Element | undefined;

function openLinkedOperation() {
	let id: string;
	try {
		id = decodeURIComponent(location.hash.slice(1));
	} catch {
		return;
	}
	activeLink?.removeAttribute('aria-current');
	const target = document.getElementById(id);
	if (!(target instanceof HTMLDetailsElement) || !target.hasAttribute('data-operation')) return;
	if (target.hidden) clearFilters();
	const link = links.find((item) => item.dataset.navOperation === id);
	activeLink = link?.querySelector('a') ?? undefined;
	activeLink?.setAttribute('aria-current', 'location');
	const group = link?.closest<HTMLDetailsElement>('[data-nav-group]');
	if (group) group.open = true;
	target.open = true;
	target.scrollIntoView();
}

const searchRow = search?.closest<HTMLElement>('.api-search-row');
const searchLabel = search?.labels?.[0];
if (searchLabel) searchLabel.hidden = false;
if (searchRow) searchRow.hidden = false;
search?.addEventListener('input', filter);
window.addEventListener('keydown', (event) => {
	if (!(event.ctrlKey || event.metaKey) || event.code !== 'KeyK' || !search) return;
	event.preventDefault();
	search.focus();
	search.select();
});
method?.addEventListener('change', filter);
reset?.addEventListener('click', () => {
	clearFilters();
	search?.focus();
});
window.addEventListener('hashchange', openLinkedOperation);
window.addEventListener('pageshow', filter);
filter();
openLinkedOperation();

const indexToggle = document.querySelector<HTMLButtonElement>('#api-index-toggle');
if (indexToggle) {
	indexToggle.hidden = false;
	indexToggle.addEventListener('click', () => {
		indexToggle.setAttribute('aria-expanded', String(indexToggle.ariaExpanded !== 'true'));
	});
	document.querySelector('#api-index')?.addEventListener('click', (event) => {
		if (
			!(event instanceof MouseEvent) ||
			event.metaKey ||
			event.ctrlKey ||
			event.shiftKey ||
			event.altKey ||
			!(event.target instanceof Element)
		)
			return;
		const link = event.target.closest<HTMLAnchorElement>('a[href^="#"]');
		if (!link) return;
		if (link.hash === location.hash) openLinkedOperation();
		if (getComputedStyle(indexToggle).display !== 'none') {
			indexToggle.setAttribute('aria-expanded', 'false');
			indexToggle.focus({ preventScroll: true });
		}
	});
}

const themePicker = document.querySelector<HTMLSelectElement>('#api-theme');
const colorScheme = matchMedia('(prefers-color-scheme: light)');
if (themePicker) {
	const themeKey = 'starlight-theme';
	const restoreTheme = () => {
		try {
			const stored = localStorage.getItem(themeKey);
			themePicker.value = stored === 'light' || stored === 'dark' ? stored : '';
		} catch {
			themePicker.value = '';
		}
	};
	const applyTheme = () => {
		document.documentElement.dataset.theme =
			themePicker.value || (colorScheme.matches ? 'light' : 'dark');
	};
	restoreTheme();
	applyTheme();
	const label = themePicker.closest('label');
	if (label) label.hidden = false;
	themePicker.addEventListener('change', () => {
		applyTheme();
		try {
			localStorage.setItem(themeKey, themePicker.value);
		} catch {
			// Theme changes still apply to this page with storage disabled.
		}
	});
	colorScheme.addEventListener('change', applyTheme);
	window.addEventListener('pageshow', (event) => {
		if (!event.persisted) return;
		restoreTheme();
		applyTheme();
	});
}

// Keep the large reference page lean. Only tokenize schemas the reader opens.
function highlightSchema(schema: HTMLDetailsElement) {
	const code = schema.querySelector('code');
	if (!code || code.childElementCount) return;
	const json = code.textContent;
	const fragment = document.createDocumentFragment();
	let start = 0;
	for (const match of json.matchAll(/"(?:[^"\\]|\\.)*"/g)) {
		const end = match.index + match[0].length;
		const span = document.createElement('span');
		span.className = json[end] === ':' ? 'json-key' : 'json-string';
		span.textContent = match[0];
		fragment.append(json.slice(start, match.index), span);
		start = end;
	}
	fragment.append(json.slice(start));
	code.replaceChildren(fragment);
}

const reference = document.querySelector('main');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
reference?.addEventListener(
	'toggle',
	(event) => {
		const operation = event.target;
		if (!(operation instanceof HTMLDetailsElement) || !operation.open) return;
		if (operation.classList.contains('schema')) {
			highlightSchema(operation);
			return;
		}
		if (reducedMotion.matches || !operation.hasAttribute('data-operation')) return;
		const body = operation.querySelector('.operation-body');
		if (body) animate(body, { opacity: [0.64, 1], duration: 180, ease: 'outQuad' });
	},
	true,
);

if (navigator.clipboard) {
	document.documentElement.setAttribute('data-api-clipboard', '');
	const status = document.querySelector('#api-copy-status');
	const resets = new WeakMap<HTMLButtonElement, ReturnType<typeof setTimeout>>();
	reference?.addEventListener('click', async (event) => {
		if (!(event.target instanceof Element)) return;
		const button = event.target.closest<HTMLButtonElement>('button[data-api-copy]');
		if (!button) return;
		const link = button.dataset.apiCopy === 'link';
		const text = link
			? button.closest('.operation-actions')?.querySelector<HTMLAnchorElement>('.permalink')?.href
			: button.closest('.schema-code')?.querySelector('code')?.textContent;
		if (!text) return;
		let message = 'Copied';
		try {
			await navigator.clipboard.writeText(text);
		} catch {
			message = 'Copy failed';
		}
		button.textContent = message;
		if (status) status.textContent = message;
		clearTimeout(resets.get(button));
		resets.set(
			button,
			setTimeout(() => {
				button.textContent = link ? 'Copy link' : 'Copy JSON';
				if (status) status.textContent = '';
			}, 1500),
		);
	});
}
