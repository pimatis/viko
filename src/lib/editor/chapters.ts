import type { Marker } from '$lib/editor/timeline';

// markers double as chapters: one ordered list, so the timeline pins and the
// chapters panel can never disagree. the exported file is the plain text list
// that YouTube accepts as chapter timestamps.

export type Chapter = {
	id: string;
	time: number;
	title: string;
};

/** m:ss, or h:mm:ss past one hour */
export function formatChapterTime(seconds: number) {
	const total = Math.max(0, Math.floor(seconds));
	const h = Math.floor(total / 3600);
	const m = Math.floor((total % 3600) / 60);
	const s = total % 60;
	const mm = String(m).padStart(2, '0');
	const ss = String(s).padStart(2, '0');
	return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

/** chapters in time order, with a stable fallback title for unlabelled markers */
export function getChapters(markers: Marker[], fallbackTitle: string): Chapter[] {
	return [...markers]
		.sort((a, b) => a.time - b.time)
		.map((marker, index) => ({
			id: marker.id,
			time: marker.time,
			title: marker.label.trim() || `${fallbackTitle} ${index + 1}`
		}));
}

/** "00:00 Intro" lines. YouTube only shows chapters when the list starts at 00:00. */
export function buildChaptersText(
	markers: Marker[],
	options: { firstTitle: string; fallbackTitle: string }
) {
	const chapters = getChapters(markers, options.fallbackTitle);
	if (chapters.length === 0) return '';
	if (chapters[0].time > 0.5) {
		chapters.unshift({ id: 'chapter-start', time: 0, title: options.firstTitle });
	}
	// two chapters on the same second are not allowed by YouTube, keep the first
	const seen = new Set<string>();
	const lines: string[] = [];
	for (const chapter of chapters) {
		const stamp = formatChapterTime(chapter.time);
		if (seen.has(stamp)) continue;
		seen.add(stamp);
		lines.push(`${stamp} ${chapter.title}`);
	}
	return lines.join('\n');
}

export function chaptersFileName(projectName: string) {
	const base = projectName.trim().replace(/[\\/:*?"<>|]+/g, '-').replace(/\s+/g, ' ') || 'project';
	return `${base} - chapters.txt`;
}
