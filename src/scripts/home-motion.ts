const ease = 'cubic-bezier(.2,.8,.25,1)';
const settle = 'cubic-bezier(.18,.92,.28,1.22)';

function play(el: Element, frames: Keyframe[], duration: number, delay: number, easing = ease) {
	return el.animate(frames, { duration, delay, easing, fill: 'backwards' });
}

// Resolve the actual length once per run so circles, paths and straight lines use the same reveal.
function trace(el: SVGGeometryElement, from: string, duration: number, delay: number) {
	const length = el.getTotalLength() + 1;
	play(
		el,
		[
			{
				strokeDasharray: `${length} ${length}`,
				strokeDashoffset: length,
				opacity: 0,
				transform: from,
			},
			{ opacity: 1, offset: 0.22 },
			{
				strokeDasharray: `${length} ${length}`,
				strokeDashoffset: 0,
				opacity: 1,
				transform: 'none',
			},
		],
		duration,
		delay,
	);
}

function light(parent: Element, delay: number) {
	const hub = parent.querySelector('[data-hub]');
	if (hub)
		play(
			hub,
			[
				{ opacity: 0, transform: 'scale(0)' },
				{ opacity: 1, transform: 'scale(1.7)', offset: 0.52 },
				{ transform: 'scale(1)' },
			],
			340,
			delay,
		);
}

function assemble(card: HTMLElement) {
	const art = card.querySelector('svg');
	if (!art) return;
	for (const animation of art.getAnimations({ subtree: true })) animation.cancel();

	const connector = art.querySelector('[data-connector]');
	if (connector) {
		play(
			connector,
			[
				{ opacity: 0, transform: 'scaleX(0)' },
				{ opacity: 1, transform: 'scaleX(1)' },
			],
			620,
			card.dataset.feature === 'file' ? 160 : 385,
		);
	}

	if (card.dataset.feature === 'api') {
		for (const path of art.querySelectorAll<SVGPathElement>('[data-stream]')) {
			const row = Number(path.dataset.stream);
			trace(path, `translate(-42px, ${row * 4}px) scaleY(0.1)`, 800, Math.abs(row) * 70);
		}
		light(art, 520);
		const halo = art.querySelector('[data-halo]');
		const pulse = art.querySelector('[data-pulse]');
		if (halo)
			play(
				halo,
				[
					{ opacity: 0, transform: 'scale(.1) rotate(-160deg)' },
					{ opacity: 1, transform: 'none' },
				],
				580,
				610,
				settle,
			);
		if (pulse)
			play(
				pulse,
				[
					{ opacity: 0, transform: 'scale(.3)' },
					{ opacity: 1, offset: 0.18 },
					{ opacity: 0, transform: 'scale(3.8)' },
				],
				610,
				680,
			);
	} else if (card.dataset.feature === 'file') {
		art.querySelectorAll<SVGPathElement>('[data-layer]').forEach((path, i) => {
			const side = i % 2 ? 1 : -1;
			trace(
				path,
				`translate(${side * 74}px,-26px) rotate(${side * 18}deg) scale(.52)`,
				600,
				i * 105,
			);
		});
		light(art, 1030);
	} else {
		for (const cylinder of art.querySelectorAll<SVGGElement>('[data-cylinder]')) {
			const side = Number(cylinder.dataset.cylinder);
			const start = side === 0 ? 0 : 680;
			const body = cylinder.querySelector<SVGPathElement>('[data-body]');
			if (body) trace(body, 'translateY(25px) scaleY(.1)', 550, start + 55);
			cylinder.querySelectorAll('ellipse').forEach((ring, i) => {
				trace(ring, `translate(${side * 28}px,${i * 8 + 9}px) scale(.4)`, 425, start + i * 48);
			});
			light(cylinder, start + 550);
		}
		for (const dot of art.querySelectorAll<SVGCircleElement>('[data-signal]')) {
			play(
				dot,
				[
					{ opacity: 0, transform: 'none' },
					{ opacity: 1, offset: 0.25 },
					{ opacity: 1, offset: 0.85 },
					{ opacity: 0, transform: `translateX(${Number(dot.dataset.signal) * 90}px)` },
				],
				415,
				385,
			);
		}
	}
}

document.addEventListener('astro:page-load', () => {
	if (!document.querySelector('[data-gowave-intro]')) return;
	const reduced = matchMedia('(prefers-reduced-motion: reduce)');
	const observer = new IntersectionObserver(
		(entries) => {
			for (const entry of entries) {
				if (!entry.isIntersecting || !(entry.target instanceof HTMLElement)) continue;
				observer.unobserve(entry.target);
				if (reduced.matches) continue;
				assemble(entry.target);
			}
		},
		{ threshold: 0.35 },
	);
	for (const el of document.querySelectorAll<HTMLElement>('[data-feature]')) {
		observer.observe(el);
		const replay = () => {
			if (reduced.matches) return;
			observer.unobserve(el);
			assemble(el);
		};
		el.addEventListener('pointerenter', (event) => {
			if (event.pointerType === 'mouse') replay();
		});
		el.addEventListener('focus', () => {
			if (el.matches(':focus-visible')) replay();
		});
	}
	let scrollRaf = 0;
	const updateScroll = () => {
		scrollRaf = 0;
		const maxScroll = document.documentElement.scrollHeight - window.innerHeight;
		const progress = maxScroll > 0 ? Math.min(1, Math.max(0, window.scrollY / maxScroll)) : 0;
		document.documentElement.style.setProperty('--gw-scroll', progress.toFixed(4));
	};
	const onScroll = () => {
		if (!scrollRaf && !reduced.matches) scrollRaf = requestAnimationFrame(updateScroll);
	};
	const startScroll = () => {
		updateScroll();
		window.addEventListener('scroll', onScroll, { passive: true });
		window.addEventListener('resize', onScroll, { passive: true });
	};
	const stopScroll = () => {
		if (scrollRaf) {
			cancelAnimationFrame(scrollRaf);
			scrollRaf = 0;
		}
		window.removeEventListener('scroll', onScroll);
		window.removeEventListener('resize', onScroll);
		document.documentElement.style.removeProperty('--gw-scroll');
	};
	if (!reduced.matches) startScroll();

	const stop = () => {
		for (const el of document.querySelectorAll('[data-feature] svg')) {
			for (const animation of el.getAnimations({ subtree: true })) animation.cancel();
		}
	};
	const onReducedChange = () => {
		if (reduced.matches) {
			stop();
			stopScroll();
		} else {
			startScroll();
		}
	};
	reduced.addEventListener('change', onReducedChange);
	document.addEventListener(
		'astro:before-swap',
		() => {
			observer.disconnect();
			reduced.removeEventListener('change', onReducedChange);
			stop();
			stopScroll();
		},
		{ once: true },
	);
});
