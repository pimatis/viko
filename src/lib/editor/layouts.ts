import type { MessageKey } from '$lib/i18n/en';

export type LayoutAspect = { width: number; height: number };

export type LayoutPresetId =
	| 'full'
	| 'left-half'
	| 'right-half'
	| 'top-half'
	| 'bottom-half'
	| 'pip-center'
	| 'pip-top-left'
	| 'pip-top-right'
	| 'pip-bottom-left'
	| 'pip-bottom-right'
	| 'columns-2'
	| 'rows-2'
	| 'grid-3'
	| 'grid-4';

export type LayoutPresetCategory = 'single' | 'multi';

export type LayoutCell = {
	/** left edge as a fraction of the frame width */
	x: number;
	/** top edge as a fraction of the frame height */
	y: number;
	width: number;
	height: number;
};

export type LayoutTransform = {
	/** frame-percentage centre X, matching VisualTransform.x */
	x: number;
	/** frame-percentage centre Y, matching VisualTransform.y */
	y: number;
	scale: number;
	rotation: number;
};

/** visible media rectangle at scale 1, as frame fractions (top-left origin) */
export type LayoutContentRect = {
	x: number;
	y: number;
	width: number;
	height: number;
};

const FULL_FRAME_CONTENT: LayoutContentRect = { x: 0, y: 0, width: 1, height: 1 };

export type LayoutPreset = {
	id: LayoutPresetId;
	labelKey: MessageKey;
	category: LayoutPresetCategory;
	clipCount: number;
	cells: LayoutCell[];
};

export const PIP_SCALE = 1 / 3;
/** corner PIP margin as a share of the frame's shorter side */
export const PIP_MARGIN_RATIO = 0.04;

const PRESET_DEFS: {
	id: LayoutPresetId;
	labelKey: MessageKey;
	category: LayoutPresetCategory;
	clipCount: number;
}[] = [
	{ id: 'full', labelKey: 'layoutFull', category: 'single', clipCount: 1 },
	{ id: 'left-half', labelKey: 'layoutLeftHalf', category: 'single', clipCount: 1 },
	{ id: 'right-half', labelKey: 'layoutRightHalf', category: 'single', clipCount: 1 },
	{ id: 'top-half', labelKey: 'layoutTopHalf', category: 'single', clipCount: 1 },
	{ id: 'bottom-half', labelKey: 'layoutBottomHalf', category: 'single', clipCount: 1 },
	{ id: 'pip-top-left', labelKey: 'layoutPipTopLeft', category: 'single', clipCount: 1 },
	{ id: 'pip-top-right', labelKey: 'layoutPipTopRight', category: 'single', clipCount: 1 },
	{ id: 'pip-bottom-left', labelKey: 'layoutPipBottomLeft', category: 'single', clipCount: 1 },
	{ id: 'pip-bottom-right', labelKey: 'layoutPipBottomRight', category: 'single', clipCount: 1 },
	{ id: 'pip-center', labelKey: 'layoutPipCenter', category: 'single', clipCount: 1 },
	{ id: 'columns-2', labelKey: 'layoutColumns2', category: 'multi', clipCount: 2 },
	{ id: 'rows-2', labelKey: 'layoutRows2', category: 'multi', clipCount: 2 },
	{ id: 'grid-3', labelKey: 'layoutGrid3', category: 'multi', clipCount: 3 },
	{ id: 'grid-4', labelKey: 'layoutGrid4', category: 'multi', clipCount: 4 }
];

function safeAspect(aspect: LayoutAspect): LayoutAspect {
	const width = Number.isFinite(aspect.width) && aspect.width > 0 ? aspect.width : 16;
	const height = Number.isFinite(aspect.height) && aspect.height > 0 ? aspect.height : 9;
	return { width, height };
}

function makeGridCells(rows: number, cols: number): LayoutCell[] {
	const cells: LayoutCell[] = [];
	for (let row = 0; row < rows; row += 1) {
		for (let col = 0; col < cols; col += 1) {
			cells.push({
				x: col / cols,
				y: row / rows,
				width: 1 / cols,
				height: 1 / rows
			});
		}
	}
	return cells;
}

// equal pixel margins on every side: the margin is a share of the shorter side,
// converted into separate frame-width and frame-height fractions
function getPipMargins(aspect: LayoutAspect): { x: number; y: number } {
	const { width, height } = safeAspect(aspect);
	const shortSide = Math.min(width, height);
	return {
		x: (shortSide / width) * PIP_MARGIN_RATIO,
		y: (shortSide / height) * PIP_MARGIN_RATIO
	};
}

function getPresetCells(presetId: LayoutPresetId, aspect: LayoutAspect): LayoutCell[] | null {
	const safe = safeAspect(aspect);
	switch (presetId) {
		case 'full':
			return [{ x: 0, y: 0, width: 1, height: 1 }];
		case 'left-half':
			return [{ x: 0, y: 0, width: 0.5, height: 1 }];
		case 'right-half':
			return [{ x: 0.5, y: 0, width: 0.5, height: 1 }];
		case 'top-half':
			return [{ x: 0, y: 0, width: 1, height: 0.5 }];
		case 'bottom-half':
			return [{ x: 0, y: 0.5, width: 1, height: 0.5 }];
		case 'pip-center':
			return [
				{
					x: (1 - PIP_SCALE) / 2,
					y: (1 - PIP_SCALE) / 2,
					width: PIP_SCALE,
					height: PIP_SCALE
				}
			];
		case 'pip-top-left':
		case 'pip-top-right':
		case 'pip-bottom-left':
		case 'pip-bottom-right': {
			const margin = getPipMargins(safe);
			const left = margin.x;
			const right = 1 - margin.x - PIP_SCALE;
			const top = margin.y;
			const bottom = 1 - margin.y - PIP_SCALE;
			const x = presetId.endsWith('left') ? left : right;
			const y = presetId.startsWith('top') ? top : bottom;
			return [{ x, y, width: PIP_SCALE, height: PIP_SCALE }];
		}
		case 'columns-2':
			return makeGridCells(1, 2);
		case 'rows-2':
			return makeGridCells(2, 1);
		case 'grid-3':
			return safe.height > safe.width ? makeGridCells(3, 1) : makeGridCells(1, 3);
		case 'grid-4':
			return makeGridCells(2, 2);
	}
}

function roundValue(value: number): number {
	return Math.round(value * 10000) / 10000;
}

function normalizeContent(content: LayoutContentRect | undefined): LayoutContentRect {
	if (!content) return FULL_FRAME_CONTENT;
	const width = Number.isFinite(content.width) && content.width > 0 ? content.width : 1;
	const height = Number.isFinite(content.height) && content.height > 0 ? content.height : 1;
	return {
		x: Number.isFinite(content.x) ? content.x : 0,
		y: Number.isFinite(content.y) ? content.y : 0,
		width,
		height
	};
}

function isCornerPip(presetId: LayoutPresetId): boolean {
	return (
		presetId === 'pip-top-left' ||
		presetId === 'pip-top-right' ||
		presetId === 'pip-bottom-left' ||
		presetId === 'pip-bottom-right'
	);
}

// keeps the visible media centre at targetCentre while accounting for framing
// offsets inside the transformed layer
function transformForContent(
	content: LayoutContentRect,
	scale: number,
	targetCenterX: number,
	targetCenterY: number
): LayoutTransform {
	const contentCenterX = content.x + content.width / 2;
	const contentCenterY = content.y + content.height / 2;
	return {
		x: roundValue((targetCenterX - (contentCenterX - 0.5) * scale) * 100),
		y: roundValue((targetCenterY - (contentCenterY - 0.5) * scale) * 100),
		scale: roundValue(scale),
		rotation: 0
	};
}

function cellToTransform(
	presetId: LayoutPresetId,
	cell: LayoutCell,
	content: LayoutContentRect,
	aspect: LayoutAspect
): LayoutTransform {
	const scale = Math.min(cell.width / content.width, cell.height / content.height);
	if (!isCornerPip(presetId)) {
		return transformForContent(content, scale, cell.x + cell.width / 2, cell.y + cell.height / 2);
	}
	// corner PIP anchors the visible media edge to the margin, not the empty
	// letterboxed layer box, so mismatched media aspects still sit in the corner
	const margins = getPipMargins(aspect);
	const visibleWidth = content.width * scale;
	const visibleHeight = content.height * scale;
	const centerX = presetId.endsWith('left')
		? margins.x + visibleWidth / 2
		: 1 - margins.x - visibleWidth / 2;
	const centerY = presetId.startsWith('pip-top')
		? margins.y + visibleHeight / 2
		: 1 - margins.y - visibleHeight / 2;
	return transformForContent(content, scale, centerX, centerY);
}

export function getLayoutPresets(aspect: LayoutAspect): LayoutPreset[] {
	return PRESET_DEFS.map((def) => ({
		...def,
		cells: getPresetCells(def.id, aspect) ?? []
	}));
}

/** presets that fit the selected visual clip count (1 clip: single layouts, 2-4: grids) */
export function getRecommendedLayoutPresets(
	aspect: LayoutAspect,
	selectedClipCount: number
): LayoutPreset[] {
	if (!Number.isInteger(selectedClipCount) || selectedClipCount < 1 || selectedClipCount > 4)
		return [];
	return getLayoutPresets(aspect).filter((preset) => preset.clipCount === selectedClipCount);
}

/**
 * Transforms for each clip in timeline order. contents describes each clip's
 * visible media rectangle at scale 1 (defaults to the full frame). Returns null
 * when the preset is unknown or the clip count does not match its cells.
 */
export function computeLayoutTransforms(
	presetId: LayoutPresetId,
	aspect: LayoutAspect,
	clipCount: number,
	contents?: LayoutContentRect[]
): LayoutTransform[] | null {
	const def = PRESET_DEFS.find((preset) => preset.id === presetId);
	if (!def || def.clipCount !== clipCount) return null;
	const cells = getPresetCells(presetId, aspect);
	if (!cells || cells.length !== clipCount) return null;
	if (presetId === 'full') {
		return cells.map(() => ({ x: 50, y: 50, scale: 1, rotation: 0 }));
	}
	const safe = safeAspect(aspect);
	return cells.map((cell, index) =>
		cellToTransform(presetId, cell, normalizeContent(contents?.[index]), safe)
	);
}
