import type { MessageKey } from '$lib/i18n/en';

// built-in sticker library: vector typography built from one unit glyph box the
// size of an em. the preview draws it with canvas text and the export draws the
// same string with the same metrics, so both sides put the ink in the same place.

export type StickerCategory = 'shapes' | 'emoji';

export type StickerDefinition = {
	id: string;
	name: MessageKey;
	category: StickerCategory;
	/** the glyph string drawn on the canvas; svg stickers use a geometric glyph */
	glyph: string;
	/** true when the fill colour applies (vector stickers), false for emoji */
	tintable: boolean;
	/** glyph box size as a fraction of the frame height */
	size: number;
};

export const STICKER_HEIGHT_RATIO = 0.16;

export const STICKER_CATEGORIES: { id: StickerCategory; label: MessageKey }[] = [
	{ id: 'shapes', label: 'stickerCategoryShapes' },
	{ id: 'emoji', label: 'stickerCategoryEmoji' }
];

const STICKER_FONT = '"Inter Variable", "Segoe UI Symbol", "Noto Sans Symbols 2", sans-serif';

export const STICKER_LIBRARY: StickerDefinition[] = [
	// arrows and pointers
	{ id: 'sticker-arrow-right', name: 'stickerArrowRight', category: 'shapes', glyph: '➜', tintable: true, size: 1 },
	{ id: 'sticker-arrow-up', name: 'stickerArrowUp', category: 'shapes', glyph: '⬆', tintable: true, size: 1 },
	{ id: 'sticker-arrow-down', name: 'stickerArrowDown', category: 'shapes', glyph: '⬇', tintable: true, size: 1 },
	{ id: 'sticker-pointer', name: 'stickerPointer', category: 'shapes', glyph: '➤', tintable: true, size: 1 },
	// speech bubble
	{ id: 'sticker-speech', name: 'stickerSpeech', category: 'shapes', glyph: '💬', tintable: true, size: 1 },
	// stars and hearts
	{ id: 'sticker-star', name: 'stickerStar', category: 'shapes', glyph: '★', tintable: true, size: 1 },
	{ id: 'sticker-sparkle', name: 'stickerSparkle', category: 'shapes', glyph: '✦', tintable: true, size: 1 },
	{ id: 'sticker-heart', name: 'stickerHeart', category: 'shapes', glyph: '♥', tintable: true, size: 1 },
	// circle and tick
	{ id: 'sticker-circle', name: 'stickerCircle', category: 'shapes', glyph: '●', tintable: true, size: 1 },
	{ id: 'sticker-ring', name: 'stickerRing', category: 'shapes', glyph: '◯', tintable: true, size: 1 },
	{ id: 'sticker-tick', name: 'stickerTick', category: 'shapes', glyph: '✔', tintable: true, size: 1 },
	// word badges
	{ id: 'sticker-new', name: 'stickerNew', category: 'shapes', glyph: 'NEW', tintable: true, size: 0.62 },
	{ id: 'sticker-wow', name: 'stickerWow', category: 'shapes', glyph: 'WOW', tintable: true, size: 0.62 },
	// callouts
	{ id: 'sticker-caution', name: 'stickerCaution', category: 'shapes', glyph: '⚠', tintable: true, size: 1 },
	{ id: 'sticker-like', name: 'stickerLike', category: 'shapes', glyph: '👍', tintable: true, size: 1 },
	{ id: 'sticker-subscribe', name: 'stickerSubscribe', category: 'shapes', glyph: '🔔', tintable: true, size: 1 },
	// emoji: full colour glyphs, the fill colour does not apply
	{ id: 'sticker-emoji-smile', name: 'stickerEmojiSmile', category: 'emoji', glyph: '😀', tintable: false, size: 1 },
	{ id: 'sticker-emoji-laugh', name: 'stickerEmojiLaugh', category: 'emoji', glyph: '😂', tintable: false, size: 1 },
	{ id: 'sticker-emoji-love', name: 'stickerEmojiLove', category: 'emoji', glyph: '😍', tintable: false, size: 1 },
	{ id: 'sticker-emoji-wink', name: 'stickerEmojiWink', category: 'emoji', glyph: '😉', tintable: false, size: 1 },
	{ id: 'sticker-emoji-cool', name: 'stickerEmojiCool', category: 'emoji', glyph: '😎', tintable: false, size: 1 },
	{ id: 'sticker-emoji-fire', name: 'stickerEmojiFire', category: 'emoji', glyph: '🔥', tintable: false, size: 1 },
	{ id: 'sticker-emoji-clap', name: 'stickerEmojiClap', category: 'emoji', glyph: '👏', tintable: false, size: 1 },
	{ id: 'sticker-emoji-party', name: 'stickerEmojiParty', category: 'emoji', glyph: '🎉', tintable: false, size: 1 }
];

const stickerById = new Map(STICKER_LIBRARY.map((sticker) => [sticker.id, sticker]));

// the sticker value stored on a clip is the library id, or a plain emoji for
// older projects and for emoji typed straight into the field
export function getSticker(value: string): StickerDefinition {
	const known = stickerById.get(value);
	if (known) return known;
	return { id: value, name: 'sticker', category: 'emoji', glyph: value, tintable: false, size: 1 };
}

export type StickerGeometry = {
	left: number;
	top: number;
	size: number;
	fontSize: number;
	font: string;
	/** true when the glyph is a word that sits on a rounded plate */
	badge: boolean;
};

const BADGE_GLYPHS = new Set(['sticker-new', 'sticker-wow']);
const BADGE_PADDING = 0.42;
const SVG_BOX = 320;

export function isStickerBadge(value: string): boolean {
	return BADGE_GLYPHS.has(value);
}

// canvas font string for one sticker box. the same string feeds the preview and
// the export so glyph metrics agree.
export function getStickerFont(size: number): string {
	return `600 ${Math.max(1, Math.round(size))}px ${STICKER_FONT}`;
}

export function isKnownSticker(value: string): boolean {
	return stickerById.has(value);
}

/** svg markup for the sticker panel preview; the frame draws with canvas */
export function getStickerSvg(value: string): string {
	const sticker = getSticker(value);
	const fontSize = sticker.glyph.length > 2 ? SVG_BOX * 0.3 : SVG_BOX * 0.78;
	const escaped = sticker.glyph
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;');
	return `<text x="${SVG_BOX / 2}" y="${SVG_BOX / 2}" text-anchor="middle" dominant-baseline="central" font-family='${STICKER_FONT}' font-size="${fontSize}" font-weight="600" fill="currentColor">${escaped}</text>`;
}

/**
 * draw a sticker centred in the frame. the preview canvas and the export call
 * this one function, so the glyph box, the badge plate and the fill colour are
 * the same pixels in both places.
 */
export function drawStickerGlyph(
	ctx: CanvasRenderingContext2D,
	value: string,
	color: string,
	canvasWidth: number,
	canvasHeight: number
) {
	const sticker = getSticker(value);
	const size = Math.max(8, canvasHeight * STICKER_HEIGHT_RATIO * sticker.size);
	ctx.save();
	ctx.globalAlpha = 1;
	ctx.filter = 'none';
	ctx.font = getStickerFont(size);
	ctx.textAlign = 'center';
	ctx.textBaseline = 'middle';
	ctx.fillStyle = sticker.tintable ? color : '#ffffff';
	if (isStickerBadge(sticker.id)) {
		const width = ctx.measureText(sticker.glyph).width;
		const height = size * 1.3;
		const left = canvasWidth / 2 - width / 2 - size * 0.3;
		const top = canvasHeight / 2 - height / 2;
		ctx.beginPath();
		if (typeof ctx.roundRect === 'function') {
			ctx.roundRect(left, top, width + size * 0.6, height, height / 2);
		} else {
			ctx.rect(left, top, width + size * 0.6, height);
		}
		ctx.fill();
		ctx.fillStyle = '#111111';
	}
	ctx.fillText(sticker.glyph, canvasWidth / 2, canvasHeight / 2);
	ctx.restore();
}
