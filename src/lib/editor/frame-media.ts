import type { MediaAsset } from './sidebar';

// Captured frames become still image assets in the media bin. The PNG blob is
// both the full-resolution timeline source and the card poster (image assets
// preview straight from `src`), so no separate thumbnail is stored.
export const FRAME_STILL_MIME = 'image/png';
export const MAX_FRAME_STILL_DIMENSION = 16384;

export type FrameStillAssetInput = {
	id: string;
	name: string;
	src: string;
	blob: Pick<Blob, 'size' | 'type'>;
	width: number;
	height: number;
	createdAt?: number;
	folderId?: string | null;
};

export function nextFrameStillName(
	existingNames: Iterable<string>,
	nameForIndex: (index: number) => string
): string {
	const taken = new Set<string>();
	for (const name of existingNames) {
		taken.add(name.trim());
	}
	for (let index = 1; ; index += 1) {
		const candidate = nameForIndex(index).trim();
		if (!taken.has(candidate)) return candidate;
	}
}

function normalizeDimension(value: number): number | null {
	if (!Number.isFinite(value)) return null;
	const rounded = Math.round(value);
	if (rounded < 1 || rounded > MAX_FRAME_STILL_DIMENSION) return null;
	return rounded;
}

export function createFrameStillAsset(input: FrameStillAssetInput): MediaAsset | null {
	const id = input.id.trim();
	const name = input.name.trim();
	const src = input.src.trim();
	if (!id || !name || !src) return null;
	if (input.blob.type && input.blob.type !== FRAME_STILL_MIME) return null;
	if (!Number.isFinite(input.blob.size) || input.blob.size <= 0) return null;
	const width = normalizeDimension(input.width);
	const height = normalizeDimension(input.height);
	if (width === null || height === null) return null;
	const createdAt =
		typeof input.createdAt === 'number' && Number.isFinite(input.createdAt)
			? input.createdAt
			: Date.now();
	return {
		id: id.slice(0, 200),
		name: name.slice(0, 255),
		kind: 'image',
		src,
		mimeType: FRAME_STILL_MIME,
		size: Math.round(input.blob.size),
		duration: null,
		width,
		height,
		playbackSupported: true,
		createdAt,
		folderId: input.folderId ?? null
	};
}
