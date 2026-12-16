import { expect, test } from 'bun:test';
import { runInNewContext } from 'node:vm';

const script = await Bun.file(new URL('../src/scripts/locale.js', import.meta.url)).text();

function visit(languages: string[], saved?: string, pathname = '/', referrer = '') {
	let destination = pathname;
	runInNewContext(script, {
		document: { referrer },
		location: {
			origin: 'https://docs.example',
			pathname,
			search: '?source=test',
			hash: '#install',
			replace(url: string) {
				destination = url;
			},
		},
		navigator: { languages },
		localStorage: { getItem: () => saved },
	});
	return destination;
}

test('first supported browser locale wins and keeps query and fragment', () => {
	expect(visit(['de', 'en-GB', 'ru'])).toBe('/en/?source=test#install');
	expect(visit(['ru-RU', 'en'])).toBe('/');
	expect(visit(['de'])).toBe('/');
});

test('manual selection overrides browser preferences', () => {
	expect(visit(['en'], 'ru')).toBe('/');
	expect(visit(['ru'], 'en')).toBe('/en/?source=test#install');
});

test('localized links and internal navigation keep their destination', () => {
	expect(visit(['en'], undefined, '/overview/quick-start/')).toBe('/overview/quick-start/');
	expect(visit(['ru'], undefined, '/en/')).toBe('/en/');
	expect(visit(['en'], undefined, '/', 'https://docs.example/overview/quick-start/')).toBe('/');
});
