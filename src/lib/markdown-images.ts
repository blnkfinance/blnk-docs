/** Alt text may hold one level of balanced brackets, as CommonMark allows: `![Click [Save]](img/...)`. */
const markdownImage = /(!\[(?:[^[\]]|\[[^[\]]*\])*\]\()img\//g;
const htmlImage = /(<img\b[^>]*?\ssrc=["'])img\//g;
const fenceLine = /^\s*(`{3,}|~{3,})(.*)$/;

/**
 * Pages write images as `img/...`, a path from `src/content`. The build publishes those files at
 * `/img/...` (see `contentImages` in astro.config.ts), so the Markdown copy points there by absolute
 * URL. A relative path would 404 for anyone reading the Markdown away from the site.
 * Lines inside fenced code blocks are left alone, so examples of Markdown stay as written.
 */
export function absoluteImageUrls(markdown: string, site: string | URL): string {
	const root = new URL('/img/', site).href;
	let open: string | undefined;
	return markdown
		.split('\n')
		.map((line) => {
			const fence = fenceLine.exec(line);
			if (open) {
				const mark = fence?.[1];
				if (mark && mark[0] === open[0] && mark.length >= open.length && !fence[2].trim()) open = undefined;
				return line;
			}
			if (fence) {
				open = fence[1];
				return line;
			}
			return line.replace(markdownImage, `$1${root}`).replace(htmlImage, `$1${root}`);
		})
		.join('\n');
}
