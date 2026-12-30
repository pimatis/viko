/// <reference types="bun" />
import { describe, expect, test } from 'bun:test';
import {
	FRAME_STILL_MIME,
	MAX_FRAME_STILL_DIMENSION,
	createFrameStillAsset,
	nextFrameStillName
} from './frame-media';

function pngBlob(size = 2048, type = 'image/png') {
	return { size, type };
}

function input(overrides: Partial<Parameters<typeof createFrameStillAsset>[0]> = {}) {
	return {
		id: 'frame-asset-1',
		name: 'Frame 1',
		src: 'blob:frame-1',
		blob: pngBlob(),
		width: 1920,
		height: 1080,
		createdAt: 1234,
		...overrides
	};
}

describe('frame still names', () => {
	test('numbers new frames from one and skips taken names', () => {
		const nameFor = (n: number) => `Frame ${n}`;
		expect(nextFrameStillName([], nameFor)).toBe('Frame 1');
		expect(nextFrameStillName(['Frame 1', 'Frame 2'], nameFor)).toBe('Frame 3');
		expect(nextFrameStillName(['Frame 1', 'Frame 3', 'Other'], nameFor)).toBe('Frame 2');
	});

	test('uses the provided locale template for both taken and next names', () => {
		const nameFor = (n: number) => `Kare ${n}`;
		expect(nextFrameStillName(['Kare 1', 'Kare 2'], nameFor)).toBe('Kare 3');
		expect(nextFrameStillName(['Camera 1', 'Voiceover 1'], nameFor)).toBe('Kare 1');
	});

	test('ignores surrounding whitespace on stored names', () => {
		expect(nextFrameStillName([' Frame 1 '], (n) => `Frame ${n}`)).toBe('Frame 2');
	});
});

describe('frame still assets', () => {
	test('turns a captured PNG into a playable image asset with card poster', () => {
		const asset = createFrameStillAsset(input());
		expect(asset).toEqual({
			id: 'frame-asset-1',
			name: 'Frame 1',
			kind: 'image',
			src: 'blob:frame-1',
			mimeType: FRAME_STILL_MIME,
			size: 2048,
			duration: null,
			width: 1920,
			height: 1080,
			playbackSupported: true,
			createdAt: 1234,
			folderId: null
		});
	});

	test('keeps an explicit folder and rounds fractional dimensions', () => {
		const asset = createFrameStillAsset(
			input({ width: 1280.4, height: 719.6, folderId: 'folder-1', createdAt: undefined })
		);
		expect(asset?.width).toBe(1280);
		expect(asset?.height).toBe(720);
		expect(asset?.folderId).toBe('folder-1');
		expect(typeof asset?.createdAt).toBe('number');
	});

	test('accepts an untyped PNG blob from the capture pipeline', () => {
		const asset = createFrameStillAsset(input({ blob: pngBlob(512, '') }));
		expect(asset?.mimeType).toBe('image/png');
		expect(asset?.size).toBe(512);
	});

	test('rejects non-PNG blobs, empty payloads and blank strings', () => {
		expect(createFrameStillAsset(input({ blob: pngBlob(2048, 'image/jpeg') }))).toBeNull();
		expect(createFrameStillAsset(input({ blob: pngBlob(0) }))).toBeNull();
		expect(createFrameStillAsset(input({ id: '  ' }))).toBeNull();
		expect(createFrameStillAsset(input({ name: ' ' }))).toBeNull();
		expect(createFrameStillAsset(input({ src: '' }))).toBeNull();
	});

	test('rejects invalid dimensions and trims long names', () => {
		for (const size of [0, -1, Number.NaN, MAX_FRAME_STILL_DIMENSION + 1]) {
			expect(createFrameStillAsset(input({ width: size }))).toBeNull();
			expect(createFrameStillAsset(input({ height: size }))).toBeNull();
		}
		const longName = 'n'.repeat(300);
		expect(createFrameStillAsset(input({ name: longName }))?.name).toHaveLength(255);
	});
});
