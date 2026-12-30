// Pure literal find-and-replace over caption text. Matching is case-insensitive
// (including Turkish dotted/dotless I), regex characters are treated as plain
// text, and each occurrence is replaced once from left to right.

export type CaptionReplaceMatchRange = {
	start: number;
	end: number;
};

export type CaptionReplaceEntry = {
	text: string;
	matches: number;
};

export type CaptionReplacePlan = {
	matches: number;
	lines: number;
	changedLines: number;
	entries: CaptionReplaceEntry[];
};

type FoldedText = {
	text: string;
	starts: number[];
	ends: number[];
};

const CASE_FOLD: Record<string, string> = {
	İ: 'i',
	I: 'i',
	ı: 'i'
};

function foldCase(char: string): string {
	const direct = CASE_FOLD[char];
	if (direct !== undefined) return direct;
	return char.toLowerCase();
}

function foldWithMap(input: string): FoldedText {
	let text = '';
	const starts: number[] = [];
	const ends: number[] = [];
	for (let index = 0; index < input.length;) {
		const codePoint = input.codePointAt(index);
		if (codePoint === undefined) break;
		const char = String.fromCodePoint(codePoint);
		const folded = foldCase(char);
		for (let part = 0; part < folded.length; part += 1) {
			starts.push(index);
			ends.push(index + char.length);
		}
		text += folded;
		index += char.length;
	}
	return { text, starts, ends };
}

/** True when the search field has no usable text; replacing must stay blocked. */
export function isCaptionSearchEmpty(search: string): boolean {
	return search.trim().length === 0;
}

/** Every non-overlapping occurrence of `search` in `text`, as source indices. */
export function findCaptionMatchRanges(text: string, search: string): CaptionReplaceMatchRange[] {
	if (isCaptionSearchEmpty(search) || !text) return [];
	const foldedQuery = foldWithMap(search.trim()).text;
	if (!foldedQuery) return [];
	const folded = foldWithMap(text);
	const ranges: CaptionReplaceMatchRange[] = [];
	let from = 0;
	while (from <= folded.text.length - foldedQuery.length) {
		const index = folded.text.indexOf(foldedQuery, from);
		if (index === -1) break;
		const endIndex = index + foldedQuery.length - 1;
		const start = folded.starts[index];
		const end = folded.ends[endIndex];
		if (start !== undefined && end !== undefined && end > start) {
			ranges.push({ start, end });
		}
		from = index + Math.max(1, foldedQuery.length);
	}
	return ranges;
}

export function replaceCaptionText(
	text: string,
	search: string,
	replacement: string
): CaptionReplaceEntry {
	const ranges = findCaptionMatchRanges(text, search);
	if (ranges.length === 0) return { text, matches: 0 };
	let result = '';
	let cursor = 0;
	for (const range of ranges) {
		result += text.slice(cursor, range.start) + replacement;
		cursor = range.end;
	}
	result += text.slice(cursor);
	return { text: result, matches: ranges.length };
}

/**
 * Preview and apply find/replace across caption rows in one pass. `matches`
 * counts every occurrence, `lines` counts rows with at least one occurrence
 * and `changedLines` counts rows whose text actually differs after replacing.
 */
export function planCaptionReplace(
	texts: readonly string[],
	search: string,
	replacement: string
): CaptionReplacePlan {
	const entries: CaptionReplaceEntry[] = [];
	let matches = 0;
	let lines = 0;
	let changedLines = 0;
	for (const text of texts) {
		const entry = replaceCaptionText(text, search, replacement);
		entries.push(entry);
		if (entry.matches === 0) continue;
		matches += entry.matches;
		lines += 1;
		if (entry.text !== text) changedLines += 1;
	}
	return { matches, lines, changedLines, entries };
}
