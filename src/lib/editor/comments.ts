import { MAX_PROJECT_TIME } from './constants';

export type ProjectComment = {
	id: string;
	time: number;
	text: string;
	author?: string;
	createdAt: number;
};

export type CommentTimeGroup = {
	id: string;
	time: number;
	count: number;
	commentIds: string[];
};

export const MAX_PROJECT_COMMENTS = 500;
export const MAX_COMMENT_TEXT_LENGTH = 1000;
export const MAX_COMMENT_AUTHOR_LENGTH = 80;
const MAX_COMMENT_ID_LENGTH = 200;

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function normalizeText(value: unknown): string {
	if (typeof value !== 'string') return '';
	return value.trim().slice(0, MAX_COMMENT_TEXT_LENGTH).trim();
}

function normalizeAuthor(value: unknown): string | undefined {
	if (typeof value !== 'string') return undefined;
	const author = value.trim().slice(0, MAX_COMMENT_AUTHOR_LENGTH).trim();
	return author || undefined;
}

function isValidTime(value: unknown): value is number {
	return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

function compareComments(a: ProjectComment, b: ProjectComment): number {
	return a.time - b.time || a.createdAt - b.createdAt;
}

export function sortComments(comments: ProjectComment[]): ProjectComment[] {
	return [...comments].sort(compareComments);
}

export function sanitizeComment(value: unknown): ProjectComment | null {
	if (!isRecord(value)) return null;
	const id = typeof value.id === 'string' ? value.id.trim().slice(0, MAX_COMMENT_ID_LENGTH) : '';
	if (!id) return null;
	const text = normalizeText(value.text);
	if (!text) return null;
	if (!isValidTime(value.time)) return null;
	const author = normalizeAuthor(value.author);
	const createdAt =
		typeof value.createdAt === 'number' && Number.isFinite(value.createdAt) && value.createdAt >= 0
			? value.createdAt
			: 0;
	return {
		id,
		time: Math.min(MAX_PROJECT_TIME, value.time),
		text,
		...(author ? { author } : {}),
		createdAt
	};
}

export function sanitizeComments(value: unknown): ProjectComment[] {
	if (!Array.isArray(value)) return [];
	const sanitized: ProjectComment[] = [];
	for (const item of value) {
		if (sanitized.length >= MAX_PROJECT_COMMENTS) break;
		const comment = sanitizeComment(item);
		if (comment) sanitized.push(comment);
	}
	return sortComments(sanitized);
}

export type NewCommentInput = {
	time: number;
	text: string;
	author?: string;
	id?: string;
	createdAt?: number;
};

export function addComment(
	comments: ProjectComment[],
	input: NewCommentInput,
	now = Date.now()
): ProjectComment[] {
	if (comments.length >= MAX_PROJECT_COMMENTS) return comments;
	if (!isValidTime(input.time)) return comments;
	const text = normalizeText(input.text);
	if (!text) return comments;
	const createdAt =
		typeof input.createdAt === 'number' && Number.isFinite(input.createdAt) && input.createdAt >= 0
			? input.createdAt
			: now;
	const author = normalizeAuthor(input.author);
	const time = Math.min(MAX_PROJECT_TIME, input.time);
	const id =
		typeof input.id === 'string' && input.id.trim()
			? input.id.trim().slice(0, MAX_COMMENT_ID_LENGTH)
			: `comment-${Math.round(time * 1000)}-${createdAt}-${comments.length}`;
	const comment: ProjectComment = {
		id,
		time,
		text,
		...(author ? { author } : {}),
		createdAt
	};
	return sortComments([...comments.map((item) => ({ ...item })), comment]);
}

export type CommentPatch = {
	text?: string;
	author?: string | null;
};

export function updateComment(
	comments: ProjectComment[],
	id: string,
	patch: CommentPatch
): ProjectComment[] {
	const existing = comments.find((comment) => comment.id === id);
	if (!existing) return comments;
	const text = patch.text === undefined ? existing.text : normalizeText(patch.text);
	if (!text) return comments;
	const author =
		patch.author === undefined
			? existing.author
			: patch.author === null
				? undefined
				: normalizeAuthor(patch.author);
	return sortComments(
		comments.map((comment) => {
			if (comment.id !== id) return { ...comment };
			const { author: _previousAuthor, ...rest } = comment;
			return { ...rest, text, ...(author ? { author } : {}) };
		})
	);
}

export function removeComment(comments: ProjectComment[], id: string): ProjectComment[] {
	if (!comments.some((comment) => comment.id === id)) return comments;
	return comments.filter((comment) => comment.id !== id);
}

export function groupCommentsByTime(comments: ProjectComment[]): CommentTimeGroup[] {
	const groups = new Map<number, CommentTimeGroup>();
	for (const comment of comments) {
		const key = Math.round(comment.time * 1000);
		const existing = groups.get(key);
		if (existing) {
			existing.count += 1;
			existing.commentIds.push(comment.id);
		} else {
			groups.set(key, {
				id: `comment-group-${key}`,
				time: comment.time,
				count: 1,
				commentIds: [comment.id]
			});
		}
	}
	return [...groups.values()].sort((a, b) => a.time - b.time);
}

/** m:ss, or h:mm:ss past one hour; invalid values fall back to 00:00 */
export function formatCommentTime(seconds: number): string {
	if (!Number.isFinite(seconds) || seconds < 0) return '00:00';
	const total = Math.floor(seconds);
	const h = Math.floor(total / 3600);
	const m = Math.floor((total % 3600) / 60);
	const s = total % 60;
	const mm = String(m).padStart(2, '0');
	const ss = String(s).padStart(2, '0');
	return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}
