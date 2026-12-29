import { describe, expect, test } from 'bun:test';
import { extractChapterTitle, suggestChapters } from './chapters-auto';
import type { CaptionSegment } from './captions';

function segment(text: string, startTime: number, duration: number): CaptionSegment {
	return { text, startTime, duration };
}

describe('suggestChapters', () => {
	test('splits a chapter on a long pause and snaps a near-zero start to zero', () => {
		const chapters = suggestChapters([
			segment('Merhaba bugün Türkçe altyazılar', 0.2, 1.8),
			segment('Bugün bölümleri otomatik çıkarıyoruz', 2, 2),
			segment('İkinci konuya geçiyoruz', 5.6, 3.4)
		]);
		expect(chapters).toHaveLength(2);
		expect(chapters[0]).toEqual({
			start: 0,
			end: 4,
			title: 'Merhaba bugün Türkçe altyazılar'
		});
		expect(chapters[1]).toEqual({
			start: 5.6,
			end: 9,
			title: 'İkinci konuya geçiyoruz'
		});
	});

	test('splits a long continuous group at the next caption boundary', () => {
		const segments = Array.from({ length: 20 }, (_, index) =>
			segment(`Cümle ${index + 1} burada devam ediyor`, index * 3.5, 3)
		);
		const chapters = suggestChapters(segments);
		expect(chapters.length).toBeGreaterThanOrEqual(2);
		expect(chapters[0].start).toBe(0);
		expect(chapters[0].end).toBeLessThanOrEqual(45.5);
		expect(chapters[1].start).toBeGreaterThan(40);
		expect(chapters[1].start - chapters[0].end).toBeCloseTo(0.5, 5);
	});

	test('merges a short group into the following group', () => {
		const chapters = suggestChapters([
			segment('Kısa giriş', 0, 2),
			segment('Uzun bölüm burada başlıyor', 4, 4),
			segment('Sonraki konu ayrı kalıyor', 10, 4)
		]);
		expect(chapters).toHaveLength(2);
		expect(chapters[0]).toEqual({
			start: 0,
			end: 8,
			title: 'Kısa giriş'
		});
		expect(chapters[1]).toEqual({
			start: 10,
			end: 14,
			title: 'Sonraki konu ayrı kalıyor'
		});
	});

	test('keeps a single long caption as one chapter instead of splitting an utterance', () => {
		const chapters = suggestChapters([segment('Tek uzun altyazı cümlesi', 1, 60)]);
		expect(chapters).toEqual([{ start: 1, end: 61, title: 'Tek uzun altyazı cümlesi' }]);
	});

	test('returns no chapters for empty or blank captions', () => {
		expect(suggestChapters([])).toEqual([]);
		expect(
			suggestChapters([segment('   ', 0, 3), segment('', 4, 3), segment('Zero duration', 8, 0)])
		).toEqual([]);
	});
});

describe('extractChapterTitle', () => {
	test('strips leading fillers and punctuation, keeping Turkish characters', () => {
		expect(extractChapterTitle('  "Eh, yani... Türkçe başlık çıkarımı çok önemli!" ')).toBe(
			'Türkçe başlık çıkarımı çok önemli'
		);
		expect(extractChapterTitle('— “İşte bugün şunu öğreneceksiniz.” Sonra devam ediyoruz.')).toBe(
			'bugün şunu öğreneceksiniz'
		);
	});

	test('keeps the first sentence and caps longer text at six words', () => {
		expect(extractChapterTitle('Merhaba dünya, bugün harika! Devam ediyoruz.')).toBe(
			'Merhaba dünya bugün harika'
		);
		expect(extractChapterTitle('bir iki üç dört beş altı yedi sekiz')).toBe(
			'bir iki üç dört beş altı'
		);
	});

	test('truncates titles to 40 characters with an ellipsis', () => {
		const title = extractChapterTitle('Türkçeleştirilemeyeceklerden bahsediyoruz bugün burada');
		expect([...title].length).toBeLessThanOrEqual(40);
		expect(title.endsWith('…')).toBe(true);
		expect(title.endsWith(' …')).toBe(false);
		expect(title).toContain('…');
	});
});
