import { describe, expect, test } from 'bun:test';
import {
	dotMask,
	dotQuantizeLevel,
	dotRadiusFactor,
	dotWaveColumn,
	nextWavePaint,
	wavePath,
} from '../src/lib/wave';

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

	test('static dot columns have bounded crests on both sides of the copy', () => {
		for (const portrait of [false, true]) {
			for (const x of [0.14, 0.5, 0.8]) {
				const sample = dotWaveColumn(x, portrait);
				const levels = Array.from({ length: 41 }, (_, row) => {
					const value = sample(row / 40);
					expect(value).toBeGreaterThanOrEqual(0);
					expect(value).toBeLessThanOrEqual(1);
					return dotQuantizeLevel(value * dotMask(x, row / 40, portrait));
				});
				expect(Math.max(...levels)).toBeGreaterThanOrEqual(2);
				expect(levels.slice(0, 10).every((level) => level === 0)).toBe(true);
			}
			expect(dotWaveColumn(0.14, portrait)(portrait ? 0.62 : 0.54)).toBeGreaterThan(0.15);
		}
	});

	test('the wave follows display refresh up to 120 frames per second', () => {
		for (const hz of [60, 90, 120, 144]) {
			let deadline = 0;
			let paints = 0;
			for (let frame = 0; frame < hz * 2; frame++) {
				const next = nextWavePaint(Math.round((frame * 1000) / hz), deadline);
				if (next === undefined) continue;
				deadline = next;
				paints++;
			}
			expect(paints).toBe(Math.min(hz, 120) * 2);
		}
	});

	test('a long pause never causes catch-up paints', () => {
		const deadline = nextWavePaint(2000, 16);
		expect(deadline).toBeCloseTo(2000 + 1000 / 120);
		expect(nextWavePaint(2006, deadline ?? 0)).toBeUndefined();
	});

	test('copy and edge fades preserve both side crests and leave the headline clear', () => {
		for (const portrait of [false, true]) {
			expect(dotMask(0.5, 0.36, portrait)).toBe(0);
			for (const x of [0.14, 0.86]) {
				expect(dotMask(x, 0.02, portrait)).toBe(0);
				expect(dotMask(x, 0.62, portrait)).toBe(1);
				expect(dotMask(x, 1, portrait)).toBe(0);
			}
		}
		expect(dotMask(0.15, 0.9, true)).toBe(0);
		expect(dotMask(0.15, 0.9, false)).toBeGreaterThan(0);
	});

	test('dots retain the five halftone levels and tiny highlights', () => {
		expect(dotQuantizeLevel(0.05)).toBe(0);
		expect(dotRadiusFactor(0)).toBe(0);
		expect(dotRadiusFactor(1)).toBe(0.38);
		expect(dotQuantizeLevel(0.95)).toBe(4);
		expect(dotRadiusFactor(4)).toBe(1);
	});
});
