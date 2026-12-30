/// <reference types="bun" />
import { describe, expect, test } from 'bun:test';
import {
	findCaptionMatchRanges,
	isCaptionSearchEmpty,
	planCaptionReplace,
	replaceCaptionText
} from './caption-replace';

describe('caption find and replace', () => {
	test('replaces literal text case-insensitively and keeps untouched words', () => {
		const result = replaceCaptionText('Hello WORLD, hello world! HELLO', 'hello', 'Hi');
		expect(result.matches).toBe(3);
		expect(result.text).toBe('Hi WORLD, Hi world! Hi');
		expect(replaceCaptionText('Hello WORLD, hello world!', 'world', 'There')).toEqual({
			text: 'Hello There, hello There!',
			matches: 2
		});
	});

	test('matches Turkish dotted and dotless I in every case', () => {
		expect(replaceCaptionText('İstanbul ISTANBUL istanbul', 'istanbul', 'Ankara')).toEqual({
			text: 'Ankara Ankara Ankara',
			matches: 3
		});
		expect(replaceCaptionText('ısparta Isparta ISPARTA', 'ispArta', 'Burdur')).toEqual({
			text: 'Burdur Burdur Burdur',
			matches: 3
		});
	});

	test('treats regex characters and replacement patterns as plain text', () => {
		const source = 'A.B axb A+B A$B';
		expect(replaceCaptionText(source, 'A.B', 'X')).toEqual({
			text: 'X axb A+B A$B',
			matches: 1
		});
		expect(replaceCaptionText('price: a+b', 'a+b', '$&$1')).toEqual({
			text: 'price: $&$1',
			matches: 1
		});
		expect(replaceCaptionText('a.b axb', '.', '?')).toEqual({
			text: 'a?b axb',
			matches: 1
		});
	});

	test('replaces non-overlapping adjacent matches once without rescanning', () => {
		expect(replaceCaptionText('aaaa', 'aa', 'X')).toEqual({ text: 'XX', matches: 2 });
		expect(replaceCaptionText('aaa', 'aa', 'X')).toEqual({ text: 'Xa', matches: 1 });
		expect(replaceCaptionText('word', 'o', 'oo')).toEqual({ text: 'woord', matches: 1 });
	});

	test('blocks empty or whitespace-only searches and trims the query', () => {
		expect(isCaptionSearchEmpty('')).toBe(true);
		expect(isCaptionSearchEmpty('   \t')).toBe(true);
		expect(isCaptionSearchEmpty('a')).toBe(false);
		expect(findCaptionMatchRanges('abc', '')).toEqual([]);
		expect(findCaptionMatchRanges('abc', '  ')).toEqual([]);
		expect(replaceCaptionText('abc', '', 'x')).toEqual({ text: 'abc', matches: 0 });
		expect(replaceCaptionText('a cat', ' cat ', 'dog')).toEqual({
			text: 'a dog',
			matches: 1
		});
	});

	test('supports deleting matches and preserving multiline captions', () => {
		expect(replaceCaptionText('one two one', 'one', '')).toEqual({
			text: ' two ',
			matches: 2
		});
		expect(replaceCaptionText('bir\niki bir', 'BİR', 'üç')).toEqual({
			text: 'üç\niki üç',
			matches: 2
		});
	});

	test('plans match and changed row counts without touching other rows', () => {
		const texts = ['Hello there', 'Nothing here', 'hello HELLO', ''];
		const plan = planCaptionReplace(texts, 'hello', 'Hi');
		expect(plan.matches).toBe(3);
		expect(plan.lines).toBe(2);
		expect(plan.changedLines).toBe(2);
		expect(plan.entries.map((entry) => entry.text)).toEqual([
			'Hi there',
			'Nothing here',
			'Hi Hi',
			''
		]);
		expect(texts).toEqual(['Hello there', 'Nothing here', 'hello HELLO', '']);
	});

	test('reports zero matches when nothing matches or replacement is identical', () => {
		const none = planCaptionReplace(['One', 'Two'], 'three', 'X');
		expect(none).toMatchObject({ matches: 0, lines: 0, changedLines: 0 });
		expect(none.entries.map((entry) => entry.text)).toEqual(['One', 'Two']);

		const same = planCaptionReplace(['Hello'], 'hello', 'Hello');
		expect(same).toMatchObject({ matches: 1, lines: 1, changedLines: 0 });
		expect(same.entries[0].text).toBe('Hello');
	});

	test('reports match ranges in original text coordinates', () => {
		expect(findCaptionMatchRanges('İyi akşamlar, iyi geceler', 'iyi')).toEqual([
			{ start: 0, end: 3 },
			{ start: 14, end: 17 }
		]);
		expect(findCaptionMatchRanges('', 'a')).toEqual([]);
	});
});
