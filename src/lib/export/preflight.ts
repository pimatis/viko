// Pure pre-export checks. Warnings are advisory: they never block an export.
// Kept free of Svelte and DOM imports so they run directly in unit tests.
import { collectTimelineAssetIds, type MediaReferenceTrack } from '../editor/unused-media';

export type PreflightWarningId =
	| 'empty-timeline'
	| 'missing-media'
	| 'muted-audio'
	| 'captions-not-burned'
	| 'loudness-normalization-off'
	| 'loudness-not-measured';

export type PreflightWarning = {
	id: PreflightWarningId;
	// distinct missing media ids; only set for the missing-media warning
	count?: number;
};

export type PreflightClip = {
	assetId?: string | null;
	caption?: boolean;
	duration?: number;
	audioMuted?: boolean;
	sequence?: { tracks?: readonly PreflightTrack[] | null } | null;
};

export type PreflightTrack = {
	type?: string;
	muted?: boolean;
	solo?: boolean;
	clips?: readonly PreflightClip[] | null;
};

export type PreflightAsset = {
	id: string;
	kind?: string;
	playbackSupported?: boolean | null;
};

export type PreflightInput = {
	tracks: readonly PreflightTrack[] | null | undefined;
	mediaAssets: readonly PreflightAsset[] | null | undefined;
	captionBurnIn: boolean;
	loudnessNormalizationEnabled: boolean;
	loudnessMeasuredLufs: number | null | undefined;
};

function hasPositiveDuration(clip: PreflightClip): boolean {
	return typeof clip.duration === 'number' && Number.isFinite(clip.duration) && clip.duration > 0;
}

function getClips(track: PreflightTrack): readonly PreflightClip[] {
	return track.clips ?? [];
}

// Mirrors isTrackAudible from the timeline/export audio mix: mute wins and an
// active solo gates every non-soloed audio track.
function isTrackAudible(track: PreflightTrack, anySolo: boolean): boolean {
	if (track.muted === true) return false;
	if (anySolo && track.type === 'audio') return track.solo === true;
	return true;
}

function isAudioCapable(clip: PreflightClip, assetsById: Map<string, PreflightAsset>): boolean {
	if (typeof clip.assetId !== 'string' || !clip.assetId.trim()) return false;
	const asset = assetsById.get(clip.assetId);
	if (!asset) return false;
	if (asset.kind !== 'audio' && asset.kind !== 'video') return false;
	return asset.playbackSupported !== false;
}

export function checkExportPreflight(input: PreflightInput): PreflightWarning[] {
	const tracks = input.tracks ?? [];
	const assets = input.mediaAssets ?? [];
	const warnings: PreflightWarning[] = [];

	const clipsWithTrack: { clip: PreflightClip; track: PreflightTrack }[] = [];
	for (const track of tracks) {
		for (const clip of getClips(track)) {
			if (hasPositiveDuration(clip)) clipsWithTrack.push({ clip, track });
		}
	}

	if (clipsWithTrack.length === 0) {
		return [{ id: 'empty-timeline' }];
	}

	const assetsById = new Map<string, PreflightAsset>();
	const assetIds = new Set<string>();
	for (const asset of assets) {
		if (typeof asset.id !== 'string' || !asset.id.trim()) continue;
		assetIds.add(asset.id);
		assetsById.set(asset.id, asset);
	}

	const referencedIds = collectTimelineAssetIds(tracks as readonly MediaReferenceTrack[]);
	const missingIds = [...referencedIds].filter((id) => !assetIds.has(id));
	if (missingIds.length > 0) {
		warnings.push({ id: 'missing-media', count: missingIds.length });
	}

	const anySolo = tracks.some((track) => track.type === 'audio' && track.solo === true);
	let hasAudioContent = false;
	let hasAudibleAudio = false;
	for (const track of tracks) {
		for (const clip of getClips(track)) {
			if (!hasPositiveDuration(clip) || !isAudioCapable(clip, assetsById)) continue;
			hasAudioContent = true;
			if (clip.audioMuted === true) continue;
			if (isTrackAudible(track, anySolo)) hasAudibleAudio = true;
		}
	}
	if (hasAudioContent && !hasAudibleAudio) {
		warnings.push({ id: 'muted-audio' });
	}

	let hasCaptions = false;
	for (const { clip } of clipsWithTrack) {
		if (clip.caption === true) {
			hasCaptions = true;
			break;
		}
	}
	if (hasCaptions && !input.captionBurnIn) {
		warnings.push({ id: 'captions-not-burned' });
	}

	if (hasAudibleAudio) {
		if (!input.loudnessNormalizationEnabled) {
			warnings.push({ id: 'loudness-normalization-off' });
		} else if (
			typeof input.loudnessMeasuredLufs !== 'number' ||
			!Number.isFinite(input.loudnessMeasuredLufs)
		) {
			warnings.push({ id: 'loudness-not-measured' });
		}
	}

	return warnings;
}
