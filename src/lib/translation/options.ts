import type { MessageKey } from '$lib/i18n/en';

export type TranslationLanguageId = 'tr' | 'en' | 'de' | 'fr' | 'es';

export const TRANSLATION_LANGUAGE_OPTIONS: {
	id: TranslationLanguageId;
	labelKey: MessageKey;
}[] = [
	{ id: 'tr', labelKey: 'transcriptionLanguageTurkish' },
	{ id: 'en', labelKey: 'transcriptionLanguageEnglish' },
	{ id: 'de', labelKey: 'transcriptionLanguageGerman' },
	{ id: 'fr', labelKey: 'transcriptionLanguageFrench' },
	{ id: 'es', labelKey: 'transcriptionLanguageSpanish' }
];

export const DEFAULT_TRANSLATION_LANGUAGE: TranslationLanguageId = 'en';

export function isTranslationLanguageId(value: unknown): value is TranslationLanguageId {
	return TRANSLATION_LANGUAGE_OPTIONS.some((option) => option.id === value);
}

export function getTranslationLanguageLabelKey(language: TranslationLanguageId): MessageKey | null {
	return TRANSLATION_LANGUAGE_OPTIONS.find((option) => option.id === language)?.labelKey ?? null;
}

export type TranslationLanguagePair = `${TranslationLanguageId}-${TranslationLanguageId}`;

export type TranslationModelSpec = {
	model: string;
	// some Marian models need a sentence-leading target language token, which
	// transformers.js' fast tokenizer pipeline does not preserve on its own
	prefix?: string;
};

export const TRANSLATION_MODELS: Partial<Record<TranslationLanguagePair, TranslationModelSpec>> = {
	'tr-en': { model: 'Xenova/opus-mt-tr-en' },
	// Helsinki-NLP/opus-mt-en-trk translates into Turkic languages; >>tur<< picks Turkish
	'en-tr': { model: 'onnx-community/opus-mt-en-trk-ONNX', prefix: '>>tur<<' },
	'en-de': { model: 'Xenova/opus-mt-en-de' },
	'de-en': { model: 'Xenova/opus-mt-de-en' },
	'en-fr': { model: 'Xenova/opus-mt-en-fr' },
	'fr-en': { model: 'Xenova/opus-mt-fr-en' },
	'en-es': { model: 'Xenova/opus-mt-en-es' },
	'es-en': { model: 'Xenova/opus-mt-es-en' }
};

export function getTranslationModel(
	from: TranslationLanguageId,
	to: TranslationLanguageId
): TranslationModelSpec | null {
	if (from === to) return null;
	return TRANSLATION_MODELS[`${from}-${to}` as TranslationLanguagePair] ?? null;
}

const LANGUAGE_WORDS: Record<TranslationLanguageId, Set<string>> = {
	tr: new Set([
		've',
		'bir',
		'bu',
		'şu',
		'da',
		'de',
		'için',
		'ile',
		'çok',
		'ne',
		'nasıl',
		'nasılsın',
		'nasılsınız',
		'merhaba',
		'teşekkür',
		'teşekkürler',
		'bugün',
		'güzel',
		'iyi',
		'kötü',
		'var',
		'yok',
		'ben',
		'sen',
		'o',
		'biz',
		'siz',
		'hava',
		'daha',
		'kadar',
		'ama',
		'ancak',
		'hoş',
		'geldiniz',
		'geldin'
	]),
	en: new Set([
		'the',
		'and',
		'this',
		'that',
		'is',
		'are',
		'was',
		'were',
		'to',
		'of',
		'in',
		'it',
		'you',
		'we',
		'they',
		'he',
		'she',
		'i',
		'for',
		'with',
		'on',
		'at',
		'be',
		'have',
		'has',
		'not',
		'very',
		'nice',
		'good',
		'bad',
		'hello',
		'hi',
		'welcome',
		'thank',
		'thanks',
		'please',
		'how',
		'what',
		'where',
		'when',
		'today',
		'weather',
		'video',
		'editor',
		'captions',
		'translate'
	]),
	de: new Set([
		'der',
		'die',
		'das',
		'und',
		'ist',
		'nicht',
		'ich',
		'du',
		'er',
		'sie',
		'wir',
		'ihr',
		'ein',
		'für',
		'mit',
		'auf',
		'wie',
		'hallo',
		'danke',
		'heute',
		'wetter',
		'sehr',
		'schön',
		'willkommen',
		'bitte',
		'guten',
		'tag',
		'geht',
		'es'
	]),
	fr: new Set([
		'le',
		'la',
		'les',
		'des',
		'un',
		'une',
		'est',
		'sont',
		'je',
		'tu',
		'il',
		'elle',
		'nous',
		'vous',
		'pour',
		'dans',
		'avec',
		'sur',
		'pas',
		'ne',
		'bonjour',
		'merci',
		'comment',
		'aujourd',
		'hui',
		'très',
		'beau',
		'belle',
		'temps',
		'bienvenue',
		'vidéo',
		'sous',
		'titres'
	]),
	es: new Set([
		'el',
		'la',
		'los',
		'las',
		'un',
		'una',
		'unos',
		'unas',
		'que',
		'de',
		'en',
		'por',
		'para',
		'con',
		'es',
		'son',
		'estoy',
		'como',
		'cómo',
		'hola',
		'gracias',
		'hoy',
		'tiempo',
		'muy',
		'bien',
		'bueno',
		'buena',
		'bienvenido',
		'bienvenidos',
		'qué',
		'dónde',
		'cuándo',
		'vídeo',
		'subtítulos'
	])
};

const DISTINCTIVE_LETTERS: Partial<Record<TranslationLanguageId, RegExp>> = {
	tr: /[ğüşıöç]/g,
	de: /[äöüß]/g,
	fr: /[àâçéèêëîïôûùÿœ]/g,
	es: /[ñáéíóú¿¡]/g
};

// lightweight script/word heuristic used only when a caption track has no
// stored language, so translation can pick the right offline model
export function detectCaptionLanguage(texts: string[]): TranslationLanguageId | null {
	const text = texts.filter(Boolean).join(' ').toLowerCase();
	if (!text.trim()) return null;
	const tokens = text.match(/[a-z\u00c0-\u024f]+/g) ?? [];
	const scores: Record<TranslationLanguageId, number> = { tr: 0, en: 0, de: 0, fr: 0, es: 0 };
	for (const option of TRANSLATION_LANGUAGE_OPTIONS) {
		const language = option.id;
		const distinctivePattern = DISTINCTIVE_LETTERS[language];
		const distinctive = distinctivePattern ? (text.match(distinctivePattern)?.length ?? 0) : 0;
		scores[language] += distinctive * 3;
		for (const token of tokens) {
			if (LANGUAGE_WORDS[language].has(token)) scores[language] += 1;
		}
	}
	let best: TranslationLanguageId | null = null;
	let bestScore = 0;
	for (const option of TRANSLATION_LANGUAGE_OPTIONS) {
		const score = scores[option.id];
		if (score > bestScore) {
			best = option.id;
			bestScore = score;
		}
	}
	return bestScore > 0 ? best : null;
}
