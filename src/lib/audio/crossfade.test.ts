import { describe, expect, test } from 'bun:test';
import {
	AUDIO_CROSSFADE_CURVE,
	clampAudioCrossfadeDuration,
	collectTrackAudioCrossfades,
	computeTrackAudioCrossfades,
	getClipCrossfadeGainAtTime,
	getCrossfadeEnvelopeGain,
	getEqualPowerGain,
	planAudioCrossfade,
	sanitizeAudioCrossfade
} from './crossfade';
import {
	applyAudioCrossfadeToTracks,
	canApplyAudioCrossfade,
	getClipAudioCrossfadeInfo,
	hasAudioCrossfadeForClips,
	reconcileAudioCrossfades,
	removeAudioCrossfadeFromClips
} from '../editor/audio-crossfade';
import type { Clip, Track } from '../editor/timeline';

function makeClip(id: string, startTime: number, duration: number): Clip {
	return {
		id,
		name: id,
		startTime,
		duration,
		assetId: `asset-${id}`
	};
}

function makeTrack(id: string, clips: Clip[]): Track {
	return {
		id,
		name: id,
		type: 'audio',
		color: 'blue',
		clips,
		muted: false,
		locked: false,
		volume: 1,
		pan: 0
	};
}

describe('equal-power crossfade curve', () => {
	test('starts and ends at the expected gains', () => {
		expect(getEqualPowerGain(0, 'outgoing')).toBeCloseTo(1, 10);
		expect(getEqualPowerGain(0, 'incoming')).toBeCloseTo(0, 10);
		expect(getEqualPowerGain(1, 'outgoing')).toBeCloseTo(0, 10);
		expect(getEqualPowerGain(1, 'incoming')).toBeCloseTo(1, 10);
		expect(getEqualPowerGain(0.5, 'outgoing')).toBeCloseTo(Math.SQRT1_2, 10);
		expect(getEqualPowerGain(0.5, 'incoming')).toBeCloseTo(Math.SQRT1_2, 10);
	});

	test('cos² + sin² stays at 1 across the fade', () => {
		for (let step = 0; step <= 20; step += 1) {
			const progress = step / 20;
			const outgoing = getEqualPowerGain(progress, 'outgoing');
			const incoming = getEqualPowerGain(progress, 'incoming');
			expect(outgoing * outgoing + incoming * incoming).toBeCloseTo(1, 10);
		}
	});

	test('clamps progress outside 0..1 and tolerates NaN', () => {
		expect(getEqualPowerGain(-2, 'incoming')).toBeCloseTo(0, 10);
		expect(getEqualPowerGain(4, 'outgoing')).toBeCloseTo(0, 10);
		expect(getEqualPowerGain(Number.NaN, 'incoming')).toBeCloseTo(0, 10);
		expect(getEqualPowerGain(Number.NaN, 'outgoing')).toBeCloseTo(1, 10);
	});
});

describe('crossfade sanitization and duration clamping', () => {
	test('accepts valid stored data and clamps duration to the 2 s maximum', () => {
		expect(sanitizeAudioCrossfade({ duration: 0.5, curve: 'equal-power' })).toEqual({
			duration: 0.5,
			curve: AUDIO_CROSSFADE_CURVE
		});
		expect(sanitizeAudioCrossfade({ duration: 9, curve: 'equal-power' })).toEqual({
			duration: 2,
			curve: AUDIO_CROSSFADE_CURVE
		});
		expect(sanitizeAudioCrossfade({ duration: 0.05 })).toEqual({
			duration: 0.05,
			curve: AUDIO_CROSSFADE_CURVE
		});
	});

	test('rejects invalid stored data', () => {
		expect(sanitizeAudioCrossfade(null)).toBeUndefined();
		expect(sanitizeAudioCrossfade('0.5')).toBeUndefined();
		expect(sanitizeAudioCrossfade({ duration: 0 })).toBeUndefined();
		expect(sanitizeAudioCrossfade({ duration: -1 })).toBeUndefined();
		expect(sanitizeAudioCrossfade({ duration: Number.NaN })).toBeUndefined();
		expect(sanitizeAudioCrossfade({ duration: Number.POSITIVE_INFINITY })).toBeUndefined();
		expect(sanitizeAudioCrossfade({ duration: 0.5, curve: 'linear' })).toBeUndefined();
	});

	test('clamps user duration into 0.1..2 seconds with a 0.5 s default', () => {
		expect(clampAudioCrossfadeDuration(0.01)).toBe(0.1);
		expect(clampAudioCrossfadeDuration(5)).toBe(2);
		expect(clampAudioCrossfadeDuration(0.5)).toBe(0.5);
		expect(clampAudioCrossfadeDuration(Number.NaN)).toBe(0.5);
		expect(clampAudioCrossfadeDuration(undefined)).toBe(0.5);
	});
});

describe('crossfade overlap planning', () => {
	test('pulls an adjacent incoming clip into a real overlap', () => {
		const plan = planAudioCrossfade(
			{ startTime: 0, duration: 2 },
			{ startTime: 2, duration: 2 },
			0.5
		);
		expect(plan).not.toBeNull();
		expect(plan?.duration).toBeCloseTo(0.5, 10);
		expect(plan?.shift).toBeCloseTo(-0.5, 10);
		expect(plan?.regionStart).toBeCloseTo(1.5, 10);
		expect(plan?.regionEnd).toBeCloseTo(2, 10);
	});

	test('uses the shared region when the clips already overlap', () => {
		const plan = planAudioCrossfade(
			{ startTime: 0, duration: 2 },
			{ startTime: 1.5, duration: 2 },
			1
		);
		expect(plan).not.toBeNull();
		expect(plan?.duration).toBeCloseTo(0.5, 10);
		expect(plan?.shift).toBe(0);
		expect(plan?.regionStart).toBeCloseTo(1.5, 10);
		expect(plan?.regionEnd).toBeCloseTo(2, 10);

		const shorter = planAudioCrossfade(
			{ startTime: 0, duration: 2 },
			{ startTime: 1, duration: 2 },
			0.3
		);
		expect(shorter?.duration).toBeCloseTo(0.3, 10);
		expect(shorter?.regionStart).toBeCloseTo(1.7, 10);
		expect(shorter?.regionEnd).toBeCloseTo(2, 10);
	});

	test('clips the fade to the shortest clip so starts never go negative', () => {
		const plan = planAudioCrossfade(
			{ startTime: 0, duration: 0.3 },
			{ startTime: 0.3, duration: 0.2 },
			2
		);
		expect(plan).not.toBeNull();
		expect(plan?.duration).toBeCloseTo(0.2, 10);
		expect(plan?.shift).toBeCloseTo(-0.2, 10);
		expect(plan?.regionStart).toBeGreaterThanOrEqual(0);

		const firstAtZero = planAudioCrossfade(
			{ startTime: 0, duration: 0.2 },
			{ startTime: 0.2, duration: 2 },
			2
		);
		expect(firstAtZero?.duration).toBeCloseTo(0.2, 10);
		expect(firstAtZero?.regionStart).toBeCloseTo(0, 10);
	});

	test('rejects a real gap and invalid clip bounds', () => {
		expect(
			planAudioCrossfade({ startTime: 0, duration: 2 }, { startTime: 3, duration: 2 }, 0.5)
		).toBeNull();
		expect(
			planAudioCrossfade(
				{ startTime: 0, duration: Number.NaN },
				{ startTime: 2, duration: 2 },
				0.5
			)
		).toBeNull();
		expect(
			planAudioCrossfade({ startTime: 0, duration: 0 }, { startTime: 0, duration: 2 }, 0.5)
		).toBeNull();
		expect(
			planAudioCrossfade(
				{ startTime: -1, duration: 2 },
				{ startTime: 1, duration: 2 },
				0.5
			)
		).toBeNull();
	});
});

describe('crossfade envelopes', () => {
	test('adjacent shifted clips fade out with cos and in with sin', () => {
		const outgoing = makeClip('a', 0, 2);
		const incoming = {
			...makeClip('b', 1.5, 2),
			audioCrossfade: { duration: 0.5, curve: AUDIO_CROSSFADE_CURVE }
		};
		const envelopes = computeTrackAudioCrossfades([outgoing, incoming]);
		const envelopesById = collectTrackAudioCrossfades([{ clips: [outgoing, incoming] }]);
		expect(envelopes).toHaveLength(2);
		expect(envelopesById.get('a')).toHaveLength(1);
		expect(envelopesById.get('b')).toHaveLength(1);
		expect(getCrossfadeEnvelopeGain(envelopes[0]!, 1.5)).toBeCloseTo(1, 10);
		expect(getCrossfadeEnvelopeGain(envelopes[1]!, 1.5)).toBeCloseTo(0, 10);
		expect(getCrossfadeEnvelopeGain(envelopes[0]!, 1.75)).toBeCloseTo(Math.SQRT1_2, 10);
		expect(getCrossfadeEnvelopeGain(envelopes[1]!, 1.75)).toBeCloseTo(Math.SQRT1_2, 10);
		expect(getCrossfadeEnvelopeGain(envelopes[0]!, 2)).toBeCloseTo(0, 10);
		expect(getCrossfadeEnvelopeGain(envelopes[1]!, 2)).toBeCloseTo(1, 10);
	});

	test('pre-overlapping clips stay silent until the shared fade region', () => {
		const outgoing = makeClip('a', 0, 2);
		const incoming = {
			...makeClip('b', 1, 2),
			audioCrossfade: { duration: 0.5, curve: AUDIO_CROSSFADE_CURVE }
		};
		const map = collectTrackAudioCrossfades([{ clips: [outgoing, incoming] }]);
		expect(getClipCrossfadeGainAtTime(map.get('a'), 1.25)).toBeCloseTo(1, 10);
		expect(getClipCrossfadeGainAtTime(map.get('b'), 1.25)).toBeCloseTo(0, 10);
		expect(getClipCrossfadeGainAtTime(map.get('a'), 1.75)).toBeCloseTo(Math.SQRT1_2, 10);
		expect(getClipCrossfadeGainAtTime(map.get('b'), 1.75)).toBeCloseTo(Math.SQRT1_2, 10);
		expect(getClipCrossfadeGainAtTime(map.get('b'), 2)).toBeCloseTo(1, 10);
	});

	test('clips without an overlap produce no envelope', () => {
		const outgoing = makeClip('a', 0, 2);
		const incoming = {
			...makeClip('b', 3, 2),
			audioCrossfade: { duration: 0.5, curve: AUDIO_CROSSFADE_CURVE }
		};
		expect(computeTrackAudioCrossfades([outgoing, incoming])).toEqual([]);
	});
});

describe('applying and removing audio crossfades on tracks', () => {
	test('shifts adjacent clips together and stores the crossfade on the second clip', () => {
		const track = makeTrack('t', [
			makeClip('a', 0, 2),
			makeClip('b', 2, 2),
			makeClip('c', 4, 2)
		]);
		const tracks = [track];
		expect(canApplyAudioCrossfade(tracks, ['b'], 0.5)).toBe(true);
		const next = applyAudioCrossfadeToTracks(tracks, ['b'], 0.5);
		const nextTrack = next[0]!;
		const a = nextTrack.clips.find((clip) => clip.id === 'a')!;
		const b = nextTrack.clips.find((clip) => clip.id === 'b')!;
		const c = nextTrack.clips.find((clip) => clip.id === 'c')!;
		expect(a.startTime).toBe(0);
		expect(b.startTime).toBeCloseTo(1.5, 10);
		expect(c.startTime).toBeCloseTo(3.5, 10);
		expect(b.audioCrossfade).toEqual({ duration: 0.5, curve: 'equal-power' });
		expect(getClipAudioCrossfadeInfo(next, 'a')).toEqual({ duration: 0.5, role: 'outgoing' });
		expect(getClipAudioCrossfadeInfo(next, 'b')).toEqual({ duration: 0.5, role: 'incoming' });
		expect(hasAudioCrossfadeForClips(next, ['a'])).toBe(true);
	});

	test('applying the same crossfade twice is a no-op', () => {
		const tracks = [
			makeTrack('t', [makeClip('a', 0, 2), makeClip('b', 2, 2)])
		];
		const once = applyAudioCrossfadeToTracks(tracks, ['b'], 0.5);
		const twice = applyAudioCrossfadeToTracks(once, ['b'], 0.5);
		expect(twice).toBe(once);
	});

	test('applying to two selected clips works when they are adjacent', () => {
		const tracks = [
			makeTrack('t', [makeClip('a', 0, 2), makeClip('b', 2, 2)])
		];
		const next = applyAudioCrossfadeToTracks(tracks, ['a', 'b'], 0.4);
		const b = next[0]!.clips.find((clip) => clip.id === 'b')!;
		expect(b.startTime).toBeCloseTo(1.6, 10);
		expect(b.audioCrossfade?.duration).toBeCloseTo(0.4, 10);
	});

	test('clamps crossfade duration to short clips', () => {
		const tracks = [
			makeTrack('t', [makeClip('a', 0, 0.3), makeClip('b', 0.3, 0.2)])
		];
		const next = applyAudioCrossfadeToTracks(tracks, ['b'], 2);
		const b = next[0]!.clips.find((clip) => clip.id === 'b')!;
		expect(b.startTime).toBeGreaterThanOrEqual(0);
		expect(b.startTime).toBeCloseTo(0.1, 10);
		expect(b.audioCrossfade?.duration).toBeCloseTo(0.2, 10);
	});

	test('uses the existing overlap without moving clips', () => {
		const tracks = [
			makeTrack('t', [makeClip('a', 0, 2), makeClip('b', 1, 2)])
		];
		const next = applyAudioCrossfadeToTracks(tracks, ['b'], 0.5);
		const b = next[0]!.clips.find((clip) => clip.id === 'b')!;
		expect(b.startTime).toBe(1);
		expect(b.audioCrossfade?.duration).toBeCloseTo(0.5, 10);
	});

	test('removing restores the adjacent layout and clears the field', () => {
		const tracks = [
			makeTrack('t', [
				makeClip('a', 0, 2),
				makeClip('b', 2, 2),
				makeClip('c', 4, 2)
			])
		];
		const applied = applyAudioCrossfadeToTracks(tracks, ['b'], 0.5);
		const removed = removeAudioCrossfadeFromClips(applied, ['b']);
		const nextTrack = removed[0]!;
		const b = nextTrack.clips.find((clip) => clip.id === 'b')!;
		const c = nextTrack.clips.find((clip) => clip.id === 'c')!;
		expect(b.startTime).toBe(2);
		expect(c.startTime).toBe(4);
		expect(b.audioCrossfade).toBeUndefined();
		expect(hasAudioCrossfadeForClips(removed, ['b'])).toBe(false);
	});

	test('removing from the outgoing clip also clears the crossfade on the next clip', () => {
		const tracks = [
			makeTrack('t', [makeClip('a', 0, 2), makeClip('b', 2, 2)])
		];
		const applied = applyAudioCrossfadeToTracks(tracks, ['a'], 0.5);
		expect(applied[0]!.clips.find((clip) => clip.id === 'b')?.audioCrossfade).toBeDefined();
		const removed = removeAudioCrossfadeFromClips(applied, ['a']);
		const b = removed[0]!.clips.find((clip) => clip.id === 'b')!;
		expect(b.startTime).toBe(2);
		expect(b.audioCrossfade).toBeUndefined();
	});

	test('removing a fade inside a pre-existing overlap keeps the overlap', () => {
		const tracks = [
			makeTrack('t', [makeClip('a', 0, 2), makeClip('b', 1, 2)])
		];
		const applied = applyAudioCrossfadeToTracks(tracks, ['b'], 0.5);
		const removed = removeAudioCrossfadeFromClips(applied, ['b']);
		const b = removed[0]!.clips.find((clip) => clip.id === 'b')!;
		expect(b.startTime).toBe(1);
		expect(b.audioCrossfade).toBeUndefined();
	});

	test('ignores locked tracks, gaps, non-adjacent selections and empty selections', () => {
		const gapped = [makeTrack('t', [makeClip('a', 0, 2), makeClip('b', 3, 2)])];
		expect(applyAudioCrossfadeToTracks(gapped, ['b'], 0.5)).toBe(gapped);
		expect(canApplyAudioCrossfade(gapped, ['b'], 0.5)).toBe(false);
		const separated = [
			makeTrack('t', [
				makeClip('a', 0, 2),
				makeClip('b', 2, 2),
				makeClip('c', 4, 2)
			])
		];
		expect(applyAudioCrossfadeToTracks(separated, ['a', 'c'], 0.5)).toBe(separated);
		const locked = [
			{ ...makeTrack('t', [makeClip('a', 0, 2), makeClip('b', 2, 2)]), locked: true }
		];
		expect(applyAudioCrossfadeToTracks(locked, ['b'], 0.5)).toBe(locked);
		expect(applyAudioCrossfadeToTracks(separated, [], 0.5)).toBe(separated);
	});

	test('reconcile drops crossfades whose overlap disappeared', () => {
		const track = {
			...makeTrack('t', [makeClip('a', 0, 2), makeClip('b', 1.5, 2)]),
			clips: [
				makeClip('a', 0, 2),
				{
					...makeClip('b', 1.5, 2),
					audioCrossfade: { duration: 0.5, curve: AUDIO_CROSSFADE_CURVE }
				}
			]
		};
		const reconciled = reconcileAudioCrossfades([track]);
		expect(reconciled[0]!.clips[1]!.audioCrossfade).toEqual({
			duration: 0.5,
			curve: 'equal-power'
		});
		const broken = [
			makeTrack('t', [
				makeClip('a', 0, 1),
				{
					...makeClip('b', 3, 2),
					audioCrossfade: { duration: 0.5, curve: AUDIO_CROSSFADE_CURVE }
				}
			])
		];
		const cleaned = reconcileAudioCrossfades(broken);
		expect(cleaned[0]!.clips[1]!.audioCrossfade).toBeUndefined();
	});
});
