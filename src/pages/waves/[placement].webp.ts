import type { APIRoute, GetStaticPaths } from 'astro';
import sharp from 'sharp';

const scenes = {
	hero: { width: 1440, height: 1360, viewBox: '0 0 1240 1800' },
	article: { width: 960, height: 760, viewBox: '0 0 1240 940' },
	toc: { width: 280, height: 640, viewBox: '0 0 515 1240' },
} as const;
type Placement = keyof typeof scenes;

const ribbons = [
	{ y: 145, direction: 1, gradient: 'ice', opacity: 0.69 },
	{ y: 445, direction: -1, gradient: 'ember', opacity: 0.63 },
	{ y: 710, direction: 1, gradient: 'ice', opacity: 0.33 },
	{ y: 1020, direction: -1, gradient: 'ember', opacity: 0.19 },
	{ y: 1305, direction: 1, gradient: 'ice', opacity: 0.19 },
	{ y: 1580, direction: -1, gradient: 'ember', opacity: 0.19 },
];
const gradients = {
	ice: ['#1282cb', '#4be1e6', '#4978da', '#40e3b5'],
	ember: ['#e89c53', '#f39a82', '#718ed0', '#27c4da'],
};

// The fades and overlapping strokes are composited once when Astro builds the images.
const masks = {
	hero: '<rect width="1240" height="1800" fill="url(#fade)" />',
	article: '<rect x="0" y="0" width="1240" height="940" fill="url(#fade)" opacity=".58" />',
	toc: '<rect x="0" y="0" width="515" height="1240" fill="url(#fade)" opacity=".72" />',
};

function ribbonPath(t: number, y: number, direction: number) {
	return `M -180 ${y + t * 155} C 130 ${y - direction * 240 + t * 200}, 310 ${y + direction * 240 - t * 155}, 615 ${y + direction * 25 + t * 75} S 1100 ${y - direction * 175 + t * 250}, 1410 ${y + direction * 20 - t * 115}`;
}

export const getStaticPaths = (() =>
	Object.keys(scenes).map((placement) => ({ params: { placement } }))) satisfies GetStaticPaths;

export const GET: APIRoute = async ({ params }) => {
	const placement = params.placement as Placement;
	const { width, height, viewBox } = scenes[placement];
	const vertical = placement === 'toc';
	const selected = ribbons.slice(0, { hero: 6, article: 3, toc: 1 }[placement]);
	const paths = selected
		.map(({ y, direction, gradient, opacity }) => {
			const rotation = vertical ? ` transform="translate(${y + 360} 0) rotate(90)"` : '';
			const threads = Array.from(
				{ length: 28 },
				(_, index) => `<path d="${ribbonPath(index / 27, y, direction)}" />`,
			).join('');
			return `<g stroke="url(#${gradient})" stroke-opacity="${opacity}"${rotation}>${threads}</g>`;
		})
		.join('');
	const stops = Object.entries(gradients)
		.map(([name, colors]) => {
			const values = colors
				.map((color, i) => `<stop offset="${[0, 0.35, 0.66, 1][i]}" stop-color="${color}" />`)
				.join('');
			return `<linearGradient id="${name}" gradientUnits="userSpaceOnUse" x1="0" x2="1240">${values}</linearGradient>`;
		})
		.join('');
	const fadeStart = vertical ? '0.13' : '0';
	const fadeEnd = { hero: '0.88', article: '0.52', toc: '0.72' }[placement];
	const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="${viewBox}" preserveAspectRatio="none">
		<defs>${stops}
			<linearGradient id="fade" x2="0" y2="1">
				<stop offset="0" stop-color="white" stop-opacity="${vertical ? 0 : 1}" />
				<stop offset="${fadeStart}" stop-color="white" />
				<stop offset="${fadeEnd}" stop-color="white" />
				<stop offset="1" stop-color="white" stop-opacity="0" />
			</linearGradient>
			<mask id="crop" maskUnits="userSpaceOnUse">${masks[placement]}</mask>
		</defs>
		<g fill="none" stroke-width="1" mask="url(#crop)">${paths}</g>
	</svg>`;
	const image = await sharp(Buffer.from(svg)).webp({ quality: 82 }).toBuffer();
	return new Response(Uint8Array.from(image), { headers: { 'Content-Type': 'image/webp' } });
};
