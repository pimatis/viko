/// <reference types="bun" />
import { describe, expect, test } from 'bun:test';
import {
	buildMinimapBlocks,
	clampScrollLeft,
	getMinimapLane,
	getMinimapLaneCount,
	MAX_MINIMAP_LANES,
	MINIMAP_CLIP_TONES,
	minimapClickScrollLeft,
	minimapDragScrollLeft,
	minimapXToTime,
	projectMinimapBlock,
	projectMinimapWindow,
	resolveMinimapClipColor,
	timeToMinimapX,
	type MinimapTrackLike
} from './timeline-minimap';

function track(id: string, type: string, clips: MinimapTrackLike['clips']): MinimapTrackLike {
	return { id, type, clips };
}

function clip(
	id: string,
	startTime: number,
	duration: number,
	extra: Partial<MinimapTrackLike['clips'][number]> = {}
) {
	return { id, startTime, duration, ...extra };
}

describe('minimap projection basics', () => {
	test('maps times and pixels with clamping on both ends', () => {
		expect(timeToMinimapX(0, 60, 300)).toBe(0);
		expect(timeToMinimapX(30, 60, 300)).toBe(150);
		expect(timeToMinimapX(60, 60, 300)).toBe(300);
		expect(timeToMinimapX(-5, 60, 300)).toBe(0);
		expect(timeToMinimapX(120, 60, 300)).toBe(300);

		expect(minimapXToTime(0, 60, 300)).toBe(0);
		expect(minimapXToTime(150, 60, 300)).toBe(30);
		expect(minimapXToTime(300, 60, 300)).toBe(60);
		expect(minimapXToTime(-20, 60, 300)).toBe(0);
		expect(minimapXToTime(999, 60, 300)).toBe(60);

		expect(minimapXToTime(timeToMinimapX(17.25, 60, 480), 60, 480)).toBeCloseTo(17.25, 8);
	});

	test('invalid spans collapse to zero instead of NaN', () => {
		expect(timeToMinimapX(10, 0, 300)).toBe(0);
		expect(timeToMinimapX(10, 60, 0)).toBe(0);
		expect(minimapXToTime(100, 0, 300)).toBe(0);
		expect(minimapXToTime(100, 60, 0)).toBe(0);
		expect(timeToMinimapX(Number.NaN, 60, 300)).toBe(0);
		expect(minimapXToTime(Number.POSITIVE_INFINITY, 60, 300)).toBe(0);
	});
});

describe('minimap blocks', () => {
	test('empty timeline and tracks without clips produce no blocks or lanes', () => {
		expect(getMinimapLaneCount(0)).toBe(0);
		expect(getMinimapLaneCount(-3)).toBe(0);
		expect(buildMinimapBlocks([], 60, 300)).toEqual([]);
		expect(buildMinimapBlocks([track('t1', 'video', [])], 60, 300)).toEqual([]);
	});

	test('single clip maps to the proportional block', () => {
		const blocks = buildMinimapBlocks(
			[track('t1', 'video', [clip('c1', 10, 20)])],
			60,
			300
		);
		expect(blocks).toHaveLength(1);
		expect(blocks[0]).toMatchObject({
			clipId: 'c1',
			trackId: 't1',
			trackIndex: 0,
			lane: 0,
			startTime: 10,
			endTime: 30,
			clipped: false
		});
		expect(blocks[0].left).toBeCloseTo(50, 8);
		expect(blocks[0].width).toBeCloseTo(100, 8);
	});

	test('clips beyond the span are cropped or dropped', () => {
		const ending = projectMinimapBlock(
			clip('late', 50, 20),
			{ totalDuration: 60, minimapWidth: 300, trackId: 't', trackIndex: 0, trackCount: 1, color: '#fff' }
		);
		expect(ending).not.toBeNull();
		expect(ending?.left).toBeCloseTo(250, 8);
		expect(ending?.width).toBeCloseTo(50, 8);
		expect(ending?.endTime).toBe(60);
		expect(ending?.clipped).toBe(true);

		const starting = projectMinimapBlock(
			clip('early', -10, 20),
			{ totalDuration: 60, minimapWidth: 300, trackId: 't', trackIndex: 0, trackCount: 1, color: '#fff' }
		);
		expect(starting?.left).toBe(0);
		expect(starting?.width).toBeCloseTo(50, 8);
		expect(starting?.clipped).toBe(true);

		expect(
			projectMinimapBlock(
				clip('after', 60, 5),
				{ totalDuration: 60, minimapWidth: 300, trackId: 't', trackIndex: 0, trackCount: 1, color: '#fff' }
			)
		).toBeNull();
		expect(
			projectMinimapBlock(
				clip('before', -5, 5),
				{ totalDuration: 60, minimapWidth: 300, trackId: 't', trackIndex: 0, trackCount: 1, color: '#fff' }
			)
		).toBeNull();
		expect(
			projectMinimapBlock(
				clip('zero', 10, 0),
				{ totalDuration: 60, minimapWidth: 300, trackId: 't', trackIndex: 0, trackCount: 1, color: '#fff' }
			)
		).toBeNull();
	});

	test('many tracks share at most five lanes', () => {
		const tracks: MinimapTrackLike[] = Array.from({ length: 7 }, (_, index) =>
			track(`t${index}`, index === 1 ? 'audio' : 'video', [
				clip(`c${index}`, index * 5, 4)
			])
		);
		expect(getMinimapLaneCount(7)).toBe(MAX_MINIMAP_LANES);
		expect(getMinimapLane(0, 7)).toBe(0);
		expect(getMinimapLane(4, 7)).toBe(4);
		expect(getMinimapLane(5, 7)).toBe(4);
		expect(getMinimapLane(6, 7)).toBe(4);

		const blocks = buildMinimapBlocks(tracks, 60, 300);
		expect(blocks).toHaveLength(7);
		expect(blocks.map((block) => block.lane)).toEqual([0, 1, 2, 3, 4, 4, 4]);
		expect(blocks.every((block) => block.lane < MAX_MINIMAP_LANES)).toBe(true);
	});

	test('colour labels win over calm kind tones', () => {
		expect(
			resolveMinimapClipColor({ colorLabel: 'red', assetId: 'a' }, 'video')
		).toBe('#ef4444');
		expect(resolveMinimapClipColor({ assetId: 'a' }, 'video')).toBe(MINIMAP_CLIP_TONES.video);
		expect(resolveMinimapClipColor({ assetId: 'a' }, 'audio')).toBe(MINIMAP_CLIP_TONES.audio);
		expect(resolveMinimapClipColor({ textStyle: {} }, 'video')).toBe(MINIMAP_CLIP_TONES.text);
		expect(resolveMinimapClipColor({ shapeStyle: {} }, 'video')).toBe(MINIMAP_CLIP_TONES.shape);
		expect(resolveMinimapClipColor({ sticker: 'star' }, 'video')).toBe(
			MINIMAP_CLIP_TONES.sticker
		);
		expect(resolveMinimapClipColor({}, 'adjustment')).toBe(MINIMAP_CLIP_TONES.adjustment);
		expect(resolveMinimapClipColor({}, 'video')).toBe(MINIMAP_CLIP_TONES.default);
	});
});

describe('minimap visible window', () => {
	test('zooming in narrows the window while its left edge follows scroll', () => {
		const wide = projectMinimapWindow({
			scrollLeft: 0,
			viewportWidth: 600,
			totalWidth: 1200,
			minimapWidth: 300
		});
		expect(wide.left).toBe(0);
		expect(wide.width).toBeCloseTo(150, 8);
		expect(wide.right).toBeCloseTo(150, 8);

		const zoomed = projectMinimapWindow({
			scrollLeft: 0,
			viewportWidth: 600,
			totalWidth: 2400,
			minimapWidth: 300
		});
		expect(zoomed.left).toBe(0);
		expect(zoomed.width).toBeCloseTo(75, 8);
		expect(zoomed.width).toBeLessThan(wide.width);

		const scrolled = projectMinimapWindow({
			scrollLeft: 900,
			viewportWidth: 600,
			totalWidth: 2400,
			minimapWidth: 300
		});
		expect(scrolled.left).toBeCloseTo(112.5, 8);
		expect(scrolled.width).toBeCloseTo(75, 8);
		expect(scrolled.right).toBeCloseTo(187.5, 8);
	});

	test('window stays inside the bar at both scroll limits', () => {
		const atStart = projectMinimapWindow({
			scrollLeft: -500,
			viewportWidth: 600,
			totalWidth: 1800,
			minimapWidth: 300
		});
		expect(atStart.left).toBe(0);
		expect(atStart.width).toBeCloseTo(100, 8);

		const atEnd = projectMinimapWindow({
			scrollLeft: 99999,
			viewportWidth: 600,
			totalWidth: 1800,
			minimapWidth: 300
		});
		expect(atEnd.left).toBeCloseTo(200, 8);
		expect(atEnd.width).toBeCloseTo(100, 8);
		expect(atEnd.right).toBeCloseTo(300, 8);

		const widerViewport = projectMinimapWindow({
			scrollLeft: 200,
			viewportWidth: 2400,
			totalWidth: 1800,
			minimapWidth: 300
		});
		expect(widerViewport.left).toBe(0);
		expect(widerViewport.width).toBeCloseTo(300, 8);
	});

	test('scroll clamping respects the scrollable range', () => {
		expect(clampScrollLeft(-50, 1800, 600)).toBe(0);
		expect(clampScrollLeft(400, 1800, 600)).toBe(400);
		expect(clampScrollLeft(5000, 1800, 600)).toBe(1200);
		expect(clampScrollLeft(400, 600, 600)).toBe(0);
		expect(clampScrollLeft(400, 0, 600)).toBe(0);
		expect(clampScrollLeft(Number.NaN, 1800, 600)).toBe(0);
	});

	test('clicking centers the visible window on the clicked point and clamps edges', () => {
		// 60s over 1200px total => 20 px/s; clicking the minimap middle targets 30s.
		expect(
			minimapClickScrollLeft({ x: 150, minimapWidth: 300, totalWidth: 1200, viewportWidth: 400 })
		).toBe(400);
		expect(
			minimapClickScrollLeft({ x: 0, minimapWidth: 300, totalWidth: 1200, viewportWidth: 400 })
		).toBe(0);
		expect(
			minimapClickScrollLeft({ x: 300, minimapWidth: 300, totalWidth: 1200, viewportWidth: 400 })
		).toBe(800);
		expect(
			minimapClickScrollLeft({ x: 240, minimapWidth: 300, totalWidth: 1200, viewportWidth: 400 })
		).toBe(760);
	});

	test('dragging scales movement from minimap pixels and clamps both ends', () => {
		// 1200px total over a 300px minimap => 4 timeline pixels per minimap pixel.
		expect(
			minimapDragScrollLeft({
				startScrollLeft: 400,
				deltaX: 30,
				minimapWidth: 300,
				totalWidth: 1200,
				viewportWidth: 400
			})
		).toBe(520);
		expect(
			minimapDragScrollLeft({
				startScrollLeft: 400,
				deltaX: -200,
				minimapWidth: 300,
				totalWidth: 1200,
				viewportWidth: 400
			})
		).toBe(0);
		expect(
			minimapDragScrollLeft({
				startScrollLeft: 400,
				deltaX: 500,
				minimapWidth: 300,
				totalWidth: 1200,
				viewportWidth: 400
			})
		).toBe(800);
	});
});
