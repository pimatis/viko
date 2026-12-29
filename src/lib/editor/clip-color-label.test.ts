/// <reference types="bun" />
import { describe, expect, test } from 'bun:test';
import {
	applyClipColorLabelToTracks,
	CLIP_COLOR_LABELS,
	CLIP_COLOR_PALETTE,
	getClipColorHex,
	getClipColorLabel,
	getClipIdsWithColorLabel,
	getCommonClipColorLabel,
	normalizeClipColorOption,
	sanitizeClipColorLabel,
	type ClipColorLabel,
	type ClipColorOptionId
} from './clip-color-label';

type TestClip = {
	id: string;
	colorLabel?: ClipColorLabel;
};

type TestTrack = {
	id: string;
	locked?: boolean;
	clips: TestClip[];
};

function makeTracks(): TestTrack[] {
	return [
		{
			id: 'video',
			clips: [{ id: 'a' }, { id: 'b', colorLabel: 'blue' }, { id: 'c' }]
		},
		{
			id: 'audio',
			clips: [{ id: 'd', colorLabel: 'red' }]
		},
		{
			id: 'locked',
			locked: true,
			clips: [{ id: 'e' }]
		}
	];
}

describe('clip colour label palette', () => {
	test('offers a fixed accessible palette with default plus seven colours', () => {
		expect(CLIP_COLOR_PALETTE.map((option) => option.id)).toEqual([
			'none',
			'red',
			'orange',
			'yellow',
			'green',
			'blue',
			'purple',
			'pink'
		]);
		expect(CLIP_COLOR_LABELS).toHaveLength(7);
		expect(CLIP_COLOR_PALETTE.every((option) => option.id === 'none' || option.hex !== null)).toBe(
			true
		);
		expect(CLIP_COLOR_PALETTE.find((option) => option.id === 'none')?.hex).toBeNull();
		expect(new Set(CLIP_COLOR_PALETTE.map((option) => option.hex)).size).toBe(
			CLIP_COLOR_PALETTE.length
		);
	});

	test('sanitises unknown values back to the default and resolves hex', () => {
		expect(sanitizeClipColorLabel('purple')).toBe('purple');
		expect(sanitizeClipColorLabel('none')).toBeUndefined();
		expect(sanitizeClipColorLabel('chartreuse')).toBeUndefined();
		expect(sanitizeClipColorLabel('#ff0000')).toBeUndefined();
		expect(sanitizeClipColorLabel(null)).toBeUndefined();
		expect(sanitizeClipColorLabel(42)).toBeUndefined();
		expect(normalizeClipColorOption('chartreuse')).toBe('none');
		expect(normalizeClipColorOption('green')).toBe('green');
		expect(getClipColorHex('green')).toBe('#22c55e');
		expect(getClipColorHex('chartreuse')).toBeNull();
		expect(getClipColorHex('none')).toBeNull();
		expect(getClipColorLabel({ colorLabel: 'yellow' })).toBe('yellow');
		expect(getClipColorLabel({ colorLabel: 'bogus' as never })).toBe('none');
	});

	test('reports the common label only when the selection agrees', () => {
		expect(getCommonClipColorLabel([])).toBeNull();
		expect(getCommonClipColorLabel([{ colorLabel: 'red' }, { colorLabel: 'red' }])).toBe('red');
		expect(getCommonClipColorLabel([{ colorLabel: 'red' }, { colorLabel: 'blue' }])).toBeNull();
		expect(getCommonClipColorLabel([{ colorLabel: 'none' as never }, {}])).toBe('none');
	});
});

describe('selecting clips by colour label', () => {
	test('finds only matching clips across every track, including locked tracks', () => {
		const tracks: TestTrack[] = [
			{
				id: 'video',
				clips: [
					{ id: 'red-1', colorLabel: 'red' },
					{ id: 'blue-1', colorLabel: 'blue' },
					{ id: 'unlabelled' }
				]
			},
			{
				id: 'audio',
				clips: [
					{ id: 'red-2', colorLabel: 'red' },
					{ id: 'yellow-1', colorLabel: 'yellow' }
				]
			},
			{
				id: 'locked',
				locked: true,
				clips: [{ id: 'red-3', colorLabel: 'red' }, { id: 'empty' }]
			}
		];

		expect(getClipIdsWithColorLabel(tracks, 'red')).toEqual(['red-1', 'red-2', 'red-3']);
		expect(getClipIdsWithColorLabel(tracks, 'blue')).toEqual(['blue-1']);
		expect(getClipIdsWithColorLabel(tracks, 'green')).toEqual([]);
		expect(getClipIdsWithColorLabel(tracks, 'none')).toEqual([]);
		expect(getClipIdsWithColorLabel(tracks, '')).toEqual([]);
		expect(getClipIdsWithColorLabel(tracks, undefined)).toEqual([]);
		expect(getClipIdsWithColorLabel(tracks, 'chartreuse')).toEqual([]);
		expect(getClipIdsWithColorLabel([], 'red')).toEqual([]);
	});
});

describe('applying clip colour labels', () => {
	test('updates selected clips across tracks in one pass without mutating input', () => {
		const tracks = makeTracks();
		const next = applyClipColorLabelToTracks(tracks, ['a', 'd', 'missing'], 'orange');

		expect(next).not.toBe(tracks);
		expect(next[0]?.clips.map((clip) => clip.colorLabel)).toEqual(['orange', 'blue', undefined]);
		expect(next[1]?.clips[0]?.colorLabel).toBe('orange');
		// unselected track and clip keep their identity
		expect(next[2]).toBe(tracks[2]);
		expect(next[0]?.clips[1]).toBe(tracks[0]?.clips[1]);
		// original remains untouched
		expect(tracks[0]?.clips[0]).toEqual({ id: 'a' });
		expect(tracks[0]?.clips[2]).toEqual({ id: 'c' });
	});

	test('none clears the label by removing the field', () => {
		const tracks = makeTracks();
		const next = applyClipColorLabelToTracks(tracks, ['b', 'd'], 'none');

		expect(next).not.toBe(tracks);
		expect(next[0]?.clips[1]).toEqual({ id: 'b' });
		expect('colorLabel' in (next[0]?.clips[1] ?? {})).toBe(false);
		expect(next[1]?.clips[0]).toEqual({ id: 'd' });
	});

	test('locked tracks are skipped and no-ops return the same array', () => {
		const tracks = makeTracks();
		expect(applyClipColorLabelToTracks(tracks, ['e'], 'pink')).toBe(tracks);
		expect(applyClipColorLabelToTracks(tracks, ['missing'], 'pink')).toBe(tracks);
		expect(applyClipColorLabelToTracks(tracks, [], 'pink')).toBe(tracks);
		// already blue, and c has no label, so selecting only b is a no-op
		expect(applyClipColorLabelToTracks(tracks, ['b'], 'blue')).toBe(tracks);
		// unknown input behaves like none, clearing existing labels
		const cleared = applyClipColorLabelToTracks(tracks, ['d'], 'chartreuse' as ClipColorOptionId);
		expect(cleared[1]?.clips[0]).toEqual({ id: 'd' });
	});
});
