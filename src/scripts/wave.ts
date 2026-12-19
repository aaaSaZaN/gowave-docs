import { nextWavePaint } from '../lib/wave';

// One vertex per dot. Only its antialiased edge needs per-pixel work.
const vertexSource = `#version 300 es
precision highp float;
uniform vec2 size;
uniform vec2 pointer;
uniform float time;
uniform float pitch;
uniform float ratio;
uniform int columns;
uniform vec3 waveA, waveB, waveC;
uniform vec4 alpha;
out vec4 color;
out float diameter;

const float PI = 3.14159265;

float hash(float x, float y) {
	return fract(sin(x * 127.1 + y * 311.7) * 43758.5453);
}

float square(float x) { return x * x; }

float wave(vec2 p, bool portrait, bool alternate) {
	float x = p.x;
	float y = p.y - (portrait ? 0.08 : 0.0);
	float a = 2.0 * PI * time / 20.0;
	float edge = abs(x - 0.5) * 2.0;
	if (!alternate) {
		float y1 = 0.72 - 0.27 * pow(edge, 1.45)
			+ 0.055 * sin(x * PI * 2.8 - a) + 0.022 * cos(x * PI * 5.2 + a * 2.0);
		float y2 = 0.79 - 0.18 * pow(edge, 1.3) + 0.044 * cos(x * PI * 3.1 + a);
		float d1 = (y - y1) / (0.135 + 0.026 * sin(x * PI * 2.0 + a));
		float d2 = (y - y2) / (0.11 + 0.02 * cos(x * PI * 2.4 - a));
		float crest = 0.28 * exp(-square((d1 + 0.36) / 0.24));
		float ridge1 = 0.56 + 0.44 * sin(d1 * 7.8 + sin(x * 6.4 - a) * 1.6);
		float ridge2 = 0.54 + 0.46 * cos(d2 * 6.6 - sin(x * 5.0 + a) * 1.4);
		return max(exp(-square(d1) * 2.05) * (ridge1 + crest), 0.74 * exp(-square(d2) * 2.35) * ridge2);
	}
	float y1 = 0.69 - 0.3 * pow(edge, 1.18)
		+ 0.068 * sin(x * PI * 3.4 + a) + 0.022 * sin(x * PI * 6.2 - a * 2.0);
	float y2 = 0.8 - 0.13 * pow(edge, 1.4) + 0.04 * sin(x * PI * 4.2 - a);
	float d1 = (y - y1) / (0.155 + 0.028 * cos(x * PI * 2.0 - a));
	float d2 = (y - y2) / 0.108;
	float ridge1 = 0.52 + 0.48 * cos(d1 * 8.6 + cos(x * 7.2 + a) * 1.8);
	float ridge2 = 0.58 + 0.42 * sin(d2 * 6.8 + a);
	return max(1.05 * exp(-square(d1) * 1.85) * ridge1, 0.78 * exp(-square(d2) * 2.2) * ridge2);
}

void main() {
	float col = float(gl_VertexID % columns);
	float row = float(gl_VertexID / columns);
	vec2 uv = (vec2(col, row) + 0.5) * vec2(pitch, pitch * 2.05) / size;
	bool portrait = size.y > size.x;
	vec2 center = vec2(0.5, portrait ? 0.34 : 0.42);
	vec2 radius = vec2(portrait ? 0.44 : 0.27, 0.29);
	float mask = smoothstep(0.76, 1.24, length((uv - center) / radius));
	mask *= smoothstep(0.05, 0.22, uv.y);
	mask *= 1.0 - (portrait ? smoothstep(0.73, 0.87, uv.y) : smoothstep(0.84, 0.99, uv.y));

	// Clip empty dots before rasterization.
	gl_Position = vec4(3.0, 3.0, 0.0, 1.0);
	gl_PointSize = 1.0;
	if (mask < 0.13) return;

	float tick = floor(time * 7.0);
	if (hash(row, tick) > 0.968) {
		col = clamp(col - round((hash(tick, row) - 0.5) * 7.0), 0.0, float(columns - 1));
	}
	float seed = 0.55 * hash(col, row) + 0.45 * hash(row * 3.1, 7.7);
	bool left = col < 0.5 * float(columns);
	float start = left ? 6.2 : 2.4;
	float end = left ? 14.6 : 10.4;
	float progress = smoothstep(start, start + 1.6, time) * (1.0 - smoothstep(end, end + 1.6, time));
	float value = mask * min(1.0, wave(uv - pointer, portrait, seed < progress));
	float distance = abs(seed - progress);
	if (progress > 0.001 && progress < 0.999 && distance < 0.12) {
		value *= distance / 0.12;
		if (hash(col + tick, row) <= 0.4) value *= 0.3;
	}
	value *= 0.88 + 0.12 * sin(time * 3.2 + seed * 40.0);
	if (value < 0.13) return;

	int level = value < 0.39 ? 0 : value < 0.65 ? 1 : value < 0.87 ? 2 : 3;
	diameter = pitch * ratio * 0.92 * vec4(0.38, 0.52, 0.78, 1.0)[level];
	float u = 0.5 - abs(uv.x - 0.5);
	vec3 rgb = u < 0.28 ? mix(waveA, waveB, u / 0.28) : mix(waveB, waveC, (u - 0.28) / 0.22);
	color = vec4(rgb, alpha[level]);
	gl_Position = vec4(uv * vec2(2.0, -2.0) + vec2(-1.0, 1.0), 0.0, 1.0);
	gl_PointSize = diameter + 1.0;
}
`;

const fragmentSource = `#version 300 es
precision highp float;
in vec4 color;
in float diameter;
out vec4 pixel;

void main() {
	float radius = diameter * 0.5;
	float distance = length(gl_PointCoord - 0.5) * (diameter + 1.0);
	float opacity = color.a * (1.0 - smoothstep(radius - 0.5, radius + 0.5, distance));
	pixel = vec4(color.rgb * opacity, opacity);
}
`;

function createRenderer(canvas: HTMLCanvasElement, stage: HTMLElement) {
	const gl = canvas.getContext('webgl2', {
		antialias: false,
		depth: false,
		powerPreference: 'low-power',
		failIfMajorPerformanceCaveat: true,
	});
	if (!gl) return;
	const program = gl.createProgram();
	if (!program) return;
	for (const [type, source] of [
		[gl.VERTEX_SHADER, vertexSource],
		[gl.FRAGMENT_SHADER, fragmentSource],
	] as const) {
		const shader = gl.createShader(type);
		if (!shader) {
			gl.deleteProgram(program);
			return;
		}
		gl.shaderSource(shader, source);
		gl.compileShader(shader);
		gl.attachShader(program, shader);
		gl.deleteShader(shader);
	}
	gl.linkProgram(program);
	if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
		gl.deleteProgram(program);
		return;
	}
	gl.useProgram(program);
	gl.enable(gl.BLEND);
	gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
	const location = (name: string) => gl.getUniformLocation(program, name);
	const pointer = location('pointer');
	const time = location('time');
	let count = 0;

	const resize = () => {
		const width = stage.clientWidth;
		const height = stage.clientHeight;
		if (!width || !height) return;
		// Cap the transparent surface on Retina displays and ultrawide monitors.
		const ratio = Math.min(window.devicePixelRatio || 1, 1.5, 1920 / width, 1440 / height);
		const pixelWidth = Math.round(width * ratio);
		const pixelHeight = Math.round(height * ratio);
		if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
		if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
		gl.viewport(0, 0, canvas.width, canvas.height);
		const pitch = Math.max(5, width / 205);
		const columns = Math.ceil(width / pitch);
		count = columns * Math.ceil(height / (pitch * 2.05));
		gl.uniform1i(location('columns'), columns);
		gl.uniform1f(location('pitch'), pitch);
		gl.uniform1f(location('ratio'), ratio);
		gl.uniform2f(location('size'), width, height);
	};

	const palette = () => {
		const styles = getComputedStyle(document.documentElement);
		for (const key of ['A', 'B', 'C']) {
			const hex = styles.getPropertyValue(`--gw-wave-${key.toLowerCase()}`).trim();
			const rgb = Number.parseInt(hex.slice(1), 16);
			gl.uniform3f(
				location(`wave${key}`),
				(rgb >> 16) / 255,
				((rgb >> 8) & 255) / 255,
				(rgb & 255) / 255,
			);
		}
		const light = document.documentElement.dataset.theme === 'light';
		gl.uniform4fv(location('alpha'), light ? [0.28, 0.48, 0.68, 0.88] : [0.24, 0.42, 0.62, 0.84]);
	};

	resize();
	palette();
	const dimensions = new ResizeObserver(resize);
	dimensions.observe(stage);
	const theme = new MutationObserver(palette);
	theme.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

	return {
		draw(t: number, x: number, y: number) {
			gl.uniform1f(time, t);
			gl.uniform2f(pointer, x, y);
			gl.clear(gl.COLOR_BUFFER_BIT);
			gl.drawArrays(gl.POINTS, 0, count);
		},
		dispose() {
			dimensions.disconnect();
			theme.disconnect();
			gl.useProgram(null);
			gl.deleteProgram(program);
		},
	};
}

document.addEventListener('astro:page-load', () => {
	const stage = document.querySelector<HTMLElement>('.wave-stage');
	const hero = stage?.closest<HTMLElement>('[data-gowave-intro]');
	const canvas = stage?.querySelector<HTMLCanvasElement>('.wave-canvas');
	if (!stage || !hero || !canvas) return;

	const reduced = matchMedia('(prefers-reduced-motion: reduce)');
	const controller = new AbortController();
	const { signal } = controller;

	let renderer: ReturnType<typeof createRenderer>;
	let visible = false;
	let rafId = 0;
	let lastNow = 0;
	let nextDraw = 0;
	let elapsed = 0;
	let pointerU = 0;
	let pointerV = 0;
	let targetU = 0;
	let targetV = 0;

	const frame = (now: number) => {
		rafId = requestAnimationFrame(frame);
		const next = nextWavePaint(now, nextDraw);
		if (next === undefined) return;
		nextDraw = next;
		const dt = lastNow === 0 ? 0 : Math.min((now - lastNow) / 1000, 0.1);
		lastNow = now;
		elapsed = (elapsed + dt) % 20;
		const follow = 1 - 0.91 ** (dt * 45);
		pointerU += (targetU - pointerU) * follow;
		pointerV += (targetV - pointerV) * follow;
		renderer?.draw(elapsed, pointerU, pointerV);
		if (!stage.hasAttribute('data-dots-ready')) stage.setAttribute('data-dots-ready', '');
	};

	const stop = () => {
		cancelAnimationFrame(rafId);
		rafId = 0;
		lastNow = 0;
		nextDraw = 0;
	};

	const dispose = () => {
		stop();
		renderer?.dispose();
		renderer = undefined;
		stage.removeAttribute('data-dots-ready');
	};

	const sync = () => {
		if (signal.aborted) return;
		if (reduced.matches) {
			dispose();
		} else if (!visible || document.hidden) {
			stop();
		} else if (!rafId) {
			renderer ??= createRenderer(canvas, stage);
			if (renderer) rafId = requestAnimationFrame(frame);
		}
	};

	const visibilityObserver = new IntersectionObserver(
		(entries) => {
			for (const entry of entries) {
				visible = entry.intersectionRatio >= 0.15;
				sync();
			}
		},
		{ threshold: 0.15 },
	);
	visibilityObserver.observe(stage);

	canvas.addEventListener(
		'webglcontextlost',
		(event) => {
			event.preventDefault();
			dispose();
		},
		{ signal },
	);
	canvas.addEventListener('webglcontextrestored', sync, { signal });
	hero.addEventListener(
		'pointermove',
		(event) => {
			if (event.pointerType !== 'mouse' || reduced.matches) return;
			const rect = hero.getBoundingClientRect();
			if (rect.width <= 0 || rect.height <= 0) return;
			targetU = ((event.clientX - rect.left) / rect.width - 0.5) * 0.055;
			targetV = ((event.clientY - rect.top) / rect.height - 0.5) * 0.04;
		},
		{ signal },
	);
	hero.addEventListener(
		'pointerleave',
		() => {
			targetU = 0;
			targetV = 0;
		},
		{ signal },
	);
	document.addEventListener('visibilitychange', sync, { signal });
	reduced.addEventListener('change', sync, { signal });
	document.addEventListener(
		'astro:before-swap',
		() => {
			controller.abort();
			visibilityObserver.disconnect();
			dispose();
		},
		{ once: true },
	);
});
