// Pure media panel search and type filtering. The Turkish case/diacritic
// folding comes from the clip search helpers so both searches agree on how
// dotted/dotless I and accents match. Input order is always preserved.

import { foldSearchText } from './clip-search';

export type MediaFilterKind = 'all' | 'video' | 'audio' | 'image';

export const MEDIA_FILTER_KINDS: readonly MediaFilterKind[] = ['all', 'video', 'audio', 'image'];

export type FilterableMediaAsset = {
	id: string;
	name: string;
	kind: string;
};

export type MediaFilterCounts = Record<MediaFilterKind, number>;

function matchesQuery(name: string, foldedQuery: string): boolean {
	if (!foldedQuery) return true;
	return foldSearchText(name).includes(foldedQuery);
}

/** Filter media assets by asset name and type, preserving their original order. */
export function filterMediaAssets<T extends FilterableMediaAsset>(
	assets: readonly T[],
	query: string,
	kind: MediaFilterKind = 'all'
): T[] {
	const foldedQuery = foldSearchText(query.trim());
	return assets.filter((asset) => {
		if (kind !== 'all' && asset.kind !== kind) return false;
		return matchesQuery(asset.name, foldedQuery);
	});
}

/**
 * Counts for the type chips. Each kind count is taken over the assets matching
 * the search text, independent of the active kind chip, so the chip numbers
 * stay useful while another type is selected.
 */
export function countMediaAssets(
	assets: readonly FilterableMediaAsset[],
	query = ''
): MediaFilterCounts {
	const foldedQuery = foldSearchText(query.trim());
	const counts: MediaFilterCounts = { all: 0, video: 0, audio: 0, image: 0 };
	for (const asset of assets) {
		if (!matchesQuery(asset.name, foldedQuery)) continue;
		counts.all += 1;
		if (asset.kind === 'video' || asset.kind === 'audio' || asset.kind === 'image') {
			counts[asset.kind] += 1;
		}
	}
	return counts;
}
