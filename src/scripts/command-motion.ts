const MAX_ACTIVE_CONTEXTS = 6;
const PIXEL_BUDGET = 8_000_000;
const MAX_CANVAS_DIM = 4096;
const DURATION_MS = 620;
const FADE_OUT_MS = 180;
const ATLAS_PAD = 4;

const COMMAND_SELECTOR = '[data-install-source], .expressive-code pre > code';
const graphemeSegmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
const EMOJI_RE = /\p{Extended_Pictographic}|\p{Regional_Indicator}/u;

const GLYPH_VERT = `
precision highp float;
attribute vec2 aPos;
attribute vec2 aUv;
attribute vec3 aColor;
attribute vec2 aMotion;
uniform vec2 uViewSize;
uniform vec3 uAccent;
uniform float uTime;
uniform float uDuration;
varying vec2 vUv;
varying vec3 vColor;
varying float vAlpha;

float cubicBezier(float t) {
	float s = t;
	for (int k = 0; k < 5; k++) {
		float inv = 1.0 - s;
		float bx = 3.0 * inv * inv * s * 0.2 + 3.0 * inv * s * s * 0.25 + s * s * s - t;
		float dbx = 0.6 * inv * inv + 0.3 * inv * s + 2.25 * s * s;
		s = clamp(s - bx / max(dbx, 1e-4), 0.0, 1.0);
	}
	float inv = 1.0 - s;
	return 2.4 * inv * inv * s + 3.0 * inv * s * s + s * s * s;
}

void main() {
	float raw = (uTime - aMotion.x) / uDuration;
	if (raw <= 0.0) {
		gl_Position = vec4(2.0, 2.0, 0.0, 1.0);
		vUv = aUv;
		vColor = uAccent;
		vAlpha = 0.0;
		return;
	}
	float t = min(raw, 1.0);
	float e = cubicBezier(t);
	float arrive = clamp(e / 0.6, 0.0, 1.0);
	float settle = clamp((e - 0.6) / 0.4, 0.0, 1.0);
	vec2 pos = vec2(aPos.x, aPos.y + aMotion.y * (1.0 - arrive));
	gl_Position = vec4(
		(pos.x / uViewSize.x) * 2.0 - 1.0,
		1.0 - (pos.y / uViewSize.y) * 2.0,
		0.0,
		1.0
	);
	vUv = aUv;
	vColor = mix(uAccent, aColor, settle);
	vAlpha = arrive;
}
`;

const GLYPH_FRAG = `
precision mediump float;
uniform sampler2D uAtlas;
uniform float uGamma;
varying vec2 vUv;
varying vec3 vColor;
varying float vAlpha;

void main() {
	vec4 tex = texture2D(uAtlas, vUv);
	float a = pow(tex.a, uGamma) * vAlpha;
	gl_FragColor = vec4(tex.rgb * vColor, a);
}
`;

type Rgb = readonly [number, number, number];

interface MeasuredGlyph {
	char: string;
	x: number;
	y: number;
	width: number;
	height: number;
	color: Rgb;
}

interface AtlasEntry {
	x: number;
	y: number;
	w: number;
	h: number;
	ascent: number;
	descent: number;
	/** Distance from the cell top to the baseline, on a whole atlas pixel. */
	baseline: number;
	u0: number;
	v0: number;
	u1: number;
	v1: number;
}

interface OverlayHandle {
	start: number;
	totalEnd: number;
	step: (elapsed: number) => void;
	finish: () => void;
}

const colorCache = new Map<string, Rgb>();
let colorCtx: CanvasRenderingContext2D | null | undefined;

function parseColor(css: string): Rgb {
	const cached = colorCache.get(css);
	if (cached) return cached;

	const rgbMatch = css.match(
		/^rgba?\(\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)/i,
	);
	if (rgbMatch) {
		const color: Rgb = [
			Number(rgbMatch[1]) / 255,
			Number(rgbMatch[2]) / 255,
			Number(rgbMatch[3]) / 255,
		];
		colorCache.set(css, color);
		return color;
	}

	if (colorCtx === undefined) {
		const c = document.createElement('canvas');
		c.width = 1;
		c.height = 1;
		colorCtx = c.getContext('2d', { willReadFrequently: true });
	}
	if (!colorCtx) return [1, 1, 1];

	colorCtx.fillStyle = '#000';
	colorCtx.clearRect(0, 0, 1, 1);
	colorCtx.fillStyle = css;
	colorCtx.fillRect(0, 0, 1, 1);
	const px = colorCtx.getImageData(0, 0, 1, 1).data;
	const color: Rgb = [px[0] / 255, px[1] / 255, px[2] / 255];
	colorCache.set(css, color);
	return color;
}

function compileShader(gl: WebGLRenderingContext, type: number, source: string) {
	const shader = gl.createShader(type);
	if (!shader) return null;
	gl.shaderSource(shader, source);
	gl.compileShader(shader);
	if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
		gl.deleteShader(shader);
		return null;
	}
	return shader;
}

function linkProgram(
	gl: WebGLRenderingContext,
	vertSource: string,
	fragSource: string,
	attributes: readonly string[],
) {
	const vert = compileShader(gl, gl.VERTEX_SHADER, vertSource);
	const frag = compileShader(gl, gl.FRAGMENT_SHADER, fragSource);
	if (!vert || !frag) {
		if (vert) gl.deleteShader(vert);
		if (frag) gl.deleteShader(frag);
		return null;
	}
	const program = gl.createProgram();
	if (!program) {
		gl.deleteShader(vert);
		gl.deleteShader(frag);
		return null;
	}
	gl.attachShader(program, vert);
	gl.attachShader(program, frag);
	attributes.forEach((name, index) => {
		gl.bindAttribLocation(program, index, name);
	});
	gl.linkProgram(program);
	gl.deleteShader(vert);
	gl.deleteShader(frag);
	if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
		gl.deleteProgram(program);
		return null;
	}
	return program;
}

function resolveBackground(code: HTMLElement): Rgb {
	for (let el: HTMLElement | null = code; el; el = el.parentElement) {
		const bg = getComputedStyle(el).backgroundColor;
		if (bg && bg !== 'transparent' && !/^rgba\([^)]+,\s*0(?:\.0+)?\s*\)$/i.test(bg)) {
			return parseColor(bg);
		}
	}
	const fallback =
		getComputedStyle(document.documentElement).getPropertyValue('--gw-surface').trim() || '#1a1b1f';
	return parseColor(fallback);
}

function measureGlyphs(code: HTMLElement, host: HTMLElement, dpr: number) {
	const hostWidth = host.clientWidth;
	const hostHeight = host.clientHeight;
	if (hostWidth <= 0 || hostHeight <= 0) return null;

	// Place the canvas on whole device pixels so the compositor never resamples it.
	const snap = (v: number) => Math.round(v * dpr) / dpr;
	const hostRect = host.getBoundingClientRect();
	const padLeft = hostRect.left + host.clientLeft;
	const padTop = hostRect.top + host.clientTop;
	const codeRect = code.getBoundingClientRect();
	const left = snap(Math.max(padLeft, codeRect.left - ATLAS_PAD));
	const right = snap(Math.min(padLeft + hostWidth, codeRect.right + ATLAS_PAD));
	let top = snap(padTop);
	let bottom = snap(padTop + hostHeight);
	if ((right - left) * dpr > MAX_CANVAS_DIM || right <= left) return null;

	// Keep full device resolution; very tall blocks are cropped to the area around the viewport.
	if (
		(right - left) * (bottom - top) * dpr * dpr > PIXEL_BUDGET ||
		(bottom - top) * dpr > MAX_CANVAS_DIM
	) {
		top = snap(Math.max(top, -innerHeight * 0.5));
		bottom = snap(Math.min(bottom, innerHeight * 1.5, top + MAX_CANVAS_DIM / dpr));
		if (bottom <= top) return null;
	}

	const canvasLeft = left - padLeft;
	const canvasTop = top - padTop;
	const canvasWidth = right - left;
	const canvasHeight = bottom - top;
	const originX = left;
	const originY = top;

	const codeStyle = getComputedStyle(code);
	const fontSize = Number.parseFloat(codeStyle.fontSize) || 14;
	const font = `${codeStyle.fontStyle} ${codeStyle.fontWeight} ${codeStyle.fontSize} ${codeStyle.fontFamily}`;
	const accentCss =
		getComputedStyle(document.documentElement).getPropertyValue('--gw-accent').trim() || '#60e4ed';
	const accent = parseColor(accentCss);
	const bg = resolveBackground(code);
	const gamma = document.documentElement.dataset.theme === 'light' ? 1 : 1.22;

	const parentColors = new Map<HTMLElement, Rgb>();
	const walker = document.createTreeWalker(code, NodeFilter.SHOW_TEXT);
	const range = document.createRange();
	const glyphs: MeasuredGlyph[] = [];

	for (let current = walker.nextNode(); current; current = walker.nextNode()) {
		if (!(current instanceof Text) || !/\S/.test(current.data)) continue;
		const parent = current.parentElement;
		if (!parent || parent.closest('.gutter, .sr-only')) continue;

		let color = parentColors.get(parent);
		if (!color) {
			color = parseColor(getComputedStyle(parent).color);
			parentColors.set(parent, color);
		}

		for (const { segment: char, index: offset } of graphemeSegmenter.segment(current.data)) {
			if (!/\S/.test(char)) continue;
			range.setStart(current, offset);
			range.setEnd(current, offset + char.length);
			const rects = range.getClientRects();
			let rect: DOMRect | undefined;
			for (let i = rects.length - 1; i >= 0; i--) {
				const r = rects[i];
				if (r.width > 0 && r.height > 0) {
					rect = r;
					break;
				}
			}
			if (rect && rect.bottom > top && rect.top < bottom) {
				glyphs.push({
					char,
					x: rect.left - originX,
					y: rect.top - originY,
					width: rect.width,
					height: rect.height,
					color: EMOJI_RE.test(char) ? [1, 1, 1] : color,
				});
			}
		}
	}

	if (glyphs.length === 0 || glyphs.length > 10000) return null;
	return {
		hostWidth,
		canvasLeft,
		canvasTop,
		canvasWidth,
		canvasHeight,
		font,
		fontSize,
		accent,
		bg,
		gamma,
		glyphs,
	};
}

function buildAtlas(glyphs: MeasuredGlyph[], font: string, fontSize: number, dpr: number) {
	const atlasCanvas = document.createElement('canvas');
	// Mount briefly so CoreText/WebKit honors -webkit-font-smoothing: antialiased during rasterization.
	atlasCanvas.style.cssText =
		'position:fixed;left:-9999px;top:0;pointer-events:none;opacity:0;-webkit-font-smoothing:antialiased';
	document.body.append(atlasCanvas);

	try {
		const ctx = atlasCanvas.getContext('2d');
		if (!ctx) return null;

		ctx.font = font;
		const entries = new Map<string, AtlasEntry>();
		let maxCellWidth = 0;

		for (const glyph of glyphs) {
			if (entries.has(glyph.char)) continue;
			const m = ctx.measureText(glyph.char);
			const ascent = m.fontBoundingBoxAscent || fontSize * 0.8;
			const descent = m.fontBoundingBoxDescent || fontSize * 0.25;
			const w = Math.max(1, Math.ceil(m.width)) + ATLAS_PAD * 2;
			const h = Math.max(1, Math.ceil(ascent + descent)) + ATLAS_PAD * 2;
			if (w > maxCellWidth) maxCellWidth = w;
			entries.set(glyph.char, {
				x: 0,
				y: 0,
				w,
				h,
				ascent,
				descent,
				baseline: 0,
				u0: 0,
				v0: 0,
				u1: 0,
				v1: 0,
			});
		}

		const atlasCssWidth = Math.max(entries.size > 64 ? 512 : 256, maxCellWidth);
		let cursorX = 0;
		let cursorY = 0;
		let rowHeight = 0;

		for (const entry of entries.values()) {
			if (cursorX + entry.w > atlasCssWidth && cursorX > 0) {
				cursorX = 0;
				cursorY += rowHeight + 1;
				rowHeight = 0;
			}
			entry.x = cursorX;
			entry.y = cursorY;
			cursorX += entry.w + 1;
			if (entry.h > rowHeight) rowHeight = entry.h;
		}

		const atlasCssHeight = Math.max(1, cursorY + rowHeight);
		// 2x supersampling keeps an exact 2:1 texel-to-device-pixel ratio vertically.
		const maxAtlasDpr = MAX_CANVAS_DIM / Math.max(atlasCssWidth, atlasCssHeight, 1);
		const atlasDpr = Math.max(1, Math.min(dpr * 2, maxAtlasDpr));
		atlasCanvas.width = Math.max(1, Math.ceil(atlasCssWidth * atlasDpr));
		atlasCanvas.height = Math.max(1, Math.ceil(atlasCssHeight * atlasDpr));

		ctx.setTransform(atlasDpr, 0, 0, atlasDpr, 0, 0);
		ctx.font = font;
		ctx.textBaseline = 'alphabetic';
		ctx.textAlign = 'left';
		ctx.fillStyle = '#fff';

		for (const [char, entry] of entries) {
			// Cells and baselines sit on whole device pixels in the atlas, so snapped quads sample texels cleanly.
			const xPx = Math.round(entry.x * atlasDpr);
			const yPx = Math.round(entry.y * atlasDpr);
			const wDev = Math.floor(entry.w * dpr) / dpr;
			const hDev = Math.floor(entry.h * dpr) / dpr;
			const wPx = Math.round(wDev * atlasDpr);
			const hPx = Math.round(hDev * atlasDpr);
			const baselineDev = Math.round((ATLAS_PAD + entry.ascent) * dpr) / dpr;
			const baselinePx = Math.round(baselineDev * atlasDpr);
			ctx.fillText(char, xPx / atlasDpr + ATLAS_PAD, (yPx + baselinePx) / atlasDpr);
			entry.w = wPx / atlasDpr;
			entry.h = hPx / atlasDpr;
			entry.baseline = baselinePx / atlasDpr;
			entry.u0 = xPx / atlasCanvas.width;
			entry.v0 = yPx / atlasCanvas.height;
			entry.u1 = (xPx + wPx) / atlasCanvas.width;
			entry.v1 = (yPx + hPx) / atlasCanvas.height;
		}

		return { atlasCanvas, entries };
	} finally {
		atlasCanvas.remove();
	}
}

function mountOverlay(
	code: HTMLElement,
	signal: AbortSignal,
	onFinish: () => void,
): OverlayHandle | null {
	const host = code.parentElement;
	if (!host) return null;

	// Match the screen exactly: one canvas pixel per device pixel.
	const dpr = window.devicePixelRatio || 1;
	const measured = measureGlyphs(code, host, dpr);
	if (!measured) return null;

	const {
		hostWidth,
		canvasLeft,
		canvasTop,
		canvasWidth,
		canvasHeight,
		font,
		fontSize,
		accent,
		bg,
		gamma,
		glyphs,
	} = measured;

	const atlas = buildAtlas(glyphs, font, fontSize, dpr);
	if (!atlas) return null;

	const canvas = document.createElement('canvas');
	canvas.className = 'command-gl-canvas';
	canvas.setAttribute('aria-hidden', 'true');
	canvas.style.left = `${canvasLeft}px`;
	canvas.style.top = `${canvasTop}px`;
	canvas.style.width = `${canvasWidth}px`;
	canvas.style.height = `${canvasHeight}px`;
	canvas.width = Math.max(1, Math.round(canvasWidth * dpr));
	canvas.height = Math.max(1, Math.round(canvasHeight * dpr));

	const gl = canvas.getContext('webgl', {
		alpha: false,
		antialias: false,
		depth: false,
		stencil: false,
		powerPreference: 'low-power',
		preserveDrawingBuffer: false,
	});
	if (!gl) return null;

	const program = linkProgram(gl, GLYPH_VERT, GLYPH_FRAG, ['aPos', 'aUv', 'aColor', 'aMotion']);
	const vbo = gl.createBuffer();
	const ibo = gl.createBuffer();
	const atlasTex = gl.createTexture();

	if (!program || !vbo || !ibo || !atlasTex) {
		if (vbo) gl.deleteBuffer(vbo);
		if (ibo) gl.deleteBuffer(ibo);
		if (atlasTex) gl.deleteTexture(atlasTex);
		if (program) gl.deleteProgram(program);
		gl.getExtension('WEBGL_lose_context')?.loseContext();
		return null;
	}

	const count = glyphs.length;
	const vertices = new Float32Array(count * 4 * 9);
	const indices = new Uint16Array(count * 6);

	const lead = code.closest('.hero-copy') ? 200 : 70;
	const stagger = Math.min(14, 1500 / count);
	let maxEnd = 0;
	let vOffset = 0;
	let iOffset = 0;

	for (let i = 0; i < count; i++) {
		const glyph = glyphs[i];
		const entry = atlas.entries.get(glyph.char);
		if (!entry) continue;

		const delay = lead + i * stagger + ((i * 53) % 220);
		const shiftY = (i % 2 ? -0.65 : 0.65) * fontSize;
		const end = delay + DURATION_MS;
		if (end > maxEnd) maxEnd = end;

		// Browsers place the text baseline on a whole device pixel; mirror that exactly.
		const roundedAscent = Math.round(entry.ascent);
		const roundedHeight = roundedAscent + Math.round(entry.descent);
		const ascentOffset =
			Math.abs(glyph.height - roundedHeight) < 0.05
				? roundedAscent
				: (glyph.height - entry.ascent - entry.descent) / 2 + entry.ascent;
		const baselineY = Math.round((glyph.y + ascentOffset) * dpr) / dpr;
		const qx0 = glyph.x - ATLAS_PAD;
		const qy0 = baselineY - entry.baseline;
		const qx1 = qx0 + entry.w;
		const qy1 = qy0 + entry.h;

		const [r, g, b] = glyph.color;
		const baseVertex = vOffset / 9;

		// Top-left
		vertices[vOffset++] = qx0;
		vertices[vOffset++] = qy0;
		vertices[vOffset++] = entry.u0;
		vertices[vOffset++] = entry.v0;
		vertices[vOffset++] = r;
		vertices[vOffset++] = g;
		vertices[vOffset++] = b;
		vertices[vOffset++] = delay;
		vertices[vOffset++] = shiftY;

		// Top-right
		vertices[vOffset++] = qx1;
		vertices[vOffset++] = qy0;
		vertices[vOffset++] = entry.u1;
		vertices[vOffset++] = entry.v0;
		vertices[vOffset++] = r;
		vertices[vOffset++] = g;
		vertices[vOffset++] = b;
		vertices[vOffset++] = delay;
		vertices[vOffset++] = shiftY;

		// Bottom-right
		vertices[vOffset++] = qx1;
		vertices[vOffset++] = qy1;
		vertices[vOffset++] = entry.u1;
		vertices[vOffset++] = entry.v1;
		vertices[vOffset++] = r;
		vertices[vOffset++] = g;
		vertices[vOffset++] = b;
		vertices[vOffset++] = delay;
		vertices[vOffset++] = shiftY;

		// Bottom-left
		vertices[vOffset++] = qx0;
		vertices[vOffset++] = qy1;
		vertices[vOffset++] = entry.u0;
		vertices[vOffset++] = entry.v1;
		vertices[vOffset++] = r;
		vertices[vOffset++] = g;
		vertices[vOffset++] = b;
		vertices[vOffset++] = delay;
		vertices[vOffset++] = shiftY;

		indices[iOffset++] = baseVertex;
		indices[iOffset++] = baseVertex + 1;
		indices[iOffset++] = baseVertex + 2;
		indices[iOffset++] = baseVertex;
		indices[iOffset++] = baseVertex + 2;
		indices[iOffset++] = baseVertex + 3;
	}

	const indexCount = iOffset;

	gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
	gl.bufferData(gl.ARRAY_BUFFER, vertices.subarray(0, vOffset), gl.STATIC_DRAW);
	gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
	gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices.subarray(0, indexCount), gl.STATIC_DRAW);

	gl.activeTexture(gl.TEXTURE0);
	gl.bindTexture(gl.TEXTURE_2D, atlasTex);
	gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
	gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, 0);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
	gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, atlas.atlasCanvas);

	gl.viewport(0, 0, canvas.width, canvas.height);
	gl.clearColor(bg[0], bg[1], bg[2], 1);
	gl.enable(gl.BLEND);
	gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

	gl.useProgram(program);
	gl.enableVertexAttribArray(0);
	gl.enableVertexAttribArray(1);
	gl.enableVertexAttribArray(2);
	gl.enableVertexAttribArray(3);
	gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 36, 0);
	gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 36, 8);
	gl.vertexAttribPointer(2, 3, gl.FLOAT, false, 36, 16);
	gl.vertexAttribPointer(3, 2, gl.FLOAT, false, 36, 28);

	gl.uniform2f(gl.getUniformLocation(program, 'uViewSize'), canvasWidth, canvasHeight);
	gl.uniform3f(gl.getUniformLocation(program, 'uAccent'), accent[0], accent[1], accent[2]);
	gl.uniform1f(gl.getUniformLocation(program, 'uDuration'), DURATION_MS);
	gl.uniform1f(gl.getUniformLocation(program, 'uGamma'), gamma);
	gl.uniform1i(gl.getUniformLocation(program, 'uAtlas'), 0);
	const timeLoc = gl.getUniformLocation(program, 'uTime');

	let finished = false;
	let fading = false;
	let contextLost = false;
	const totalEnd = maxEnd + FADE_OUT_MS;
	const resizeObserver = new ResizeObserver(() => {
		if (Math.abs(host.clientWidth - hostWidth) > 1) finish();
	});

	const finish = () => {
		if (finished) return;
		finished = true;
		resizeObserver.disconnect();
		code.removeAttribute('data-command-pending');
		if (!contextLost) {
			gl.deleteBuffer(vbo);
			gl.deleteBuffer(ibo);
			gl.deleteTexture(atlasTex);
			gl.deleteProgram(program);
			gl.getExtension('WEBGL_lose_context')?.loseContext();
		}
		canvas.remove();
		if (!host.querySelector('.command-gl-canvas')) {
			host.removeAttribute('data-command-gl-host');
		}
		onFinish();
	};

	const draw = (elapsed: number) => {
		if (finished || contextLost) return;
		gl.clear(gl.COLOR_BUFFER_BIT);
		gl.uniform1f(timeLoc, elapsed);
		gl.drawElements(gl.TRIANGLES, indexCount, gl.UNSIGNED_SHORT, 0);
	};

	const step = (elapsed: number) => {
		if (finished || contextLost) return;
		if (elapsed < maxEnd) {
			draw(elapsed);
			return;
		}
		if (!fading) {
			fading = true;
			draw(maxEnd);
			code.removeAttribute('data-command-pending');
		}
		canvas.style.opacity = String(Math.max(0, 1 - (elapsed - maxEnd) / FADE_OUT_MS));
	};

	canvas.addEventListener(
		'webglcontextlost',
		(event) => {
			event.preventDefault();
			contextLost = true;
			finish();
		},
		{ signal },
	);

	host.setAttribute('data-command-gl-host', '');
	host.append(canvas);
	resizeObserver.observe(host);
	draw(0);

	return {
		start: performance.now(),
		totalEnd,
		step,
		finish,
	};
}

document.addEventListener('astro:page-load', () => {
	const reduced = matchMedia('(prefers-reduced-motion: reduce)');
	if (reduced.matches) return;
	const commands = document.querySelectorAll<HTMLElement>(COMMAND_SELECTOR);
	if (commands.length === 0) return;

	const controller = new AbortController();
	const { signal } = controller;
	const active = new Map<HTMLElement, OverlayHandle>();
	let rafId = 0;

	const tick = (now: number) => {
		rafId = 0;
		for (const item of [...active.values()]) {
			const elapsed = now - item.start;
			if (elapsed >= item.totalEnd) item.finish();
			else item.step(elapsed);
		}
		if (active.size > 0 && !document.hidden && !signal.aborted) {
			rafId = requestAnimationFrame(tick);
		}
	};

	const ensureLoop = () => {
		if (!rafId && active.size > 0 && !document.hidden && !signal.aborted) {
			rafId = requestAnimationFrame(tick);
		}
	};

	const launch = async (code: HTMLElement) => {
		if (document.fonts.status !== 'loaded') await document.fonts.ready;
		if (signal.aborted || reduced.matches || !code.isConnected) {
			code.removeAttribute('data-command-pending');
			return;
		}
		if (active.size >= MAX_ACTIVE_CONTEXTS) {
			active.values().next().value?.finish();
		}
		const handle = mountOverlay(code, signal, () => active.delete(code));
		if (!handle) {
			code.removeAttribute('data-command-pending');
			return;
		}
		active.set(code, handle);
		ensureLoop();
	};

	const observer = new IntersectionObserver(
		(entries) => {
			for (const entry of entries) {
				if (!entry.isIntersecting || !(entry.target instanceof HTMLElement)) continue;
				const code = entry.target;
				observer.unobserve(code);
				void launch(code);
			}
		},
		{ rootMargin: '0px 0px -48px 0px', threshold: 0 },
	);

	for (const code of commands) {
		code.setAttribute('data-command-pending', '');
		observer.observe(code);
	}

	const themeObserver = new MutationObserver(() => {
		for (const item of [...active.values()]) item.finish();
	});
	themeObserver.observe(document.documentElement, {
		attributes: true,
		attributeFilter: ['data-theme'],
	});

	const stop = () => {
		controller.abort();
		observer.disconnect();
		themeObserver.disconnect();
		if (rafId) {
			cancelAnimationFrame(rafId);
			rafId = 0;
		}
		for (const item of [...active.values()]) item.finish();
		active.clear();
		for (const code of commands) code.removeAttribute('data-command-pending');
	};

	document.addEventListener('visibilitychange', ensureLoop, { signal });
	reduced.addEventListener('change', stop, { signal });
	document.addEventListener('astro:before-swap', stop, { once: true });
});

export {};
