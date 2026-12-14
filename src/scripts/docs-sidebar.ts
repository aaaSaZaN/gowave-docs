document.addEventListener('astro:page-load', () => {
	const root = document.documentElement;
	const pane = document.querySelector<HTMLElement>('#starlight__sidebar');
	const handle = document.querySelector<HTMLElement>('#docs-sidebar-resize');

	const toggle = document.querySelector<HTMLButtonElement>('#docs-sidebar-toggle');

	if (pane && handle && toggle?.hidden && pane.parentElement) {
		pane.parentElement.append(toggle, handle);
		toggle.hidden = false;
		handle.hidden = false;

		const min = 200;
		const max = 300;
		const key = 'gowave-sidebar-width';
		const collapseKey = 'gowave-sidebar-collapsed';
		const collapseLabel = toggle.getAttribute('aria-label') ?? '';
		let width = max;
		let collapsed = false;
		try {
			const saved = Number(localStorage.getItem(key));
			if (Number.isFinite(saved) && saved >= min && saved <= max) width = saved;
			collapsed = localStorage.getItem(collapseKey) === 'true';
		} catch {
			// Resizing still works when storage is disabled.
		}

		const setWidth = (next: number) => {
			width = Math.max(min, Math.min(max, Math.round(next)));
			root.style.setProperty('--gowave-sidebar-width', `${width / 16}rem`);
			handle.setAttribute('aria-valuenow', String(width));
		};
		const setCollapsed = (next: boolean) => {
			collapsed = next;
			root.toggleAttribute('data-docs-sidebar-collapsed', next);
			toggle.setAttribute('aria-expanded', String(!next));
			const label = next ? (toggle.dataset.expandLabel ?? '') : collapseLabel;
			toggle.setAttribute('aria-label', label);
			toggle.title = label;
		};
		const save = () => {
			try {
				localStorage.setItem(key, String(width));
				localStorage.setItem(collapseKey, String(collapsed));
			} catch {
				// The current document still retains the selected width.
			}
		};
		setWidth(width);
		setCollapsed(collapsed);
		toggle.addEventListener('click', () => {
			setCollapsed(!collapsed);
			save();
		});

		let grab:
			| { pointer: number; x: number; width: number; scale: number; collapsed: boolean }
			| undefined;
		handle.addEventListener('pointerdown', (event) => {
			if (event.button !== 0 || grab) return;
			handle.focus({ preventScroll: true });
			handle.setPointerCapture(event.pointerId);
			grab = {
				pointer: event.pointerId,
				x: event.clientX,
				width,
				collapsed,
				scale: Number.parseFloat(getComputedStyle(root).fontSize) / 16,
			};
			root.dataset.resizingDocsSidebar = '';
		});
		handle.addEventListener('pointermove', (event) => {
			if (!grab || grab.pointer !== event.pointerId) return;
			const delta = (event.clientX - grab.x) / grab.scale;
			if (grab.collapsed && delta < 28) {
				setCollapsed(true);
				return;
			}
			const next = (grab.collapsed ? min - 28 : grab.width) + delta;
			const shouldCollapse = next < min - 34;
			setCollapsed(shouldCollapse);
			if (!shouldCollapse) setWidth(next);
		});
		handle.addEventListener('lostpointercapture', (event) => {
			if (grab?.pointer !== event.pointerId) return;
			grab = undefined;
			delete root.dataset.resizingDocsSidebar;
			save();
		});
		handle.addEventListener('keydown', (event) => {
			const next: Record<string, number> = {
				ArrowLeft: width - 10,
				ArrowDown: width - 10,
				ArrowRight: width + 10,
				ArrowUp: width + 10,
				Home: min,
				End: max,
			};
			if (!Object.hasOwn(next, event.key)) return;
			event.preventDefault();
			if (collapsed && (event.key === 'ArrowLeft' || event.key === 'ArrowDown')) return;
			setCollapsed(false);
			setWidth(next[event.key]);
			save();
		});
		handle.addEventListener('dblclick', () => {
			setCollapsed(false);
			setWidth(max);
			save();
		});
	}
});
