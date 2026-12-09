import type { RehypePlugin } from '@astrojs/markdown-remark';

type HastNode = {
	type: string;
	tagName?: string;
	properties?: { className?: string | string[] };
	children?: HastNode[];
};

function classNames(node: HastNode): string[] {
	const value = node.properties?.className;
	if (Array.isArray(value)) return value.map(String);
	if (typeof value === 'string') return value.split(/\s+/).filter(Boolean);
	return [];
}

/** Tables do not paint `::after` reliably, so the frost needs a box around each one. */
function wrapTables(node: HastNode) {
	const children = node.children;
	if (!children) return;
	for (let index = 0; index < children.length; index += 1) {
		const child = children[index];
		if (!child || child.type !== 'element') continue;
		wrapTables(child);
		if (child.tagName !== 'table') continue;
		if (node.tagName === 'div' && classNames(node).includes('table-wrap')) continue;
		children[index] = {
			type: 'element',
			tagName: 'div',
			properties: { className: ['table-wrap'] },
			children: [child],
		};
	}
}

export const rehypeTableWrap: RehypePlugin = () => (tree) => {
	wrapTables(tree as unknown as HastNode);
};
