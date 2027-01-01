import { getCollection, type CollectionEntry } from 'astro:content';

/** Pages the site publishes. `draft: true` stays in the repo and is left out. */
export async function publishedDocs(): Promise<CollectionEntry<'docs'>[]> {
	return (await getCollection('docs')).filter((entry) => !entry.data.draft);
}
