import type { ShortcutSpec } from './types';
import { t } from '$lib/i18n/index.svelte';

type KeyLabel = () => string;

const KEY_LABELS: Record<string, KeyLabel> = {
	' ': () => t('spaceKey'),
	enter: () => t('enterKey'),
	escape: () => t('escKey'),
	tab: () => t('tabKey'),
	backspace: () => t('backspaceKey'),
	delete: () => t('delete'),
	arrowup: () => t('arrowUp'),
	arrowdown: () => t('arrowDown'),
	arrowleft: () => t('arrowLeft'),
	arrowright: () => t('arrowRight'),
	home: () => t('homeKey'),
	end: () => t('end'),
	pageup: () => t('pageUp'),
	pagedown: () => t('pageDown')
};

const ARROW_SYMBOLS: Record<string, string> = {
	arrowup: '\u2191',
	arrowdown: '\u2193',
	arrowleft: '\u2190',
	arrowright: '\u2192'
};

let platform: string | null = null;

export function isMacOS(): boolean {
	if (platform === null) {
		platform =
			typeof navigator !== 'undefined' &&
			/Mac|iPhone|iPad|iPod/.test(navigator.platform || navigator.userAgent)
				? 'mac'
				: 'other';
	}
	return platform === 'mac';
}

export function normalizeKey(key: string): string {
	const normalized = key.toLocaleLowerCase();
	return normalized === ' ' ? ' ' : normalized.trim();
}

export function keyLabel(key: string): string {
	const normalized = normalizeKey(key);
	if (normalized === '+' || normalized === '-') {
		if (isMacOS()) return normalized;
		return normalized === '+' ? t('plusKey') : t('minusKey');
	}
	const arrow = ARROW_SYMBOLS[normalized];
	if (arrow && isMacOS()) return arrow;
	const label = KEY_LABELS[normalized];
	if (label) return label();
	if (normalized.length === 1) return normalized.toUpperCase();
	return normalized.charAt(0).toUpperCase() + normalized.slice(1);
}

export function formatShortcut(spec: ShortcutSpec): string {
	const mac = isMacOS();
	const keys: string[] = [];

	if (mac) {
		if (spec.ctrlOrMeta || spec.meta) keys.push('\u2318');
		if (spec.ctrl) keys.push('\u2303');
		if (spec.alt) keys.push('\u2325');
		if (spec.shift) keys.push('\u21e7');
		return [...keys, keyLabel(spec.key)].join('');
	}

	if (spec.ctrlOrMeta || spec.ctrl) keys.push('Ctrl');
	if (spec.meta) keys.push('Meta');
	if (spec.alt) keys.push('Alt');
	if (spec.shift) keys.push('Shift');
	return [...keys, keyLabel(spec.key)].join('+');
}

export function shortcutFromEvent(event: KeyboardEvent): ShortcutSpec | null {
	const rawKey = event.key;
	if (!rawKey) return null;
	const normalized = normalizeKey(rawKey);
	if (!normalized) return null;
	if (['control', 'shift', 'alt', 'meta', 'os', 'dead', 'unidentified'].includes(normalized)) {
		return null;
	}

	const spec: ShortcutSpec = { key: normalized };
	if (event.ctrlKey || event.metaKey) spec.ctrlOrMeta = true;
	if (event.altKey) spec.alt = true;
	// '+' needs Shift on most layouts, so it is matched as a shifted symbol
	const shiftedSymbol = rawKey === '+' && event.shiftKey;
	if (event.shiftKey && !shiftedSymbol) spec.shift = true;
	return spec;
}

export function matchesShortcut(event: KeyboardEvent, spec: ShortcutSpec): boolean {
	const matchesKey = (spec.keys ?? [spec.key]).some(
		(key) => normalizeKey(key) === normalizeKey(event.key)
	);
	if (!matchesKey) return false;

	const ctrl = event.ctrlKey;
	const meta = event.metaKey;
	const alt = event.altKey;
	const shift = event.shiftKey;

	// every modifier is matched exactly: an undeclared modifier must be up, so
	// Ctrl+B does not swallow Ctrl+Shift+B (or any other modified variant)
	const ctrlMatches = spec.ctrlOrMeta
		? ctrl !== meta
		: spec.ctrl === true
			? ctrl && !meta
			: spec.meta === true
				? meta && !ctrl
				: !ctrl && !meta;
	if (!ctrlMatches) return false;
	if (alt !== (spec.alt === true)) return false;
	if (shift !== (spec.shift === true)) {
		// shifted symbols such as '+' are typed with Shift even when the binding
		// does not declare it (Ctrl+= and Ctrl+Shift+= both mean zoom in)
		const shiftedSymbol = shift && !spec.shift && (spec.keys ?? [spec.key]).some(
			(key) => normalizeKey(key) === '+'
		);
		if (!shiftedSymbol) return false;
	}
	return true;
}
