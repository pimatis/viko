import { describe, expect, test } from 'bun:test';
import {
	getMarkerLabel,
	MAX_MARKER_LABEL_LENGTH,
	nextMarkerLabel,
	normalizeMarkerLabel,
	resolveMarkerLabel,
	sortMarkers
} from './markers';
import type { Marker } from './timeline';

function marker(id: string, time: number, label = ''): Marker {
	return { id, time, label, color: '#ef4444' };
}

describe('sortMarkers', () => {
	test('orders markers by time without mutating the input', () => {
		const markers = [marker('late', 8), marker('early', 1.5), marker('middle', 4)];
		const sorted = sortMarkers(markers);

		expect(sorted.map((entry) => entry.id)).toEqual(['early', 'middle', 'late']);
		expect(markers.map((entry) => entry.id)).toEqual(['late', 'early', 'middle']);
	});

	test('keeps the existing order for markers at the same time', () => {
		const sorted = sortMarkers([
			marker('first', 3),
			marker('second', 3),
			marker('earlier', 1),
			marker('third', 3)
		]);

		expect(sorted.map((entry) => entry.id)).toEqual(['earlier', 'first', 'second', 'third']);
	});

	test('returns an empty list for no markers', () => {
		expect(sortMarkers([])).toEqual([]);
	});
});

describe('marker labels', () => {
	test('normalizeMarkerLabel trims outer whitespace and caps the length', () => {
		expect(normalizeMarkerLabel('  Intro  ')).toBe('Intro');
		expect(normalizeMarkerLabel('   ')).toBe('');

		const long = 'x'.repeat(MAX_MARKER_LABEL_LENGTH + 25);
		expect(normalizeMarkerLabel(long)).toHaveLength(MAX_MARKER_LABEL_LENGTH);
	});

	test('getMarkerLabel trims named markers and numbers blank ones', () => {
		expect(getMarkerLabel(marker('a', 0, '  Opening  '), 0, 'Marker')).toBe('Opening');
		expect(getMarkerLabel(marker('b', 1, '   '), 1, 'Marker')).toBe('Marker 2');
	});

	test('nextMarkerLabel skips fallback names already taken', () => {
		const markers = [marker('a', 0, 'Marker 1'), marker('b', 2, ' Marker 3 ')];

		expect(nextMarkerLabel(markers, 'Marker')).toBe('Marker 2');
		expect(nextMarkerLabel([...markers, marker('c', 4, 'Marker 2')], 'Marker')).toBe('Marker 4');
	});

	test('nextMarkerLabel uses the localized base and ignores blank labels', () => {
		expect(nextMarkerLabel([marker('a', 0, '')], 'İşaret')).toBe('İşaret 1');
		expect(nextMarkerLabel([marker('a', 0, 'İşaret 1')], 'İşaret')).toBe('İşaret 2');
	});

	test('resolveMarkerLabel prefers a custom name and falls back only when blank', () => {
		const markers = [marker('a', 0, 'Intro')];

		expect(resolveMarkerLabel(markers, 'Marker', '  Credits  ')).toBe('Credits');
		expect(resolveMarkerLabel(markers, 'Marker', '   ')).toBe('Marker 1');
		expect(resolveMarkerLabel([marker('a', 0, 'Marker 1')], 'Marker', '')).toBe('Marker 2');
	});
});
