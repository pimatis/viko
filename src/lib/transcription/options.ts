import type { MessageKey } from '$lib/i18n/en';

export type TranscriptionLanguageId =
	'auto' | 'tr' | 'en' | 'de' | 'fr' | 'es' | 'it' | 'pt' | 'ru' | 'ar' | 'zh' | 'ja' | 'ko';

export const TRANSCRIPTION_LANGUAGE_OPTIONS: {
	id: TranscriptionLanguageId;
	labelKey: MessageKey;
}[] = [
	{ id: 'auto', labelKey: 'transcriptionLanguageAutoDetect' },
	{ id: 'tr', labelKey: 'transcriptionLanguageTurkish' },
	{ id: 'en', labelKey: 'transcriptionLanguageEnglish' },
	{ id: 'de', labelKey: 'transcriptionLanguageGerman' },
	{ id: 'fr', labelKey: 'transcriptionLanguageFrench' },
	{ id: 'es', labelKey: 'transcriptionLanguageSpanish' },
	{ id: 'it', labelKey: 'transcriptionLanguageItalian' },
	{ id: 'pt', labelKey: 'transcriptionLanguagePortuguese' },
	{ id: 'ru', labelKey: 'transcriptionLanguageRussian' },
	{ id: 'ar', labelKey: 'transcriptionLanguageArabic' },
	{ id: 'zh', labelKey: 'transcriptionLanguageChinese' },
	{ id: 'ja', labelKey: 'transcriptionLanguageJapanese' },
	{ id: 'ko', labelKey: 'transcriptionLanguageKorean' }
];

export const DEFAULT_TRANSCRIPTION_LANGUAGE: TranscriptionLanguageId = 'auto';

export function isTranscriptionLanguageId(value: unknown): value is TranscriptionLanguageId {
	return TRANSCRIPTION_LANGUAGE_OPTIONS.some((option) => option.id === value);
}

export type TranscriptionModelId =
	'Xenova/whisper-tiny' | 'Xenova/whisper-base' | 'Xenova/whisper-small';

export const TRANSCRIPTION_MODEL_OPTIONS: {
	id: TranscriptionModelId;
	labelKey: MessageKey;
}[] = [
	{ id: 'Xenova/whisper-tiny', labelKey: 'transcriptionModelFast' },
	{ id: 'Xenova/whisper-base', labelKey: 'transcriptionModelBalanced' },
	{ id: 'Xenova/whisper-small', labelKey: 'transcriptionModelAccurate' }
];

export const DEFAULT_TRANSCRIPTION_MODEL: TranscriptionModelId = 'Xenova/whisper-tiny';

export function isTranscriptionModelId(value: unknown): value is TranscriptionModelId {
	return TRANSCRIPTION_MODEL_OPTIONS.some((option) => option.id === value);
}
