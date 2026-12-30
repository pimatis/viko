/// <reference types="bun" />
import { describe, expect, test } from 'bun:test';
import {
	parseShortcutProfileImport,
	serializeShortcutProfile,
	shortcutProfileFileName
} from './shortcut-profile-io';

describe('shortcut profile export/import', () => {
	test('serializes a versioned profile document with a stable file name', () => {
		const json = serializeShortcutProfile('premiere', {
			split: { key: 'k', ctrlOrMeta: true },
			'zoom-in': { key: '=', keys: ['=', '+'] }
		});
		const parsed = JSON.parse(json);
		expect(parsed).toEqual({
			format: 'viko-shortcut-profile',
			version: 1,
			profileId: 'premiere',
			overrides: {
				split: { key: 'k', ctrlOrMeta: true },
				'zoom-in': { key: '=', keys: ['=', '+'] }
			}
		});
		expect(shortcutProfileFileName('final-cut')).toBe('viko-shortcuts-final-cut.json');
	});

	test('round-trips every supported shortcut modifier and alias key', () => {
		const overrides = {
			split: { key: 'k', ctrlOrMeta: true, shift: true },
			'trim-start': { key: '[', alt: true },
			'zoom-out': { key: '-', ctrl: true },
			'command-palette': { key: 'k', meta: true, alt: true }
		};
		const raw = serializeShortcutProfile('resolve', overrides);
		expect(parseShortcutProfileImport(raw)).toEqual({
			ok: true,
			profileId: 'resolve',
			overrides
		});
	});

	test('accepts an unmodified profile with an empty overrides map', () => {
		const raw = serializeShortcutProfile('viko', {});
		expect(parseShortcutProfileImport(raw)).toEqual({
			ok: true,
			profileId: 'viko',
			overrides: {}
		});
	});

	test('reports invalid JSON separately from wrong profile documents', () => {
		expect(parseShortcutProfileImport('{broken')).toEqual({
			ok: false,
			error: 'invalid-json'
		});
		expect(parseShortcutProfileImport('')).toEqual({ ok: false, error: 'invalid-json' });
		expect(parseShortcutProfileImport('[]')).toEqual({ ok: false, error: 'invalid-format' });
		expect(parseShortcutProfileImport('"viko"')).toEqual({
			ok: false,
			error: 'invalid-format'
		});
	});

	test('rejects documents with the wrong format, version, profile or overrides shape', () => {
		const base = {
			format: 'viko-shortcut-profile',
			version: 1,
			profileId: 'viko',
			overrides: {}
		};
		const invalidDocuments = [
			{ ...base, format: 'other-app-profile' },
			{ ...base, version: 2 },
			{ ...base, profileId: 'photoshop' },
			{ ...base, overrides: [] },
			{ ...base, overrides: 'split' },
			{ format: base.format, version: base.version, profileId: base.profileId }
		];
		for (const document of invalidDocuments) {
			expect(parseShortcutProfileImport(JSON.stringify(document))).toEqual({
				ok: false,
				error: 'invalid-format'
			});
		}
	});

	test('rejects unknown shortcut ids and malformed assignments instead of importing partially', () => {
		const base = {
			format: 'viko-shortcut-profile',
			version: 1,
			profileId: 'viko'
		};
		const invalidOverrides = [
			{ split: { key: 'k', ctrlOrMeta: true }, 'unknown-action': { key: 'x' } },
			{ split: { ctrl: true } },
			{ split: { key: '' } },
			{ split: null },
			{ split: 'k' }
		];
		for (const overrides of invalidOverrides) {
			expect(parseShortcutProfileImport(JSON.stringify({ ...base, overrides }))).toEqual({
				ok: false,
				error: 'invalid-override'
			});
		}
	});

	test('sanitizes imported assignments and ignores unknown fields', () => {
		const raw = JSON.stringify({
			format: 'viko-shortcut-profile',
			version: 1,
			profileId: 'premiere',
			importedFrom: 'another-machine',
			overrides: {
				split: { key: 'k', ctrlOrMeta: true, ctrl: 'yes', unknown: 1 },
				'zoom-in': { key: '=', keys: ['=', '', 7, '+'], shift: false }
			}
		});
		expect(parseShortcutProfileImport(raw)).toEqual({
			ok: true,
			profileId: 'premiere',
			overrides: {
				split: { key: 'k', ctrlOrMeta: true },
				'zoom-in': { key: '=', keys: ['=', '+'] }
			}
		});
	});
});
