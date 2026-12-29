// Equal-power crossfades between consecutive audio clips on one track.
// The cosine/sine curve keeps cos² + sin² = 1 over the overlap so the summed
// power stays constant; preview, export and tests all read the same envelope.

export const AUDIO_CROSSFADE_CURVE = 'equal-power' as const;
export type AudioCrossfadeCurve = typeof AUDIO_CROSSFADE_CURVE;

export type AudioCrossfade = {
	duration: number;
	curve: AudioCrossfadeCurve;
};

export const MIN_AUDIO_CROSSFADE_DURATION = 0.1;
export const MAX_AUDIO_CROSSFADE_DURATION = 2;
export const DEFAULT_AUDIO_CROSSFADE_DURATION = 0.5;
export const AUDIO_CROSSFADE_BOUNDARY_TOLERANCE = 1 / 30;

export type AudioCrossfadeRole = 'outgoing' | 'incoming';

export type AudioCrossfadeClipBounds = {
	startTime: number;
	duration: number;
};

export type AudioCrossfadePlan = {
	duration: number;
	shift: number;
	overlap: number;
	regionStart: number;
	regionEnd: number;
};

export type AudioCrossfadeClipLike = AudioCrossfadeClipBounds & {
	id: string;
	audioCrossfade?: AudioCrossfade;
};

export type AudioCrossfadeTrackLike = {
	clips: readonly AudioCrossfadeClipLike[];
};

export type AudioCrossfadeEnvelope = {
	clipId: string;
	role: AudioCrossfadeRole;
	startTime: number;
	endTime: number;
	duration: number;
};

export function clampAudioCrossfadeDuration(
	value: unknown,
	fallback = DEFAULT_AUDIO_CROSSFADE_DURATION
): number {
	if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
	return Math.min(MAX_AUDIO_CROSSFADE_DURATION, Math.max(MIN_AUDIO_CROSSFADE_DURATION, value));
}

// rebuild the crossfade field from untrusted project data; returns undefined
// when the value cannot describe a usable equal-power fade
export function sanitizeAudioCrossfade(value: unknown): AudioCrossfade | undefined {
	if (typeof value !== 'object' || value === null || Array.isArray(value)) return undefined;
	const record = value as Record<string, unknown>;
	if (typeof record.duration !== 'number' || !Number.isFinite(record.duration)) return undefined;
	if (record.duration <= 0) return undefined;
	if (record.curve !== undefined && record.curve !== AUDIO_CROSSFADE_CURVE) return undefined;
	return {
		duration: Math.min(MAX_AUDIO_CROSSFADE_DURATION, record.duration),
		curve: AUDIO_CROSSFADE_CURVE
	};
}

// progress 0..1; outgoing uses cos, incoming uses sin so the pair sums to 1
export function getEqualPowerGain(progress: number, role: AudioCrossfadeRole): number {
	const p = Number.isFinite(progress) ? Math.min(1, Math.max(0, progress)) : 0;
	const angle = (p * Math.PI) / 2;
	return role === 'incoming' ? Math.sin(angle) : Math.cos(angle);
}

function isValidBounds(bounds: AudioCrossfadeClipBounds): boolean {
	return (
		Number.isFinite(bounds.startTime) &&
		bounds.startTime >= 0 &&
		Number.isFinite(bounds.duration) &&
		bounds.duration > 0
	);
}

// work out how two consecutive clips are joined: adjacent clips are shifted
// together by the requested duration, pre-overlapping clips keep their
// positions and fade inside the shared overlap. Returns null when the clips
// are separated by a real gap or the inputs are invalid.
export function planAudioCrossfade(
	outgoing: AudioCrossfadeClipBounds,
	incoming: AudioCrossfadeClipBounds,
	requestedDuration: unknown,
	tolerance = AUDIO_CROSSFADE_BOUNDARY_TOLERANCE
): AudioCrossfadePlan | null {
	if (!isValidBounds(outgoing) || !isValidBounds(incoming)) return null;
	if (!(incoming.startTime > outgoing.startTime)) return null;
	const safeTolerance =
		typeof tolerance === 'number' && Number.isFinite(tolerance) && tolerance >= 0
			? tolerance
			: AUDIO_CROSSFADE_BOUNDARY_TOLERANCE;
	const requested = clampAudioCrossfadeDuration(requestedDuration);
	const outgoingEnd = outgoing.startTime + outgoing.duration;
	const incomingEnd = incoming.startTime + incoming.duration;
	const sharedEnd = Math.min(outgoingEnd, incomingEnd);
	const overlap = sharedEnd - incoming.startTime;
	if (overlap < -safeTolerance) return null;

	if (overlap > safeTolerance) {
		const available = Math.min(overlap, outgoing.duration, incoming.duration);
		const duration = Math.min(requested, available);
		if (!(duration > 0)) return null;
		return {
			duration,
			shift: 0,
			overlap,
			regionStart: sharedEnd - duration,
			regionEnd: sharedEnd
		};
	}

	// adjacent (or within tolerance): pull the incoming clip forward so the
	// overlap is exactly the requested duration, clipped to both clip lengths
	const available = Math.min(outgoing.duration, incoming.duration);
	const duration = Math.min(requested, available);
	if (!(duration > 0)) return null;
	const regionEnd = outgoingEnd;
	const regionStart = regionEnd - duration;
	if (regionStart < 0) return null;
	const shift = regionStart - incoming.startTime;
	if (incoming.startTime + shift < 0) return null;
	return { duration, shift, overlap: duration, regionStart, regionEnd };
}

// envelopes for every crossfaded pair on one track; a clip can carry both an
// incoming and an outgoing envelope when it sits between two crossfades
export function computeTrackAudioCrossfades(
	clips: readonly AudioCrossfadeClipLike[]
): AudioCrossfadeEnvelope[] {
	const sorted = [...clips].sort(
		(left, right) => left.startTime - right.startTime || left.id.localeCompare(right.id)
	);
	const envelopes: AudioCrossfadeEnvelope[] = [];
	for (let index = 1; index < sorted.length; index += 1) {
		const incoming = sorted[index];
		if (!incoming) continue;
		const fade = sanitizeAudioCrossfade(incoming.audioCrossfade);
		if (!fade) continue;
		const outgoing = sorted[index - 1];
		if (!outgoing) continue;
		if (!(incoming.startTime > outgoing.startTime)) continue;
		const outgoingEnd = outgoing.startTime + outgoing.duration;
		const incomingEnd = incoming.startTime + incoming.duration;
		if (!(outgoingEnd > incoming.startTime)) continue;
		const sharedEnd = Math.min(outgoingEnd, incomingEnd);
		const overlap = sharedEnd - incoming.startTime;
		const duration = Math.min(fade.duration, overlap, outgoing.duration, incoming.duration);
		if (!(duration > 0)) continue;
		const startTime = sharedEnd - duration;
		envelopes.push({
			clipId: outgoing.id,
			role: 'outgoing',
			startTime,
			endTime: sharedEnd,
			duration
		});
		envelopes.push({
			clipId: incoming.id,
			role: 'incoming',
			startTime,
			endTime: sharedEnd,
			duration
		});
	}
	return envelopes;
}

export function collectTrackAudioCrossfades(
	tracks: readonly AudioCrossfadeTrackLike[]
): Map<string, AudioCrossfadeEnvelope[]> {
	const map = new Map<string, AudioCrossfadeEnvelope[]>();
	for (const track of tracks) {
		for (const envelope of computeTrackAudioCrossfades(track.clips)) {
			const existing = map.get(envelope.clipId);
			if (existing) existing.push(envelope);
			else map.set(envelope.clipId, [envelope]);
		}
	}
	return map;
}

export function getCrossfadeEnvelopeGain(envelope: AudioCrossfadeEnvelope, time: number): number {
	if (!Number.isFinite(time)) return 1;
	if (time <= envelope.startTime) return envelope.role === 'incoming' ? 0 : 1;
	if (time >= envelope.endTime) return envelope.role === 'incoming' ? 1 : 0;
	const span = envelope.endTime - envelope.startTime;
	if (!(span > 0)) return 1;
	const progress = (time - envelope.startTime) / span;
	return getEqualPowerGain(progress, envelope.role);
}

export function getClipCrossfadeGainAtTime(
	envelopes: readonly AudioCrossfadeEnvelope[] | undefined,
	time: number
): number {
	if (!envelopes || envelopes.length === 0 || !Number.isFinite(time)) return 1;
	let gain = 1;
	for (const envelope of envelopes) {
		gain *= getCrossfadeEnvelopeGain(envelope, time);
	}
	return gain;
}
