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

function setup(t, { season = 'snowflake', appearance = 'light', reduceMotion = false } = {}) {
	const frames = [];
	const draws = [];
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
		return {
			setTransform() {},
			clearRect() {},
			save() {},
			restore() {},
			translate() {},
			rotate() {},
			beginPath() {},
			moveTo() {},
			lineTo() {},
			stroke() {
				draws.push('stroke');
			},
			arc() {},
			fill() {
				draws.push('fill');
			},
			fillStyle: '',
			strokeStyle: '',
			shadowColor: '',
			shadowBlur: 0,
			globalAlpha: 1,
			lineWidth: 1,
			lineCap: 'butt',
		};
	};
	window.eval(`(() => { const exports = {}; ${snowflakesScript}\n})();`);
	return { window, document: window.document, frames, draws, canvas: window.document.querySelector('canvas.snowflakes') };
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
