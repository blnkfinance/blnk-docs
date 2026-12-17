import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const source = await readFile(new URL('../src/lib/markdown-images.ts', import.meta.url), 'utf8');
const script = ts.transpileModule(source, {
	compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 },
}).outputText;
const { absoluteImageUrls, relativeImagePaths } = await import(`data:text/javascript,${encodeURIComponent(script)}`);

const site = 'https://docs.blnkfinance.com';

test('links Markdown images by absolute URL and keeps the alt text', () => {
	assert.equal(
		absoluteImageUrls('![Commit transaction modal](img/transactions/commit-transaction-modal.png)', site),
		'![Commit transaction modal](https://docs.blnkfinance.com/img/transactions/commit-transaction-modal.png)',
	);
});

test('handles alt text with balanced brackets', () => {
	assert.equal(
		absoluteImageUrls('![Click [Save] in the form](img/ledgers/save.png)', site),
		'![Click [Save] in the form](https://docs.blnkfinance.com/img/ledgers/save.png)',
	);
});

test('links img tags', () => {
	assert.equal(
		absoluteImageUrls('<img alt="Logo" src="img/logo/wordmark.svg" />', site),
		'<img alt="Logo" src="https://docs.blnkfinance.com/img/logo/wordmark.svg" />',
	);
});

test('leaves fenced code examples as written', () => {
	const markdown = [
		'```md',
		'![Create ledger form](img/ledgers/create-ledger-form.png)',
		'```',
		'![After](img/ledgers/after.png)',
		'  ~~~~',
		'![Inside](img/ledgers/inside.png)',
		'  ~~~',
		'still inside: ![Inside](img/ledgers/inside.png)',
		'~~~~',
	].join('\n');
	assert.equal(
		absoluteImageUrls(markdown, site),
		markdown.replace('![After](img/', `![After](${site}/img/`),
	);
});

test('leaves absolute and other relative paths alone', () => {
	const markdown = '![A](https://example.com/img/a.png) ![B](./img/b.png) ![C](/img/c.png)';
	assert.equal(absoluteImageUrls(markdown, site), markdown);
});

test('a fence that never closes does not hide the images after it', () => {
	const markdown = ['````md', 'Some text', '```', '![After](img/ledgers/after.png)'].join('\n');
	assert.equal(absoluteImageUrls(markdown, site), markdown.replace('](img/', `](${site}/img/`));
});

test('leaves inline code examples as written', () => {
	const markdown = 'Write `![Form](img/ledgers/form.png)` or ``a `tick` ![B](img/b.png)``, then ![Form](img/ledgers/form.png)';
	assert.equal(
		absoluteImageUrls(markdown, site),
		'Write `![Form](img/ledgers/form.png)` or ``a `tick` ![B](img/b.png)``, then ![Form](https://docs.blnkfinance.com/img/ledgers/form.png)',
	);
});

test('a lone backtick is not code', () => {
	assert.equal(
		absoluteImageUrls('Press ` then ![Key](img/keys/tick.png)', site),
		'Press ` then ![Key](https://docs.blnkfinance.com/img/keys/tick.png)',
	);
});

test('relativeImagePaths finds what the rewrite would link, and nothing in code', () => {
	const markdown = [
		'![A](img/a.png "Title") <img alt="B" src="img/b.png" />',
		'`![C](img/c.png)`',
		'```',
		'![D](img/d.png)',
		'```',
	].join('\n');
	assert.deepEqual(relativeImagePaths(markdown), ['img/a.png', 'img/b.png']);
	assert.deepEqual(relativeImagePaths(absoluteImageUrls(markdown, site)), []);
});
