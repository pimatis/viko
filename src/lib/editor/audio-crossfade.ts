import type { Clip, Track } from '$lib/editor/timeline';
import {
	AUDIO_CROSSFADE_BOUNDARY_TOLERANCE,
	AUDIO_CROSSFADE_CURVE,
	planAudioCrossfade,
	sanitizeAudioCrossfade,
	type AudioCrossfadeRole
} from '$lib/audio/crossfade';

export type AudioCrossfadeOptions = {
	tolerance?: number;
	frameRate?: number;
	isEligible?: (clip: Clip) => boolean;
};

export type ClipAudioCrossfadeInfo = {
	duration: number;
	role: AudioCrossfadeRole;
};

function snapTime(time: number, options: AudioCrossfadeOptions): number {
	const frameRate =
		typeof options.frameRate === 'number' &&
		Number.isFinite(options.frameRate) &&
		options.frameRate > 0
			? options.frameRate
			: 30;
	return Math.round(time * frameRate) / frameRate;
}

function sortClips(clips: readonly Clip[]): Clip[] {
	return [...clips].sort(
		(left, right) => left.startTime - right.startTime || left.id.localeCompare(right.id)
	);
}

function getTolerance(options: AudioCrossfadeOptions): number {
	const tolerance = options.tolerance;
	return typeof tolerance === 'number' && Number.isFinite(tolerance) && tolerance >= 0
		? tolerance
		: AUDIO_CROSSFADE_BOUNDARY_TOLERANCE;
}

function isEligibleClip(clip: Clip, options: AudioCrossfadeOptions): boolean {
	if (!clip.assetId) return false;
	return options.isEligible ? options.isEligible(clip) : true;
}

function resolveCrossfadePair(
	sorted: readonly Clip[],
	selectedIds: ReadonlySet<string>,
	options: AudioCrossfadeOptions,
	duration: number
): { outgoing: Clip; incoming: Clip } | null {
	const tolerance = getTolerance(options);
	const selectedInTrack = sorted
		.map((clip, index) => ({ clip, index }))
		.filter(({ clip }) => selectedIds.has(clip.id));
	if (selectedInTrack.length === 0) return null;

	const canPair = (outgoing: Clip, incoming: Clip): boolean => {
		if (!isEligibleClip(outgoing, options) || !isEligibleClip(incoming, options)) return false;
		return planAudioCrossfade(outgoing, incoming, duration, tolerance) !== null;
	};

	if (selectedIds.size > 1) {
		if (selectedInTrack.length !== 2) return null;
		const first = selectedInTrack[0];
		const second = selectedInTrack[1];
		if (!first || !second || second.index !== first.index + 1) return null;
		return canPair(first.clip, second.clip)
			? { outgoing: first.clip, incoming: second.clip }
			: null;
	}

	const entry = selectedInTrack[0];
	if (!entry) return null;
	const previous = entry.index > 0 ? sorted[entry.index - 1] : null;
	const next = entry.index + 1 < sorted.length ? sorted[entry.index + 1] : null;

	if (previous && sanitizeAudioCrossfade(entry.clip.audioCrossfade) && canPair(previous, entry.clip)) {
		return { outgoing: previous, incoming: entry.clip };
	}
	if (next && sanitizeAudioCrossfade(next.audioCrossfade) && canPair(entry.clip, next)) {
		return { outgoing: entry.clip, incoming: next };
	}
	if (previous && canPair(previous, entry.clip)) return { outgoing: previous, incoming: entry.clip };
	if (next && canPair(entry.clip, next)) return { outgoing: entry.clip, incoming: next };
	return null;
}

export function canApplyAudioCrossfade(
	tracks: readonly Track[],
	clipIds: readonly string[],
	duration: number,
	options: AudioCrossfadeOptions = {}
): boolean {
	const selectedIds = new Set(clipIds);
	if (selectedIds.size === 0) return false;
	for (const track of tracks) {
		if (track.locked || track.type === 'subtitle' || track.type === 'adjustment') continue;
		if (!track.clips.some((clip) => selectedIds.has(clip.id))) continue;
		const sorted = sortClips(track.clips);
		if (resolveCrossfadePair(sorted, selectedIds, options, duration)) return true;
	}
	return false;
}

// apply an equal-power crossfade to two adjacent or overlapping clips on one
// track. Adjacent clips are shifted together so they overlap by the faded
// duration; the crossfade field lives on the incoming (second) clip.
export function applyAudioCrossfadeToTracks(
	tracks: Track[],
	clipIds: readonly string[],
	duration: number,
	options: AudioCrossfadeOptions = {}
): Track[] {
	const selectedIds = new Set(clipIds);
	if (selectedIds.size === 0) return tracks;
	const tolerance = getTolerance(options);
	let changed = false;

	const nextTracks = tracks.map((track) => {
		if (track.locked || track.type === 'subtitle' || track.type === 'adjustment') return track;
		if (!track.clips.some((clip) => selectedIds.has(clip.id))) return track;
		const sorted = sortClips(track.clips);
		const pair = resolveCrossfadePair(sorted, selectedIds, options, duration);
		if (!pair) return track;

		const working = sorted.map((clip) => ({ ...clip }));
		const outgoingIndex = working.findIndex((clip) => clip.id === pair.outgoing.id);
		const incomingIndex = working.findIndex((clip) => clip.id === pair.incoming.id);
		if (outgoingIndex < 0 || incomingIndex !== outgoingIndex + 1) return track;

		const existing = sanitizeAudioCrossfade(working[incomingIndex].audioCrossfade);
		if (existing) {
			const outgoingEnd =
				working[outgoingIndex].startTime + working[outgoingIndex].duration;
			const currentOverlap = outgoingEnd - working[incomingIndex].startTime;
			// undo the shift of a previous crossfade before planning the new one
			if (Math.abs(currentOverlap - existing.duration) <= tolerance) {
				for (let index = incomingIndex; index < working.length; index += 1) {
					working[index] = {
						...working[index],
						startTime: snapTime(working[index].startTime + existing.duration, options)
					};
				}
			}
		}

		const plan = planAudioCrossfade(
			working[outgoingIndex],
			working[incomingIndex],
			duration,
			tolerance
		);
		if (!plan) return track;

		if (plan.shift !== 0) {
			let shift = plan.shift;
			const earliest = working[incomingIndex].startTime;
			if (earliest + shift < 0) shift = -earliest;
			for (let index = incomingIndex; index < working.length; index += 1) {
				working[index] = {
					...working[index],
					startTime: Math.max(0, snapTime(working[index].startTime + shift, options))
				};
			}
		}

		const actualOverlap =
			working[outgoingIndex].startTime +
			working[outgoingIndex].duration -
			working[incomingIndex].startTime;
		const finalDuration = Math.min(plan.duration, actualOverlap);
		if (!(finalDuration > 0)) return track;

		working[incomingIndex] = {
			...working[incomingIndex],
			audioCrossfade: {
				duration: Math.round(finalDuration * 1000) / 1000,
				curve: AUDIO_CROSSFADE_CURVE
			}
		};

		const originalById = new Map(sorted.map((clip) => [clip.id, clip]));
		const actuallyChanged = working.some((clip) => {
			const original = originalById.get(clip.id);
			if (!original) return true;
			if (original.startTime !== clip.startTime) return true;
			const before = sanitizeAudioCrossfade(original.audioCrossfade);
			const after = sanitizeAudioCrossfade(clip.audioCrossfade);
			if (!before && !after) return false;
			if (!before || !after) return true;
			return (
				Math.abs(before.duration - after.duration) > 1e-6 || before.curve !== after.curve
			);
		});
		if (!actuallyChanged) return track;

		changed = true;
		return {
			...track,
			clips: working.sort(
				(left, right) => left.startTime - right.startTime || left.id.localeCompare(right.id)
			)
		};
	});

	return changed ? nextTracks : tracks;
}

// remove the crossfade field from the selected incoming clips or from the next
// clip when the selected clip is the outgoing side. A crossfade-created overlap
// is shifted back so the clips become adjacent again.
export function removeAudioCrossfadeFromClips(
	tracks: Track[],
	clipIds: readonly string[],
	options: Pick<AudioCrossfadeOptions, 'tolerance' | 'frameRate'> = {}
): Track[] {
	const selectedIds = new Set(clipIds);
	if (selectedIds.size === 0) return tracks;
	const tolerance = getTolerance(options);
	let changed = false;

	const nextTracks = tracks.map((track) => {
		if (track.locked) return track;
		if (!track.clips.some((clip) => selectedIds.has(clip.id))) return track;
		const sorted = sortClips(track.clips);
		const incomingIndices = new Set<number>();
		for (let index = 0; index < sorted.length; index += 1) {
			const clip = sorted[index];
			if (!selectedIds.has(clip.id)) continue;
			if (sanitizeAudioCrossfade(clip.audioCrossfade)) incomingIndices.add(index);
			const next = sorted[index + 1];
			if (next && sanitizeAudioCrossfade(next.audioCrossfade)) incomingIndices.add(index + 1);
		}
		if (incomingIndices.size === 0) return track;

		const removals: { startTime: number; shift: number; id: string }[] = [];
		for (const index of [...incomingIndices].sort((left, right) => left - right)) {
			const incoming = sorted[index];
			if (!incoming) continue;
			const fade = sanitizeAudioCrossfade(incoming.audioCrossfade);
			if (!fade) continue;
			const outgoing = index > 0 ? sorted[index - 1] : null;
			let restoreShift = 0;
			if (outgoing) {
				const overlap =
					outgoing.startTime + outgoing.duration - incoming.startTime;
				if (Math.abs(overlap - fade.duration) <= tolerance) restoreShift = fade.duration;
			}
			removals.push({ startTime: incoming.startTime, shift: restoreShift, id: incoming.id });
		}
		if (removals.length === 0) return track;

		changed = true;
		const removeIds = new Set(removals.map((removal) => removal.id));
		const clips = sorted
			.map((clip) => {
				const totalShift = removals.reduce(
					(sum, removal) =>
						clip.startTime >= removal.startTime - tolerance ? sum + removal.shift : sum,
					0
				);
				let nextClip: Clip = clip;
				if (removeIds.has(clip.id)) {
					const { audioCrossfade: _removed, ...rest } = nextClip;
					nextClip = rest;
				}
				if (totalShift !== 0) {
					nextClip = {
						...nextClip,
						startTime: Math.max(0, snapTime(nextClip.startTime + totalShift, options))
					};
				}
				return nextClip;
			})
			.sort(
				(left, right) => left.startTime - right.startTime || left.id.localeCompare(right.id)
			);
		return { ...track, clips };
	});

	return changed ? nextTracks : tracks;
}

export function getClipAudioCrossfadeInfo(
	tracks: readonly Track[],
	clipId: string
): ClipAudioCrossfadeInfo | null {
	for (const track of tracks) {
		const sorted = sortClips(track.clips);
		const index = sorted.findIndex((clip) => clip.id === clipId);
		if (index < 0) continue;
		const clip = sorted[index];
		if (!clip) continue;
		const previous = index > 0 ? sorted[index - 1] : null;
		const own = sanitizeAudioCrossfade(clip.audioCrossfade);
		if (own && previous && clip.startTime > previous.startTime) {
			const sharedEnd = Math.min(
				previous.startTime + previous.duration,
				clip.startTime + clip.duration
			);
			const overlap = sharedEnd - clip.startTime;
			if (overlap > 0) {
				return {
					duration: Math.min(own.duration, overlap, previous.duration, clip.duration),
					role: 'incoming'
				};
			}
		}
		const next = index + 1 < sorted.length ? sorted[index + 1] : null;
		const nextFade = next ? sanitizeAudioCrossfade(next.audioCrossfade) : undefined;
		if (next && nextFade && next.startTime > clip.startTime) {
			const sharedEnd = Math.min(
				clip.startTime + clip.duration,
				next.startTime + next.duration
			);
			const overlap = sharedEnd - next.startTime;
			if (overlap > 0) {
				return {
					duration: Math.min(nextFade.duration, overlap, clip.duration, next.duration),
					role: 'outgoing'
				};
			}
		}
		return null;
	}
	return null;
}

export function hasAudioCrossfadeForClips(
	tracks: readonly Track[],
	clipIds: readonly string[]
): boolean {
	const selectedIds = new Set(clipIds);
	if (selectedIds.size === 0) return false;
	for (const track of tracks) {
		const sorted = sortClips(track.clips);
		for (let index = 0; index < sorted.length; index += 1) {
			const clip = sorted[index];
			if (!clip || !selectedIds.has(clip.id)) continue;
			if (sanitizeAudioCrossfade(clip.audioCrossfade)) return true;
			const next = sorted[index + 1];
			if (next && sanitizeAudioCrossfade(next.audioCrossfade)) return true;
		}
	}
	return false;
}

// drop crossfade fields whose partner overlap disappeared after an edit
export function reconcileAudioCrossfades(tracks: Track[]): Track[] {
	let changed = false;
	const nextTracks = tracks.map((track) => {
		const sorted = sortClips(track.clips);
		let trackChanged = false;
		const clips = sorted.map((clip, index) => {
			if (!clip.audioCrossfade) return clip;
			const fade = sanitizeAudioCrossfade(clip.audioCrossfade);
			const outgoing = index > 0 ? sorted[index - 1] : null;
			let duration = 0;
			if (fade && outgoing && clip.startTime > outgoing.startTime) {
				const sharedEnd = Math.min(
					outgoing.startTime + outgoing.duration,
					clip.startTime + clip.duration
				);
				const overlap = sharedEnd - clip.startTime;
				if (overlap > 0) {
					duration = Math.min(fade.duration, overlap, outgoing.duration, clip.duration);
				}
			}
			if (!(duration > 0)) {
				trackChanged = true;
				const { audioCrossfade: _removed, ...rest } = clip;
				return rest;
			}
			const rounded = Math.round(duration * 1000) / 1000;
			if (
				!fade ||
				clip.audioCrossfade.curve !== AUDIO_CROSSFADE_CURVE ||
				Math.abs(clip.audioCrossfade.duration - rounded) > 1e-9
			) {
				trackChanged = true;
				return { ...clip, audioCrossfade: { duration: rounded, curve: AUDIO_CROSSFADE_CURVE } };
			}
			return clip;
		});
		if (!trackChanged) return track;
		changed = true;
		return { ...track, clips };
	});
	return changed ? nextTracks : tracks;
}
