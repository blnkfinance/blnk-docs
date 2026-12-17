import { access, cp, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { defineConfig, fontProviders } from 'astro/config';
import type { AstroIntegration } from 'astro';
import node from '@astrojs/node';
import mdx from '@astrojs/mdx';
import { unified } from '@astrojs/markdown-remark';
import { fenceMetaTransformer } from './src/lib/fence-meta';
import { tokenClassTransformer } from './src/lib/token-class';
import { remarkContentImages } from './src/lib/remark-content-images';
import { relativeImagePaths } from './src/lib/markdown-images';
import docs from './src/content/docs.json' with { type: 'json' };

const root = fileURLToPath(new URL('.', import.meta.url));

function run(command: string, args: string[], timeoutMs: number) {
	return new Promise<void>((resolve, reject) => {
		// Ignore stdin. An open pipe keeps the Pagefind wrapper from exiting after it prints "Finished".
		const child = spawn(command, args, {
			stdio: ['ignore', 'inherit', 'inherit'],
			detached: true,
		});
		const timer = setTimeout(() => {
			if (child.pid != null) {
				try {
					process.kill(-child.pid, 'SIGKILL');
				} catch {
					child.kill('SIGKILL');
				}
			}
		}, timeoutMs);
		child.on('error', (error) => {
			clearTimeout(timer);
			reject(error);
		});
		child.on('exit', (code, signal) => {
			clearTimeout(timer);
			if (code === 0 || signal === 'SIGKILL') resolve();
			else reject(new Error(`${command} exited with ${code ?? signal}`));
		});
	});
}

const cacheControl = 'public, max-age=1800';

type HeaderEntry = {
	pathname: string;
	headers: { key: string; value: string }[];
};

function pagePath(name: string): string {
	if (name === '' || name === '/') return '/';
	return name.startsWith('/') ? name : `/${name}`;
}

async function addMarkdown(root: string, dir: string, paths: Set<string>) {
	const entries = await readdir(dir, { withFileTypes: true });
	for (const entry of entries) {
		if (entry.name === '_astro' || entry.name === 'pagefind') continue;
		const full = join(dir, entry.name);
		if (entry.isDirectory()) {
			await addMarkdown(root, full, paths);
			continue;
		}
		if (!entry.name.endsWith('.md')) continue;
		const rel = relative(root, full).split(sep).join('/');
		paths.add(rel.startsWith('/') ? rel : `/${rel}`);
	}
}

/** Tell browsers and the host to keep each built page for 30 minutes. */
function pageCache(): AstroIntegration {
	return {
		name: 'page-cache',
		hooks: {
			'astro:build:done': async ({ dir, pages }) => {
				const client = fileURLToPath(dir);
				const file = join(client, '..', '_headers.json');
				const paths = new Set(pages.map((page) => pagePath(page.pathname)));
				await addMarkdown(client, client, paths);
				let existing: HeaderEntry[] = [];
				try {
					existing = JSON.parse(await readFile(file, 'utf8')) as HeaderEntry[];
				} catch {
					existing = [];
				}
				const byPath = new Map(existing.map((entry) => [entry.pathname, entry]));
				for (const pathname of paths) {
					const entry = byPath.get(pathname) ?? { pathname, headers: [] };
					entry.headers = entry.headers.filter((header) => header.key.toLowerCase() !== 'cache-control');
					entry.headers.push({ key: 'Cache-Control', value: cacheControl });
					byPath.set(pathname, entry);
				}
				await writeFile(file, JSON.stringify([...byPath.values()]));
			},
		},
	};
}

/** Index the built site, then copy the bundle so the dev server can serve it. */
function pagefind(): AstroIntegration {
	return {
		name: 'pagefind',
		hooks: {
			'astro:build:done': async ({ dir }) => {
				const site = fileURLToPath(dir);
				const index = join(site, 'pagefind', 'pagefind.js');
				await run(join(root, 'node_modules', '.bin', 'pagefind'), ['--site', site], 60_000);
				await access(index);
				const output = join(root, 'public', 'pagefind');
				await rm(output, { recursive: true, force: true });
				await mkdir(join(root, 'public'), { recursive: true });
				await cp(join(site, 'pagefind'), output, { recursive: true });
			},
		},
	};
}

const regular = './src/assets/fonts/Graphik-Regular.woff2';
const italic = './src/assets/fonts/Graphik-RegularItalic.woff2';
const medium = './src/assets/fonts/Graphik-Medium.woff2';
const geistRegular = './src/assets/fonts/GeistMono-Regular.woff2';
const geistMedium = './src/assets/fonts/GeistMono-Medium.woff2';

function face(weight: number, style: 'normal' | 'italic', file: string) {
	return {
		weight,
		style,
		src: [file] as [string],
		display: 'swap' as const,
	};
}

const contentImageDir = join(root, 'src', 'content', 'img');
const imageFile = /\.(?:png|jpe?g|gif|webp|svg|avif)$/i;

async function builtMarkdown(dir: string, into: string[] = []): Promise<string[]> {
	for (const entry of await readdir(dir, { withFileTypes: true })) {
		const full = join(dir, entry.name);
		if (entry.isDirectory()) {
			if (entry.name !== '_astro' && entry.name !== 'pagefind' && entry.name !== 'img') await builtMarkdown(full, into);
		} else if (entry.name.endsWith('.md') || entry.name === 'llms-full.txt') {
			into.push(full);
		}
	}
	return into;
}

/**
 * Fail the build when a Markdown copy links an image under `/img` that was not published, or still
 * has an `img/...` path that the rewrite in src/lib/markdown-images.ts missed.
 */
async function checkImageLinks(client: string, imageRoot: string) {
	const escaped = imageRoot.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
	const link = new RegExp(`${escaped}([^)\\s"']+)`, 'g');
	const missing = new Set<string>();
	for (const file of await builtMarkdown(client)) {
		const text = await readFile(file, 'utf8');
		const page = relative(client, file);
		for (const [, path] of text.matchAll(link)) {
			let name: string;
			try {
				name = decodeURIComponent(path);
			} catch {
				missing.add(`${page}: img/${path} (not a valid URL path)`);
				continue;
			}
			const exists = await access(join(client, 'img', name)).then(() => true, () => false);
			if (!exists) missing.add(`${page}: img/${path}`);
		}
		for (const path of relativeImagePaths(text)) missing.add(`${page}: ${path} (still a relative path)`);
	}
	if (missing.size > 0) {
		throw new Error(`Markdown copies link images that will not load:\n${[...missing].join('\n')}`);
	}
}

/**
 * Publish `src/content/img` at `/img`, so the Markdown copies of pages can link each image by a
 * URL that does not change between builds. The HTML pages still use Astro's optimized assets.
 */
function contentImages(): AstroIntegration {
	let site: string | undefined;
	return {
		name: 'content-images',
		hooks: {
			'astro:server:setup': ({ server }) => {
				server.middlewares.use('/img', async (req, res, next) => {
					try {
						const name = decodeURIComponent((req.url ?? '').split('?')[0]);
						const file = join(contentImageDir, name);
						if (!imageFile.test(name) || relative(contentImageDir, file).startsWith('..')) return next();
						const body = await readFile(file);
						const ext = name.split('.').pop()!.toLowerCase();
						const type = ext === 'svg' ? 'image/svg+xml' : ext === 'jpg' ? 'image/jpeg' : `image/${ext}`;
						res.setHeader('Content-Type', type);
						res.end(body);
					} catch {
						next();
					}
				});
			},
			'astro:config:done': ({ config }) => {
				site = config.site;
			},
			'astro:build:done': async ({ dir }) => {
				const client = fileURLToPath(dir);
				const output = join(client, 'img');
				await cp(contentImageDir, output, {
					recursive: true,
					filter: async (source) => {
						if (imageFile.test(source)) return true;
						return (await readdir(source).then(() => true, () => false));
					},
				});
				if (site) await checkImageLinks(client, new URL('/img/', site).href);
			},
		},
	};
}

// https://astro.build/config
export default defineConfig({
	site: 'https://docs.blnkfinance.com',
	trailingSlash: 'never',
	server: { host: true },
	adapter: node({ mode: 'standalone', staticHeaders: true }),
	prefetch: false,
	redirects: docs.redirects,
	integrations: [mdx(), contentImages(), pagefind(), pageCache()],
	markdown: {
		processor: unified({
			remarkPlugins: [remarkContentImages],
		}),
		shikiConfig: {
			langAlias: {
				text: 'plaintext',
			},
			themes: {
				light: 'one-light',
				dark: 'one-dark-pro',
			},
			defaultColor: false,
			transformers: [fenceMetaTransformer(), tokenClassTransformer()],
		},
	},
	fonts: [
		{
			provider: fontProviders.local(),
			name: 'Graphik',
			cssVariable: '--font-graphik',
			fallbacks: ['sans-serif'],
			options: {
				variants: [
					face(400, 'normal', regular),
					face(400, 'italic', italic),
					face(500, 'normal', medium),
					face(600, 'normal', medium),
					face(700, 'normal', medium),
				],
			},
		},
		{
			provider: fontProviders.local(),
			name: 'Geist Mono',
			cssVariable: '--font-geist-mono',
			fallbacks: ['monospace'],
			options: {
				variants: [
					face(400, 'normal', geistRegular),
					face(500, 'normal', geistMedium),
					face(600, 'normal', geistMedium),
					face(700, 'normal', geistMedium),
				],
			},
		},
	],
});
