import type { CaptionSegment } from './captions';

export type SuggestedChapter = {
	start: number;
	end: number;
	title: string;
};

export type SuggestChaptersOptions = {
	/** a gap of at least this many seconds starts a new chapter */
	pauseThreshold?: number;
	/** groups longer than this are split at the next caption boundary */
	maxGroupDuration?: number;
	/** groups shorter than this merge into the following group */
	minGroupDuration?: number;
	maxTitleChars?: number;
	fallbackTitle?: string;
};

const DEFAULT_PAUSE_THRESHOLD = 1.5;
const DEFAULT_MAX_GROUP_DURATION = 45;
const DEFAULT_MIN_GROUP_DURATION = 3;
const DEFAULT_MAX_TITLE_CHARS = 40;
const MAX_TITLE_WORDS = 6;

// Only leading tokens are stripped, so a sentence that starts with a normal
// word keeps it even when the same word appears later as filler.
const LEADING_FILLERS = new Set([
	'um',
	'uh',
	'erm',
	'er',
	'ah',
	'oh',
	'hmm',
	'mm',
	'mhm',
	'eh',
	'ee',
	'eee',
	'ıı',
	'hı',
	'ıh',
	'işte',
	'yani',
	'şey',
	'well',
	'like'
]);

type CaptionGroup = {
	start: number;
	end: number;
	segments: CaptionSegment[];
};

function wordKey(token: string): string {
	return token
		.replace(/^[^\p{L}\p{N}]+/u, '')
		.replace(/[^\p{L}\p{N}]+$/u, '')
		.toLocaleLowerCase('tr-TR');
}

function trimToken(token: string): string {
	return token.replace(/^[^\p{L}\p{N}]+/u, '').replace(/[^\p{L}\p{N}]+$/u, '');
}

function endsSentence(token: string): boolean {
	return /[.!?…]["'”’)\]]*$/.test(token);
}

function truncateTitle(title: string, maxChars: number): string {
	const chars = [...title];
	if (chars.length <= maxChars) return title;
	const limit = Math.max(2, maxChars);
	let cut = chars
		.slice(0, limit - 1)
		.join('')
		.trimEnd();
	const lastSpace = cut.lastIndexOf(' ');
	if (lastSpace >= Math.floor(limit * 0.5)) cut = cut.slice(0, lastSpace).trimEnd();
	cut = cut.replace(/[\s,;:.!?…–—-]+$/u, '').trimEnd();
	return cut ? `${cut}…` : `${chars.slice(0, limit).join('')}`;
}

/** first sentence, capped at six words, without leading fillers or punctuation */
export function extractChapterTitle(text: string, maxChars = DEFAULT_MAX_TITLE_CHARS): string {
	const normalized = text.replace(/\s+/g, ' ').trim();
	if (!normalized) return '';
	const tokens = normalized.split(' ');
	let index = 0;
	while (index < tokens.length) {
		const token = tokens[index];
		if (!trimToken(token)) {
			index += 1;
			continue;
		}
		if (LEADING_FILLERS.has(wordKey(token))) {
			index += 1;
			continue;
		}
		break;
	}
	const words: string[] = [];
	for (const token of tokens.slice(index)) {
		const word = trimToken(token);
		if (word) words.push(word);
		if (endsSentence(token) && words.length > 0) break;
		if (words.length >= MAX_TITLE_WORDS) break;
	}
	const title = words.join(' ').trim();
	if (!title) return '';
	return truncateTitle(title, maxChars);
}

function buildGroups(
	segments: CaptionSegment[],
	pauseThreshold: number,
	maxGroupDuration: number
): CaptionGroup[] {
	const ordered = segments
		.filter((segment) => segment.text.trim() && segment.duration > 0)
		.map((segment) => ({
			...segment,
			startTime: Math.max(0, segment.startTime)
		}))
		.sort((a, b) => a.startTime - b.startTime);
	const groups: CaptionGroup[] = [];
	let current: CaptionGroup | null = null;
	for (const segment of ordered) {
		const segmentEnd = segment.startTime + segment.duration;
		if (!current) {
			current = { start: segment.startTime, end: segmentEnd, segments: [segment] };
			continue;
		}
		const gap = segment.startTime - current.end;
		const nextSpan = Math.max(current.end, segmentEnd) - current.start;
		if (gap >= pauseThreshold || nextSpan > maxGroupDuration) {
			groups.push(current);
			current = { start: segment.startTime, end: segmentEnd, segments: [segment] };
			continue;
		}
		current.end = Math.max(current.end, segmentEnd);
		current.segments.push(segment);
	}
	if (current) groups.push(current);
	return groups;
}

function mergeShortGroups(groups: CaptionGroup[], minGroupDuration: number): CaptionGroup[] {
	const merged: CaptionGroup[] = [];
	for (let index = 0; index < groups.length; index += 1) {
		let group = groups[index];
		while (group.end - group.start < minGroupDuration && index + 1 < groups.length) {
			index += 1;
			const next = groups[index];
			group = {
				start: group.start,
				end: Math.max(group.end, next.end),
				segments: [...group.segments, ...next.segments]
			};
		}
		merged.push(group);
	}
	return merged;
}

function groupTitle(group: CaptionGroup, maxTitleChars: number, fallbackTitle: string): string {
	for (const segment of group.segments) {
		const title = extractChapterTitle(segment.text, maxTitleChars);
		if (title) return title;
	}
	return fallbackTitle;
}

export function suggestChapters(
	segments: CaptionSegment[],
	options: SuggestChaptersOptions = {}
): SuggestedChapter[] {
	const pauseThreshold = options.pauseThreshold ?? DEFAULT_PAUSE_THRESHOLD;
	const maxGroupDuration = options.maxGroupDuration ?? DEFAULT_MAX_GROUP_DURATION;
	const minGroupDuration = options.minGroupDuration ?? DEFAULT_MIN_GROUP_DURATION;
	const maxTitleChars = options.maxTitleChars ?? DEFAULT_MAX_TITLE_CHARS;
	const fallbackTitle = options.fallbackTitle ?? '';
	const groups = mergeShortGroups(
		buildGroups(segments, pauseThreshold, maxGroupDuration),
		minGroupDuration
	);
	return groups.map((group, index) => ({
		start: index === 0 && group.start <= 0.5 ? 0 : group.start,
		end: group.end,
		title: groupTitle(group, maxTitleChars, fallbackTitle)
	}));
}
