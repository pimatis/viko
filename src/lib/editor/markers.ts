import type { Marker } from './timeline';

// project files keep at most this many label characters
export const MAX_MARKER_LABEL_LENGTH = 100;

/** trimmed marker label, capped to the length a project file keeps */
export function normalizeMarkerLabel(label: string): string {
	return label.trim().slice(0, MAX_MARKER_LABEL_LENGTH);
}

/** markers in time order; equal times keep their existing relative order */
export function sortMarkers(markers: readonly Marker[]): Marker[] {
	return [...markers].sort((left, right) => left.time - right.time);
}

/** label shown in the marker panel; unnamed markers get a numbered fallback */
export function getMarkerLabel(marker: Marker, index: number, fallbackBase: string): string {
	const label = normalizeMarkerLabel(marker.label);
	return label || `${fallbackBase} ${index + 1}`;
}

/** first numbered fallback name not already used by a marker */
export function nextMarkerLabel(markers: readonly Marker[], fallbackBase: string): string {
	const used = new Set(markers.map((marker) => normalizeMarkerLabel(marker.label)));
	let number = 1;
	while (used.has(`${fallbackBase} ${number}`)) number += 1;
	return `${fallbackBase} ${number}`;
}

/** custom name when given, otherwise the next unique fallback name */
export function resolveMarkerLabel(
	markers: readonly Marker[],
	fallbackBase: string,
	label: string
): string {
	const normalized = normalizeMarkerLabel(label);
	return normalized || nextMarkerLabel(markers, fallbackBase);
}
