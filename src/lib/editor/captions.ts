import type { MessageKey } from '$lib/i18n/en';
import type { TranscriptionModelId } from '$lib/transcription/options';
import { t } from '$lib/i18n/index.svelte';
import type { TextStyle } from './text';
import type { Clip } from './timeline';
import { FRAME_RATE, roundToFrame } from './timeline';

export type CaptionSegment = {
	text: string;
	startTime: number;
	duration: number;
};

export type CaptionFileFormat = 'srt' | 'vtt';

export type CaptionPreset = {
	id: string;
	name: MessageKey;
	textStyle: TextStyle;
	positionY: number;
};

export type CaptionGeneratePayload = {
	transcript: string;
	presetId: string;
};

export const CAPTION_PRESETS: CaptionPreset[] = [
	{
		id: 'caption-default',
		name: 'classic',
		textStyle: {
			fontFamily: 'Inter Variable',
			fontSize: 40,
			fontWeight: 700,
			color: '#ffffff',
			backgroundColor: '#000000b3',
			textAlign: 'center',
			textTransform: 'none',
			outlineColor: '#000000',
			outlineWidth: 0
		},
		positionY: 88
	},
	{
		id: 'caption-pop',
		name: 'socialBold',
		textStyle: {
			fontFamily: 'Montserrat Variable',
			fontSize: 62,
			fontWeight: 800,
			color: '#ffffff',
			backgroundColor: 'transparent',
			textAlign: 'center',
			textTransform: 'uppercase',
			outlineColor: '#000000',
			outlineWidth: 8
		},
		positionY: 78
	},
	{
		id: 'caption-minimal',
		name: 'minimal',
		textStyle: {
			fontFamily: 'Space Grotesk',
			fontSize: 34,
			fontWeight: 600,
			color: '#ffffff',
			backgroundColor: 'transparent',
			textAlign: 'center',
			textTransform: 'none',
			outlineColor: '#000000',
			outlineWidth: 4
		},
		positionY: 90
	},
	{
		id: 'caption-boxed',
		name: 'boxed',
		textStyle: {
			fontFamily: 'Inter Variable',
			fontSize: 36,
			fontWeight: 600,
			color: '#ffffff',
			backgroundColor: '#111111',
			textAlign: 'left',
			textTransform: 'none',
			outlineColor: '#000000',
			outlineWidth: 0
		},
		positionY: 82
	},
	{
		id: 'caption-top',
		name: 'topSmall',
		textStyle: {
			fontFamily: 'Inter Variable',
			fontSize: 28,
			fontWeight: 600,
			color: '#ffffff',
			backgroundColor: 'transparent',
			textAlign: 'center',
			textTransform: 'none',
			outlineColor: '#000000',
			outlineWidth: 5
		},
		positionY: 12
	}
];

export type CaptionPosition = 'top' | 'middle' | 'bottom';

export function getCaptionPositionY(position: CaptionPosition): number {
	if (position === 'top') return 12;
	if (position === 'middle') return 50;
	return 88;
}

export function getCaptionPositionFromY(y: number): CaptionPosition {
	if (y < 32) return 'top';
	if (y < 68) return 'middle';
	return 'bottom';
}

const MAX_CAPTION_CHARS_PER_LINE = 48;
const MIN_SEGMENT_DURATION = 0.8;
const MAX_SEGMENT_DURATION = 4;
const MIN_WINDOW_DURATION = 5;
const CAPTION_CHARS_PER_SECOND = 15;

export function getCaptionPreset(presetId: string): CaptionPreset | null {
	return CAPTION_PRESETS.find((preset) => preset.id === presetId) ?? null;
}

function parseCaptionTime(value: string): number | null {
	const match = value.trim().match(/^(\d{1,2}:)?(\d{2}):(\d{2})[,.](\d{3})$/);
	if (!match) return null;
	const hours = match[1] ? Number.parseInt(match[1], 10) : 0;
	const minutes = Number.parseInt(match[2], 10);
	const seconds = Number.parseInt(match[3], 10);
	const milliseconds = Number.parseInt(match[4], 10);
	if (minutes > 59 || seconds > 59) return null;
	return hours * 3600 + minutes * 60 + seconds + milliseconds / 1000;
}

export function parseCaptionFile(content: string): CaptionSegment[] {
	const normalized = content
		.replace(/^\uFEFF/, '')
		.replace(/\r\n?/g, '\n')
		.trim();
	if (!normalized) return [];
	const blocks = normalized.replace(/^WEBVTT[^\n]*(?:\n|$)/i, '').split(/\n\s*\n/);
	const segments: CaptionSegment[] = [];
	for (const block of blocks) {
		const lines = block.split('\n').map((line) => line.trimEnd());
		const timingIndex = lines.findIndex((line) => line.includes('-->'));
		if (timingIndex < 0) continue;
		const timing = lines[timingIndex].split('-->');
		const startTime = parseCaptionTime(timing[0]);
		const endTime = parseCaptionTime(timing[1]?.trim().split(/\s+/)[0] ?? '');
		const text = lines
			.slice(timingIndex + 1)
			.join('\n')
			.trim();
		if (startTime === null || endTime === null || !text || endTime <= startTime) continue;
		segments.push({
			text: text.slice(0, 2000),
			startTime: roundToFrame(Math.max(0, startTime)),
			duration: roundToFrame(Math.min(3600, endTime - startTime))
		});
	}
	return segments.sort((a, b) => a.startTime - b.startTime);
}

function formatCaptionTime(seconds: number, separator: ',' | '.'): string {
	const totalMilliseconds = Math.max(0, Math.round(seconds * 1000));
	const hours = Math.floor(totalMilliseconds / 3_600_000);
	const minutes = Math.floor((totalMilliseconds % 3_600_000) / 60_000);
	const remaining = totalMilliseconds % 60_000;
	const wholeSeconds = Math.floor(remaining / 1000);
	const milliseconds = remaining % 1000;
	return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(wholeSeconds).padStart(2, '0')}${separator}${String(milliseconds).padStart(3, '0')}`;
}

export function serializeCaptionSegments(
	segments: CaptionSegment[],
	format: CaptionFileFormat
): string {
	const separator = format === 'srt' ? ',' : '.';
	const cues = segments
		.filter((segment) => segment.text.trim() && segment.duration > 0)
		.sort((a, b) => a.startTime - b.startTime)
		.map((segment, index) => {
			const start = formatCaptionTime(segment.startTime, separator);
			const end = formatCaptionTime(segment.startTime + segment.duration, separator);
			return format === 'srt'
				? `${index + 1}\n${start} --> ${end}\n${segment.text.trim()}`
				: `${start} --> ${end}\n${segment.text.trim()}`;
		});
	return `${format === 'vtt' ? 'WEBVTT\n\n' : ''}${cues.join('\n\n')}\n`;
}

// split a transcript into caption lines, keeping sentence boundaries intact
function buildCaptionLines(transcript: string): string[] {
	const normalized = transcript.replace(/\s+/g, ' ').trim();
	if (!normalized) return [];
	const sentences = normalized.match(/[^.!?;:""]+[.!?;:""]*/g) ?? [];
	const lines: string[] = [];
	for (const sentence of sentences) {
		const trimmed = sentence.trim();
		if (!trimmed) continue;
		const words = trimmed.split(' ');
		let currentLine = '';
		for (const word of words) {
			const candidate = currentLine ? `${currentLine} ${word}` : word;
			if (currentLine && candidate.length > MAX_CAPTION_CHARS_PER_LINE) {
				lines.push(currentLine);
				currentLine = word;
				continue;
			}
			currentLine = candidate;
		}
		if (currentLine) lines.push(currentLine);
	}
	return lines;
}

// distribute a transcript across a time window, weighted by line length
export function splitTranscriptIntoSegments(
	transcript: string,
	totalDuration: number
): CaptionSegment[] {
	const lines = buildCaptionLines(transcript);
	if (lines.length === 0) return [];
	const windowDuration = Math.max(MIN_WINDOW_DURATION, totalDuration);
	const totalChars = lines.reduce((sum, line) => sum + line.length, 0);
	if (totalChars === 0) return [];
	const clampedDurations = lines.map((line) => {
		const weighted = windowDuration * (line.length / totalChars);
		return Math.min(MAX_SEGMENT_DURATION, Math.max(MIN_SEGMENT_DURATION, weighted));
	});
	const clampedTotal = clampedDurations.reduce((sum, duration) => sum + duration, 0);
	const segments: CaptionSegment[] = [];
	let cursor = 0;
	for (let index = 0; index < lines.length; index += 1) {
		const duration = roundToFrame(clampedDurations[index] * (windowDuration / clampedTotal));
		segments.push({
			text: lines[index],
			startTime: roundToFrame(cursor),
			duration
		});
		cursor += duration;
	}
	return segments;
}

// estimate how long a spoken transcript takes at a typical narration pace
export function estimateCaptionDuration(transcript: string): number {
	const chars = transcript.replace(/\s+/g, ' ').trim().length;
	if (chars === 0) return MIN_WINDOW_DURATION;
	return Math.max(MIN_WINDOW_DURATION, Math.ceil(chars / CAPTION_CHARS_PER_SECOND));
}

export type TimedWord = {
	text: string;
	timestamp: [number, number];
};

const SENTENCE_END_PATTERN = /[.!?;:""]$/;

// group word-level timestamps into readable caption lines with real timing
export function buildTimedCaptionSegments(words: TimedWord[]): CaptionSegment[] {
	const validWords = words.filter((word) => word.text.trim().length > 0);
	const lines: TimedWord[][] = [];
	let currentLine: TimedWord[] = [];
	for (const word of validWords) {
		const wordText = word.text.trim();
		const lineLength = currentLine.reduce((sum, item) => sum + item.text.trim().length, 0);
		const candidateLength = lineLength + (currentLine.length > 0 ? 1 : 0) + wordText.length;
		if (currentLine.length > 0) {
			const endsSentence = SENTENCE_END_PATTERN.test(wordText);
			if (candidateLength > MAX_CAPTION_CHARS_PER_LINE) {
				lines.push(currentLine);
				currentLine = [];
			} else if (endsSentence) {
				currentLine.push(word);
				lines.push(currentLine);
				currentLine = [];
				continue;
			}
		}
		currentLine.push(word);
	}
	if (currentLine.length > 0) lines.push(currentLine);

	const segments: CaptionSegment[] = [];
	for (const line of lines) {
		const startTime = line[0].timestamp[0];
		const endTime = line[line.length - 1].timestamp[1];
		segments.push({
			text: line.map((item) => item.text.trim()).join(' '),
			startTime: roundToFrame(startTime),
			duration: roundToFrame(Math.max(MIN_SEGMENT_DURATION, endTime - startTime))
		});
	}
	for (let index = 0; index < segments.length - 1; index += 1) {
		const nextStart = segments[index + 1].startTime;
		segments[index].duration = Math.min(
			segments[index].duration,
			Math.max(1 / FRAME_RATE, nextStart - segments[index].startTime)
		);
	}
	return segments;
}

// build timeline-ready caption clips from transcribed segments
export function buildCaptionClips(
	segments: CaptionSegment[],
	preset: CaptionPreset,
	createClipId: (prefix: string) => string
): Clip[] {
	return segments.map((segment) => {
		const clipId = createClipId('caption');
		return {
			id: clipId,
			name: segment.text,
			startTime: segment.startTime,
			duration: segment.duration,
			sourceInstanceId: clipId,
			caption: true,
			textStyle: { ...preset.textStyle },
			visualTransform: {
				x: 50,
				y: preset.positionY,
				scale: 1,
				rotation: 0,
				flipX: false,
				flipY: false,
				blendMode: 'normal'
			}
		};
	});
}

// pluggable speech-to-text slot for transcription providers
export type CaptionTranscriber = {
	id: string;
	name: string;
	transcribe: (
		source: { assetId: string; name: string; media: Blob },
		options?: {
			language?: string;
			model?: TranscriptionModelId;
			onProgress?: (progress: number, fileName: string | null) => void;
		}
	) => Promise<CaptionSegment[]>;
};

const registeredTranscribers: CaptionTranscriber[] = [];

export function registerCaptionTranscriber(transcriber: CaptionTranscriber) {
	registeredTranscribers.push(transcriber);
}

export async function transcribeMedia(
	source: { assetId: string; name: string; media: Blob },
	options?: {
		language?: string;
		model?: TranscriptionModelId;
		onProgress?: (progress: number, fileName: string | null) => void;
	}
): Promise<CaptionSegment[]> {
	const transcriber = registeredTranscribers[0];
	if (!transcriber) {
		throw new Error(t('noSpeechToTextProviderIsConfiguredYet'));
	}
	return transcriber.transcribe(source, options);
}

// text-based editing: word index used to map a transript word back to the cue
// it came from, so a delete can be applied to both the caption data and the clip
export function getCaptionWordRange(
	segments: CaptionSegment[],
	segmentIndex: number,
	wordStart: number,
	wordEnd: number
): { startTime: number; endTime: number } | null {
	const segment = segments[segmentIndex];
	if (!segment) return null;
	const words = segment.text.trim().split(/\s+/).filter(Boolean);
	if (words.length === 0) return null;
	const totalCharacters = words.reduce((sum, word) => sum + word.length, 0) || 1;
	const weight = (from: number, to: number) =>
		words.slice(from, to).reduce((sum, word) => sum + word.length, 0) / totalCharacters;
	const clampedStart = Math.max(0, Math.min(words.length - 1, wordStart));
	const clampedEnd = Math.max(clampedStart + 1, Math.min(words.length, wordEnd));
	const startTime = segment.startTime + segment.duration * weight(0, clampedStart);
	const endTime = segment.startTime + segment.duration * weight(0, clampedEnd);
	if (endTime - startTime <= 0) return null;
	return { startTime, endTime };
}

// shift every cue after a removed range so the transcript matches the shorter
// timeline, and drop the words that were cut
export function cutCaptionRange(
	segments: CaptionSegment[],
	rangeStart: number,
	rangeEnd: number
): CaptionSegment[] {
	const removed = Math.max(0, rangeEnd - rangeStart);
	const next: CaptionSegment[] = [];
	for (const segment of segments) {
		const segmentStart = segment.startTime;
		const segmentEnd = segment.startTime + segment.duration;
		if (segmentEnd <= rangeStart + 1e-4) {
			next.push(segment);
			continue;
		}
		if (segmentStart >= rangeEnd - 1e-4) {
			next.push({
				...segment,
				startTime: Math.max(0, Math.round((segmentStart - removed) * 1000) / 1000)
			});
			continue;
		}
		// cue overlaps the cut: map each word to its proportional span inside the
		// cue, drop the words whose center falls in the removed range, and keep
		// the text before and after as separate cues on the shorter timeline
		const words = segment.text.trim().split(/\s+/).filter(Boolean);
		if (words.length === 0) continue;
		const totalCharacters = words.reduce((sum, word) => sum + word.length, 0) || 1;
		let consumed = 0;
		const wordSpans = words.map((word) => {
			const wordStart = segmentStart + segment.duration * (consumed / totalCharacters);
			consumed += word.length;
			const wordEnd = segmentStart + segment.duration * (consumed / totalCharacters);
			return { wordStart, wordEnd };
		});
		const removedIndexes = wordSpans
			.map((span, index) => ({ index, center: (span.wordStart + span.wordEnd) / 2 }))
			.filter(({ center }) => center >= rangeStart - 1e-4 && center <= rangeEnd + 1e-4)
			.map(({ index }) => index);
		const beforeWords: string[] = [];
		const afterWords: string[] = [];
		for (let index = 0; index < words.length; index += 1) {
			if (removedIndexes.includes(index)) continue;
			const center = (wordSpans[index].wordStart + wordSpans[index].wordEnd) / 2;
			if (center < rangeStart) beforeWords.push(words[index]);
			else afterWords.push(words[index]);
		}
		if (beforeWords.length > 0) {
			const prefixEnd = Math.min(segmentEnd, Math.max(segmentStart, rangeStart));
			const duration = Math.max(0.03, prefixEnd - segmentStart);
			next.push({
				...segment,
				text: beforeWords.join(' '),
				duration: Math.round(duration * 1000) / 1000
			});
		}
		const tailDuration = segmentEnd - rangeEnd;
		if (afterWords.length > 0 && tailDuration > 1e-4) {
			next.push({
				...segment,
				text: afterWords.join(' '),
				startTime: Math.max(0, Math.round(rangeStart * 1000) / 1000),
				duration: Math.round(tailDuration * 1000) / 1000
			});
		}
	}
	return next;
}
