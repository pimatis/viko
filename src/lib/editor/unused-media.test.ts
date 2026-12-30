/// <reference types="bun" />
import { describe, expect, test } from 'bun:test';
import {
	collectTimelineAssetIds,
	findUnusedMediaAssets,
	totalMediaSize,
	type MediaReferenceSnapshot
} from './unused-media';
import type { MediaAsset } from './sidebar';

function asset(id: string, size = 1024, kind: MediaAsset['kind'] = 'video'): MediaAsset {
	return {
		id,
		name: `${id}.${kind === 'image' ? 'png' : kind === 'audio' ? 'mp3' : 'mp4'}`,
		kind,
		src: `blob:${id}`,
		mimeType: kind === 'image' ? 'image/png' : kind === 'audio' ? 'audio/mpeg' : 'video/mp4',
		size,
		duration: kind === 'image' ? null : 4,
		width: kind === 'audio' ? null : 1920,
		height: kind === 'audio' ? null : 1080,
		playbackSupported: true,
		createdAt: 1,
		folderId: null
	};
}

function snapshot(
	clips: { assetId?: string; sequence?: { tracks: { clips: { assetId?: string }[] }[] } }[]
): MediaReferenceSnapshot {
	return { tracks: [{ clips }] };
}

describe('unused media detection', () => {
	test('keeps assets referenced by the active timeline and returns the rest in order', () => {
		const assets = [
			asset('used-video', 500),
			asset('unused-video', 700),
			asset('unused-audio', 300, 'audio'),
			asset('used-image', 200, 'image')
		];

		const unused = findUnusedMediaAssets(assets, ['used-video', 'used-image', 'used-video']);

		expect(unused.map((entry) => entry.id)).toEqual(['unused-video', 'unused-audio']);
	});

	test('keeps assets referenced by saved library project snapshots', () => {
		const assets = [asset('active'), asset('library-only'), asset('unused')];
		const snapshots = [
			snapshot([{ assetId: 'library-only' }]),
			snapshot([{ assetId: 'active' }, { assetId: 'library-only' }])
		];

		const unused = findUnusedMediaAssets(assets, ['active'], snapshots);

		expect(unused.map((entry) => entry.id)).toEqual(['unused']);
	});

	test('counts nested sequence clips as references', () => {
		const assets = [asset('nested-one'), asset('nested-two'), asset('nested-unused')];
		const snapshots = [
			{
				tracks: [
					{
						clips: [
							{
								assetId: 'outer',
								sequence: {
									tracks: [
										{
											clips: [
												{ assetId: 'nested-one' },
												{
													assetId: 'inner',
													sequence: { tracks: [{ clips: [{ assetId: 'nested-two' }] }] }
												}
											]
										}
									]
								}
							}
						]
					}
				]
			}
		];

		const unused = findUnusedMediaAssets(assets, [], snapshots);

		expect(unused.map((entry) => entry.id)).toEqual(['nested-unused']);
	});

	test('ignores clips without asset references and survives sparse snapshot data', () => {
		const assets = [asset('missing-only'), asset('title')];
		const snapshots: MediaReferenceSnapshot[] = [
			null,
			undefined,
			{},
			{ tracks: null },
			{ tracks: [{ clips: null }, { clips: [{ assetId: '' }, { assetId: '  ' }, {}] }] }
		];

		const unused = findUnusedMediaAssets(assets, ['unknown-id', ''], snapshots);

		expect(unused.map((entry) => entry.id)).toEqual(['missing-only', 'title']);
	});

	test('collects timeline references once across tracks and nested sequences', () => {
		const ids = collectTimelineAssetIds([
			{ clips: [{ assetId: 'clip-a' }, { assetId: 'clip-a' }, {}] },
			{
				clips: [
					{
						assetId: 'outer',
						sequence: { tracks: [{ clips: [{ assetId: 'nested' }] }] }
					}
				]
			}
		]);

		expect([...ids].sort()).toEqual(['clip-a', 'nested', 'outer']);
		expect(collectTimelineAssetIds(null).size).toBe(0);
	});

	test('keeps every asset when all are used and flags all when nothing is used', () => {
		const assets = [asset('a'), asset('b')];

		expect(findUnusedMediaAssets(assets, ['a', 'b'])).toEqual([]);
		expect(findUnusedMediaAssets(assets, new Set()).map((entry) => entry.id)).toEqual(['a', 'b']);
		expect(findUnusedMediaAssets([], ['a'])).toEqual([]);
	});
});

describe('unused media size totals', () => {
	test('sums valid sizes and ignores zero, negative and non-finite values', () => {
		const assets = [
			asset('a', 1024),
			asset('b', 0),
			asset('c', -50),
			asset('d', Number.NaN),
			asset('e', 2_500_000)
		];

		expect(totalMediaSize(assets)).toBe(2_501_024);
		expect(totalMediaSize([])).toBe(0);
	});
});
