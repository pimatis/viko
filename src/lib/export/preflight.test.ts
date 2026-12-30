/// <reference types="bun" />
import { describe, expect, test } from 'bun:test';
import {
	checkExportPreflight,
	type PreflightAsset,
	type PreflightClip,
	type PreflightInput,
	type PreflightTrack
} from './preflight';

function asset(
	id: string,
	kind: PreflightAsset['kind'] = 'video',
	supported = true
): PreflightAsset {
	return { id, kind, playbackSupported: supported };
}

function clip(overrides: Partial<PreflightClip> = {}): PreflightClip {
	return { assetId: 'video', duration: 4, ...overrides };
}

function track(overrides: Partial<PreflightTrack> = {}): PreflightTrack {
	return { type: 'video', muted: false, clips: [clip()], ...overrides };
}

function input(overrides: Partial<PreflightInput> = {}): PreflightInput {
	return {
		tracks: [track()],
		mediaAssets: [asset('video')],
		captionBurnIn: true,
		loudnessNormalizationEnabled: true,
		loudnessMeasuredLufs: -16,
		...overrides
	};
}

function ids(warnings: ReturnType<typeof checkExportPreflight>): string[] {
	return warnings.map((warning) => warning.id);
}

describe('export preflight checks', () => {
	test('empty timeline warns and suppresses content-specific checks', () => {
		expect(ids(checkExportPreflight(input({ tracks: [] })))).toEqual(['empty-timeline']);
		expect(
			ids(
				checkExportPreflight(
					input({
						tracks: [track({ clips: [clip({ duration: 0 })] })],
						loudnessNormalizationEnabled: false,
						loudnessMeasuredLufs: null,
						captionBurnIn: false
					})
				)
			)
		).toEqual(['empty-timeline']);
	});

	test('reports distinct missing media ids including nested sequences', () => {
		const result = checkExportPreflight(
			input({
				tracks: [
					track({
						clips: [
							clip({ assetId: 'ghost' }),
							clip({ assetId: 'ghost' }),
							clip({ assetId: ' video ' }),
							clip({ assetId: '' }),
							clip({
								assetId: 'sequence',
								sequence: {
									tracks: [
										{
											clips: [
												{ assetId: 'nested-ghost', duration: 2 },
												{ assetId: 'nested-ghost', duration: 2 }
											]
										}
									]
								}
							})
						]
					})
				],
				mediaAssets: [asset('video'), asset('sequence')]
			})
		);
		expect(result).toEqual([{ id: 'missing-media', count: 2 }]);
	});

	test('does not warn when every reference is present, even with unused assets', () => {
		expect(
			ids(
				checkExportPreflight(
					input({
						tracks: [track({ clips: [clip({ assetId: 'video' })] })],
						mediaAssets: [asset('video'), asset('unused', 'audio')]
					})
				)
			)
		).toEqual([]);
	});

	test('warns when all audio tracks are muted and the project has audio', () => {
		const result = checkExportPreflight(
			input({
				tracks: [
					track({ clips: [clip({ assetId: 'still' })] }),
					track({ type: 'audio', muted: true, clips: [clip({ assetId: 'music' })] })
				],
				mediaAssets: [asset('still', 'image'), asset('music', 'audio')]
			})
		);
		expect(ids(result)).toContain('muted-audio');
		// muted audio should not trigger loudness advice
		expect(ids(result)).not.toContain('loudness-normalization-off');
	});

	test('solo gating matches the export audio mix', () => {
		const muted = checkExportPreflight(
			input({
				tracks: [
					track({
						clips: [clip({ assetId: 'a', duration: 1 })],
						type: 'audio',
						solo: true,
						muted: true
					}),
					track({
						type: 'audio',
						clips: [clip({ assetId: 'b', duration: 2 })]
					})
				],
				mediaAssets: [asset('a', 'audio'), asset('b', 'audio')]
			})
		);
		expect(ids(muted)).toContain('muted-audio');

		const audible = checkExportPreflight(
			input({
				tracks: [
					track({ type: 'audio', solo: true, clips: [clip({ assetId: 'a' })] }),
					track({ type: 'audio', clips: [clip({ assetId: 'b' })] })
				],
				mediaAssets: [asset('a', 'audio'), asset('b', 'audio')]
			})
		);
		expect(ids(audible)).not.toContain('muted-audio');
	});

	test('per-clip mute warns only when every audio clip is muted', () => {
		const allMuted = checkExportPreflight(
			input({
				tracks: [
					track({
						clips: [
							clip({ assetId: 'a', audioMuted: true }),
							clip({ assetId: 'b', audioMuted: true })
						]
					})
				],
				mediaAssets: [asset('a'), asset('b')]
			})
		);
		expect(ids(allMuted)).toContain('muted-audio');

		const oneAudible = checkExportPreflight(
			input({
				tracks: [
					track({
						clips: [
							clip({ assetId: 'a', audioMuted: true }),
							clip({ assetId: 'b', audioMuted: false })
						]
					})
				],
				mediaAssets: [asset('a'), asset('b')]
			})
		);
		expect(ids(oneAudible)).not.toContain('muted-audio');
	});

	test('video clips keep audio audible even when audio tracks are muted', () => {
		const result = checkExportPreflight(
			input({
				tracks: [
					track({ clips: [clip({ assetId: 'video' })] }),
					track({ type: 'audio', muted: true, clips: [clip({ assetId: 'music' })] })
				],
				mediaAssets: [asset('video'), asset('music', 'audio')]
			})
		);
		expect(ids(result)).not.toContain('muted-audio');
	});

	test('silent projects do not get audio warnings', () => {
		const result = checkExportPreflight(
			input({
				tracks: [track({ clips: [clip({ assetId: 'still' })] })],
				mediaAssets: [asset('still', 'image')],
				loudnessNormalizationEnabled: false,
				loudnessMeasuredLufs: null
			})
		);
		expect(result).toEqual([]);
	});

	test('captions warn only when burn-in is off', () => {
		const captionClip = clip({ assetId: undefined, caption: true });
		const tracks = [track({ type: 'subtitle', clips: [captionClip] })];
		const mediaAssets: PreflightAsset[] = [];

		expect(
			ids(checkExportPreflight(input({ tracks, mediaAssets, captionBurnIn: false })))
		).toContain('captions-not-burned');
		expect(
			ids(checkExportPreflight(input({ tracks, mediaAssets, captionBurnIn: true })))
		).not.toContain('captions-not-burned');

		const titleTrack = [
			track({ type: 'subtitle', clips: [clip({ assetId: undefined, caption: false })] })
		];
		expect(
			ids(
				checkExportPreflight(input({ tracks: titleTrack, mediaAssets: [], captionBurnIn: false }))
			)
		).not.toContain('captions-not-burned');
	});

	test('loudness warns for off and unmeasured states independently', () => {
		const audioInput = {
			tracks: [track({ type: 'audio', clips: [clip({ assetId: 'audio' })] })],
			mediaAssets: [asset('audio', 'audio')]
		};

		expect(
			ids(checkExportPreflight(input({ ...audioInput, loudnessNormalizationEnabled: false })))
		).toContain('loudness-normalization-off');
		expect(
			ids(
				checkExportPreflight(
					input({
						...audioInput,
						loudnessNormalizationEnabled: true,
						loudnessMeasuredLufs: null
					})
				)
			)
		).toContain('loudness-not-measured');
		expect(
			ids(
				checkExportPreflight(
					input({
						...audioInput,
						loudnessNormalizationEnabled: true,
						loudnessMeasuredLufs: Number.NaN
					})
				)
			)
		).toContain('loudness-not-measured');
		expect(
			ids(
				checkExportPreflight(
					input({
						...audioInput,
						loudnessNormalizationEnabled: true,
						loudnessMeasuredLufs: -15.4
					})
				)
			)
		).toEqual([]);
	});

	test('combines warnings in a stable order without blocking', () => {
		const result = checkExportPreflight(
			input({
				tracks: [
					track({
						clips: [clip({ assetId: 'ghost' }), clip({ assetId: 'audio', caption: true })]
					}),
					track({ type: 'audio', clips: [clip({ assetId: 'audio' })] })
				],
				mediaAssets: [asset('audio', 'audio')],
				captionBurnIn: false,
				loudnessNormalizationEnabled: false,
				loudnessMeasuredLufs: null
			})
		);
		expect(ids(result)).toEqual([
			'missing-media',
			'captions-not-burned',
			'loudness-normalization-off'
		]);
		expect(result[0]?.count).toBe(1);
	});
});
