/// <reference types="bun" />
import { describe, expect, test } from 'bun:test';
import {
	MEDIA_FILTER_KINDS,
	countMediaAssets,
	filterMediaAssets,
	type FilterableMediaAsset
} from './media-filter';

const assets: FilterableMediaAsset[] = [
	{ id: 'v1', name: 'İstanbul Kıyısı.mp4', kind: 'video' },
	{ id: 'a1', name: 'Müzik Şarkısı.mp3', kind: 'audio' },
	{ id: 'i1', name: 'Görsel Örneği.png', kind: 'image' },
	{ id: 'v2', name: 'Sahil Kaydı.mp4', kind: 'video' },
	{ id: 'a2', name: 'Sahil Rüzgarı.wav', kind: 'audio' },
	{ id: 'i2', name: 'ISPARTA Manzarası.jpg', kind: 'image' }
];

describe('media filter search', () => {
	test('folds Turkish case and diacritics for dotted and dotless I and accents', () => {
		expect(filterMediaAssets(assets, 'istanbul').map((asset) => asset.id)).toEqual(['v1']);
		expect(filterMediaAssets(assets, 'ISTANBUL KIYISI').map((asset) => asset.id)).toEqual(['v1']);
		expect(filterMediaAssets(assets, 'kiyisi').map((asset) => asset.id)).toEqual(['v1']);
		expect(filterMediaAssets(assets, 'muzik sarkisi').map((asset) => asset.id)).toEqual(['a1']);
		expect(filterMediaAssets(assets, 'gorsel ornegi').map((asset) => asset.id)).toEqual(['i1']);
		expect(filterMediaAssets(assets, 'isparta').map((asset) => asset.id)).toEqual(['i2']);
		expect(filterMediaAssets(assets, 'ısparta').map((asset) => asset.id)).toEqual(['i2']);
	});

	test('trims the query and treats whitespace-only queries as no search', () => {
		expect(filterMediaAssets(assets, '   sahil   ').map((asset) => asset.id)).toEqual(['v2', 'a2']);
		expect(filterMediaAssets(assets, '  \t ')).toEqual(assets);
		expect(filterMediaAssets(assets, '')).toEqual(assets);
	});

	test('matches asset names only and keeps import order', () => {
		const ordered: FilterableMediaAsset[] = [
			{ id: 'third', name: 'Sahil 3.mp4', kind: 'video' },
			{ id: 'first', name: 'Sahil 1.png', kind: 'image' },
			{ id: 'unrelated', name: 'Orman.mp4', kind: 'video' },
			{ id: 'second', name: 'sahil 2.mp3', kind: 'audio' }
		];
		const snapshot = ordered.map((asset) => asset.id);
		expect(filterMediaAssets(ordered, 'SAHIL').map((asset) => asset.id)).toEqual([
			'third',
			'first',
			'second'
		]);
		expect(ordered.map((asset) => asset.id)).toEqual(snapshot);
		expect(filterMediaAssets(assets, 'mp4/')).toEqual([]);
	});

	test('combines the search query with the selected media kind', () => {
		expect(filterMediaAssets(assets, 'sahil').map((asset) => asset.id)).toEqual(['v2', 'a2']);
		expect(filterMediaAssets(assets, 'sahil', 'video').map((asset) => asset.id)).toEqual(['v2']);
		expect(filterMediaAssets(assets, 'sahil', 'audio').map((asset) => asset.id)).toEqual(['a2']);
		expect(filterMediaAssets(assets, 'sahil', 'image')).toEqual([]);
		expect(filterMediaAssets(assets, '', 'video').map((asset) => asset.id)).toEqual(['v1', 'v2']);
		expect(filterMediaAssets(assets, '', 'audio').map((asset) => asset.id)).toEqual(['a1', 'a2']);
		expect(filterMediaAssets(assets, '', 'image').map((asset) => asset.id)).toEqual(['i1', 'i2']);
	});

	test('returns no results for an unmatched query or impossible kind combination', () => {
		expect(filterMediaAssets(assets, 'bulunmayan')).toEqual([]);
		expect(filterMediaAssets(assets, 'istanbul', 'audio')).toEqual([]);
		expect(filterMediaAssets([], 'sahil')).toEqual([]);
	});

	test('exposes the chip order All, Video, Audio, Image', () => {
		expect(MEDIA_FILTER_KINDS).toEqual(['all', 'video', 'audio', 'image']);
	});
});

describe('media filter counts', () => {
	test('counts every kind for the current search regardless of selected chip', () => {
		expect(countMediaAssets(assets)).toEqual({ all: 6, video: 2, audio: 2, image: 2 });
		expect(countMediaAssets(assets, 'sahil')).toEqual({ all: 2, video: 1, audio: 1, image: 0 });
		expect(countMediaAssets(assets, 'ISTANBUL')).toEqual({
			all: 1,
			video: 1,
			audio: 0,
			image: 0
		});
		expect(countMediaAssets(assets, 'bulunmayan')).toEqual({
			all: 0,
			video: 0,
			audio: 0,
			image: 0
		});
	});

	test('counts are always consistent with the filtered lengths', () => {
		for (const query of ['', 'sahil', 'istanbul', 'muzik', '  ', 'xyz']) {
			const counts = countMediaAssets(assets, query);
			for (const kind of MEDIA_FILTER_KINDS) {
				expect(counts[kind]).toBe(filterMediaAssets(assets, query, kind).length);
			}
		}
	});
});
