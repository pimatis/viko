import { en, type MessageKey } from './en';
import { tr } from './tr';
import { browser } from '$app/environment';

export type { MessageKey };

export type Locale = 'en' | 'tr';

const STORAGE_KEY = 'viko:locale';
const DEV = import.meta.env.DEV;

const catalogs: Record<Locale, Record<string, string>> = { en, tr };

function isLocale(value: unknown): value is Locale {
	return value === 'en' || value === 'tr';
}

function readStored(): Locale | null {
	if (!browser) return null;
	try {
		const stored = window.localStorage.getItem(STORAGE_KEY);
		return isLocale(stored) ? stored : null;
	} catch {
		return null;
	}
}

function detectFromBrowser(): Locale {
	if (!browser) return 'en';
	const languages = navigator.languages?.length ? navigator.languages : [navigator.language];
	for (const language of languages) {
		if (!language) continue;
		const base = language.toLowerCase().split('-')[0];
		if (base === 'tr') return 'tr';
		if (base === 'en') return 'en';
	}
	return 'en';
}

// The prerendered HTML is English. The stored choice is read synchronously at
// module load in the browser (before the first client render), so a Turkish
// visitor never sees an English frame and no state is written from a template.
let current = $state<Locale>(readStored() ?? detectFromBrowser());

function applyLocale(locale: Locale) {
	current = locale;
	if (typeof document !== 'undefined') {
		document.documentElement.lang = locale;
	}
}

if (typeof document !== 'undefined') {
	document.documentElement.lang = current;
}

/** Current locale. Reactive: read it in a component to re-render on change. */
export const i18n = {
	get locale(): Locale {
		return current;
	},
	get languages(): { id: Locale; label: string }[] {
		return [
			{ id: 'en', label: 'English' },
			{ id: 'tr', label: 'Türkçe' }
		];
	}
};

let initialized = false;

/** Runs once (editor page onMount). The locale is already resolved at load. */
function ensureInit() {
	if (initialized) return;
	initialized = true;
}

export function setLocale(locale: Locale) {
	initialized = true;
	applyLocale(locale);
	try {
		window.localStorage.setItem(STORAGE_KEY, locale);
	} catch {
		// private mode: the choice holds for this session only
	}
}

/**
 * Translate a key. Missing keys fall back to the English text in development,
 * so a gap shows readable text instead of a key path.
 */
export function t(key: MessageKey, params?: Record<string, string | number>): string {
	ensureInit();
	let text = catalogs[current]?.[key] ?? en[key];
	if (text === undefined) {
		if (DEV) console.warn(`[i18n] missing "${current}" message for "${key}"`);
		text = key;
	}
	if (!params) return text;
	return text.replace(/\{(\w+)\}/g, (match, name: string) => {
		const value = params[name];
		return value === undefined ? match : String(value);
	});
}
