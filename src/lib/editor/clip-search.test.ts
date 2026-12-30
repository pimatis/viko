/// <reference types="bun" />
import { describe, expect, test } from 'bun:test';
import {
	CLIP_SEARCH_LIMIT,
	findSearchMatchRanges,
	foldSearchText,
	searchClips,
	type SearchClipLike,
	type SearchTrackLike
} from './clip-search';

function clip(id: string, startTime: number, extra: Partial<SearchClipLike> = {}): SearchClipLike {
	return { id, name: id, startTime, duration: 2, ...extra };
}

function track(id: string, name: string, clips: SearchClipLike[], type = 'video'): SearchTrackLike {
	return { id, name, type, clips };
}

describe('clip search matching', () => {
	test('matches media clips by their asset name rather than the stored clip name', () => {
		const tracks = [
			track('video-1', 'Video 1', [
				clip('c1', 4, { name: 'old clip name', assetId: 'asset-1' }),
				clip('c2', 9, { name: 'audio clip', assetId: 'asset-2' })
			])
		];
		const assets = [
			{ id: 'asset-1', name: 'Sahil Kaydı.mp4', kind: 'video' },
			{ id: 'asset-2', name: 'Müzik.mp3', kind: 'audio' }
		];

		const videoHits = searchClips(tracks, 'sahil', { assets });
		expect(videoHits).toHaveLength(1);
		expect(videoHits[0]).toMatchObject({
			clipId: 'c1',
			kind: 'video',
			label: 'Sahil Kaydı.mp4',
			matchField: 'clip',
			priority: 0
		});
		expect(videoHits[0]?.labelRanges).toEqual([{ start: 0, end: 5 }]);

		const audioHits = searchClips(tracks, 'muzik', { assets });
		expect(audioHits).toHaveLength(1);
		expect(audioHits[0]).toMatchObject({ clipId: 'c2', kind: 'audio' });
		expect(audioHits[0]?.labelRanges).toEqual([{ start: 0, end: 5 }]);

		// the stored clip name alone does not win over the asset name
		expect(searchClips(tracks, 'old clip', { assets })).toEqual([]);
	});

	test('matches text and caption clips by their content', () => {
		const tracks = [
			track('titles', 'Title', [
				clip('text-1', 1, { name: 'Merhaba Dünya', textStyle: {} }),
				clip('caption-1', 7, {
					name: 'Akşam haberleri başlıyor',
					caption: true,
					textStyle: {}
				})
			])
		];

		const textHits = searchClips(tracks, 'dünya');
		expect(textHits).toHaveLength(1);
		expect(textHits[0]).toMatchObject({ clipId: 'text-1', kind: 'text' });
		expect(textHits[0]?.labelRanges).toEqual([{ start: 8, end: 13 }]);

		const captionHits = searchClips(tracks, 'HABERLERI');
		expect(captionHits).toHaveLength(1);
		expect(captionHits[0]).toMatchObject({ clipId: 'caption-1', kind: 'caption' });
		expect(captionHits[0]?.labelRanges).toEqual([{ start: 6, end: 15 }]);
	});

	test('matches sticker and shape clips by their type names', () => {
		const tracks = [
			track('overlays', 'Overlays', [
				clip('sticker-1', 2, { name: 'Yıldız', sticker: 'sticker-star' }),
				clip('shape-1', 5, { name: 'Dikdörtgen', shapeStyle: { kind: 'rectangle' } })
			])
		];

		expect(searchClips(tracks, 'yildiz')[0]).toMatchObject({
			clipId: 'sticker-1',
			kind: 'sticker'
		});
		expect(searchClips(tracks, 'dikdortgen')[0]).toMatchObject({
			clipId: 'shape-1',
			kind: 'shape'
		});
	});

	test('handles Turkish case and diacritics including dotted and dotless I', () => {
		expect(foldSearchText('İSTANBUL Işık ŞEHİR ĞÜÇÖ')).toBe('istanbul isik sehir guco');
		expect(findSearchMatchRanges('İstanbul akşamı', 'istanbul')).toEqual([{ start: 0, end: 8 }]);
		expect(findSearchMatchRanges('İstanbul akşamı', 'AKSAMI')).toEqual([{ start: 9, end: 15 }]);
		expect(findSearchMatchRanges('ISPARTA', 'ısparta')).toEqual([{ start: 0, end: 7 }]);
		expect(findSearchMatchRanges('ıspanak', 'ISPANAK')).toEqual([{ start: 0, end: 7 }]);

		const hits = searchClips(
			[track('t1', 'Track', [clip('c1', 0, { name: 'İstanbul', caption: true })])],
			'istanbul'
		);
		expect(hits).toHaveLength(1);
		expect(hits[0]?.labelRanges).toEqual([{ start: 0, end: 8 }]);
	});

	test('returns highlight ranges for repeated occurrences without overlaps', () => {
		expect(findSearchMatchRanges('test test_test', 'test')).toEqual([
			{ start: 0, end: 4 },
			{ start: 5, end: 9 },
			{ start: 10, end: 14 }
		]);
		// adjacent matches merge into one highlight span
		expect(findSearchMatchRanges('aaaa', 'aa')).toEqual([{ start: 0, end: 4 }]);
		expect(findSearchMatchRanges('Sahil', 'xyz')).toEqual([]);
	});
});

describe('clip search ordering and limits', () => {
	test('empty or whitespace-only queries return no hits', () => {
		const tracks = [track('t1', 'Video', [clip('c1', 0, { name: 'Sahil' })])];
		expect(searchClips(tracks, '')).toEqual([]);
		expect(searchClips(tracks, '   \t ')).toEqual([]);
		expect(searchClips([], 'sahil')).toEqual([]);
	});

	test('sorts hits by clip start time across tracks', () => {
		const tracks = [
			track('t1', 'Video 1', [clip('late', 8, { name: 'sahil 3' })]),
			track('t2', 'Video 2', [
				clip('early', 1, { name: 'sahil 1' }),
				clip('middle', 4, { name: 'sahil 2' })
			])
		];
		const hits = searchClips(tracks, 'sahil');
		expect(hits.map((hit) => hit.clipId)).toEqual(['early', 'middle', 'late']);
		expect(hits.map((hit) => hit.startTime)).toEqual([1, 4, 8]);
	});

	test('includes track-name matches as lower priority hits with track ranges', () => {
		const tracks = [
			track('music', 'Müzik Kanalı', [
				clip('c1', 3, { name: 'Untitled', assetId: 'a1' }),
				clip('c2', 6, { name: 'Kanal jingle' })
			])
		];
		const assets = [{ id: 'a1', name: 'theme.mp3', kind: 'audio' }];

		const hits = searchClips(tracks, 'kanal', { assets });
		expect(hits.map((hit) => hit.clipId)).toEqual(['c1', 'c2']);
		expect(hits[0]).toMatchObject({
			matchField: 'track',
			priority: 1,
			labelRanges: []
		});
		expect(hits[0]?.trackRanges).toEqual([{ start: 6, end: 11 }]);
		expect(hits[1]).toMatchObject({
			matchField: 'clip',
			priority: 0
		});
		expect(hits[1]?.labelRanges).toEqual([{ start: 0, end: 5 }]);
		expect(hits[1]?.trackRanges).toEqual([{ start: 6, end: 11 }]);
	});

	test('caps the result count at the default limit and supports a custom limit', () => {
		const clips = Array.from({ length: 60 }, (_, index) =>
			clip(`c-${index}`, index, { name: `Sahil ${index}` })
		);
		const tracks = [track('t1', 'Video', clips)];

		const defaultHits = searchClips(tracks, 'sahil');
		expect(CLIP_SEARCH_LIMIT).toBe(50);
		expect(defaultHits).toHaveLength(50);
		expect(defaultHits[0]?.clipId).toBe('c-0');
		expect(defaultHits[49]?.clipId).toBe('c-49');

		const limited = searchClips(tracks, 'sahil', { limit: 3 });
		expect(limited.map((hit) => hit.clipId)).toEqual(['c-0', 'c-1', 'c-2']);
		expect(searchClips(tracks, 'sahil', { limit: 0 })).toHaveLength(50);
	});
});
