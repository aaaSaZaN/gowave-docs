import { sampleSparkDots, WAVE_STRANDS } from '../lib/wave';

const CYCLE_MS = 16500;
const SUBDIVISIONS_PER_SEGMENT = 36;
const SEGMENTS_PER_STRAND = 4;
const CROSS_SECTIONS_PER_STRAND = SUBDIVISIONS_PER_SEGMENT * SEGMENTS_PER_STRAND + 1;
const MAX_SPARK_DOTS = 1024;
const PIXEL_BUDGET = 2_400_000;
const PALETTE_WIDTH = 256;
const PALETTE_HEIGHT = 4;

const RIBBON_VERT = `
precision highp float;
attribute float aDepth;
attribute float aU;
attribute float aSide;
attribute float aPalette;
attribute float aOpacity;
uniform float uPhase;
uniform vec2 uOffset;
uniform vec2 uScale;
uniform vec2 uResolution;
varying float vEdge;
varying float vHalfW;
varying float vOpacity;
varying vec2 vUv;

void main() {
	float angle = uPhase * 6.28318530718;
	float sway = sin(angle + aDepth * 2.6);
	float twist = cos(angle - aDepth * 1.9);
	float leftX = 76.0 + 42.0 * aDepth + 18.0 * twist + uOffset.x * 0.5;
	float leftY = 98.0 + 170.0 * aDepth + 33.0 * sway + uOffset.y * 0.65;
	float lowX = 365.0 + 105.0 * sway - uOffset.x;
	float lowY = 493.0 + 72.0 * aDepth + 22.0 * twist - uOffset.y * 0.55;
	float rightX = 606.0 + 62.0 * aDepth + 14.0 * sway + uOffset.x * 0.5;
	float rightY = 214.0 - 116.0 * aDepth + 37.0 * twist + uOffset.y * 0.75;
	float startY = 316.0 + 110.0 * aDepth + 45.0 * twist;
	float endY = 310.0 + 145.0 * aDepth - 50.0 * sway;

	float seg = min(floor(aU), 3.0);
	float t = aU - seg;
	vec2 p0;
	vec2 p1;
	vec2 p2;
	vec2 p3;

	if (seg < 0.5) {
		p0 = vec2(-24.0, startY);
		p1 = vec2(12.0, startY);
		p2 = vec2(leftX - 64.0, leftY);
		p3 = vec2(leftX, leftY);
	} else if (seg < 1.5) {
		p0 = vec2(leftX, leftY);
		p1 = vec2(leftX + 80.0, leftY);
		p2 = vec2(lowX - 135.0, lowY);
		p3 = vec2(lowX, lowY);
	} else if (seg < 2.5) {
		p0 = vec2(lowX, lowY);
		p1 = vec2(lowX + 128.0, lowY);
		p2 = vec2(rightX - 94.0, rightY);
		p3 = vec2(rightX, rightY);
	} else {
		p0 = vec2(rightX, rightY);
		p1 = vec2(rightX + 60.0, rightY);
		p2 = vec2(763.0, endY);
		p3 = vec2(784.0, endY);
	}

	float mt = 1.0 - t;
	vec2 pSvg = mt * mt * mt * p0 + 3.0 * mt * mt * t * p1 + 3.0 * mt * t * t * p2 + t * t * t * p3;
	vec2 dSvg = 3.0 * (mt * mt * (p1 - p0) + 2.0 * mt * t * (p2 - p1) + t * t * (p3 - p2));
	vec2 pPx = pSvg * uScale;
	vec2 dPx = dSvg * uScale;
	float dLen = length(dPx);
	vec2 tPx = dLen > 1e-4 ? dPx / dLen : vec2(1.0, 0.0);
	vec2 nPx = vec2(-tPx.y, tPx.x);
	float rPx = length((0.425 * uScale) * nPx);
	float halfW = max(rPx, 0.5);
	float thinScale = rPx < 0.5 ? (rPx / 0.5) : 1.0;
	float ext = halfW + 0.75;
	vec2 posPx = pPx + nPx * (aSide * ext);

	gl_Position = vec4(
		(posPx.x / uResolution.x) * 2.0 - 1.0,
		1.0 - (posPx.y / uResolution.y) * 2.0,
		0.0,
		1.0
	);
	vEdge = aSide * ext;
	vHalfW = halfW;
	vOpacity = aOpacity * thinScale;
	vUv = vec2(clamp(pSvg.x / 760.0, 0.0, 1.0), aPalette);
}
`;

const RIBBON_FRAG = `
precision mediump float;
uniform sampler2D uPalette;
varying float vEdge;
varying float vHalfW;
varying float vOpacity;
varying vec2 vUv;

void main() {
	float cov = clamp(vHalfW + 0.5 - abs(vEdge), 0.0, 1.0);
	vec3 col = texture2D(uPalette, vUv).rgb;
	gl_FragColor = vec4(col, vOpacity * cov);
}
`;

const SPARK_VERT = `
precision highp float;
attribute vec2 aCorner;
attribute vec2 aSvgPos;
attribute float aOpacity;
uniform vec2 uScale;
uniform vec2 uResolution;
varying vec2 vOffset;
varying vec2 vRad;
varying float vOpacity;
varying float vU;

void main() {
	vec2 rawRad = 1.02 * uScale;
	vec2 rad = max(rawRad, vec2(0.5));
	float areaScale = min(1.0, (rawRad.x * rawRad.y) / (rad.x * rad.y));
	vec2 offsetPx = aCorner * (rad + 1.0);
	vec2 posPx = aSvgPos * uScale + offsetPx;

	gl_Position = vec4(
		(posPx.x / uResolution.x) * 2.0 - 1.0,
		1.0 - (posPx.y / uResolution.y) * 2.0,
		0.0,
		1.0
	);
	vOffset = offsetPx;
	vRad = rad;
	vOpacity = aOpacity * areaScale;
	vU = clamp(aSvgPos.x / 760.0, 0.0, 1.0);
}
`;

const SPARK_FRAG = `
precision mediump float;
uniform sampler2D uPalette;
varying vec2 vOffset;
varying vec2 vRad;
varying float vOpacity;
varying float vU;

void main() {
	vec2 q = vOffset / vRad;
	float k0 = length(q);
	float k1 = length(vOffset / (vRad * vRad));
	float sd = (k0 < 1e-4 || k1 < 1e-4) ? -min(vRad.x, vRad.y) : k0 * (k0 - 1.0) / k1;
	float cov = clamp(0.5 - sd, 0.0, 1.0);
	vec3 col = texture2D(uPalette, vec2(vU, 0.75)).rgb;
	gl_FragColor = vec4(col, vOpacity * cov);
}
`;

const FADE_VERT = `
precision highp float;
attribute vec2 aPos;
attribute float aFadeAlpha;
varying float vFadeAlpha;

void main() {
	gl_Position = vec4(aPos, 0.0, 1.0);
	vFadeAlpha = aFadeAlpha;
}
`;

const FADE_FRAG = `
precision mediump float;
uniform vec3 uBgColor;
varying float vFadeAlpha;

void main() {
	gl_FragColor = vec4(uBgColor, vFadeAlpha);
}
`;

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

function buildRibbonGeometry() {
	const groups = [
		{ strand: WAVE_STRANDS[0], paletteV: 0.25 },
		{ strand: WAVE_STRANDS[1], paletteV: 0.75 },
	] as const;
	const strandCount = groups[0].strand.count + groups[1].strand.count;
	const vertices = new Float32Array(strandCount * CROSS_SECTIONS_PER_STRAND * 2 * 5);
	const indices = new Uint16Array(strandCount * (CROSS_SECTIONS_PER_STRAND - 1) * 6);

	let vOffset = 0;
	let iOffset = 0;
	let strandIndex = 0;

	for (const { strand, paletteV } of groups) {
		for (let i = 0; i < strand.count; i++) {
			const depth = strand.from + ((strand.to - strand.from) * i) / (strand.count - 1);
			const opacity = 0.36 + (i / strand.count) * 0.48;
			const baseVertex = strandIndex * CROSS_SECTIONS_PER_STRAND * 2;

			for (let step = 0; step < CROSS_SECTIONS_PER_STRAND; step++) {
				const u = step / SUBDIVISIONS_PER_SEGMENT;
				for (const side of [-1, 1]) {
					vertices[vOffset++] = depth;
					vertices[vOffset++] = u;
					vertices[vOffset++] = side;
					vertices[vOffset++] = paletteV;
					vertices[vOffset++] = opacity;
				}
			}

			for (let q = 0; q < CROSS_SECTIONS_PER_STRAND - 1; q++) {
				const v0 = baseVertex + q * 2;
				const v1 = v0 + 1;
				const v2 = v0 + 2;
				const v3 = v0 + 3;
				indices[iOffset++] = v0;
				indices[iOffset++] = v1;
				indices[iOffset++] = v2;
				indices[iOffset++] = v2;
				indices[iOffset++] = v1;
				indices[iOffset++] = v3;
			}

			strandIndex++;
		}
	}

	return { vertices, indices, indexCount: indices.length };
}

function buildSparkStaticGeometry() {
	const corners = new Float32Array(MAX_SPARK_DOTS * 4 * 2);
	const indices = new Uint16Array(MAX_SPARK_DOTS * 6);

	for (let i = 0; i < MAX_SPARK_DOTS; i++) {
		const cBase = i * 8;
		corners[cBase] = -1;
		corners[cBase + 1] = -1;
		corners[cBase + 2] = 1;
		corners[cBase + 3] = -1;
		corners[cBase + 4] = 1;
		corners[cBase + 5] = 1;
		corners[cBase + 6] = -1;
		corners[cBase + 7] = 1;

		const vBase = i * 4;
		const iBase = i * 6;
		indices[iBase] = vBase;
		indices[iBase + 1] = vBase + 1;
		indices[iBase + 2] = vBase + 2;
		indices[iBase + 3] = vBase;
		indices[iBase + 4] = vBase + 2;
		indices[iBase + 5] = vBase + 3;
	}

	return { corners, indices };
}

function buildFadeStripGeometry() {
	const stops: ReadonlyArray<readonly [number, number]> = [
		[0.06, 0],
		[0.16, 1 - 9 / 15],
		[0.32, 1 - 1 / 15],
		[0.68, 1 - 1 / 15],
		[0.84, 1 - 9 / 15],
		[0.94, 0],
	];
	const data = new Float32Array(stops.length * 2 * 3);
	let offset = 0;
	for (const [xNorm, alpha] of stops) {
		const ndcX = xNorm * 2 - 1;
		data[offset++] = ndcX;
		data[offset++] = -1;
		data[offset++] = alpha;
		data[offset++] = ndcX;
		data[offset++] = 1;
		data[offset++] = alpha;
	}
	return data;
}

document.addEventListener('astro:page-load', () => {
	const stage = document.querySelector<HTMLElement>('.wave-stage');
	const hero = stage?.closest<HTMLElement>('[data-gowave-intro]');
	const canvas = stage?.querySelector<HTMLCanvasElement>('.wave-canvas');
	if (!stage || !hero) return;

	const reduced = matchMedia('(prefers-reduced-motion: reduce)');
	const compact = matchMedia('(width < 60rem)');
	const controller = new AbortController();
	const { signal } = controller;

	let visible = false;
	let contextLost = false;
	let glReady = false;
	let resizeObserver: ResizeObserver | undefined;
	let themeObserver: MutationObserver | undefined;
	let cleanupGl: (() => void) | undefined;

	let rafId = 0;
	let lastDraw = 0;
	let elapsed = 0;
	let x = 0;
	let y = 0;
	let targetX = 0;
	let targetY = 0;
	let pendingPointer: PointerEvent | undefined;
	let drawFrame: (() => void) | undefined;

	const stopLoop = () => {
		if (rafId) {
			cancelAnimationFrame(rafId);
			rafId = 0;
		}
		lastDraw = 0;
	};

	const tick = (now: number) => {
		rafId = requestAnimationFrame(tick);

		const dt = lastDraw === 0 ? 16.67 : Math.min(now - lastDraw, 100);
		lastDraw = now;
		elapsed = (elapsed + dt) % CYCLE_MS;

		// Read geometry once per drawn frame, even on a high-polling-rate mouse.
		if (pendingPointer) {
			const rect = hero.getBoundingClientRect();
			if (rect.width > 0 && rect.height > 0) {
				targetX = ((pendingPointer.clientX - rect.left) / rect.width - 0.5) * 72;
				targetY = ((pendingPointer.clientY - rect.top) / rect.height - 0.5) * 96;
			}
			pendingPointer = undefined;
		}

		// Preserve the original 9% easing per frame at 45 fps (24 on small screens).
		const follow = 1 - 0.91 ** ((dt * (compact.matches ? 24 : 45)) / 1000);
		x += (targetX - x) * follow;
		y += (targetY - y) * follow;
		drawFrame?.();
	};

	const sync = () => {
		if (glReady && visible && !document.hidden && !reduced.matches && !contextLost) {
			if (!rafId) rafId = requestAnimationFrame(tick);
		} else {
			stopLoop();
		}
	};

	const observer = new IntersectionObserver((entries) => {
		for (const entry of entries) {
			visible = entry.isIntersecting;
			sync();
		}
	});
	observer.observe(stage);

	const heroObserver = new IntersectionObserver(
		(entries) => {
			for (const entry of entries) {
				document.body.toggleAttribute(
					'data-below-hero',
					!entry.isIntersecting || entry.intersectionRatio < 0.45,
				);
			}
		},
		{ threshold: [0, 0.45] },
	);
	heroObserver.observe(hero);

	const initWebGL = () => {
		if (!canvas) return;
		const gl = canvas.getContext('webgl', {
			alpha: false,
			antialias: false,
			depth: false,
			stencil: false,
			powerPreference: 'low-power',
			preserveDrawingBuffer: false,
		});
		if (!gl) return;

		const ribbonProg = linkProgram(gl, RIBBON_VERT, RIBBON_FRAG, [
			'aDepth',
			'aU',
			'aSide',
			'aPalette',
			'aOpacity',
		]);
		const sparkProg = linkProgram(gl, SPARK_VERT, SPARK_FRAG, ['aCorner', 'aSvgPos', 'aOpacity']);
		const fadeProg = linkProgram(gl, FADE_VERT, FADE_FRAG, ['aPos', 'aFadeAlpha']);
		if (!ribbonProg || !sparkProg || !fadeProg) {
			if (ribbonProg) gl.deleteProgram(ribbonProg);
			if (sparkProg) gl.deleteProgram(sparkProg);
			if (fadeProg) gl.deleteProgram(fadeProg);
			return;
		}

		const paletteCanvas = document.createElement('canvas');
		paletteCanvas.width = PALETTE_WIDTH;
		paletteCanvas.height = PALETTE_HEIGHT;
		const ctx2d = paletteCanvas.getContext('2d', { willReadFrequently: true });
		const paletteTex = gl.createTexture();
		if (!ctx2d || !paletteTex) {
			gl.deleteProgram(ribbonProg);
			gl.deleteProgram(sparkProg);
			gl.deleteProgram(fadeProg);
			if (paletteTex) gl.deleteTexture(paletteTex);
			return;
		}

		const ribbonGeom = buildRibbonGeometry();
		const sparkStatic = buildSparkStaticGeometry();
		const fadeData = buildFadeStripGeometry();

		const ribbonVbo = gl.createBuffer();
		const ribbonIbo = gl.createBuffer();
		const sparkCornerVbo = gl.createBuffer();
		const sparkDynVbo = gl.createBuffer();
		const sparkIbo = gl.createBuffer();
		const fadeVbo = gl.createBuffer();

		if (!ribbonVbo || !ribbonIbo || !sparkCornerVbo || !sparkDynVbo || !sparkIbo || !fadeVbo) {
			for (const buf of [ribbonVbo, ribbonIbo, sparkCornerVbo, sparkDynVbo, sparkIbo, fadeVbo]) {
				if (buf) gl.deleteBuffer(buf);
			}
			gl.deleteTexture(paletteTex);
			gl.deleteProgram(ribbonProg);
			gl.deleteProgram(sparkProg);
			gl.deleteProgram(fadeProg);
			return;
		}

		gl.bindBuffer(gl.ARRAY_BUFFER, ribbonVbo);
		gl.bufferData(gl.ARRAY_BUFFER, ribbonGeom.vertices, gl.STATIC_DRAW);
		gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ribbonIbo);
		gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, ribbonGeom.indices, gl.STATIC_DRAW);

		gl.bindBuffer(gl.ARRAY_BUFFER, sparkCornerVbo);
		gl.bufferData(gl.ARRAY_BUFFER, sparkStatic.corners, gl.STATIC_DRAW);
		gl.bindBuffer(gl.ARRAY_BUFFER, sparkDynVbo);
		gl.bufferData(gl.ARRAY_BUFFER, MAX_SPARK_DOTS * 4 * 3 * 4, gl.DYNAMIC_DRAW);
		gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, sparkIbo);
		gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, sparkStatic.indices, gl.STATIC_DRAW);

		gl.bindBuffer(gl.ARRAY_BUFFER, fadeVbo);
		gl.bufferData(gl.ARRAY_BUFFER, fadeData, gl.STATIC_DRAW);

		const sparkPoints = new Float32Array(MAX_SPARK_DOTS * 3);
		const sparkVertices = new Float32Array(MAX_SPARK_DOTS * 4 * 3);
		const bgColor: [number, number, number] = [0.063, 0.067, 0.075];

		const rPhaseLoc = gl.getUniformLocation(ribbonProg, 'uPhase');
		const rOffsetLoc = gl.getUniformLocation(ribbonProg, 'uOffset');
		const rScaleLoc = gl.getUniformLocation(ribbonProg, 'uScale');
		const rResLoc = gl.getUniformLocation(ribbonProg, 'uResolution');
		const rPalLoc = gl.getUniformLocation(ribbonProg, 'uPalette');

		const sScaleLoc = gl.getUniformLocation(sparkProg, 'uScale');
		const sResLoc = gl.getUniformLocation(sparkProg, 'uResolution');
		const sPalLoc = gl.getUniformLocation(sparkProg, 'uPalette');

		const fBgLoc = gl.getUniformLocation(fadeProg, 'uBgColor');

		const updatePalette = () => {
			const styles = getComputedStyle(stage);
			const readVar = (name: string, fallback: string) =>
				styles.getPropertyValue(name).trim() || fallback;

			const bgCss = readVar('--gw-bg', '#101113');
			const coral = readVar('--gw-coral', '#ff8466');
			const sand = readVar('--sand', '#ffc686');
			const deep = readVar('--deep', '#428efa');
			const sea = readVar('--sea', '#30dded');
			const foam = readVar('--foam', '#a4fff2');

			ctx2d.clearRect(0, 0, 1, 1);
			ctx2d.fillStyle = bgCss;
			ctx2d.fillRect(0, 0, 1, 1);
			const bgPx = ctx2d.getImageData(0, 0, 1, 1).data;
			bgColor[0] = bgPx[0] / 255;
			bgColor[1] = bgPx[1] / 255;
			bgColor[2] = bgPx[2] / 255;

			const emberGrad = ctx2d.createLinearGradient(0, 0, PALETTE_WIDTH, 0);
			emberGrad.addColorStop(0, coral);
			emberGrad.addColorStop(0.34, sand);
			emberGrad.addColorStop(0.75, coral);
			emberGrad.addColorStop(1, sand);
			ctx2d.fillStyle = emberGrad;
			ctx2d.fillRect(0, 0, PALETTE_WIDTH, 2);

			const waterGrad = ctx2d.createLinearGradient(0, 0, PALETTE_WIDTH, 0);
			waterGrad.addColorStop(0, deep);
			waterGrad.addColorStop(0.18, sea);
			waterGrad.addColorStop(0.48, foam);
			waterGrad.addColorStop(0.79, deep);
			waterGrad.addColorStop(1, sea);
			ctx2d.fillStyle = waterGrad;
			ctx2d.fillRect(0, 2, PALETTE_WIDTH, 2);

			gl.activeTexture(gl.TEXTURE0);
			gl.bindTexture(gl.TEXTURE_2D, paletteTex);
			gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
			gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, paletteCanvas);
		};

		let viewWidth = 0;
		let viewHeight = 0;

		drawFrame = () => {
			if (contextLost || viewWidth <= 0 || viewHeight <= 0) return;

			const phase = elapsed / CYCLE_MS;
			const scaleX = viewWidth / 760;
			const scaleY = viewHeight / 640;

			gl.clearColor(bgColor[0], bgColor[1], bgColor[2], 1);
			gl.clear(gl.COLOR_BUFFER_BIT);
			gl.enable(gl.BLEND);
			gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

			gl.activeTexture(gl.TEXTURE0);
			gl.bindTexture(gl.TEXTURE_2D, paletteTex);

			// Pass 1: 50 ribbon strands (14 ember + 36 water)
			gl.useProgram(ribbonProg);
			gl.uniform1f(rPhaseLoc, phase);
			gl.uniform2f(rOffsetLoc, x, y);
			gl.uniform2f(rScaleLoc, scaleX, scaleY);
			gl.uniform2f(rResLoc, viewWidth, viewHeight);
			gl.uniform1i(rPalLoc, 0);

			gl.bindBuffer(gl.ARRAY_BUFFER, ribbonVbo);
			gl.enableVertexAttribArray(0);
			gl.enableVertexAttribArray(1);
			gl.enableVertexAttribArray(2);
			gl.enableVertexAttribArray(3);
			gl.enableVertexAttribArray(4);
			gl.vertexAttribPointer(0, 1, gl.FLOAT, false, 20, 0);
			gl.vertexAttribPointer(1, 1, gl.FLOAT, false, 20, 4);
			gl.vertexAttribPointer(2, 1, gl.FLOAT, false, 20, 8);
			gl.vertexAttribPointer(3, 1, gl.FLOAT, false, 20, 12);
			gl.vertexAttribPointer(4, 1, gl.FLOAT, false, 20, 16);
			gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ribbonIbo);
			gl.drawElements(gl.TRIANGLES, ribbonGeom.indexCount, gl.UNSIGNED_SHORT, 0);

			// Pass 2: 4 spark dotted strands
			const dotCount = sampleSparkDots(phase, x, y, sparkPoints);
			if (dotCount > 0) {
				for (let i = 0; i < dotCount; i++) {
					const src = i * 3;
					const sx = sparkPoints[src];
					const sy = sparkPoints[src + 1];
					const op = sparkPoints[src + 2];
					const dst = i * 12;
					sparkVertices[dst] = sx;
					sparkVertices[dst + 1] = sy;
					sparkVertices[dst + 2] = op;
					sparkVertices[dst + 3] = sx;
					sparkVertices[dst + 4] = sy;
					sparkVertices[dst + 5] = op;
					sparkVertices[dst + 6] = sx;
					sparkVertices[dst + 7] = sy;
					sparkVertices[dst + 8] = op;
					sparkVertices[dst + 9] = sx;
					sparkVertices[dst + 10] = sy;
					sparkVertices[dst + 11] = op;
				}

				gl.disableVertexAttribArray(3);
				gl.disableVertexAttribArray(4);
				gl.useProgram(sparkProg);
				gl.uniform2f(sScaleLoc, scaleX, scaleY);
				gl.uniform2f(sResLoc, viewWidth, viewHeight);
				gl.uniform1i(sPalLoc, 0);

				gl.bindBuffer(gl.ARRAY_BUFFER, sparkCornerVbo);
				gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0);
				gl.bindBuffer(gl.ARRAY_BUFFER, sparkDynVbo);
				gl.bufferSubData(gl.ARRAY_BUFFER, 0, sparkVertices.subarray(0, dotCount * 12));
				gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 12, 0);
				gl.vertexAttribPointer(2, 1, gl.FLOAT, false, 12, 8);
				gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, sparkIbo);
				gl.drawElements(gl.TRIANGLES, dotCount * 6, gl.UNSIGNED_SHORT, 0);
			}

			// Pass 3: Horizontal readability mask fade over background (desktop/tablet only)
			if (!compact.matches) {
				gl.disableVertexAttribArray(2);
				gl.disableVertexAttribArray(3);
				gl.disableVertexAttribArray(4);
				gl.useProgram(fadeProg);
				gl.uniform3f(fBgLoc, bgColor[0], bgColor[1], bgColor[2]);
				gl.bindBuffer(gl.ARRAY_BUFFER, fadeVbo);
				gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 12, 0);
				gl.vertexAttribPointer(1, 1, gl.FLOAT, false, 12, 8);
				gl.drawArrays(gl.TRIANGLE_STRIP, 0, 12);
			}
		};

		const syncSize = () => {
			const cssWidth = stage.clientWidth;
			const cssHeight = stage.clientHeight;
			if (cssWidth <= 0 || cssHeight <= 0) return false;

			const rawDpr = Math.min(window.devicePixelRatio || 1, 2);
			const budgetDpr = Math.sqrt(PIXEL_BUDGET / (cssWidth * cssHeight));
			const dpr = Math.max(1, Math.min(rawDpr, budgetDpr));
			const nextWidth = Math.max(1, Math.round(cssWidth * dpr));
			const nextHeight = Math.max(1, Math.round(cssHeight * dpr));

			if (nextWidth !== viewWidth || nextHeight !== viewHeight) {
				viewWidth = nextWidth;
				viewHeight = nextHeight;
				canvas.width = nextWidth;
				canvas.height = nextHeight;
				gl.viewport(0, 0, nextWidth, nextHeight);
			}

			drawFrame?.();
			if (!glReady) {
				glReady = true;
				stage.setAttribute('data-gl-ready', '');
				sync();
			}
			return true;
		};

		updatePalette();
		syncSize();

		resizeObserver = new ResizeObserver(() => {
			syncSize();
		});
		resizeObserver.observe(stage);

		compact.addEventListener('change', syncSize, { signal });

		themeObserver = new MutationObserver(() => {
			updatePalette();
			drawFrame?.();
		});
		themeObserver.observe(document.documentElement, {
			attributes: true,
			attributeFilter: ['data-theme'],
		});

		canvas.addEventListener(
			'webglcontextlost',
			(event) => {
				event.preventDefault();
				contextLost = true;
				glReady = false;
				sync();
				stage.removeAttribute('data-gl-ready');
			},
			{ signal },
		);

		cleanupGl = () => {
			for (const buf of [ribbonVbo, ribbonIbo, sparkCornerVbo, sparkDynVbo, sparkIbo, fadeVbo]) {
				gl.deleteBuffer(buf);
			}
			gl.deleteTexture(paletteTex);
			gl.deleteProgram(ribbonProg);
			gl.deleteProgram(sparkProg);
			gl.deleteProgram(fadeProg);
			gl.getExtension('WEBGL_lose_context')?.loseContext();
		};
	};

	initWebGL();

	document.addEventListener('visibilitychange', sync, { signal });
	reduced.addEventListener('change', sync, { signal });
	hero.addEventListener(
		'pointermove',
		(event) => {
			if (event.pointerType !== 'mouse' || reduced.matches) return;
			pendingPointer = event;
		},
		{ signal },
	);
	hero.addEventListener(
		'pointerleave',
		() => {
			pendingPointer = undefined;
			targetX = targetY = 0;
		},
		{ signal },
	);
	document.addEventListener(
		'astro:before-swap',
		() => {
			stopLoop();
			controller.abort();
			observer.disconnect();
			heroObserver.disconnect();
			resizeObserver?.disconnect();
			themeObserver?.disconnect();
			cleanupGl?.();
			document.body.removeAttribute('data-below-hero');
		},
		{ once: true },
	);
});
