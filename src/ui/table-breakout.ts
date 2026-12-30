const wide = window.matchMedia('(min-width: 768px)');

function tables() {
	return document.querySelectorAll<HTMLTableElement>('.article table');
}

function syncTables() {
	const list = tables();
	for (const table of list) {
		table.classList.remove('table-breakout');
		for (const cell of table.querySelectorAll('td')) cell.classList.remove('table-latency');
	}
	if (!wide.matches) return;
	for (const table of list) {
		const column = table.parentElement;
		const limit = column instanceof HTMLElement ? column.clientWidth : table.clientWidth;
		if (table.scrollWidth > limit + 1 || table.getBoundingClientRect().width > limit + 1) {
			table.classList.add('table-breakout');
			for (const cell of table.querySelectorAll('td')) {
				if (/\s(?:ms|s)$/.test(cell.textContent?.trim() ?? '')) cell.classList.add('table-latency');
			}
		}
	}
}

syncTables();
wide.addEventListener('change', syncTables);
window.addEventListener('resize', syncTables);
document.addEventListener('astro:page-load', syncTables);

if ('ResizeObserver' in window) {
	const observer = new ResizeObserver(syncTables);
	const watch = () => {
		observer.disconnect();
		document.querySelectorAll('.article').forEach((article) => observer.observe(article));
		syncTables();
	};
	watch();
	document.addEventListener('astro:page-load', watch);
}
