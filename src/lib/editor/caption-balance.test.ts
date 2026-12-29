/// <reference types="bun" />
import { describe, expect, test } from 'bun:test';
import {
	balanceCaptionText,
	DEFAULT_CAPTION_MAX_LINE_LENGTH,
	getCaptionMaxLineLength
} from './caption-balance';

function wordsOf(text: string): string[] {
	return text.split(/\s+/).filter(Boolean);
}

describe('caption line balancing', () => {
	test('leaves short captions and single words untouched', () => {
		expect(balanceCaptionText('Merhaba dünya')).toBe('Merhaba dünya');
		expect(balanceCaptionText('Short caption')).toBe('Short caption');
		const singleLongWord = 'supercalifragilisticexpialidociousverylongwordwithoutspaces';
		expect(balanceCaptionText(singleLongWord)).toBe(singleLongWord);
		expect(wordsOf(balanceCaptionText(singleLongWord))).toEqual([singleLongWord]);
	});

	test('does not split a caption that already fits the maximum line length', () => {
		const exact = 'a'.repeat(DEFAULT_CAPTION_MAX_LINE_LENGTH);
		expect(balanceCaptionText(exact)).toBe(exact);
		expect(balanceCaptionText('Kısa bir altyazı satırı', 48)).toBe('Kısa bir altyazı satırı');
	});

	test('splits a long caption into two balanced lines at a word boundary', () => {
		const input =
			'Bu uzun altyazı metni okunabilir iki dengeli satıra bölünmelidir diye düşünüyorum';
		const balanced = balanceCaptionText(input, 48);
		const lines = balanced.split('\n');
		expect(lines).toHaveLength(2);
		const words = wordsOf(input);
		const possibleDifferences = words.slice(1).map((_, index) => {
			const split = index + 1;
			const first = words.slice(0, split).join(' ').length;
			const second = words.slice(split).join(' ').length;
			return Math.abs(first - second);
		});
		expect(Math.abs(lines[0].length - lines[1].length)).toBe(
			Math.min(...possibleDifferences)
		);
		expect(balanced).not.toContain(' \n');
		expect(balanced).not.toMatch(/\n /);
		expect(wordsOf(balanced)).toEqual(wordsOf(input));
		expect(lines.join(' ')).toBe(input);
	});

	test('picks the split with the closest line lengths rather than a greedy cut', () => {
		const input = 'abcdefgh ijk lmnopqr st';
		const balanced = balanceCaptionText(input, 20);
		expect(balanced).toBe('abcdefgh ijk\nlmnopqr st');
		expect(balanced.split('\n').every((line) => line.length <= 20)).toBe(true);
	});

	test('keeps words whole even when a word is longer than the line budget', () => {
		const longWord = 'Pneumonoultramicroscopicsilicovolcanoconiosis';
		const input = `kısa ${longWord} kelime`;
		const balanced = balanceCaptionText(input, 12);
		expect(wordsOf(balanced)).toEqual(['kısa', longWord, 'kelime']);
		expect(balanced.replace(/\n/g, ' ')).toBe(input);
	});

	test('never produces more than two lines for very long text', () => {
		const input =
			'Bir iki üç dört beş altı yedi sekiz dokuz on onbir oniki onüç ondört onbeş onaltı';
		const lines = balanceCaptionText(input, 10).split('\n');
		expect(lines).toHaveLength(2);
		expect(wordsOf(lines.join(' '))).toEqual(wordsOf(input));
	});

	test('is idempotent for already balanced captions', () => {
		const once = balanceCaptionText(
			'Bu uzun altyazı metni okunabilir iki dengeli satıra bölünmelidir',
			48
		);
		expect(once).toContain('\n');
		expect(balanceCaptionText(once, 48)).toBe(once);
		const handSplit = 'Kısa satır\nburada çok daha uzun bir ikinci satır var';
		expect(balanceCaptionText(handSplit, 20)).toBe(handSplit);
	});

	test('preserves Turkish characters and punctuation', () => {
		const input =
			'ÇĞİÖŞÜ karakterleriyle yazılmış uzun bir altyazı satırı dengeli iki satıra bölünmeli: değil mi?';
		const balanced = balanceCaptionText(input, 48);
		const lines = balanced.split('\n');
		expect(lines).toHaveLength(2);
		expect(wordsOf(balanced)).toEqual(wordsOf(input));
		expect(balanced).toContain('ÇĞİÖŞÜ');
		expect(balanced).toContain('değil');
		expect(balanced).toContain('mi?');
	});

	test('scales the line budget with the caption font size and falls back on bad values', () => {
		expect(getCaptionMaxLineLength(40)).toBe(DEFAULT_CAPTION_MAX_LINE_LENGTH);
		expect(getCaptionMaxLineLength(80)).toBe(24);
		expect(getCaptionMaxLineLength(20)).toBe(72);
		expect(getCaptionMaxLineLength(Number.NaN)).toBe(DEFAULT_CAPTION_MAX_LINE_LENGTH);
		expect(getCaptionMaxLineLength(0)).toBe(DEFAULT_CAPTION_MAX_LINE_LENGTH);
		const input = 'Bu altyazı büyük yazıyla iki satıra bölünmeye uygun bir metindir';
		expect(balanceCaptionText(input, getCaptionMaxLineLength(80))).toContain('\n');
	});
});
