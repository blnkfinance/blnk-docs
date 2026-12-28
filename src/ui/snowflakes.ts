export {};

declare global {
	interface Window {
		__blnkSnowflakes?: boolean;
	}
}

type Flake = {
	x: number;
	y: number;
	r: number;
	depth: number;
	speed: number;
	drift: number;
	phase: number;
	spin: number;
	rot: number;
	alpha: number;
};

type SnowState = {
	canvas: HTMLCanvasElement;
	ctx: CanvasRenderingContext2D;
	flakes: Flake[];
	frame: number;
	width: number;
	height: number;
};

const FLAKE_COUNT = 26;
const MIN_RADIUS = 2;
const MAX_RADIUS = 5;
const running = new WeakMap<HTMLCanvasElement, SnowState>();

function seasonOn() {
	return document.documentElement.dataset.season === 'snowflake';
}

function reducedMotion() {
	return matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function flakePaint() {
	return document.documentElement.dataset.appearance === 'dark'
		? 'rgba(236, 246, 255, 0.92)'
		: 'rgba(78, 112, 150, 0.78)';
}

function makeFlake(width: number, height: number, scatter: boolean): Flake {
	const depth = Math.random();
	const r = MIN_RADIUS + depth * (MAX_RADIUS - MIN_RADIUS);
	return {
		x: Math.random() * width,
		y: scatter ? Math.random() * height : -r * 2,
		r,
		depth,
		speed: 0.16 + depth * 0.34 + Math.random() * 0.06,
		drift: 0.1 + depth * 0.16 + Math.random() * 0.06,
		phase: Math.random() * Math.PI * 2,
		spin: (Math.random() - 0.5) * (0.01 + depth * 0.012),
		rot: Math.random() * Math.PI,
		alpha: 0.28 + depth * 0.42,
	};
}

function resize(state: SnowState) {
	const ratio = Math.min(window.devicePixelRatio || 1, 2);
	const width = window.innerWidth;
	const height = window.innerHeight;
	state.width = width;
	state.height = height;
	state.canvas.width = Math.round(width * ratio);
	state.canvas.height = Math.round(height * ratio);
	state.ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
}

function drawFlake(ctx: CanvasRenderingContext2D, flake: Flake, paint: string) {
	const r = flake.r;
	const barbPairs = r >= 3.5 ? 2 : 1;
	const hub = r * 0.18;
	ctx.save();
	ctx.translate(flake.x, flake.y);
	ctx.rotate(flake.rot);
	ctx.globalAlpha = flake.alpha;
	ctx.strokeStyle = paint;
	ctx.lineWidth = Math.max(0.55, r * 0.14);
	ctx.lineCap = 'round';
	ctx.lineJoin = 'round';
	ctx.shadowBlur = 0;
	ctx.beginPath();

	for (let i = 0; i < 6; i += 1) {
		const angle = (Math.PI / 3) * i - Math.PI / 2;
		const x = Math.cos(angle) * hub;
		const y = Math.sin(angle) * hub;
		if (i === 0) ctx.moveTo(x, y);
		else ctx.lineTo(x, y);
	}
	ctx.closePath();

	for (let arm = 0; arm < 6; arm += 1) {
		const angle = (Math.PI / 3) * arm - Math.PI / 2;
		const dx = Math.cos(angle);
		const dy = Math.sin(angle);
		ctx.moveTo(0, 0);
		ctx.lineTo(dx * r, dy * r);

		for (let pair = 0; pair < barbPairs; pair += 1) {
			const along = r * (barbPairs === 1 ? 0.52 : 0.38 + pair * 0.32);
			const branch = r * (barbPairs === 1 ? 0.26 : 0.2 - pair * 0.03);
			const px = dx * along;
			const py = dy * along;
			for (const side of [-1, 1]) {
				const barb = angle + side * (Math.PI / 3);
				ctx.moveTo(px, py);
				ctx.lineTo(px + Math.cos(barb) * branch, py + Math.sin(barb) * branch);
			}
		}
	}

	ctx.stroke();
	ctx.restore();
}

function tick(state: SnowState) {
	const { ctx, flakes, width, height } = state;
	const paint = flakePaint();
	ctx.clearRect(0, 0, width, height);
	for (const flake of flakes) {
		flake.phase += 0.01 + flake.depth * 0.006;
		flake.rot += flake.spin;
		flake.y += flake.speed;
		flake.x += Math.sin(flake.phase) * flake.drift;
		if (flake.y - flake.r > height) {
			Object.assign(flake, makeFlake(width, height, false));
		}
		const margin = flake.r * 2;
		if (flake.x < -margin) flake.x = width + margin;
		if (flake.x > width + margin) flake.x = -margin;
		drawFlake(ctx, flake, paint);
	}
	state.frame = window.requestAnimationFrame(() => tick(state));
}

function stop(canvas: HTMLCanvasElement) {
	const state = running.get(canvas);
	if (!state) return;
	window.cancelAnimationFrame(state.frame);
	running.delete(canvas);
}

function start(canvas: HTMLCanvasElement) {
	if (running.has(canvas)) return;
	const ctx = canvas.getContext('2d');
	if (!ctx) return;
	const state: SnowState = {
		canvas,
		ctx,
		flakes: [],
		frame: 0,
		width: 0,
		height: 0,
	};
	resize(state);
	state.flakes = Array.from({ length: FLAKE_COUNT }, () => makeFlake(state.width, state.height, true));
	running.set(canvas, state);
	tick(state);
}

function boot() {
	const canvas = document.querySelector<HTMLCanvasElement>('canvas.snowflakes');
	if (!(canvas instanceof HTMLCanvasElement) || !seasonOn()) {
		if (canvas instanceof HTMLCanvasElement) {
			stop(canvas);
			canvas.hidden = true;
		}
		return;
	}
	if (reducedMotion() || document.hidden) {
		stop(canvas);
		canvas.hidden = reducedMotion();
		return;
	}
	canvas.hidden = false;
	start(canvas);
}

if (!window.__blnkSnowflakes) {
	window.__blnkSnowflakes = true;

	window.addEventListener('resize', () => {
		const canvas = document.querySelector<HTMLCanvasElement>('canvas.snowflakes');
		if (!(canvas instanceof HTMLCanvasElement)) return;
		const state = running.get(canvas);
		if (!state) return;
		resize(state);
	});
	document.addEventListener('visibilitychange', boot);
	document.addEventListener('astro:page-load', boot);
	matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', boot);
	boot();
}
