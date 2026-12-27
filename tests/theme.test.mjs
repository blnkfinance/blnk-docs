import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { JSDOM } from 'jsdom';
import ts from 'typescript';

const docs = JSON.parse(await readFile(new URL('../src/content/docs.json', import.meta.url), 'utf8'));
const navigation = await readFile(new URL('../src/ui/navigation.ts', import.meta.url), 'utf8');
const layout = await readFile(new URL('../src/ui/DocsLayout.astro', import.meta.url), 'utf8');
const seasonCss = await readFile(new URL('../src/styles/season.css', import.meta.url), 'utf8');
const snowflakesSource = await readFile(new URL('../src/ui/snowflakes.ts', import.meta.url), 'utf8');
const snowflakesScript = ts.transpileModule(snowflakesSource, {
	compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;

test('docs.json accepts snowflake and keeps christmas as a theme option', () => {
	assert.ok(docs.theme == null || ['default', 'christmas', 'snowflake'].includes(docs.theme));
	assert.match(navigation, /theme: z\.enum\(\['default', 'christmas', 'snowflake'\]\)/);
	assert.match(navigation, /theme === 'christmas' \|\| theme === 'snowflake'/);
	assert.match(navigation, /export const snow = theme === 'snowflake'/);
});

test('the layout sets data-season from the docs theme and mounts the shared snow overlay', () => {
	assert.match(layout, /data-season=\{season\}/);
	assert.match(layout, /\{snow && <Snowflakes \/>\}/);
	assert.match(layout, /import Snowflakes from '\.\/Snowflakes\.astro'/);
});

test('christmas frost stays on christmas selectors and snowflake does not inherit it', () => {
	assert.match(seasonCss, /html\[data-season='christmas'\]/);
	assert.doesNotMatch(seasonCss, /html\[data-season='snowflake'\]/);
	assert.match(seasonCss, /\.snowflakes \{/);
	assert.match(seasonCss, /pointer-events: none/);
});

function parseRgba(value) {
	const match = String(value).match(/rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)/);
	assert.ok(match, `expected an rgb color, got ${value}`);
	return {
		r: Number(match[1]),
		g: Number(match[2]),
		b: Number(match[3]),
		a: match[4] == null ? 1 : Number(match[4]),
	};
}

function setup(t, { season = 'snowflake', appearance = 'light', reduceMotion = false } = {}) {
	const frames = [];
	const draws = [];
	const strokes = [];
	const fills = [];
	const dom = new JSDOM(
		`<!DOCTYPE html><html data-season="${season}" data-appearance="${appearance}"><body><canvas class="snowflakes"></canvas></body></html>`,
		{ url: 'https://docs.example.test/', pretendToBeVisual: true, runScripts: 'outside-only' },
	);
	t.after(() => {
		dom.window.close();
	});
	const { window } = dom;
	window.matchMedia = (query) => ({
		matches: query.includes('prefers-reduced-motion') ? reduceMotion : false,
		media: query,
		addEventListener() {},
		removeEventListener() {},
		addListener() {},
		removeListener() {},
		dispatchEvent() {
			return false;
		},
		onchange: null,
	});
	window.requestAnimationFrame = (callback) => {
		frames.push(callback);
		return frames.length;
	};
	window.cancelAnimationFrame = () => {};
	window.HTMLCanvasElement.prototype.getContext = function getContext() {
		let begins = 0;
		let path = { moves: 0, lines: 0, points: [] };
		const ctx = {
			setTransform() {},
			clearRect() {},
			save() {},
			restore() {},
			translate() {},
			rotate() {},
			beginPath() {
				begins += 1;
				path = { moves: 0, lines: 0, points: [] };
			},
			moveTo(x, y) {
				path.moves += 1;
				path.points.push([x, y]);
			},
			lineTo(x, y) {
				path.lines += 1;
				path.points.push([x, y]);
			},
			closePath() {},
			stroke() {
				draws.push('stroke');
				strokes.push({
					begin: begins,
					moves: path.moves,
					lines: path.lines,
					points: path.points.slice(),
					strokeStyle: ctx.strokeStyle,
					lineWidth: ctx.lineWidth,
					shadowBlur: ctx.shadowBlur,
					globalAlpha: ctx.globalAlpha,
				});
				begins = 0;
			},
			arc() {},
			fill() {
				draws.push('fill');
				fills.push({ fillStyle: ctx.fillStyle, shadowBlur: ctx.shadowBlur });
			},
			fillStyle: '',
			strokeStyle: '',
			shadowColor: '',
			shadowBlur: 0,
			globalAlpha: 1,
			lineWidth: 1,
			lineCap: 'butt',
			lineJoin: 'miter',
		};
		return ctx;
	};
	window.eval(`(() => { const exports = {}; ${snowflakesScript}\n})();`);
	return {
		window,
		document: window.document,
		frames,
		draws,
		strokes,
		fills,
		canvas: window.document.querySelector('canvas.snowflakes'),
	};
}

function flakeRadius(stroke) {
	return stroke.points.reduce((max, [x, y]) => Math.max(max, Math.hypot(x, y)), 0);
}

test('snowflake starts the falling snow overlay', (t) => {
	const { frames, draws, canvas } = setup(t, { season: 'snowflake' });
	assert.equal(canvas.hidden, false);
	assert.ok(frames.length > 0, 'snowflake should schedule animation frames');
	frames[0](0);
	assert.ok(draws.length > 0, 'snowflake should draw snowflakes');
});

test('christmas does not start the snow overlay', (t) => {
	const { canvas, frames } = setup(t, { season: 'christmas' });
	assert.equal(canvas.hidden, true);
	assert.equal(frames.length, 0);
});

test('reduced motion hides the snow overlay', (t) => {
	const { canvas, frames } = setup(t, { reduceMotion: true });
	assert.equal(canvas.hidden, true);
	assert.equal(frames.length, 0);
});

test('the ordinary theme does not start the snow overlay', (t) => {
	const { canvas, frames } = setup(t, { season: '' });
	assert.equal(canvas.hidden, true);
	assert.equal(frames.length, 0);
});

test('each snowflake is a batched 6-arm crystal with branched segments', (t) => {
	const { strokes, fills } = setup(t, { season: 'snowflake' });
	assert.ok(strokes.length >= 18, 'the overlay should keep a calm flake count');
	assert.ok(strokes.length <= 32, 'the overlay should keep docs text easy to read');
	assert.equal(fills.length, 0, 'crystals should stroke as one path rather than filled specks');
	for (const stroke of strokes) {
		assert.equal(stroke.begin, 1, 'each flake should batch into a single beginPath');
		assert.ok(stroke.lines > 6, 'each flake should draw branched segments beyond 6 bare spokes');
		assert.ok(stroke.moves >= 6, 'each flake should start a path for every arm and barb');
		assert.equal(stroke.shadowBlur, 0, 'flakes should stay crisp without shadow blur');
		const arms = stroke.points.filter(([x, y]) => Math.hypot(x, y) > flakeRadius(stroke) * 0.92);
		assert.ok(arms.length >= 6, 'each flake should reach six primary arm tips');
	}
	assert.match(snowflakesSource, /beginPath\(\)/);
	assert.doesNotMatch(snowflakesSource, /shadowBlur\s*=\s*[1-9]/);
});

test('snowflake paint stays legible in light and dark appearance', (t) => {
	const light = setup(t, { appearance: 'light' });
	const lightPaint = parseRgba(light.strokes[0].strokeStyle);
	assert.ok(lightPaint.b > lightPaint.r, 'light mode should use a cool slate or ice tint');
	assert.ok(lightPaint.r < 140 && lightPaint.g < 160 && lightPaint.b < 190, 'light mode flakes should stay darker than the white page');
	assert.ok(lightPaint.a >= 0.7, 'light mode flakes should stay crisp on white pages');

	const dark = setup(t, { appearance: 'dark' });
	const darkPaint = parseRgba(dark.strokes[0].strokeStyle);
	assert.ok(darkPaint.r >= 220 && darkPaint.g >= 230 && darkPaint.b >= 240, 'dark mode flakes should stay crisp white or ice');
	assert.ok(darkPaint.a >= 0.85, 'dark mode flakes should stay bright against the dark page');
});

test('snowflake radii span nearer and farther crystals', (t) => {
	const { strokes } = setup(t, { season: 'snowflake' });
	const radii = strokes.map(flakeRadius);
	assert.ok(radii.every((radius) => radius >= 4 && radius <= 10.05), 'flake radii should stay between 4px and 10px');
	assert.ok(Math.min(...radii) < 6, 'some flakes should sit farther away');
	assert.ok(Math.max(...radii) > 8, 'some flakes should sit closer');
	const alphas = strokes.map((stroke) => stroke.globalAlpha);
	assert.ok(Math.min(...alphas) < Math.max(...alphas), 'nearer flakes should read crisper than farther flakes');
	assert.match(snowflakesSource, /MIN_RADIUS = 4/);
	assert.match(snowflakesSource, /MAX_RADIUS = 10/);
});
