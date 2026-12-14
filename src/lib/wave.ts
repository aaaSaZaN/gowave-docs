const round = (n: number) => Math.round(n * 10) / 10;
const point = (x: number, y: number) => `${round(x)} ${round(y)}`;

export const WAVE_STRANDS = [
	{ name: 'ember', count: 14, from: -0.14, to: 0.23 },
	{ name: 'water', count: 36, from: 0.05, to: 1 },
	{ name: 'spark', count: 4, from: 1.04, to: 1.18 },
] as const;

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

const SPARK_SUBDIVISIONS = 16;
const SPARK_DASH_OFFSET = 0.05;
const SPARK_DASH_STEP = 8.1;

// Sample dotted spark strands along cumulative SVG arc length into [x, y, opacity] triples.
export function sampleSparkDots(
	phase: number,
	offsetX: number,
	offsetY: number,
	out: Float32Array,
) {
	const maxDots = Math.floor(out.length / 3);
	if (maxDots <= 0) return 0;

	const wrappedPhase = phase - Math.floor(phase);
	const angle = wrappedPhase * Math.PI * 2;
	const sinA = Math.sin(angle);
	const cosA = Math.cos(angle);
	const spark = WAVE_STRANDS[2];
	let written = 0;

	for (let i = 0; i < spark.count; i++) {
		const depth = spark.from + ((spark.to - spark.from) * i) / (spark.count - 1);
		const opacity = 0.36 + (i / spark.count) * 0.48;

		const dSway = depth * 2.6;
		const dTwist = depth * 1.9;
		const sway = sinA * Math.cos(dSway) + cosA * Math.sin(dSway);
		const twist = cosA * Math.cos(dTwist) + sinA * Math.sin(dTwist);

		const leftX = 76 + 42 * depth + 18 * twist + offsetX * 0.5;
		const leftY = 98 + 170 * depth + 33 * sway + offsetY * 0.65;
		const lowX = 365 + 105 * sway - offsetX;
		const lowY = 493 + 72 * depth + 22 * twist - offsetY * 0.55;
		const rightX = 606 + 62 * depth + 14 * sway + offsetX * 0.5;
		const rightY = 214 - 116 * depth + 37 * twist + offsetY * 0.75;
		const start = 316 + 110 * depth + 45 * twist;
		const end = 310 + 145 * depth - 50 * sway;

		let prevX = -24;
		let prevY = start;
		let cumLen = 0;
		let nextDash = SPARK_DASH_OFFSET;

		for (let seg = 0; seg < 4; seg++) {
			let p0x: number;
			let p0y: number;
			let p1x: number;
			let p1y: number;
			let p2x: number;
			let p2y: number;
			let p3x: number;
			let p3y: number;

			if (seg === 0) {
				p0x = -24;
				p0y = start;
				p1x = 12;
				p1y = start;
				p2x = leftX - 64;
				p2y = leftY;
				p3x = leftX;
				p3y = leftY;
			} else if (seg === 1) {
				p0x = leftX;
				p0y = leftY;
				p1x = leftX + 80;
				p1y = leftY;
				p2x = lowX - 135;
				p2y = lowY;
				p3x = lowX;
				p3y = lowY;
			} else if (seg === 2) {
				p0x = lowX;
				p0y = lowY;
				p1x = lowX + 128;
				p1y = lowY;
				p2x = rightX - 94;
				p2y = rightY;
				p3x = rightX;
				p3y = rightY;
			} else {
				p0x = rightX;
				p0y = rightY;
				p1x = rightX + 60;
				p1y = rightY;
				p2x = 763;
				p2y = end;
				p3x = 784;
				p3y = end;
			}

			for (let step = 1; step <= SPARK_SUBDIVISIONS; step++) {
				const t = step / SPARK_SUBDIVISIONS;
				const mt = 1 - t;
				const mt2 = mt * mt;
				const t2 = t * t;
				const b0 = mt2 * mt;
				const b1 = 3 * mt2 * t;
				const b2 = 3 * mt * t2;
				const b3 = t2 * t;

				const curX = b0 * p0x + b1 * p1x + b2 * p2x + b3 * p3x;
				const curY = b0 * p0y + b1 * p1y + b2 * p2y + b3 * p3y;
				const dx = curX - prevX;
				const dy = curY - prevY;
				const segLen = Math.hypot(dx, dy);

				while (cumLen + segLen >= nextDash) {
					if (written >= maxDots) return written;
					const frac = segLen > 0 ? (nextDash - cumLen) / segLen : 0;
					const base = written * 3;
					out[base] = prevX + dx * frac;
					out[base + 1] = prevY + dy * frac;
					out[base + 2] = opacity;
					written++;
					nextDash += SPARK_DASH_STEP;
				}

				cumLen += segLen;
				prevX = curX;
				prevY = curY;
			}
		}
	}

	return written;
}
