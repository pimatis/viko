// Pure clip search helpers. Kept free of Svelte, DOM and i18n imports so the
// matching rules and highlight ranges can be exercised directly in unit tests.

export const CLIP_SEARCH_LIMIT = 50;

export type ClipSearchKind =
	'video' | 'audio' | 'image' | 'text' | 'caption' | 'sticker' | 'shape' | 'clip';

export type TextRange = {
	start: number;
	end: number;
};

export type SearchAssetLike = {
	id: string;
	name?: string | null;
	kind?: string | null;
};

export type SearchClipLike = {
	id: string;
	name?: string | null;
	startTime: number;
	duration?: number;
	assetId?: string | null;
	textStyle?: unknown;
	shapeStyle?: { kind?: string | null } | null;
	sticker?: string | null;
	caption?: boolean | null;
};

export type SearchTrackLike = {
	id: string;
	name?: string | null;
	type?: string | null;
	clips: readonly SearchClipLike[];
};

export type ClipSearchOptions = {
	assets?: readonly SearchAssetLike[];
	limit?: number;
	kindLabels?: Partial<Record<ClipSearchKind, string>>;
};

export type ClipSearchHit = {
	clipId: string;
	trackId: string;
	trackName: string;
	kind: ClipSearchKind;
	/** The visible clip label: asset name, text/caption content or type name. */
	label: string;
	startTime: number;
	duration: number;
	/** Ranges in `label` that matched the query, for highlighting. */
	labelRanges: TextRange[];
	/** Ranges in `trackName` that matched the query, for highlighting. */
	trackRanges: TextRange[];
	matchField: 'clip' | 'track';
	/** Clip text matches rank above track-only matches. */
	priority: 0 | 1;
};

const DEFAULT_KIND_LABELS: Record<ClipSearchKind, string> = {
	video: 'Video',
	audio: 'Audio',
	image: 'Image',
	text: 'Text',
	caption: 'Caption',
	sticker: 'Sticker',
	shape: 'Shape',
	clip: 'Clip'
};

// Turkish case and diacritic folding. Every replacement stays one-to-one with
// the source character so highlight indices map back without shifting.
const TURKISH_FOLD: Record<string, string> = {
	İ: 'i',
	I: 'i',
	ı: 'i',
	Ş: 's',
	ş: 's',
	Ğ: 'g',
	ğ: 'g',
	Ç: 'c',
	ç: 'c',
	Ü: 'u',
	ü: 'u',
	Ö: 'o',
	ö: 'o',
	Â: 'a',
	â: 'a',
	Î: 'i',
	î: 'i',
	Û: 'u',
	û: 'u'
};

function foldChar(char: string): string {
	const direct = TURKISH_FOLD[char];
	if (direct !== undefined) return direct;
	const lowered = char.toLocaleLowerCase('tr');
	const mapped = TURKISH_FOLD[lowered];
	if (mapped !== undefined) return mapped;
	const stripped = lowered.normalize('NFD').replace(/\p{M}/gu, '');
	return stripped.toLocaleLowerCase('tr');
}

type FoldedText = {
	text: string;
	starts: number[];
	ends: number[];
};

function foldWithMap(input: string): FoldedText {
	let text = '';
	const starts: number[] = [];
	const ends: number[] = [];
	for (let index = 0; index < input.length;) {
		const codePoint = input.codePointAt(index);
		if (codePoint === undefined) break;
		const char = String.fromCodePoint(codePoint);
		const folded = foldChar(char);
		for (let part = 0; part < folded.length; part += 1) {
			starts.push(index);
			ends.push(index + char.length);
		}
		text += folded;
		index += char.length;
	}
	return { text, starts, ends };
}

/** Case- and Turkish-diacritic-insensitive form used for substring matching. */
export function foldSearchText(value: string): string {
	return foldWithMap(value).text;
}

function mergeRanges(ranges: TextRange[]): TextRange[] {
	if (ranges.length <= 1) return ranges;
	const sorted = [...ranges].sort(
		(left, right) => left.start - right.start || left.end - right.end
	);
	const merged: TextRange[] = [];
	for (const range of sorted) {
		const previous = merged.at(-1);
		if (previous && range.start <= previous.end) {
			previous.end = Math.max(previous.end, range.end);
		} else {
			merged.push({ ...range });
		}
	}
	return merged;
}

/** Every non-overlapping occurrence of `query` in `text`, as source indices. */
export function findSearchMatchRanges(text: string, query: string): TextRange[] {
	const trimmedQuery = query.trim();
	if (!trimmedQuery || !text) return [];
	const foldedQuery = foldSearchText(trimmedQuery);
	if (!foldedQuery) return [];
	const folded = foldWithMap(text);
	const ranges: TextRange[] = [];
	let from = 0;
	while (from <= folded.text.length - foldedQuery.length) {
		const index = folded.text.indexOf(foldedQuery, from);
		if (index === -1) break;
		const endIndex = index + foldedQuery.length - 1;
		const start = folded.starts[index];
		const end = folded.ends[endIndex];
		if (start !== undefined && end !== undefined) ranges.push({ start, end });
		from = index + Math.max(1, foldedQuery.length);
	}
	return mergeRanges(ranges);
}

function readTextStyleText(textStyle: unknown): string {
	if (typeof textStyle !== 'object' || textStyle === null) return '';
	const text = (textStyle as { text?: unknown }).text;
	return typeof text === 'string' ? text : '';
}

export function getClipSearchKind(
	clip: SearchClipLike,
	asset?: SearchAssetLike | null,
	trackType?: string | null
): ClipSearchKind {
	if (clip.caption) return 'caption';
	if (clip.shapeStyle) return 'shape';
	if (clip.sticker) return 'sticker';
	if (clip.textStyle) return 'text';
	if (clip.assetId) {
		const mediaKind = asset?.kind ?? trackType;
		if (mediaKind === 'audio') return 'audio';
		if (mediaKind === 'image') return 'image';
		return 'video';
	}
	if (trackType === 'audio') return 'audio';
	return 'clip';
}

export function getClipSearchLabel(
	clip: SearchClipLike,
	asset?: SearchAssetLike | null,
	kind: ClipSearchKind = getClipSearchKind(clip, asset),
	options: ClipSearchOptions = {}
): string {
	if (clip.caption) {
		const captionName = clip.name?.trim();
		if (captionName) return clip.name ?? '';
		return readTextStyleText(clip.textStyle).trim() ? readTextStyleText(clip.textStyle) : '';
	}
	if (clip.assetId && asset?.name?.trim()) return asset.name;
	const name = clip.name?.trim();
	if (name) return clip.name ?? '';
	if (clip.shapeStyle?.kind?.trim()) return clip.shapeStyle.kind;
	if (clip.sticker?.trim()) return clip.sticker;
	const styleText = readTextStyleText(clip.textStyle);
	if (styleText.trim()) return styleText;
	return options.kindLabels?.[kind] ?? DEFAULT_KIND_LABELS[kind];
}

function finite(value: number | undefined): number {
	return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

/**
 * Find timeline clips whose label or track name contains `query`.
 * Results are ordered by start time; track-only matches keep priority 1 so
 * callers can tell them apart from direct clip text matches.
 */
export function searchClips(
	tracks: readonly SearchTrackLike[],
	query: string,
	options: ClipSearchOptions = {}
): ClipSearchHit[] {
	const trimmedQuery = query.trim();
	if (!trimmedQuery) return [];
	if (!foldSearchText(trimmedQuery)) return [];
	const assetsById = new Map((options.assets ?? []).map((asset) => [asset.id, asset]));
	const requestedLimit = options.limit ?? CLIP_SEARCH_LIMIT;
	const limit =
		Number.isFinite(requestedLimit) && requestedLimit > 0
			? Math.floor(requestedLimit)
			: CLIP_SEARCH_LIMIT;
	const hits: ClipSearchHit[] = [];

	for (const track of tracks) {
		const trackName = track.name ?? '';
		const trackRanges = trackName ? findSearchMatchRanges(trackName, trimmedQuery) : [];
		for (const clip of track.clips) {
			const asset = clip.assetId ? assetsById.get(clip.assetId) : undefined;
			const kind = getClipSearchKind(clip, asset, track.type);
			const label = getClipSearchLabel(clip, asset, kind, options);
			const labelRanges = label ? findSearchMatchRanges(label, trimmedQuery) : [];
			if (labelRanges.length === 0 && trackRanges.length === 0) continue;
			const matchedClip = labelRanges.length > 0;
			hits.push({
				clipId: clip.id,
				trackId: track.id,
				trackName,
				kind,
				label,
				startTime: finite(clip.startTime),
				duration: finite(clip.duration),
				labelRanges,
				trackRanges,
				matchField: matchedClip ? 'clip' : 'track',
				priority: matchedClip ? 0 : 1
			});
		}
	}

	hits.sort(
		(left, right) =>
			left.startTime - right.startTime ||
			left.priority - right.priority ||
			left.trackId.localeCompare(right.trackId) ||
			left.clipId.localeCompare(right.clipId)
	);
	return hits.slice(0, limit);
}
