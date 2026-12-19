import { nextWavePaint } from '../lib/wave';

// Keep the last frame on the same pixel grid. CSS tiles round fractional pitches
// differently in WebKit, so switching back to the fallback would shift the dots.
function createMatrix() {
	const canvas = document.createElement('canvas');
	const ctx = canvas.getContext('2d');
	let raf = 0;

	function render(grid: HTMLElement, duration: number) {
		cancelAnimationFrame(raf);
		const width = grid.getBoundingClientRect().width;
		const fill = grid.firstElementChild;
		if (!width || !ctx || !fill) return;
		const share = Number(grid.dataset.share);
		const columns = width < 440 ? 48 : 72;
		const rows = columns / 6;
		const dpr = Math.min(2, window.devicePixelRatio || 1);
		const colors = [getComputedStyle(grid).color, getComputedStyle(fill).color];
		canvas.width = Math.round(width * dpr);
		canvas.height = Math.round(canvas.width / 6);
		ctx.setTransform(canvas.width / columns, 0, 0, canvas.height / rows, 0, 0);
		const start = performance.now();
		let deadline = 0;

		const frame = (now: number) => {
			const t = duration ? Math.min(1, Math.max(0, now - start) / duration) : 1;
			if (t < 1) {
				raf = requestAnimationFrame(frame);
				const next = nextWavePaint(now, deadline);
				if (next === undefined) return;
				deadline = next;
			}
			ctx.clearRect(0, 0, columns, rows);
			for (let i = 0; i < columns; i++) {
				const x = i + 0.5;
				const u = x / columns;
				const drift = Math.min(1, Math.max(0, 1 - t * 1.5 + u * 0.5)) ** 3;
				const crest = (0.5 + Math.sin(u * 7 - t * 3) * 0.3) * rows;
				ctx.fillStyle = colors[Number(u < share)];
				ctx.beginPath();
				for (let j = 0; j < rows; j++) {
					const y = j + 0.5;
					const cy = y + (crest + (y - rows / 2) * 0.28 - y) * drift;
					ctx.moveTo(x + 0.24, cy);
					ctx.arc(x, cy, 0.24, 0, 2 * Math.PI);
				}
				ctx.fill();
			}
		};
		frame(start);
		if (canvas.parentElement !== grid) grid.append(canvas);
	}

	return { render, stop: () => cancelAnimationFrame(raf) };
}

document.addEventListener('astro:page-load', () => {
	const picker = document.querySelector<HTMLFieldSetElement>('.comparison fieldset');
	if (!picker) return;
	const panels = document.querySelectorAll<HTMLElement>('.comparison figure');
	if (!panels.length) return;
	const reduced = matchMedia('(prefers-reduced-motion: reduce)');
	// Reuse one surface per series when switching metrics.
	const matrices = Array.from(
		{ length: panels[0].querySelectorAll('.matrix').length },
		createMatrix,
	);
	const show = () => {
		const choice = picker.querySelector<HTMLInputElement>('input:checked')?.value;
		panels.forEach((panel, i) => {
			panel.hidden = i !== Number(choice);
		});
	};
	const draw = (duration = 0) => {
		const active = document.querySelectorAll<HTMLElement>(
			'.comparison figure:not([hidden]) .matrix',
		);
		active.forEach((grid, i) => {
			matrices[i].render(grid, reduced.matches ? 0 : duration);
		});
	};
	const refresh = () => draw();
	const observer = new IntersectionObserver(
		(entries) => {
			for (const entry of entries) {
				if (!entry.isIntersecting) continue;
				observer.unobserve(entry.target);
				if (entry.target.matches('.flow')) entry.target.classList.add('arrived');
				else draw(950);
			}
		},
		{ threshold: 0.2 },
	);
	show();
	picker.hidden = false;
	const chart = document.querySelector('.comparison figure:not([hidden]) dl');
	const flow = document.querySelector('.flow');
	if (chart) observer.observe(chart);
	if (flow) observer.observe(flow);
	picker.addEventListener('change', () => {
		if (chart) observer.unobserve(chart);
		show();
		draw(450);
	});
	const theme = new MutationObserver(refresh);
	theme.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
	const restore = () => {
		show();
		draw();
	};
	window.addEventListener('pageshow', restore);
	window.addEventListener('resize', refresh);
	reduced.addEventListener('change', refresh);
	document.addEventListener(
		'astro:before-swap',
		() => {
			observer.disconnect();
			theme.disconnect();
			for (const matrix of matrices) matrix.stop();
			window.removeEventListener('pageshow', restore);
			window.removeEventListener('resize', refresh);
			reduced.removeEventListener('change', refresh);
		},
		{ once: true },
	);
});
