/// <reference types="bun" />
import { describe, expect, test } from 'bun:test';
import {
	alignLayerToAnchor,
	applyCanvasAlignToClip,
	CANVAS_ALIGN_ANCHORS,
	getAnchorParts,
	type CanvasAlignAnchor
} from './canvas-align';
import {
	computeLayoutTransforms,
	PIP_MARGIN_RATIO,
	type LayoutAspect,
	type LayoutContentRect,
	type LayoutPresetId
} from './layouts';
import { getMediaFitRect } from './framing';
import type { Clip, Keyframe } from './timeline';

const FULL: LayoutContentRect = { x: 0, y: 0, width: 1, height: 1 };
const ASPECT_16_9: LayoutAspect = { width: 16, height: 9 };
const ASPECT_9_16: LayoutAspect = { width: 9, height: 16 };
const ASPECT_1_1: LayoutAspect = { width: 1, height: 1 };

function fitContent(media: LayoutAspect, project: LayoutAspect): LayoutContentRect {
	const rect = getMediaFitRect(media.width, media.height, project.width, project.height);
	return {
		x: rect.x / project.width,
		y: rect.y / project.height,
		width: rect.width / project.width,
		height: rect.height / project.height
	};
}

function expectPosition(
	actual: { x: number; y: number },
	expected: { x: number; y: number }
): void {
	expect(actual.x).toBeCloseTo(expected.x, 3);
	expect(actual.y).toBeCloseTo(expected.y, 3);
}

describe('canvas align helper', () => {
	test('exposes all nine anchors in 3x3 grid order', () => {
		expect(CANVAS_ALIGN_ANCHORS).toEqual([
			'top-left',
			'top',
			'top-right',
			'left',
			'center',
			'right',
			'bottom-left',
			'bottom',
			'bottom-right'
		]);
		expect(CANVAS_ALIGN_ANCHORS).toHaveLength(9);
	});

	test('scale 1 keeps the full-frame box on the canvas, so every anchor is centered', () => {
		for (const anchor of CANVAS_ALIGN_ANCHORS) {
			expectPosition(alignLayerToAnchor(anchor, { scale: 1, aspect: ASPECT_16_9, content: FULL }), {
				x: 50,
				y: 50
			});
		}
	});

	test('scale 0.5 yields the expected nine positions', () => {
		const expected: Record<CanvasAlignAnchor, { x: number; y: number }> = {
			'top-left': { x: 25, y: 25 },
			top: { x: 50, y: 25 },
			'top-right': { x: 75, y: 25 },
			left: { x: 25, y: 50 },
			center: { x: 50, y: 50 },
			right: { x: 75, y: 50 },
			'bottom-left': { x: 25, y: 75 },
			bottom: { x: 50, y: 75 },
			'bottom-right': { x: 75, y: 75 }
		};
		for (const anchor of CANVAS_ALIGN_ANCHORS) {
			expectPosition(
				alignLayerToAnchor(anchor, { scale: 0.5, aspect: ASPECT_16_9, content: FULL }),
				expected[anchor]
			);
		}
	});

	test('left align at scale 0.5 shifts the layer center by -25% and center anchor is 0 offset', () => {
		const left = alignLayerToAnchor('left', { scale: 0.5, aspect: ASPECT_16_9, content: FULL });
		const center = alignLayerToAnchor('center', {
			scale: 0.5,
			aspect: ASPECT_16_9,
			content: FULL
		});
		expect(left.x - 50).toBeCloseTo(-25, 6);
		expect(center.x - 50).toBe(0);
		expect(center.y - 50).toBe(0);
	});

	test('scale 0.3333 yields the expected nine positions', () => {
		const expectedX = { left: 16.665, center: 50, right: 83.335 };
		const expectedY = { top: 16.665, middle: 50, bottom: 83.335 };
		for (const anchor of CANVAS_ALIGN_ANCHORS) {
			const parts = getAnchorParts(anchor);
			expectPosition(
				alignLayerToAnchor(anchor, { scale: 0.3333, aspect: ASPECT_16_9, content: FULL }),
				{ x: expectedX[parts.horizontal], y: expectedY[parts.vertical] }
			);
		}
	});

	test('handles 16:9, 9:16 and 1:1 projects for an unrotated full frame', () => {
		for (const aspect of [ASPECT_16_9, ASPECT_9_16, ASPECT_1_1]) {
			expectPosition(alignLayerToAnchor('top-left', { scale: 0.5, aspect, content: FULL }), {
				x: 25,
				y: 25
			});
			expectPosition(alignLayerToAnchor('bottom-right', { scale: 0.5, aspect, content: FULL }), {
				x: 75,
				y: 75
			});
		}
	});

	test('rotated layers align by their axis-aligned box using the project aspect ratio', () => {
		// 16:9 frame rotated 90deg becomes a 9:16 box: width = 0.5 * 9/16, height = 0.5 * 16/9
		const inWide = alignLayerToAnchor('left', {
			scale: 0.5,
			rotation: 90,
			aspect: ASPECT_16_9,
			content: FULL
		});
		expect(inWide.x).toBeCloseTo(14.0625, 4);
		const wideTop = alignLayerToAnchor('top', {
			scale: 0.5,
			rotation: 90,
			aspect: ASPECT_16_9,
			content: FULL
		});
		expect(wideTop.y).toBeCloseTo(44.4444, 4);

		// in a 9:16 project the same 90deg rotation swaps the box dimensions
		const inTall = alignLayerToAnchor('left', {
			scale: 0.5,
			rotation: 90,
			aspect: ASPECT_9_16,
			content: FULL
		});
		expect(inTall.x).toBeCloseTo(44.4444, 4);
		const tallTop = alignLayerToAnchor('top', {
			scale: 0.5,
			rotation: 90,
			aspect: ASPECT_9_16,
			content: FULL
		});
		expect(tallTop.y).toBeCloseTo(14.0625, 4);

		// square stays symmetric at any 90deg rotation
		const square = alignLayerToAnchor('top-left', {
			scale: 0.5,
			rotation: 90,
			aspect: ASPECT_1_1,
			content: FULL
		});
		expectPosition(square, { x: 25, y: 25 });

		// 45deg rotation expands the AABB in a square frame
		const diagonal = alignLayerToAnchor('left', {
			scale: 0.5,
			rotation: 45,
			aspect: ASPECT_1_1,
			content: FULL
		});
		expect(diagonal.x).toBeCloseTo(0.5 * (0.5 * Math.SQRT1_2 + 0.5 * Math.SQRT1_2) * 100, 3);
	});

	test('letterboxed content aligns its visible media edge, consistent with layouts.ts', () => {
		// 9:16 media inside a 16:9 frame: visible width = 9/16 of the frame height / project ratio
		const content = fitContent({ width: 9, height: 16 }, ASPECT_16_9);
		expect(content.width).toBeCloseTo(0.31640625, 8);
		expect(content.height).toBeCloseTo(1, 8);

		const left = alignLayerToAnchor('left', {
			scale: 0.5,
			aspect: ASPECT_16_9,
			content
		});
		expect(left.x).toBeCloseTo(7.9102, 4);
		const right = alignLayerToAnchor('right', {
			scale: 0.5,
			aspect: ASPECT_16_9,
			content
		});
		expect(right.x).toBeCloseTo(92.0898, 4);
		const top = alignLayerToAnchor('top', {
			scale: 0.5,
			aspect: ASPECT_16_9,
			content
		});
		expect(top.y).toBeCloseTo(25, 4);
	});

	test('matches half-frame layout presets (layouts.ts) for full-frame content', () => {
		const cases: {
			preset: LayoutPresetId;
			axis: 'x' | 'y';
			anchor: CanvasAlignAnchor;
		}[] = [
			{ preset: 'left-half', axis: 'x', anchor: 'left' },
			{ preset: 'right-half', axis: 'x', anchor: 'right' },
			{ preset: 'top-half', axis: 'y', anchor: 'top' },
			{ preset: 'bottom-half', axis: 'y', anchor: 'bottom' }
		];
		for (const aspect of [ASPECT_16_9, ASPECT_9_16, ASPECT_1_1]) {
			for (const { preset, axis, anchor } of cases) {
				const layout = computeLayoutTransforms(preset, aspect, 1, [FULL]);
				expect(layout).not.toBeNull();
				if (!layout) continue;
				const aligned = alignLayerToAnchor(anchor, {
					scale: layout[0].scale,
					aspect,
					content: FULL
				});
				if (axis === 'x') {
					expect(layout[0].x).toBeCloseTo(aligned.x, 4);
					expect(layout[0].y).toBe(50);
				} else {
					expect(layout[0].y).toBeCloseTo(aligned.y, 4);
					expect(layout[0].x).toBe(50);
				}
			}
		}
	});

	test('matches corner PIP presets once the PIP margin is added back', () => {
		const corners: { preset: LayoutPresetId; anchor: CanvasAlignAnchor }[] = [
			{ preset: 'pip-top-left', anchor: 'top-left' },
			{ preset: 'pip-top-right', anchor: 'top-right' },
			{ preset: 'pip-bottom-left', anchor: 'bottom-left' },
			{ preset: 'pip-bottom-right', anchor: 'bottom-right' }
		];
		for (const aspect of [ASPECT_16_9, ASPECT_9_16]) {
			const contents = [
				FULL,
				fitContent(
					aspect === ASPECT_16_9 ? { width: 9, height: 16 } : { width: 16, height: 9 },
					aspect
				)
			];
			const shortSide = Math.min(aspect.width, aspect.height);
			const marginX = (shortSide / aspect.width) * PIP_MARGIN_RATIO * 100;
			const marginY = (shortSide / aspect.height) * PIP_MARGIN_RATIO * 100;
			for (const content of contents) {
				for (const { preset, anchor } of corners) {
					const layout = computeLayoutTransforms(preset, aspect, 1, [content]);
					expect(layout).not.toBeNull();
					if (!layout) continue;
					const aligned = alignLayerToAnchor(anchor, {
						scale: layout[0].scale,
						rotation: layout[0].rotation,
						aspect,
						content
					});
					// left/top anchors shift inward by the margin; right/bottom mirror it
					const expectedX = anchor.endsWith('right') ? aligned.x - marginX : aligned.x + marginX;
					const expectedY = anchor.startsWith('bottom') ? aligned.y - marginY : aligned.y + marginY;
					// layouts.ts rounds the returned scale to 4 decimals, so allow a tiny drift
					expect(Math.abs(expectedX - layout[0].x)).toBeLessThan(0.01);
					expect(Math.abs(expectedY - layout[0].y)).toBeLessThan(0.01);
				}
			}
		}
	});

	test('non-positive or invalid scale falls back to a safe scale of 1', () => {
		for (const scale of [0, -0.5, Number.NaN, Number.POSITIVE_INFINITY]) {
			expectPosition(alignLayerToAnchor('left', { scale, aspect: ASPECT_16_9, content: FULL }), {
				x: 50,
				y: 50
			});
			expectPosition(
				alignLayerToAnchor('bottom-right', { scale, rotation: 30, aspect: ASPECT_16_9 }),
				alignLayerToAnchor('bottom-right', { scale: 1, rotation: 30, aspect: ASPECT_16_9 })
			);
		}
	});

	test('invalid rotation, aspect and content values fall back safely', () => {
		const withBadRotation = alignLayerToAnchor('top-left', {
			scale: 0.5,
			rotation: Number.NaN,
			aspect: { width: 0, height: -1 },
			content: { x: Number.NaN, y: 0, width: 0, height: Number.NaN }
		});
		expectPosition(withBadRotation, { x: 25, y: 25 });
	});
});

describe('applyCanvasAlignToClip', () => {
	const keyframes: Keyframe[] = [
		{ id: 'kf-x-1', property: 'x', time: 0, value: 10, easing: 'linear' },
		{ id: 'kf-x-2', property: 'x', time: 1, value: 90, easing: 'linear' }
	];

	function makeClip(overrides: Partial<Clip> = {}): Clip {
		return {
			id: 'clip-1',
			name: 'Clip',
			startTime: 0,
			duration: 2,
			assetId: 'asset-1',
			sourceStart: 0,
			sourceDuration: 2,
			speed: 1,
			...overrides
		};
	}

	test('updates base x/y while preserving existing keyframes and other transform fields', () => {
		const clip = makeClip({
			visualTransform: {
				x: 50,
				y: 50,
				scale: 0.5,
				rotation: 15,
				flipX: true,
				flipY: false,
				blendMode: 'screen'
			},
			keyframes
		});

		const aligned = applyCanvasAlignToClip(clip, { x: 25, y: 75 });
		expect(aligned.visualTransform).toMatchObject({
			x: 25,
			y: 75,
			scale: 0.5,
			rotation: 15,
			flipX: true,
			flipY: false,
			blendMode: 'screen'
		});
		// keyframes stay byte-for-byte identical so animations are not disturbed
		expect(aligned.keyframes).toEqual(keyframes);
		expect(aligned.keyframes?.[0]).toBe(clip.keyframes?.[0]);
	});

	test('returns the same clip when the base position already matches', () => {
		const clip = makeClip({
			visualTransform: {
				x: 25,
				y: 75,
				scale: 0.5,
				rotation: 0,
				flipX: false,
				flipY: false,
				blendMode: 'normal'
			}
		});
		const result = applyCanvasAlignToClip(clip, { x: 25, y: 75 });
		expect(result).toBe(clip);
	});
});
