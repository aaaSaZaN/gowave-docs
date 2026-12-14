import { describe, expect, test } from 'bun:test';
import { sampleSparkDots, WAVE_STRANDS, wavePath } from '../src/lib/wave';

describe('Gowave wave artwork', () => {
	test('each strand meets its first frame at the loop boundary', () => {
		for (const depth of [-0.14, 0, 0.37, 1, 1.18]) {
			expect(wavePath(depth, 1)).toBe(wavePath(depth, 0));
			expect(wavePath(depth, 0.5)).not.toBe(wavePath(depth, 0));
		}
	});

	test('artwork offsets change each crest without moving the endpoints', () => {
		const initial = wavePath(0.5, 0.25);
		const horizontal = wavePath(0.5, 0.25, 36, 0);
		const vertical = wavePath(0.5, 0.25, 0, -48);
		for (const path of [horizontal, vertical]) {
			expect(path).not.toBe(initial);
			expect(path.split(' C ')[0]).toBe(initial.split(' C ')[0]);
			expect(path.split(' ').slice(-2)).toEqual(initial.split(' ').slice(-2));
		}
		expect(horizontal).not.toBe(vertical);
	});

	test('the hero covers both edges throughout the pointer range', () => {
		for (const depth of [-0.14, 0.05, 0.23, 1, 1.18]) {
			for (const offset of [-36, 36]) {
				const path = wavePath(depth, 0, offset).split(' ');
				expect(Number(path[1])).toBeLessThan(0);
				expect(Number(path.at(-2))).toBeGreaterThan(760);
			}
		}
	});

	test('both crests flank the text as the wave crosses the viewport', () => {
		for (const depth of [-0.14, 0.5, 1.18]) {
			for (const phase of [0, 0.25, 0.5, 0.75]) {
				const [start, left, trough, right, end] = wavePath(depth, phase)
					.split(' C ')
					.map((command) => command.split(' ').slice(-2).map(Number));
				expect(start[0]).toBeLessThan(0);
				expect(end[0]).toBeGreaterThan(760);
				expect(left[0]).toBeLessThan(760 / 4);
				expect(right[0]).toBeGreaterThan((760 * 3) / 4);
				expect(trough[1]).toBeGreaterThan(Math.max(left[1], right[1]));
			}
		}
	});

	test('the main ribbon stays inside the vertical view box across offsets', () => {
		for (const x of [-36, 36]) {
			for (const y of [-48, 48]) {
				for (const depth of [0, 0.25, 0.5, 0.75, 1]) {
					for (let step = 0; step < 24; step++) {
						const path = wavePath(depth, step / 24, x, y);
						const points = path
							.split(' ')
							.filter((token) => token !== 'M' && token !== 'C')
							.map(Number);
						expect(points.every(Number.isFinite)).toBe(true);
						const heights = points.filter((_, i) => i % 2 === 1);
						expect(Math.min(...heights)).toBeGreaterThan(0);
						expect(Math.max(...heights)).toBeLessThan(640);
					}
				}
			}
		}
	});

	test('strand metadata totals 54 strands', () => {
		const total = WAVE_STRANDS.reduce((sum, strand) => sum + strand.count, 0);
		expect(total).toBe(54);
	});

	test('spark sampler emits bounded periodic dots responsive to pointer offsets', () => {
		const start = new Float32Array(1024 * 3);
		const loop = new Float32Array(1024 * 3);
		const shifted = new Float32Array(1024 * 3);

		const startCount = sampleSparkDots(0, 0, 0, start);
		const loopCount = sampleSparkDots(1, 0, 0, loop);
		const shiftedCount = sampleSparkDots(0.25, 36, -48, shifted);

		expect(startCount).toBeGreaterThan(200);
		expect(startCount).toBeLessThanOrEqual(1024);
		expect(loopCount).toBe(startCount);
		expect(loop.subarray(0, loopCount * 3)).toEqual(start.subarray(0, startCount * 3));
		expect(shiftedCount).toBeGreaterThan(200);
		expect(shiftedCount).toBeLessThanOrEqual(1024);

		for (let i = 0; i < startCount; i++) {
			const sx = start[i * 3];
			const sy = start[i * 3 + 1];
			const op = start[i * 3 + 2];
			expect(Number.isFinite(sx)).toBe(true);
			expect(Number.isFinite(sy)).toBe(true);
			expect(sx).toBeGreaterThanOrEqual(-24);
			expect(sx).toBeLessThanOrEqual(784);
			expect(sy).toBeGreaterThan(-40);
			expect(sy).toBeLessThan(700);
			expect(op).toBeGreaterThan(0);
			expect(op).toBeLessThanOrEqual(1);
		}

		expect(shifted.subarray(0, 30)).not.toEqual(start.subarray(0, 30));
	});
});
