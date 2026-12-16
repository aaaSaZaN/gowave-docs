import { swapFunctions } from 'astro:transitions/client';

document.addEventListener('change', (event) => {
	const select = event.target;
	if (!(select instanceof HTMLSelectElement) || !select.matches('starlight-lang-select select'))
		return;

	try {
		localStorage.setItem('gowave-locale', select.value.startsWith('/en/') ? 'en' : 'ru');
	} catch {
		// Starlight can still navigate without saving the preference.
	}
});

// Only the article, its outline and page metadata change between documentation routes.
// Retaining the surrounding DOM also retains the search index, sidebar scroll and resize state.
document.addEventListener('astro:before-swap', (event) => {
	// Use the live article fade only. Closing the mobile menu can also invalidate
	// the browser's full-page snapshot when the viewport changes.
	event.viewTransition.ready.catch((error: unknown) => {
		if (!(error instanceof DOMException && error.name === 'AbortError')) throw error;
	});
	event.viewTransition.skipTransition();

	const next = event.newDocument;
	const theme = document.documentElement.dataset.theme;
	if (theme) next.documentElement.dataset.theme = theme;
	for (const menu of document.querySelectorAll<HTMLElement>(':popover-open')) menu.hidePopover();
	document.querySelector<HTMLDialogElement>('site-search dialog[open]')?.close();

	const current = document.querySelector('[data-has-sidebar] .main-frame');
	const incoming = next.querySelector('[data-has-sidebar] .main-frame');
	if (incoming && event.navigationType !== 'traverse')
		incoming.querySelector('main')?.setAttribute('data-enter-article', '');
	if (!current || !incoming) {
		// Pagefind initializes on DOMContentLoaded. Keep its original instance on home transitions.
		next.querySelector('.site-search')?.replaceChildren();
		return;
	}
	event.swap = () => {
		swapFunctions.deselectScripts(next);
		for (const attr of ['data-docs-sidebar-collapsed', 'style']) {
			const value = document.documentElement.getAttribute(attr);
			if (value !== null) next.documentElement.setAttribute(attr, value);
		}
		swapFunctions.swapRootAttributes(next);
		swapFunctions.swapHeadElements(next);
		current.replaceWith(incoming);
		for (const selector of ['.top-level', '.site-links']) {
			const active = next.querySelector<HTMLAnchorElement>(`${selector} a[aria-current]`);
			for (const link of document.querySelectorAll<HTMLAnchorElement>(`${selector} a`)) {
				if (active && link.pathname === active.pathname) {
					link.ariaCurrent = active.ariaCurrent;
					let group = link.closest('details');
					while (group) {
						group.open = true;
						group = group.parentElement?.closest('details') ?? null;
					}
				} else link.removeAttribute('aria-current');
			}
		}
		const options = next.querySelectorAll<HTMLOptionElement>('starlight-lang-select option');
		document
			.querySelectorAll<HTMLOptionElement>('starlight-lang-select option')
			.forEach((option, i) => {
				if (options[i]) option.value = options[i].value;
			});
	};
});
