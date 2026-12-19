const round = (n: number) => Math.round(n * 10) / 10;
const point = (x: number, y: number) => `${round(x)} ${round(y)}`;

// Both ends continue beyond the viewport. The low centre keeps the lettering clear.
export function wavePath(depth: number, phase: number, offsetX = 0, offsetY = 0) {
	const angle = phase * Math.PI * 2;
	const sway = Math.sin(angle + depth * 2.6);
	const twist = Math.cos(angle - depth * 1.9);
	const leftX = 76 + 42 * depth + 18 * twist + offsetX * 0.5;
	const leftY = 98 + 170 * depth + 33 * sway + offsetY * 0.65;
	const lowX = 365 + 105 * sway - offsetX;
	const lowY = 493 + 72 * depth + 22 * twist - offsetY * 0.55;
	const rightX = 606 + 62 * depth + 14 * sway + offsetX * 0.5;
	const rightY = 214 - 116 * depth + 37 * twist + offsetY * 0.75;
	const start = 316 + 110 * depth + 45 * twist;
	const end = 310 + 145 * depth - 50 * sway;

	return (
		`M ${point(-24, start)} ` +
		`C ${point(12, start)} ${point(leftX - 64, leftY)} ${point(leftX, leftY)} ` +
		`C ${point(leftX + 80, leftY)} ${point(lowX - 135, lowY)} ${point(lowX, lowY)} ` +
		`C ${point(lowX + 128, lowY)} ${point(rightX - 94, rightY)} ${point(rightX, rightY)} ` +
		`C ${point(rightX + 60, rightY)} ${point(763, end)} ${point(784, end)}`
	);
}

export const DOT_LEVELS = [0, 0.26, 0.52, 0.78, 1] as const;

export function dotHash(a: number, b: number) {
	const raw = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
	return raw - Math.floor(raw);
}

export function dotSmooth(edge0: number, edge1: number, x: number) {
	const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
	return t * t * (3 - 2 * t);
}

export function dotSeed(col: number, row: number) {
	return 0.55 * dotHash(col, row) + 0.45 * dotHash(row * 3.1, 7.7);
}

export function dotQuantizeLevel(value: number) {
	let chosen = 0;
	for (let i = 1; i < DOT_LEVELS.length; i++) {
		const level = DOT_LEVELS[i];
		if (value >= level - 0.13) chosen = i;
	}
	return chosen;
}

export function dotRadiusFactor(levelIndex: number) {
	if (levelIndex <= 0) return 0;
	if (levelIndex === 1) return 0.38;
	return DOT_LEVELS[levelIndex];
}

// The copy and edge fades stay in screen space as the wave drifts under them.
export function dotMask(u: number, v: number, portrait: boolean) {
	const qx = (u - 0.5) / (portrait ? 0.44 : 0.27);
	const qy = (v - (portrait ? 0.34 : 0.42)) / 0.29;
	const quiet = dotSmooth(0.76, 1.24, Math.hypot(qx, qy));
	const topFade = dotSmooth(0.05, 0.22, v);
	const bottomFade = portrait ? 1 - dotSmooth(0.73, 0.87, v) : 1 - dotSmooth(0.84, 0.99, v);
	return quiet * topFade * bottomFade;
}

// The SVG fallback renders the first pose. All motion runs in the vertex shader.
export function dotWaveColumn(x: number, portrait: boolean) {
	const edge = Math.abs(x - 0.5) * 2;
	const bandShift = portrait ? 0.08 : 0;
	const baseY = 0.72 + bandShift - 0.27 * edge ** 1.45;
	const y1 = baseY + 0.055 * Math.sin(x * Math.PI * 2.8) + 0.022 * Math.cos(x * Math.PI * 5.2);
	const half1 = 0.135 + 0.026 * Math.sin(x * Math.PI * 2);
	const phase1 = Math.sin(x * 6.4) * 1.6;
	const baseY2 = 0.79 + bandShift - 0.18 * edge ** 1.3;
	const y2 = baseY2 + 0.044 * Math.cos(x * Math.PI * 3.1);
	const half2 = 0.11 + 0.02 * Math.cos(x * Math.PI * 2.4);
	const phase2 = Math.sin(x * 5) * 1.4;

	return (y: number) => {
		const d1 = (y - y1) / half1;
		const d2 = (y - y2) / half2;
		const env1 = Math.exp(-d1 * d1 * 2.05);
		const ridges1 = 0.56 + 0.44 * Math.sin(d1 * 7.8 + phase1);
		const crest1 = 0.28 * Math.exp(-(((d1 + 0.36) / 0.24) ** 2));
		const env2 = Math.exp(-d2 * d2 * 2.35);
		const ridges2 = 0.54 + 0.46 * Math.cos(d2 * 6.6 - phase2);
		return Math.min(1, Math.max(env1 * (ridges1 + crest1), 0.74 * env2 * ridges2));
	};
}

const FRAME_MS = 1000 / 120;

// Allow 1 ms for rounded rAF timestamps without drifting or replaying dropped frames.
export function nextWavePaint(now: number, deadline: number) {
	if (now + 1 < deadline) return undefined;
	return (deadline === 0 || now - deadline >= FRAME_MS ? now : deadline) + FRAME_MS;
}
