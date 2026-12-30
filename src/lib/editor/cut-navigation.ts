import type { Clip } from './timeline';

// Jumping between cuts: every clip edge on every track (locked or unlocked,
// hidden or visible) is a landing point, sorted and de-duplicated. Navigation
// is strictly before/after the playhead, so pressing the key while sitting on
// a cut moves to the adjacent cut instead of standing still.

export type CutNavigationDirection = 'previous' | 'next';

// Two edges closer than this are the same cut (floating point sums from
// different tracks), while a single frame at any project rate stays distinct.
const EDGE_EPSILON = 1e-4;

type CutTrack = { clips: readonly Clip[] };

export function collectCutTimes(tracks: readonly CutTrack[]): number[] {
	const times: number[] = [];
	for (const track of tracks) {
		for (const clip of track.clips) {
			const start = clip.startTime;
			const end = clip.startTime + clip.duration;
			if (Number.isFinite(start)) times.push(Math.max(0, start));
			if (Number.isFinite(end)) times.push(Math.max(0, end));
		}
	}
	times.sort((left, right) => left - right);
	const cuts: number[] = [];
	for (const time of times) {
		const last = cuts.at(-1);
		if (last === undefined || time - last > EDGE_EPSILON) cuts.push(time);
	}
	return cuts;
}

export function findCutTarget(
	tracks: readonly CutTrack[],
	currentTime: number,
	direction: CutNavigationDirection
): number | null {
	const cuts = collectCutTimes(tracks);
	if (direction === 'previous') {
		for (let index = cuts.length - 1; index >= 0; index -= 1) {
			const cut = cuts[index];
			if (cut !== undefined && cut < currentTime - EDGE_EPSILON) return cut;
		}
		return null;
	}
	for (const cut of cuts) {
		if (cut > currentTime + EDGE_EPSILON) return cut;
	}
	return null;
}
