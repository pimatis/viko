// balance a caption that sits on one line into two readable lines, splitting
// only at word boundaries and keeping the two lengths as close as possible

export const BASE_CAPTION_FONT_SIZE = 40;
export const DEFAULT_CAPTION_MAX_LINE_LENGTH = 48;

// caption presets size text in relative units; keep the same character budget
// as the automatic transcript wrapping at the default caption size and scale it
// with the active font size
export function getCaptionMaxLineLength(fontSize = BASE_CAPTION_FONT_SIZE): number {
	const size =
		Number.isFinite(fontSize) && fontSize > 0 ? fontSize : BASE_CAPTION_FONT_SIZE;
	return Math.max(
		20,
		Math.min(
			72,
			Math.round((DEFAULT_CAPTION_MAX_LINE_LENGTH * BASE_CAPTION_FONT_SIZE) / size)
		)
	);
}

export function balanceCaptionText(
	text: string,
	maxLineLength = DEFAULT_CAPTION_MAX_LINE_LENGTH
): string {
	// an existing line break is already a deliberate two-line caption: leave it
	// untouched so running the action again is idempotent
	if (/\r?\n/.test(text)) return text;
	const words = text.trim().split(/\s+/).filter(Boolean);
	if (words.length <= 1) return text;
	const normalized = words.join(' ');
	const limit =
		Number.isFinite(maxLineLength) && maxLineLength > 0
			? maxLineLength
			: DEFAULT_CAPTION_MAX_LINE_LENGTH;
	if (normalized.length <= limit) return text;

	let bestSplit = 1;
	let bestDifference = Number.POSITIVE_INFINITY;
	let bestMaxLength = Number.POSITIVE_INFINITY;
	for (let split = 1; split < words.length; split += 1) {
		const first = words.slice(0, split).join(' ');
		const second = words.slice(split).join(' ');
		const difference = Math.abs(first.length - second.length);
		const maxLength = Math.max(first.length, second.length);
		if (
			difference < bestDifference ||
			(difference === bestDifference && maxLength < bestMaxLength)
		) {
			bestDifference = difference;
			bestMaxLength = maxLength;
			bestSplit = split;
		}
	}
	return `${words.slice(0, bestSplit).join(' ')}\n${words.slice(bestSplit).join(' ')}`;
}
