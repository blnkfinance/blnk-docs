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

const FLAKE_COUNT = 42;
const running = new WeakMap<HTMLCanvasElement, SnowState>();

function seasonOn() {
	const season = document.documentElement.dataset.season;
	return season === 'christmas' || season === 'snowflake';
}

function reducedMotion() {
	return matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function flakePaint() {
	return document.documentElement.dataset.appearance === 'dark'
		? { fill: 'rgba(255, 255, 255, 0.82)', shadow: 'rgba(255, 255, 255, 0.18)' }
		: { fill: 'rgba(255, 255, 255, 0.92)', shadow: 'rgba(96, 124, 156, 0.38)' };
}

function makeFlake(width: number, height: number, scatter: boolean): Flake {
	const r = 1.1 + Math.random() * 1.8;
	return {
		x: Math.random() * width,
		y: scatter ? Math.random() * height : -r * 2,
		r,
		speed: 0.28 + Math.random() * 0.42,
		drift: 0.18 + Math.random() * 0.32,
		phase: Math.random() * Math.PI * 2,
		spin: (Math.random() - 0.5) * 0.02,
		rot: Math.random() * Math.PI,
		alpha: 0.35 + Math.random() * 0.4,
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

function drawFlake(ctx: CanvasRenderingContext2D, flake: Flake, paint: { fill: string; shadow: string }) {
	ctx.save();
	ctx.translate(flake.x, flake.y);
	ctx.rotate(flake.rot);
	ctx.globalAlpha = flake.alpha;
	ctx.strokeStyle = paint.fill;
	ctx.fillStyle = paint.fill;
	ctx.shadowColor = paint.shadow;
	ctx.shadowBlur = 2;
	ctx.lineWidth = Math.max(0.6, flake.r * 0.28);
	ctx.lineCap = 'round';
	for (let arm = 0; arm < 6; arm += 1) {
		ctx.rotate(Math.PI / 3);
		ctx.beginPath();
		ctx.moveTo(0, 0);
		ctx.lineTo(0, -flake.r);
		ctx.stroke();
	}
	ctx.beginPath();
	ctx.arc(0, 0, Math.max(0.45, flake.r * 0.22), 0, Math.PI * 2);
	ctx.fill();
	ctx.restore();
}

function tick(state: SnowState) {
	const { ctx, flakes, width, height } = state;
	const paint = flakePaint();
	ctx.clearRect(0, 0, width, height);
	for (const flake of flakes) {
		flake.phase += 0.012;
		flake.rot += flake.spin;
		flake.y += flake.speed;
		flake.x += Math.sin(flake.phase) * flake.drift;
		if (flake.y - flake.r > height) {
			Object.assign(flake, makeFlake(width, height, false), { x: Math.random() * width });
		}
		if (flake.x < -8) flake.x = width + 8;
		if (flake.x > width + 8) flake.x = -8;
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
