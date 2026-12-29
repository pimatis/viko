export type EditorTool = 'select' | 'razor' | 'hand' | 'text' | 'slip' | 'rolling' | 'slide';

export const MIN_TIMELINE_ZOOM = 10;
export const MAX_TIMELINE_ZOOM = 200;
export const TIMELINE_ZOOM_STEP = 10;
// timeline zoom 100 maps to 50 pixels per second
export const TIMELINE_PIXELS_PER_SECOND_PER_ZOOM = 0.5;

export function clampTimelineZoom(zoom: number): number {
	return Math.min(MAX_TIMELINE_ZOOM, Math.max(MIN_TIMELINE_ZOOM, zoom));
}
