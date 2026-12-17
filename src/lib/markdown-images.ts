/** Alt text may hold one level of balanced brackets, as CommonMark allows: `![Click [Save]](img/...)`. */
const markdownImage = /(!\[(?:[^[\]]|\[[^[\]]*\])*\]\()img\//g;
const htmlImage = /(<img\b[^>]*?\ssrc=["'])img\//g;
const fenceLine = /^\s*(`{3,}|~{3,})(.*)$/;
/** An inline code span: a run of backticks, then text, then a run of exactly the same length. */
const inlineCode = /(?<!`)(`+)(?!`)[\s\S]*?(?<!`)\1(?!`)/g;

/**
 * Lines inside a fenced code block, fences included. A fence that never closes is ignored, so
 * one stray fence cannot hide every image after it.
 */
function fencedLines(lines: string[]): boolean[] {
	const fenced = lines.map(() => false);
	let start = -1;
	let open = '';
	lines.forEach((line, index) => {
		const fence = fenceLine.exec(line);
		if (!fence) return;
		const mark = fence[1];
		if (start < 0) {
			start = index;
			open = mark;
		} else if (mark[0] === open[0] && mark.length >= open.length && !fence[2].trim()) {
			for (let i = start; i <= index; i++) fenced[i] = true;
			start = -1;
		}
	});
	return fenced;
}

/** Apply `edit` to the text of each line outside fenced blocks and inline code spans. */
function outsideCode(markdown: string, edit: (text: string) => string): string {
	const lines = markdown.split('\n');
	const fenced = fencedLines(lines);
	return lines
		.map((line, index) => {
			if (fenced[index]) return line;
			let out = '';
			let last = 0;
			for (const span of line.matchAll(inlineCode)) {
				out += edit(line.slice(last, span.index)) + span[0];
				last = span.index + span[0].length;
			}
			return out + edit(line.slice(last));
		})
		.join('\n');
}

/**
 * Pages write images as `img/...`, a path from `src/content`. The build publishes those files at
 * `/img/...` (see `contentImages` in astro.config.ts), so the Markdown copy points there by absolute
 * URL. A relative path would 404 for anyone reading the Markdown away from the site.
 * Code blocks and inline code are left alone, so examples of Markdown stay as written.
 */
export function absoluteImageUrls(markdown: string, site: string | URL): string {
	const root = new URL('/img/', site).href;
	return outsideCode(markdown, (text) => text.replace(markdownImage, `$1${root}`).replace(htmlImage, `$1${root}`));
}

/** Image paths still written as `img/...` outside code, which `absoluteImageUrls` should have linked. */
export function relativeImagePaths(markdown: string): string[] {
	const found: string[] = [];
	outsideCode(markdown, (text) => {
		for (const pattern of [markdownImage, htmlImage]) {
			for (const match of text.matchAll(pattern)) {
				const rest = text.slice((match.index ?? 0) + match[0].length);
				found.push(`img/${/^[^)\s"']*/.exec(rest)?.[0] ?? ''}`);
			}
		}
		return text;
	});
	return found;
}
