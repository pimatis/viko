/// <reference types="bun" />
import { describe, expect, test } from 'bun:test';
import {
	isTrackVisuallyHidden,
	isVisualTrack,
	isVisualTrackType,
	sanitizeTrackHidden,
	toggleTrackVisibility,
	type TrackVisibilityType
} from './track-visibility';

type TestTrack = {
	id: string;
	type: TrackVisibilityType;
	hidden?: boolean;
	locked: boolean;
	clips: { id: string }[];
};

function makeTrack(
	id: string,
	type: TrackVisibilityType,
	overrides: Partial<TestTrack> = {}
): TestTrack {
	return {
		id,
		type,
		locked: false,
		clips: [{ id: `${id}-clip` }],
		...overrides
	};
}

describe('track visibility helpers', () => {
	test('only visual track types can be hidden', () => {
		expect(isVisualTrackType('video')).toBe(true);
		expect(isVisualTrackType('subtitle')).toBe(true);
		expect(isVisualTrackType('adjustment')).toBe(true);
		expect(isVisualTrackType('audio')).toBe(false);
	});

	test('missing or false hidden means visible, and audio ignores hidden', () => {
		expect(isTrackVisuallyHidden(makeTrack('old', 'video'))).toBe(false);
		expect(isTrackVisuallyHidden(makeTrack('shown', 'video', { hidden: false }))).toBe(false);
		expect(isTrackVisuallyHidden(makeTrack('hidden', 'video', { hidden: true }))).toBe(true);
		expect(isTrackVisuallyHidden(makeTrack('sub', 'subtitle', { hidden: true }))).toBe(true);
		expect(isTrackVisuallyHidden(makeTrack('adj', 'adjustment', { hidden: true }))).toBe(true);
		expect(isTrackVisuallyHidden(makeTrack('music', 'audio', { hidden: true }))).toBe(false);
	});

	test('project sanitising defaults old projects to visible', () => {
		expect(sanitizeTrackHidden(undefined)).toBe(false);
		expect(sanitizeTrackHidden(null)).toBe(false);
		expect(sanitizeTrackHidden(false)).toBe(false);
		expect(sanitizeTrackHidden('true')).toBe(false);
		expect(sanitizeTrackHidden(1)).toBe(false);
		expect(sanitizeTrackHidden(true)).toBe(true);
	});

	test('toggling a visual track hides and restores it without touching editing state', () => {
		const top = makeTrack('top', 'video', { locked: true });
		const bottom = makeTrack('bottom', 'video');
		const original = [top, bottom];

		const hidden = toggleTrackVisibility(original, 'top');
		expect(hidden).not.toBe(original);
		expect(hidden[0]).toMatchObject({ id: 'top', hidden: true, locked: true });
		expect(hidden[0]?.clips).toBe(top.clips);
		expect(hidden[1]).toBe(bottom);
		expect(original[0]?.hidden).toBeUndefined();

		const restored = toggleTrackVisibility(hidden, 'top');
		expect(restored[0]?.hidden).toBe(false);
		expect(restored[0]?.locked).toBe(true);
		expect(restored[0]?.clips).toBe(top.clips);
	});

	test('toggling audio or a missing track is a no-op returning the same array', () => {
		const audio = makeTrack('music', 'audio', { hidden: true });
		const tracks = [makeTrack('video', 'video'), audio];
		expect(toggleTrackVisibility(tracks, 'music')).toBe(tracks);
		expect(toggleTrackVisibility(tracks, 'missing')).toBe(tracks);
		expect(tracks[1]?.hidden).toBe(true);
	});
});
