import type { MediaAsset } from './sidebar';

export type MediaReferenceClip = {
	assetId?: string | null;
	sequence?: { tracks?: readonly MediaReferenceTrack[] | null } | null;
};

export type MediaReferenceTrack = {
	clips?: readonly MediaReferenceClip[] | null;
};

export type MediaReferenceSnapshot =
	| {
			tracks?: readonly MediaReferenceTrack[] | null;
	  }
	| null
	| undefined;

function collectTrackAssetIds(
	tracks: readonly MediaReferenceTrack[] | null | undefined,
	target: Set<string>
): void {
	if (!tracks) return;
	for (const track of tracks) {
		if (!track?.clips) continue;
		for (const clip of track.clips) {
			if (!clip) continue;
			const assetId = typeof clip.assetId === 'string' ? clip.assetId.trim() : '';
			if (assetId) target.add(assetId);
			// nested sequences carry their own clip trees with asset references
			if (clip.sequence?.tracks) collectTrackAssetIds(clip.sequence.tracks, target);
		}
	}
}

/** Collect every asset id referenced by the timeline, including nested sequences. */
export function collectTimelineAssetIds(
	tracks: readonly MediaReferenceTrack[] | null | undefined
): Set<string> {
	const ids = new Set<string>();
	collectTrackAssetIds(tracks, ids);
	return ids;
}

/**
 * Media assets that are not referenced by any clip in the active timeline or in
 * the given saved project snapshots. Returns assets in their original order.
 */
export function findUnusedMediaAssets(
	assets: readonly MediaAsset[],
	usedAssetIds: Iterable<string>,
	librarySnapshots: Iterable<MediaReferenceSnapshot> = []
): MediaAsset[] {
	const referenced = new Set<string>();
	for (const assetId of usedAssetIds) {
		if (typeof assetId === 'string' && assetId.trim()) referenced.add(assetId);
	}
	for (const snapshot of librarySnapshots) {
		if (snapshot?.tracks) collectTrackAssetIds(snapshot.tracks, referenced);
	}
	return assets.filter((asset) => !referenced.has(asset.id));
}

/** Sum the stored byte sizes of the selected assets, ignoring invalid sizes. */
export function totalMediaSize(assets: readonly MediaAsset[]): number {
	return assets.reduce((sum, asset) => {
		const size = asset.size;
		return Number.isFinite(size) && size > 0 ? sum + size : sum;
	}, 0);
}
