// Runs inline before the landing page paints.
(() => {
	if (location.pathname !== '/' || document.referrer.startsWith(`${location.origin}/`)) return;

	let saved;
	try {
		saved = localStorage.getItem('gowave-locale');
	} catch {
		// Browser preferences still work when storage is disabled.
	}
	const languages = navigator.languages?.length ? navigator.languages : [navigator.language];
	for (const language of [saved, ...languages]) {
		const locale = language?.toLowerCase().split('-')[0];
		if (locale === 'ru') return;
		if (locale === 'en') {
			location.replace(`/en/${location.search}${location.hash}`);
			return;
		}
	}
})();
