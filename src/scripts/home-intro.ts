import { animate, createTimeline, stagger } from 'animejs';

const SVG_NS = 'http://www.w3.org/2000/svg';

const wordmarkSvg = document.querySelector<SVGSVGElement>('[data-gowave-intro] .wordmark svg');
const prefersReducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

if (wordmarkSvg && !prefersReducedMotion) {
	const glyphsGroup = wordmarkSvg.querySelector<SVGGElement>(':scope > g');
	if (glyphsGroup) {
		const rawPieces = Array.from(glyphsGroup.children);
		const parts: SVGGElement[] = [];

		// Keep the inner wave (<g>) and the "o" ring (<path>) together as one letter
		// so they never detach or misalign during assembly.
		for (let i = 0; i < rawPieces.length; i++) {
			const piece = rawPieces[i];
			const wrapper = document.createElementNS(SVG_NS, 'g');
			wrapper.setAttribute('class', 'wordmark-part');
			glyphsGroup.insertBefore(wrapper, piece);

			if (piece.tagName.toLowerCase() === 'g' && rawPieces[i + 1]) {
				piece.setAttribute('clip-path', 'url(#gowave-o-hole)');
				wrapper.append(piece, rawPieces[i + 1]);
				i++;
			} else {
				wrapper.append(piece);
			}
			parts.push(wrapper);
		}

		glyphsGroup.id = 'gowave-wordmark-glyphs';

		const defs = document.createElementNS(SVG_NS, 'defs');

		const oHoleClip = document.createElementNS(SVG_NS, 'clipPath');
		oHoleClip.id = 'gowave-o-hole';
		const oHoleEllipse = document.createElementNS(SVG_NS, 'ellipse');
		oHoleEllipse.setAttribute('cx', '337.5');
		oHoleEllipse.setAttribute('cy', '273.5');
		oHoleEllipse.setAttribute('rx', '178');
		oHoleEllipse.setAttribute('ry', '188');
		oHoleClip.append(oHoleEllipse);

		const grad = document.createElementNS(SVG_NS, 'linearGradient');
		grad.id = 'gowave-wordmark-shimmer';
		grad.setAttribute('x1', '0%');
		grad.setAttribute('y1', '0%');
		grad.setAttribute('x2', '100%');
		grad.setAttribute('y2', '28%');

		const stops: Array<[string, string]> = [
			['0%', '0'],
			['30%', '0'],
			['48%', '0.92'],
			['52%', '1'],
			['70%', '0'],
			['100%', '0'],
		];
		for (const [offset, opacity] of stops) {
			const stop = document.createElementNS(SVG_NS, 'stop');
			stop.setAttribute('offset', offset);
			stop.setAttribute('stop-color', '#ffffff');
			stop.setAttribute('stop-opacity', opacity);
			grad.append(stop);
		}

		const mask = document.createElementNS(SVG_NS, 'mask');
		mask.id = 'gowave-wordmark-mask';
		mask.setAttribute('style', 'mask-type: alpha');
		const use = document.createElementNS(SVG_NS, 'use');
		use.setAttribute('href', '#gowave-wordmark-glyphs');
		mask.append(use);

		defs.append(oHoleClip, grad, mask);
		wordmarkSvg.prepend(defs);

		const shimmer = document.createElementNS(SVG_NS, 'rect');
		shimmer.setAttribute('class', 'wordmark-shimmer');
		shimmer.setAttribute('x', '-1800');
		shimmer.setAttribute('y', '0');
		shimmer.setAttribute('width', '1800');
		shimmer.setAttribute('height', '830');
		shimmer.setAttribute('fill', 'url(#gowave-wordmark-shimmer)');
		shimmer.setAttribute('mask', 'url(#gowave-wordmark-mask)');
		shimmer.setAttribute('opacity', '0');
		wordmarkSvg.append(shimmer);

		// Subtle converging offsets per letter (G, o, w, a, v, e).
		const offsets: Array<[number, number]> = [
			[-180, 120],
			[-80, -130],
			[20, 125],
			[90, -120],
			[145, 115],
			[200, -110],
		];

		const intro = createTimeline({
			defaults: { ease: 'outExpo' },
		});

		intro.add(parts, {
			translateX: (_el, index) => [offsets[index ?? 0]?.[0] ?? 0, 0],
			translateY: (_el, index) => [offsets[index ?? 0]?.[1] ?? 0, 0],
			scale: [0.84, 1],
			opacity: [0, 1],
			duration: 900,
			delay: stagger(75),
		});

		intro.then(() => {
			animate(shimmer, {
				x: [-1800, 4200],
				opacity: [0, 0.95, 0.95, 0],
				duration: 1400,
				ease: 'inOutSine',
			});

			animate(wordmarkSvg, {
				filter: [
					'drop-shadow(0 0 0px rgba(255, 255, 255, 0))',
					'drop-shadow(0 0 18px rgba(255, 255, 255, 0.5))',
					'drop-shadow(0 0 0px rgba(255, 255, 255, 0))',
				],
				duration: 1400,
				ease: 'inOutSine',
			});
		});
	}
}

const benchmark = document.querySelector<HTMLElement>('.bench-home');
const metricPicker = benchmark?.querySelector<HTMLFieldSetElement>('.bench-switch');

if (benchmark && metricPicker) {
	const panels = benchmark.querySelectorAll<HTMLElement>('[data-home-metric]');
	const showMetric = () => {
		const selected = metricPicker.querySelector<HTMLInputElement>('input:checked')?.value;
		for (const panel of panels) panel.hidden = panel.dataset.homeMetric !== selected;
	};
	showMetric();
	metricPicker.hidden = false;
	metricPicker.addEventListener('change', showMetric);
	window.addEventListener('pageshow', showMetric);
}

const terminal = document.querySelector<HTMLElement>('[data-install-terminal]');
const command = terminal?.querySelector<HTMLElement>('[data-install-source]');
const typed = terminal?.querySelector<HTMLElement>('[data-install-typed]');
const copy = terminal?.querySelector<HTMLButtonElement>('[data-install-copy]');
const copyLabel = copy?.querySelector<HTMLElement>('[data-install-copy-label]');
const copyStatus = terminal?.querySelector<HTMLElement>('[data-install-status]');

if (command && typed && !prefersReducedMotion) {
	const fullCommand = command.textContent ?? '';
	command.style.visibility = 'hidden';
	typed.textContent = '';
	typed.hidden = false;
	typed.classList.add('is-typing');

	const progress = { chars: 0 };
	animate(progress, {
		chars: [0, fullCommand.length],
		duration: 1650,
		delay: 450,
		ease: 'linear',
		onUpdate: () => {
			typed.textContent = fullCommand.slice(0, Math.floor(progress.chars));
		},
		onComplete: () => {
			typed.textContent = fullCommand;
			typed.hidden = true;
			typed.classList.remove('is-typing');
			command.style.visibility = '';
		},
	});
}

if (command && copy && copyLabel && copyStatus && navigator.clipboard) {
	copy.hidden = false;
	const label = copyLabel.textContent.trim();
	let reset: ReturnType<typeof setTimeout> | undefined;
	copy.addEventListener('click', async () => {
		try {
			await navigator.clipboard.writeText(command.textContent);
			const copied = copy.dataset.copiedLabel ?? label;
			copyLabel.textContent = copied;
			copy.setAttribute('data-copied', '');
			copyStatus.textContent = copied;
			clearTimeout(reset);
			reset = setTimeout(() => {
				copyLabel.textContent = label;
				copy.removeAttribute('data-copied');
				copyStatus.textContent = '';
			}, 1600);
		} catch {
			const range = document.createRange();
			range.selectNodeContents(command);
			const selection = window.getSelection();
			selection?.removeAllRanges();
			selection?.addRange(range);
			copyStatus.textContent = copy.dataset.failedLabel ?? '';
		}
	});
}
