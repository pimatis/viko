import {
	FRAME_RATE,
	getClipSourceLimitDuration,
	trimClipKeyframesEnd,
	type Clip,
	type Track
} from './timeline';

// Pure planning for the "Replace media" action. The clip keeps its timeline
// position, transform, effects and keyframes; only the media reference, name,
// source window and (when the new source is shorter) duration adapt. Audio and
// video clips never cross over: a video track takes video or image assets and
// an audio track takes audio assets.

export type ReplaceMediaAssetKind = 'video' | 'audio' | 'image';

export type ReplaceMediaAsset = {
	id: string;
	name: string;
	kind: ReplaceMediaAssetKind;
	duration: number | null;
};

export type ReplaceMediaError =
	'not-found' | 'locked' | 'not-media' | 'same-asset' | 'type-mismatch';

export type ReplaceMediaResult =
	| {
			ok: true;
			tracks: Track[];
			clip: Clip;
			/** true when the new source is shorter and the clip duration shrank */
			shortened: boolean;
	  }
	| { ok: false; error: ReplaceMediaError };

const EPSILON = 1e-9;

function normalizeFrameRate(frameRate: number): number {
	return Number.isFinite(frameRate) && frameRate > 0 ? frameRate : FRAME_RATE;
}

export function isReplaceableMediaClip(clip: Clip): boolean {
	return Boolean(
		clip.assetId &&
		!clip.textStyle &&
		!clip.shapeStyle &&
		!clip.sticker &&
		!clip.caption &&
		!clip.sequence
	);
}

export function isMediaCompatibleWithTrack(
	trackType: Track['type'],
	assetKind: ReplaceMediaAssetKind
): boolean {
	if (trackType === 'audio') return assetKind === 'audio';
	if (trackType === 'video') return assetKind === 'video' || assetKind === 'image';
	return false;
}

export function planReplaceMedia(
	tracks: Track[],
	clipId: string,
	asset: ReplaceMediaAsset,
	frameRate = FRAME_RATE
): ReplaceMediaResult {
	const track = tracks.find((candidate) => candidate.clips.some((clip) => clip.id === clipId));
	const clip = track?.clips.find((candidate) => candidate.id === clipId);
	if (!track || !clip) return { ok: false, error: 'not-found' };
	if (track.locked) return { ok: false, error: 'locked' };
	if ((track.type !== 'video' && track.type !== 'audio') || !isReplaceableMediaClip(clip)) {
		return { ok: false, error: 'not-media' };
	}
	if (clip.assetId === asset.id) return { ok: false, error: 'same-asset' };
	if (!isMediaCompatibleWithTrack(track.type, asset.kind)) {
		return { ok: false, error: 'type-mismatch' };
	}

	const fps = normalizeFrameRate(frameRate);
	const minimumDuration = 1 / fps;
	let nextClip: Clip = { ...clip, assetId: asset.id, name: asset.name };
	let shortened = false;

	if (asset.kind === 'image') {
		// stills have no inherent length: keep the clip's timeline duration and
		// drop the source window so the frame holds for the whole clip
		nextClip = { ...nextClip, sourceStart: undefined, sourceDuration: undefined };
	} else if (
		typeof asset.duration === 'number' &&
		Number.isFinite(asset.duration) &&
		asset.duration > 0
	) {
		const sourceDuration = asset.duration;
		const rawSourceStart = clip.sourceStart ?? 0;
		const previousSourceStart = Number.isFinite(rawSourceStart) ? Math.max(0, rawSourceStart) : 0;
		// a source start past the end of the new asset has no matching frame, so
		// start from the beginning of the new media instead
		const sourceStart = previousSourceStart >= sourceDuration ? 0 : previousSourceStart;
		const nextSourceStartField =
			sourceStart === 0 && clip.sourceStart === undefined ? undefined : sourceStart;

		let duration = clip.duration;
		if (clip.frozen !== true) {
			const availableSource = Math.max(0, sourceDuration - sourceStart);
			const windowClip: Clip = {
				...nextClip,
				sourceStart: sourceStart,
				sourceDuration
			};
			const maxDuration = getClipSourceLimitDuration(windowClip, availableSource);
			if (maxDuration < duration - EPSILON) {
				duration = Math.max(minimumDuration, maxDuration);
				shortened = true;
			}
		}

		const durationChanged = Math.abs(duration - clip.duration) > EPSILON;
		nextClip = {
			...nextClip,
			sourceDuration,
			sourceStart: nextSourceStartField,
			duration,
			keyframes: durationChanged
				? trimClipKeyframesEnd(clip, duration, `${clip.id}-replace-end`)
				: clip.keyframes
		};
	} else {
		// length unknown: behave like unbounded source and keep the clip as is
		nextClip = { ...nextClip, sourceDuration: undefined };
	}

	const nextTracks = tracks.map((candidate) =>
		candidate.id === track.id
			? {
					...candidate,
					clips: candidate.clips.map((item) => (item.id === clip.id ? nextClip : item))
				}
			: candidate
	);
	return { ok: true, tracks: nextTracks, clip: nextClip, shortened };
}
