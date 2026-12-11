import { waapi } from 'animejs';

const motion = matchMedia('(prefers-reduced-motion: reduce)');
const blockSelector = [
	'.sl-markdown-content :is(.starlight-aside, .card, .sl-link-card)',
	'.home-topics > li',
	'[data-gowave-intro] .hero-actions',
].join(', ');
const main = document.querySelector('main');
const blocks = Array.from(main?.querySelectorAll<HTMLElement>(blockSelector) ?? []).filter(
	(block) => !block.parentElement?.closest(blockSelector),
);

function connectScrollReveal() {
	if (motion.matches || !blocks.length || !('IntersectionObserver' in window)) return;

	const edge = Math.min(72, Math.round(window.innerHeight * 0.11));
	const headerBottom =
		document.querySelector('.page > .header')?.getBoundingClientRect().bottom ?? 0;
	const dimmedOpacity = 0.28;
	const seen = new WeakSet<HTMLElement>();
	const active = new Map<HTMLElement, ReturnType<typeof waapi.animate>>();

	const observer = new IntersectionObserver(
		(entries) => {
			for (const { target, isIntersecting, boundingClientRect } of entries) {
				if (!(target instanceof HTMLElement)) continue;

				const first = !seen.has(target);
				seen.add(target);
				const focused = target.matches(':focus-within, :target, :has(:target)');
				const onScreen =
					boundingClientRect.bottom > headerBottom && boundingClientRect.top < window.innerHeight;
				if (first && onScreen) continue;

				active.get(target)?.revert();
				active.delete(target);
				if (focused || first || !onScreen || !isIntersecting) continue;

				active.set(
					target,
					waapi.animate(target, {
						opacity: [dimmedOpacity, 1],
						duration: 180,
						ease: 'inOutSine',
						onComplete(animation) {
							animation.revert();
							active.delete(target);
						},
					}),
				);
			}
		},
		// Wait until the block reaches the readable part of the viewport.
		{ rootMargin: `-${headerBottom + edge}px 0px -${edge}px` },
	);

	const keepFocusedVisible = ({ target }: FocusEvent) => {
		if (!(target instanceof Element)) return;
		for (const [block, animation] of active) {
			if (!block.contains(target)) continue;
			animation.revert();
			active.delete(block);
		}
	};
	main?.addEventListener('focusin', keepFocusedVisible);

	for (const block of blocks) observer.observe(block);
	return () => {
		observer.disconnect();
		main?.removeEventListener('focusin', keepFocusedVisible);
		for (const animation of active.values()) animation.revert();
		for (const block of blocks) block.removeAttribute('data-reveal-dimmed');
	};
}

let disconnect = connectScrollReveal();
function stop() {
	disconnect?.();
	disconnect = undefined;
}
function restart() {
	stop();
	disconnect = connectScrollReveal();
}

motion.addEventListener('change', restart);
window.addEventListener('resize', restart);
window.addEventListener('pagehide', stop);
window.addEventListener('pageshow', (event) => {
	if (event.persisted) restart();
});
window.addEventListener('beforeprint', stop);
window.addEventListener('afterprint', restart);
