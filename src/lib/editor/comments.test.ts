/// <reference types="bun" />
import { describe, expect, test } from 'bun:test';
import {
	addComment,
	formatCommentTime,
	groupCommentsByTime,
	MAX_COMMENT_AUTHOR_LENGTH,
	MAX_COMMENT_TEXT_LENGTH,
	MAX_PROJECT_COMMENTS,
	removeComment,
	sanitizeComment,
	sanitizeComments,
	sortComments,
	updateComment,
	type ProjectComment
} from './comments';

function comment(
	id: string,
	time: number,
	text: string,
	createdAt = time * 1000,
	author?: string
): ProjectComment {
	return { id, time, text, ...(author ? { author } : {}), createdAt };
}

describe('comment sanitizing', () => {
	test('drops invalid entries and keeps trimmed, clipped comments', () => {
		expect(sanitizeComments(null)).toEqual([]);
		expect(sanitizeComments('not-a-list')).toEqual([]);
		expect(
			sanitizeComments([
				null,
				{ id: 'missing-text', time: 1, createdAt: 1 },
				{ id: 'blank-text', time: 1, text: '   ', createdAt: 1 },
				{ id: '', time: 1, text: 'no id', createdAt: 1 },
				{ id: 'negative-time', time: -1, text: 'before start', createdAt: 1 },
				{ id: 'nan-time', time: Number.NaN, text: 'not a number', createdAt: 1 },
				{ id: 'ok', time: 5, text: '  keep me  ', author: '  Ada  ', createdAt: 10 }
			])
		).toEqual([{ id: 'ok', time: 5, text: 'keep me', author: 'Ada', createdAt: 10 }]);
	});

	test('clips long text, long author names and times past the project limit', () => {
		const longText = 'a'.repeat(MAX_COMMENT_TEXT_LENGTH + 50);
		const longAuthor = 'b'.repeat(MAX_COMMENT_AUTHOR_LENGTH + 20);
		const sanitized = sanitizeComment({
			id: 'long',
			time: 24 * 60 * 60 + 10,
			text: longText,
			author: longAuthor,
			createdAt: 0
		});
		expect(sanitized?.text).toHaveLength(MAX_COMMENT_TEXT_LENGTH);
		expect(sanitized?.author).toHaveLength(MAX_COMMENT_AUTHOR_LENGTH);
		expect(sanitized?.time).toBe(24 * 60 * 60);
	});

	test('sorts by time and keeps the relative order of comments at the same time', () => {
		const comments = sanitizeComments([
			{ id: 'late', time: 10, text: 'late', createdAt: 1 },
			{ id: 'same-a', time: 2, text: 'first at two', createdAt: 2 },
			{ id: 'early', time: 0.5, text: 'early', createdAt: 3 },
			{ id: 'same-b', time: 2, text: 'second at two', createdAt: 4 }
		]);
		expect(comments.map((item) => item.id)).toEqual(['early', 'same-a', 'same-b', 'late']);
	});
});

describe('adding comments', () => {
	test('adds a comment in time order with trimmed text and optional author', () => {
		const existing = [comment('a', 10, 'second')];
		const next = addComment(
			existing,
			{ id: 'b', time: 5, text: '   first note  ', author: '  Grace  ' },
			1000
		);
		expect(next.map((item) => item.id)).toEqual(['b', 'a']);
		expect(next[0]).toEqual({
			id: 'b',
			time: 5,
			text: 'first note',
			author: 'Grace',
			createdAt: 1000
		});
		expect(existing).toHaveLength(1);
	});

	test('rejects blank text, negative or non-finite time and a full list', () => {
		const existing = [comment('a', 1, 'existing')];
		expect(addComment(existing, { time: 2, text: '   ' }, 10)).toBe(existing);
		expect(addComment(existing, { time: -1, text: 'before start' }, 10)).toBe(existing);
		expect(addComment(existing, { time: Number.POSITIVE_INFINITY, text: 'inf' }, 10)).toBe(
			existing
		);
		const full = Array.from({ length: MAX_PROJECT_COMMENTS }, (_, index) =>
			comment(`c-${index}`, index, 'full')
		);
		expect(addComment(full, { time: 1, text: 'overflow' }, 10)).toBe(full);
	});

	test('clips text longer than the limit when adding', () => {
		const next = addComment([], { time: 0, text: 'x'.repeat(MAX_COMMENT_TEXT_LENGTH + 5) }, 10);
		expect(next[0].text).toHaveLength(MAX_COMMENT_TEXT_LENGTH);
	});

	test('keeps multiple comments at the same time in creation order', () => {
		let comments = addComment([], { id: 'one', time: 3, text: 'one' }, 100);
		comments = addComment(comments, { id: 'two', time: 3, text: 'two' }, 200);
		comments = addComment(comments, { id: 'three', time: 3, text: 'three' }, 300);
		expect(comments.map((item) => item.id)).toEqual(['one', 'two', 'three']);
	});
});

describe('updating and removing comments', () => {
	test('edits text and author while keeping the comment time', () => {
		const existing = [comment('a', 12, 'old', 50, 'Ada')];
		const next = updateComment(existing, 'a', { text: '  new text  ', author: '  Grace  ' });
		expect(next[0]).toEqual({
			id: 'a',
			time: 12,
			text: 'new text',
			author: 'Grace',
			createdAt: 50
		});
		expect(existing[0].text).toBe('old');
	});

	test('removes the author when the edited name is blank', () => {
		const next = updateComment([comment('a', 1, 'text', 5, 'Ada')], 'a', {
			text: 'text',
			author: '   '
		});
		expect('author' in next[0]).toBe(false);
	});

	test('rejects empty edits and unknown ids without changing the list', () => {
		const existing = [comment('a', 1, 'keep')];
		expect(updateComment(existing, 'a', { text: '   ' })).toBe(existing);
		expect(updateComment(existing, 'missing', { text: 'hello' })).toBe(existing);
	});

	test('removes a comment by id and ignores unknown ids', () => {
		const existing = [comment('a', 1, 'one'), comment('b', 2, 'two')];
		expect(removeComment(existing, 'a').map((item) => item.id)).toEqual(['b']);
		expect(removeComment(existing, 'missing')).toBe(existing);
	});

	test('sortComments is stable for identical timestamps', () => {
		const same = [comment('b', 1, 'b', 20), comment('a', 1, 'a', 10), comment('c', 0, 'c', 99)];
		expect(sortComments(same).map((item) => item.id)).toEqual(['c', 'a', 'b']);
	});
});

describe('comment timeline groups and time formatting', () => {
	test('groups comments at the same time into one marker with a count', () => {
		const groups = groupCommentsByTime([
			comment('b', 5, 'second'),
			comment('a', 2, 'first'),
			comment('c', 5, 'also at five')
		]);
		expect(groups).toEqual([
			{ id: 'comment-group-2000', time: 2, count: 1, commentIds: ['a'] },
			{ id: 'comment-group-5000', time: 5, count: 2, commentIds: ['b', 'c'] }
		]);
	});

	test('formats seconds as m:ss and h:mm:ss past one hour', () => {
		expect(formatCommentTime(0)).toBe('00:00');
		expect(formatCommentTime(5.9)).toBe('00:05');
		expect(formatCommentTime(65)).toBe('01:05');
		expect(formatCommentTime(3600)).toBe('1:00:00');
		expect(formatCommentTime(3661.4)).toBe('1:01:01');
		expect(formatCommentTime(-2)).toBe('00:00');
		expect(formatCommentTime(Number.NaN)).toBe('00:00');
	});
});
