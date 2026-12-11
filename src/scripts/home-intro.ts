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
const copy = terminal?.querySelector<HTMLButtonElement>('[data-install-copy]');
const copyStatus = terminal?.querySelector<HTMLElement>('[data-install-status]');

if (command && copy && copyStatus && navigator.clipboard) {
	copy.hidden = false;
	const label = copy.textContent.trim();
	let reset: ReturnType<typeof setTimeout> | undefined;
	copy.addEventListener('click', async () => {
		try {
			await navigator.clipboard.writeText(command.textContent);
			const copied = copy.dataset.copiedLabel ?? label;
			copy.textContent = copied;
			copyStatus.textContent = copied;
			clearTimeout(reset);
			reset = setTimeout(() => {
				copy.textContent = label;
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
