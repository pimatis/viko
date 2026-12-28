// filler word cleanup for transcripts: find filler sounds/words and adjacent
// stutters, keep the result conservative, and let the caller preview before
// cutting anything
import type { CaptionSegment } from './captions';

export type FillerKind = 'filler' | 'stutter';
export type FillerLanguage = 'en' | 'tr';

export type FillerCandidate = {
	id: string;
	kind: FillerKind;
	/** original text covered by the cut */
	text: string;
	normalized: string;
	segmentIndex: number;
	wordStart: number;
	/** exclusive word index */
	wordEnd: number;
	wordCount: number;
	startTime: number;
	endTime: number;
	contextBefore: string;
	contextAfter: string;
};

export type FillerCleanupPayload = {
	ranges: { start: number; end: number }[];
	wordCount: number;
};

const COMMON_FILLER_WORDS = new Set([
	'um',
	'umm',
	'ummm',
	'uh',
	'uhh',
	'uhm',
	'uhmm',
	'hmm',
	'hmmm',
	'hm',
	'mm',
	'mmm',
	'mhm',
	'ah',
	'ahh'
]);

const EN_FILLER_WORDS = new Set([
	'um',
	'umm',
	'ummm',
	'uh',
	'uhh',
	'uhm',
	'uhmm',
	'er',
	'erm',
	'ah',
	'ahh',
	'hmm',
	'hmmm',
	'mm',
	'mhm',
	'basically',
	'actually'
]);

const TR_FILLER_WORDS = new Set([
	'ıı',
	'ııı',
	'ee',
	'eee',
	'ıh',
	'ıhh',
	'ih',
	'iih',
	'yani',
	'işte',
	'falan',
	'filan'
]);

const EN_AUX_BEFORE_YOU_KNOW = new Set([
	'do',
	'did',
	'does',
	'dont',
	'didnt',
	'doesnt',
	'can',
	'could',
	'would',
	'will',
	'should',
	'may',
	'might',
	'must'
]);

const EN_QUESTION_AFTER_YOU_KNOW = new Set([
	'what',
	'where',
	'when',
	'why',
	'how',
	'who',
	'which',
	'if',
	'whether',
	'that'
]);

const EN_DETERMINERS = new Set([
	'a',
	'an',
	'the',
	'this',
	'that',
	'these',
	'those',
	'what',
	'which',
	'such',
	'any',
	'some',
	'every',
	'no',
	'same',
	'different',
	'another',
	'one',
	'two',
	'many',
	'much',
	'few',
	'more',
	'most',
	'all',
	'both',
	'each'
]);

const TR_DETERMINERS = new Set([
	'bir',
	'her',
	'hiçbir',
	'bu',
	'şu',
	'o',
	'böyle',
	'öyle',
	'bazı',
	'birkaç',
	'birçok',
	'çok',
	'daha',
	'en',
	'başka',
	'tek',
	'kendi',
	'herhangi',
	'benim',
	'senin',
	'onun',
	'bizim',
	'sizin',
	'onların'
]);

const TR_DISCOURSE_MARKERS = new Set(['yani', 'işte', 'falan', 'filan']);

const TR_HINT_WORDS = new Set([
	'bir',
	'bu',
	'şu',
	've',
	'çok',
	'için',
	'yani',
	'işte',
	'değil',
	'var',
	'yok',
	'gibi',
	'daha',
	'sonra',
	'şimdi',
	'de',
	'da',
	'ben',
	'sen',
	'biz',
	'siz'
]);

const EN_HINT_WORDS = new Set([
	'the',
	'and',
	'you',
	'that',
	'this',
	'is',
	'are',
	'to',
	'of',
	'it',
	'with',
	'for',
	'we',
	'they',
	'know',
	'like'
]);

export function detectTranscriptLanguage(text: string): FillerLanguage {
	const lower = text.toLocaleLowerCase('tr');
	let trScore = 0;
	let enScore = 0;
	// Turkish-specific letters are a strong signal even in short clips
	if (/[çğıöşüİı]/i.test(text)) trScore += 4;
	const words = lower.match(/[\p{L}]+/gu) ?? [];
	for (const word of words) {
		if (TR_HINT_WORDS.has(word)) trScore += 1;
		if (EN_HINT_WORDS.has(word)) enScore += 1;
	}
	return trScore > enScore ? 'tr' : 'en';
}

function normalizeWord(raw: string, language: FillerLanguage): string {
	const trimmed = raw
		.replace(/^[^\p{L}\p{N}]+/gu, '')
		.replace(/[^\p{L}\p{N}]+$/gu, '');
	if (!trimmed) return '';
	return trimmed.toLocaleLowerCase(language === 'tr' ? 'tr' : 'en');
}

function rawEndsWithPunctuation(raw: string | undefined): boolean {
	return Boolean(raw && /[,.;:!?…]$/u.test(raw));
}

function rawStartsWithPunctuation(raw: string | undefined): boolean {
	return Boolean(raw && /^[,.;:!?…]/u.test(raw));
}

function tokenHasInnerPunctuation(raw: string): boolean {
	return /[,.;:!?…]/u.test(raw);
}

type WordToken = {
	segmentIndex: number;
	wordIndex: number;
	segmentWordCount: number;
	raw: string;
	normalized: string;
	startTime: number;
	endTime: number;
};

function rawEndsSentence(raw: string): boolean {
	return /[.!?;:…]$/u.test(raw);
}

function isTurkishSeyFiller(index: number, tokens: WordToken[]): boolean {
	const token = tokens[index];
	const previous = tokens[index - 1];
	const next = tokens[index + 1];
	// "bir şey", "bu şey", "her şey" are nouns, not fillers
	if (previous && TR_DETERMINERS.has(previous.normalized)) return false;
	if (next && TR_DISCOURSE_MARKERS.has(next.normalized)) return true;
	if (previous && TR_DISCOURSE_MARKERS.has(previous.normalized)) return true;
	// only treat an isolated "şey" as a filler sound
	const isolated =
		token.wordIndex === 0 ||
		token.wordIndex === token.segmentWordCount - 1 ||
		tokenHasInnerPunctuation(token.raw) ||
		rawEndsWithPunctuation(previous?.raw) ||
		rawStartsWithPunctuation(next?.raw);
	return isolated;
}

function isYouKnowFiller(index: number, tokens: WordToken[]): boolean {
	const previous = tokens[index - 1];
	const next = tokens[index + 2];
	if (previous && EN_AUX_BEFORE_YOU_KNOW.has(previous.normalized)) return false;
	if (next && EN_QUESTION_AFTER_YOU_KNOW.has(next.normalized)) return false;
	return true;
}

function isKindOrSortOfFiller(index: number, tokens: WordToken[]): boolean {
	const previous = tokens[index - 1];
	if (previous && EN_DETERMINERS.has(previous.normalized)) return false;
	return true;
}

type PhraseRule = {
	words: string[];
	language: 'en' | 'tr' | 'any';
	allow?: (index: number, tokens: WordToken[]) => boolean;
};

const PHRASE_RULES: PhraseRule[] = [
	{ words: ['you', 'know'], language: 'en', allow: isYouKnowFiller },
	{ words: ['sort', 'of'], language: 'en', allow: isKindOrSortOfFiller },
	{ words: ['kind', 'of'], language: 'en', allow: isKindOrSortOfFiller }
];

function isSingleFiller(
	token: WordToken,
	index: number,
	tokens: WordToken[],
	language: FillerLanguage
): boolean {
	if (!token.normalized) return false;
	if (COMMON_FILLER_WORDS.has(token.normalized)) return true;
	if (language === 'tr') {
		if (TR_FILLER_WORDS.has(token.normalized)) return true;
		if (token.normalized === 'şey') return isTurkishSeyFiller(index, tokens);
		return false;
	}
	return EN_FILLER_WORDS.has(token.normalized);
}

function buildTokens(segments: CaptionSegment[], language: FillerLanguage): WordToken[] {
	const tokens: WordToken[] = [];
	for (const [segmentIndex, segment] of segments.entries()) {
		const words = segment.text.trim().split(/\s+/).filter(Boolean);
		if (words.length === 0) continue;
		const totalCharacters = words.reduce((sum, word) => sum + word.length, 0) || 1;
		let consumed = 0;
		for (const [wordIndex, raw] of words.entries()) {
			const startTime = segment.startTime + segment.duration * (consumed / totalCharacters);
			consumed += raw.length;
			const endTime = segment.startTime + segment.duration * (consumed / totalCharacters);
			tokens.push({
				segmentIndex,
				wordIndex,
				segmentWordCount: words.length,
				raw,
				normalized: normalizeWord(raw, language),
				startTime,
				endTime
			});
		}
	}
	return tokens;
}

export function detectFillerCandidates(
	segments: CaptionSegment[],
	language?: FillerLanguage
): FillerCandidate[] {
	const detectedLanguage =
		language ?? detectTranscriptLanguage(segments.map((segment) => segment.text).join(' '));
	const tokens = buildTokens(segments, detectedLanguage);
	const candidates: FillerCandidate[] = [];
	const occupied = new Set<number>();

	const addCandidate = (kind: FillerKind, start: number, end: number) => {
		for (let index = start; index < end; index += 1) occupied.add(index);
		const span = tokens.slice(start, end);
		const first = span[0];
		const last = span.at(-1);
		if (!first || !last) return;
		if (last.endTime - first.startTime <= 1e-4) return;
		candidates.push({
			id: `${start}-${end}:${kind}`,
			kind,
			text: span.map((token) => token.raw).join(' '),
			normalized: span.map((token) => token.normalized).join(' '),
			segmentIndex: first.segmentIndex,
			wordStart: first.wordIndex,
			wordEnd: last.wordIndex + 1,
			wordCount: end - start,
			startTime: first.startTime,
			endTime: last.endTime,
			contextBefore: tokens
				.slice(Math.max(0, start - 2), start)
				.map((token) => token.raw)
				.join(' '),
			contextAfter: tokens
				.slice(end, end + 2)
				.map((token) => token.raw)
				.join(' ')
		});
	};

	for (let index = 0; index < tokens.length; index += 1) {
		if (occupied.has(index)) continue;
		let matched = false;
		for (const rule of PHRASE_RULES) {
			if (rule.language !== 'any' && rule.language !== detectedLanguage) continue;
			const end = index + rule.words.length;
			if (end > tokens.length) continue;
			const matches = rule.words.every(
				(word, offset) => tokens[index + offset]?.normalized === word
			);
			if (!matches) continue;
			// do not join words across a sentence break inside the phrase
			let interrupted = false;
			for (let offset = index; offset < end - 1; offset += 1) {
				if (rawEndsSentence(tokens[offset].raw)) {
					interrupted = true;
					break;
				}
			}
			if (interrupted) continue;
			if (rule.allow && !rule.allow(index, tokens)) continue;
			addCandidate('filler', index, end);
			index = end - 1;
			matched = true;
			break;
		}
		if (matched) continue;
		if (isSingleFiller(tokens[index], index, tokens, detectedLanguage)) {
			addCandidate('filler', index, index + 1);
		}
	}

	// adjacent identical words ("bu bu video") are stutters: keep the first
	// word and cut the repeated one
	for (let index = 1; index < tokens.length; index += 1) {
		const previous = tokens[index - 1];
		const current = tokens[index];
		if (!previous.normalized || previous.normalized !== current.normalized) continue;
		if (current.normalized.length < 2) continue;
		if (occupied.has(index) || occupied.has(index - 1)) continue;
		if (
			rawEndsWithPunctuation(previous.raw) ||
			rawStartsWithPunctuation(current.raw) ||
			tokenHasInnerPunctuation(current.raw)
		) {
			continue;
		}
		addCandidate('stutter', index, index + 1);
	}

	return candidates.sort((left, right) => left.startTime - right.startTime);
}

export function mergeCutRanges(ranges: { start: number; end: number }[]): {
	start: number;
	end: number;
}[] {
	const merged: { start: number; end: number }[] = [];
	for (const range of [...ranges].sort((left, right) => left.start - right.start)) {
		const last = merged.at(-1);
		if (last && range.start <= last.end + 1e-4) {
			last.end = Math.max(last.end, range.end);
		} else {
			merged.push({ start: range.start, end: range.end });
		}
	}
	return merged;
}

export function summarizeFillerCandidates(candidates: FillerCandidate[]): {
	wordCount: number;
	seconds: number;
} {
	const merged = mergeCutRanges(
		candidates.map((candidate) => ({ start: candidate.startTime, end: candidate.endTime }))
	);
	return {
		wordCount: candidates.reduce((sum, candidate) => sum + candidate.wordCount, 0),
		seconds: merged.reduce((sum, range) => sum + (range.end - range.start), 0)
	};
}
