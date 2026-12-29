// karaoke subtitles: split a caption line into timed words and find the word
// being spoken at a given time. shared by the preview and the export so both
// highlight the same word, using the same character weighting as
// getCaptionWordRange in captions.ts
import { getCaptionPositionY } from './captions';

export type KaraokeStyle = {
	highlightColor: string;
	position: 'top' | 'middle' | 'bottom';
};

export type KaraokeWord = {
	text: string;
	start: number;
	end: number;
	/** text to prepend so joining the words rebuilds the line */
	prefix: string;
};

export const DEFAULT_KARAOKE_STYLE: KaraokeStyle = {
	highlightColor: '#ffd400',
	position: 'bottom'
};

const COLOR_PATTERN = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;

export function normalizeKaraokeColor(value: unknown, fallback: string): string {
	if (typeof value !== 'string') return fallback;
	const trimmed = value.trim();
	return COLOR_PATTERN.test(trimmed) ? trimmed : fallback;
}

export function normalizeKaraokeStyle(value: unknown): KaraokeStyle {
	const source = (value ?? {}) as Partial<KaraokeStyle>;
	const position =
		source.position === 'top' || source.position === 'middle' || source.position === 'bottom'
			? source.position
			: DEFAULT_KARAOKE_STYLE.position;
	return {
		highlightColor: normalizeKaraokeColor(source.highlightColor, DEFAULT_KARAOKE_STYLE.highlightColor),
		position
	};
}

export function joinKaraokeWords(words: KaraokeWord[]): string {
	return words.map((word) => word.prefix + word.text).join('');
}

// split one cue into words and spread its duration over them by character count
export function buildKaraokeWords(text: string, startTime: number, duration: number): KaraokeWord[] {
	const matches = [...text.trim().matchAll(/(\s*)(\S+)/g)];
	if (matches.length === 0) return [];
	const tokens = matches.map((match) => match[2]);
	const totalCharacters = tokens.reduce((sum, token) => sum + token.length, 0) || 1;
	const safeDuration = Math.max(0.01, duration);
	let consumed = 0;
	return tokens.map((token, index) => {
		const start = startTime + (consumed / totalCharacters) * safeDuration;
		consumed += token.length;
		const end =
			index === tokens.length - 1
				? startTime + safeDuration
				: startTime + (consumed / totalCharacters) * safeDuration;
		const whitespace = matches[index][1];
		const prefix =
			index === 0 ? '' : whitespace.includes('\n') ? '\n' : ' ';
		return { text: token, start, end, prefix };
	});
}

// index of the word being spoken at `time`, or -1 when no word is active
export function getActiveKaraokeIndex(words: KaraokeWord[], time: number): number {
	if (words.length === 0) return -1;
	for (let index = 0; index < words.length; index += 1) {
		if (time < words[index].end) return time >= words[index].start ? index : -1;
	}
	return -1;
}

// vertical centre for a caption block at the chosen position, using the same
// percent mapping as the non-karaoke caption clips
export function getKaraokeCenterY(
	position: KaraokeStyle['position'],
	height: number,
	blockHeight: number
): number {
	const anchor = (getCaptionPositionY(position) / 100) * height;
	const margin = height * 0.04;
	return Math.min(
		Math.max(margin + blockHeight / 2, anchor),
		Math.max(margin + blockHeight / 2, height - margin - blockHeight / 2)
	);
}

export type KaraokeCaptionStyle = KaraokeStyle & {
	textColor: string;
	fontSize: number;
};

/** swap the caption colour and size for the karaoke ones, keeping every other style field */
export function getKaraokeTextStyle<T extends { color: string; fontSize: number }>(
	style: T,
	karaoke: KaraokeCaptionStyle
): T {
	return { ...style, color: karaoke.textColor, fontSize: karaoke.fontSize };
}
