<script lang="ts">
	import Icon from '$lib/icons/Icon.svelte';
	import { onDestroy, onMount, tick } from 'svelte';
	import { SvelteSet } from 'svelte/reactivity';
	import { Button } from '$lib/components/ui/button';
	import ContextHelp from './ContextHelp.svelte';
	import * as DropdownMenu from '$lib/components/ui/dropdown-menu';
	import * as Select from '$lib/components/ui/select';
	import { getEffectVisualState, getClipTransitionVisualState } from '$lib/effects';
	import {
		detectPlayerAspectRatio,
		formatPlayerAspectRatio,
		formatPlayerTime,
		getActivePlayerLayers,
		getTemplatePreviewSize,
		PLAYER_ASPECT_RATIOS,
		PLAYER_ASPECT_RATIO_PRESETS,
		resolvePlaybackRange,
		SOCIAL_TEMPLATES,
		snapVisualPosition,
		type PlayerAspectRatio,
		type PlayerAspectRatioMode,
		type PlayerAspectRatioPresetId,
		type PlaybackRange,
		type PlayerLayer,
		type SocialTemplate
	} from '$lib/editor/player';
	import type { MediaAsset } from '$lib/editor/sidebar';
	import type { TextStyle } from '$lib/editor/text';
	import { applyCaptionOffset, resolveCaptionPaletteOffsets } from '$lib/editor/caption-palettes';
import { getShapeGeometry } from '$lib/editor/shapes';
	import { getClipFraming, type ClipFraming } from '$lib/editor/framing';
	import {
		BLUR_FILL_DARKEN_ALPHA,
		BLUR_FILL_DEFAULT_STRENGTH,
		BLUR_FILL_OVERSCAN,
		getBlurFillBlurRadius
	} from '$lib/editor/blur-fill';
	import {
		CANVAS_BACKGROUND_DEFAULT_COLOR,
		resolveCanvasBackgroundColor
	} from '$lib/editor/canvas-background';
	import {
		SAFE_ZONE_PRESETS,
		getSafeZoneHintKey,
		getSafeZoneLayout,
		getSafeZonePreset,
		parseSafeZoneId,
		readSafeZoneId,
		writeSafeZoneId,
		type SafeZoneId,
		type SafeZoneRegion
	} from '$lib/editor/safe-zones';
	import {
		PREVIEW_QUALITY_OPTIONS,
		parsePreviewQuality,
		readPreviewQuality,
		writePreviewQuality,
		type PreviewQualityId
	} from '$lib/editor/preview-quality';
	import {
		PREVIEW_PLAYBACK_SPEEDS,
		combinePreviewPlaybackRate,
		formatPreviewPlaybackSpeed,
		parsePreviewPlaybackSpeed
	} from '$lib/editor/preview-playback';
	import {
		findCutTarget,
		type CutNavigationDirection
	} from '$lib/editor/cut-navigation';
	import {
		getColorGradePreviewFilter,
		getCurveFilterId,
		getCurveFilterTables,
		hasActiveCurves,
		isGradeCssExpressible,
		isNeutralGrade
	} from '$lib/grading';
	import { getClipStyleCss, isClipVisualStyleActive } from '$lib/editor/clip-style';
	import {
		MAX_VISUAL_SCALE,
		MIN_VISUAL_SCALE,
		MIN_REGION_MASK_SIZE,
		clampRegionMaskRect,
		type ClipRegionMask,
		getClipChromaKeyState,
		getClipMaskStyle,
		getClipSpeedAt,
		getClipVisualTransform,
		getClipVisualState,
		type ClipVisualState,
		type Track,
		type VisualTransform
	} from '$lib/editor/timeline';
	import { syncMedia, syncMediaAudio } from '$lib/editor/mediaSync';
	import { collectDuckSources, getDuckingFactorAtTime, isDuckSource } from '$lib/audio/ducking';
	import {
		collectTrackAudioCrossfades,
		getClipCrossfadeGainAtTime
	} from '$lib/audio/crossfade';
	import { isChromaKeyActive } from '$lib/chroma';
	import { isBackgroundRemovalActive } from '$lib/background-removal/options';
	import {
		DEFAULT_CLIP_AUDIO_ENHANCE,
		isAudioEnhanceActive
	} from '$lib/audio/enhance';
	import {
		buildKaraokeWords,
		getActiveKaraokeIndex,
		type KaraokeCaptionStyle
	} from '$lib/editor/karaoke';
	import ChromaKeyLayer from './ChromaKeyLayer.svelte';
import StickerLayer from './StickerLayer.svelte';
	import GradedLayer from './GradedLayer.svelte';
	import MaskedLayer from './MaskedLayer.svelte';
	import ReverseAudioLayer from './ReverseAudioLayer.svelte';
	import EnhancedAudioLayer from './EnhancedAudioLayer.svelte';
	import ScopesPanel from './ScopesPanel.svelte';
	import SplitViewOverlay from './SplitViewOverlay.svelte';
	import { cn } from '$lib/utils';
	import { sound } from '$lib/sound';
	import { previewAudio } from '$lib/editor/preview-audio.svelte';
	import { t } from '$lib/i18n/index.svelte';
	import {
		DEFAULT_START_TIMECODE,
		formatProjectTimecodeAtTime
	} from '$lib/editor/start-timecode';

	type Props = {
		currentTime?: number;
		duration?: number;
		frameRate?: number;
		startTimecode?: string;
		tracks?: Track[];
		mediaAssets?: MediaAsset[];
		isPlaying?: boolean;
		onPlaybackChange?: (isPlaying: boolean) => void;
		playbackRate?: number;
		loopEnabled?: boolean;
		playbackRange?: PlaybackRange;
		aspectRatio?: PlayerAspectRatio;
		aspectRatioMode?: PlayerAspectRatioMode;
		selectedClipId?: string | null;
		onVisualUpdate?: (
			clipId: string,
			update: { transform?: VisualTransform; color?: string; mask?: ClipRegionMask }
		) => void;
		onTitleTextChange?: (clipId: string, text: string) => void;
		onAspectSettingsChange?: () => void;
		/** hide caption clips so the preview matches an export without burned-in captions */
		burnIn?: boolean;
		/** karaoke style for caption clips, or null for plain captions */
		karaokeStyle?: KaraokeCaptionStyle | null;
		/** fill letterbox bars with a blurred cover copy of the active fit clip */
		blurFillEnabled?: boolean;
		/** blur strength 0-100 for the blurred background fill */
		blurFillStrength?: number;
		/** flat canvas background colour */
		canvasBackgroundColor?: string;
		/** apply the background colour only in timeline gaps */
		canvasBackgroundGapsOnly?: boolean;
		onNotice?: (message: string) => void;
	};

	type VisualDrag = {
		clipId: string;
		pointerId: number;
		startClientX: number;
		startClientY: number;
		startTransform: VisualTransform;
		canvasWidth: number;
		canvasHeight: number;
		didMove: boolean;
		target: HTMLElement;
		transformTarget: HTMLElement;
	};

	type VisualResize = {
		clipId: string;
		pointerId: number;
		centerClientX: number;
		centerClientY: number;
		startDistance: number;
		startTransform: VisualTransform;
		didResize: boolean;
		target: HTMLElement;
		transformTarget: HTMLElement;
		resizeHandles: HTMLElement[];
	};

	let {
		currentTime = $bindable(0),
		duration = 0,
		frameRate = 30,
		startTimecode = DEFAULT_START_TIMECODE,
		tracks = [],
		mediaAssets = [],
		isPlaying = $bindable(false),
		playbackRate = $bindable(1),
		loopEnabled = $bindable(false),
		playbackRange = undefined,
		aspectRatio = $bindable({ width: 16, height: 9 } as PlayerAspectRatio),
		aspectRatioMode = $bindable<PlayerAspectRatioMode>('auto'),
		selectedClipId = $bindable(null),
		onVisualUpdate = () => {},
		onTitleTextChange = () => {},
		onPlaybackChange = () => {},
		onAspectSettingsChange = () => {},
		burnIn = true,
		karaokeStyle = null,
		blurFillEnabled = false,
		blurFillStrength = BLUR_FILL_DEFAULT_STRENGTH,
		canvasBackgroundColor = CANVAS_BACKGROUND_DEFAULT_COLOR,
		canvasBackgroundGapsOnly = false,
		onNotice = () => {}
	}: Props = $props();

	// JKL shuttle runs the timeline clock backward (negative playbackRate).
	// HTMLMediaElement cannot free-run backward, so while shuttling backward every
	// media layer is switched into the frame-step mode used by reversed clips:
	// the element stays paused and syncMedia seeks it one frame per clock tick.
	const steppingBackward = $derived(playbackRate < 0);

	// An adjustment layer applies its effects/grading to every visual layer below
	// it (in track stacking order) that overlaps its time range. The preview builds
	// a nested tree of 'band' nodes: each band is a full-frame wrapper whose CSS
	// filter/transform/opacity is applied to the whole composited group beneath it.
	type PreviewRenderNode = {
		key: string;
		kind: 'layer' | 'band';
		layer: PlayerLayer;
		children?: PreviewRenderNode[];
	};

	let playerRoot = $state<HTMLElement | null>(null);
	let playerCanvas = $state<HTMLElement | null>(null);
	let canvasSize = $state({ width: 0, height: 0 });

	$effect(() => {
		const element = playerCanvas;
		if (!element) return;
		const observer = new ResizeObserver(([entry]) => {
			if (!entry) return;
			canvasSize = {
				width: Math.max(1, entry.contentRect.width),
				height: Math.max(1, entry.contentRect.height)
			};
		});
		observer.observe(element);
		return () => observer.disconnect();
	});

	// preview text uses the same height-relative scale as the export renderer
	function getPreviewFontSize(fontSize: number | undefined): number {
		const height = canvasSize.height || 500;
		const width = canvasSize.width || 800;
		// mirror the export cap so portrait social captions never outgrow the frame
		return Math.max(6, Math.min((height * 0.08 * (fontSize ?? 48)) / 100, width * 0.06));
	}

	function getPreviewTextShadow(
		outlineColor: string | undefined,
		outlineWidth: number | undefined
	): string | undefined {
		const width = ((outlineWidth ?? 0) / 100) * (canvasSize.height || 500) * 0.08;
		if (width <= 0) return undefined;
		const color = outlineColor ?? '#000000';
		const w = Math.max(1, width);
		return [
			`${w}px 0 0 ${color}`,
			`-${w}px 0 0 ${color}`,
			`0 ${w}px 0 ${color}`,
			`0 -${w}px 0 ${color}`,
			`${w}px ${w}px 0 ${color}`,
			`-${w}px ${w}px 0 ${color}`,
			`${w}px -${w}px 0 ${color}`,
			`-${w}px -${w}px 0 ${color}`
		].join(', ');
	}
	// title overlay style: one CSS string keeps the preview and the export canvas
	// reading the same numbers (font, spacing, box, stroke, shadow)
	function getTitleCss(style: TextStyle | undefined): string {
		if (!style) return '';
		const scale = (canvasSize.height || 500) / 500;
		const fontPx = getPreviewFontSize(style.fontSize);
		const rules = [
			`font-family: ${style.fontFamily}`,
			`font-size: ${fontPx}px`,
			`font-weight: ${style.fontWeight}`,
			`font-style: ${style.italic ? 'italic' : 'normal'}`,
			`color: ${style.color}`,
			`text-align: ${style.textAlign}`,
			`text-transform: ${style.textTransform}`,
			`line-height: ${style.lineHeight ?? 1.22}`,
			`letter-spacing: ${(style.letterSpacing ?? 0) * scale}px`,
			`opacity: ${style.opacity ?? 1}`
		];
		const shadows: string[] = [];
		const outline = style.outlineWidth ?? 0;
		if (outline > 0) {
			const w = Math.max(1, ((outline / 100) * (canvasSize.height || 500) * 0.08));
			const color = style.outlineColor ?? '#000000';
			shadows.push(
				`${w}px 0 0 ${color}`,
				`-${w}px 0 0 ${color}`,
				`0 ${w}px 0 ${color}`,
				`0 -${w}px 0 ${color}`
			);
		}
		if (style.shadowEnabled) {
			const blur = Math.max(0, (style.shadowBlur ?? 0) * scale);
			shadows.push(
				`${(style.shadowOffsetX ?? 2) * scale}px ${(style.shadowOffsetY ?? 2) * scale}px ${blur}px ${style.shadowColor ?? '#000000'}`
			);
		}
		if (shadows.length > 0) rules.push(`text-shadow: ${shadows.join(', ')}`);
		return rules.join('; ');
	}

	function getTitleBoxCss(style: TextStyle | undefined): string {
		if (!style) return '';
		const scale = (canvasSize.height || 500) / 500;
		const boxVisible = style.backgroundEnabled === true;
		const rules = [
			`background-color: ${boxVisible ? (style.backgroundColor ?? 'transparent') : 'transparent'}`,
			`padding: ${((style.backgroundPadding ?? 0) * scale).toFixed(1)}px ${((style.backgroundPadding ?? 0) * scale * 1.4).toFixed(1)}px`,
			`border-radius: ${((style.backgroundRadius ?? 0) * scale).toFixed(1)}px`,
			'white-space: pre-wrap'
		];
		return rules.join('; ');
	}

	let previewZoom = $state(100);
	let previewQuality = $state<PreviewQualityId>('full');
	let previewMuted = $derived(previewAudio.muted);
	let previewVolume = $derived(previewAudio.volume);
	let showGuides = $state(false);
	// Safe-area overlay has its own persisted selection, independent of the
	// rule-of-thirds grid toggle; "off" hides the overlay entirely.
	let safeZone = $state<SafeZoneId>('off');
	let moreMenuOpen = $state(false);
	const safeZonePreset = $derived(getSafeZonePreset(safeZone));
	const safeZoneLayout = $derived(getSafeZoneLayout(safeZone, aspectRatio));
	const safeZoneHintKey = $derived(getSafeZoneHintKey(safeZone, aspectRatio));
	const safeZoneLabelFont = $derived(
		Math.max(8, Math.min(12, Math.min(canvasSize.width || 320, canvasSize.height || 180) * 0.03))
	);
	const safeZoneRegionBackground =
		'repeating-linear-gradient(135deg, rgba(0,0,0,0.32) 0, rgba(0,0,0,0.32) 4px, rgba(255,255,255,0.10) 4px, rgba(255,255,255,0.10) 8px)';

	onMount(() => {
		safeZone = readSafeZoneId(window.localStorage);
		previewQuality = readPreviewQuality(window.localStorage);
	});
	let isFullscreen = $state(false);
	let scopesOpen = $state(false);
	let splitViewOpen = $state(false);
	const transportIconClass =
		'size-7 shrink-0 rounded-md text-muted-foreground hover:bg-accent hover:text-foreground';
	const transportActiveClass = 'bg-wash text-primary hover:bg-wash hover:text-primary';
	type VisualRotate = {
		clipId: string;
		pointerId: number;
		centerClientX: number;
		centerClientY: number;
		startAngle: number;
		startTransform: VisualTransform;
		didRotate: boolean;
		target: HTMLElement;
		transformTarget: HTMLElement;
	};

	// a title is any text clip that is not a caption
	function isTitleLayer(layer: PlayerLayer): boolean {
		return Boolean(layer.clip.textStyle) && !layer.clip.caption;
	}

	let editingTitleId = $state<string | null>(null);
	let titleEditElement = $state<HTMLElement | null>(null);
	let visualDrag: VisualDrag | null = null;
	let visualResize: VisualResize | null = null;
	let visualRotate: VisualRotate | null = null;
	let snapGuideX = $state<number | null>(null);
	let snapGuideY = $state<number | null>(null);

	// non-reactive drag state - no need for reactivity, updated via RAF
	let pendingTransform: VisualTransform | null = null;
	let pendingSnapGuideX: number | null = null;
	let pendingSnapGuideY: number | null = null;
	let rafId: number | null = null;

	function cancelRaf() {
		if (rafId !== null) {
			cancelAnimationFrame(rafId);
			rafId = null;
		}
	}

	function getTextAnimationStyle(layer: PlayerLayer) {
		const edge = Math.min(0.35, layer.clip.duration / 4);
		const intro = edge > 0 ? Math.min(1, layer.clipTime / edge) : 1;
		const outro = edge > 0 ? Math.min(1, (layer.clip.duration - layer.clipTime) / edge) : 1;
		const progress = Math.max(0, Math.min(intro, outro));
		if (layer.clip.textAnimation === 'lower-third-slide') {
			return `translate3d(${(progress - 1) * 18}%, 18%, 0)`;
		}
		if (layer.clip.textAnimation === 'lower-third-pop') {
			return `translate3d(0, 18%, 0) scale(${0.92 + progress * 0.08})`;
		}
		return 'none';
	}

	function getTransformStyle(transform: VisualTransform, layer?: PlayerLayer) {
		return combineTransforms(
			`translate3d(${transform.x - 50}%, ${transform.y - 50}%, 0) rotate(${transform.rotation}deg) scale(${transform.scale})`,
			transform.flipX ? 'scaleX(-1)' : 'none',
			transform.flipY ? 'scaleY(-1)' : 'none',
			layer ? getTextAnimationStyle(layer) : 'none'
		);
	}

	// auto reframe writes framingX/framingY keyframes, so the crop window follows
	// the subject; the export reads the same values through getClipVisualState
	function getLayerFraming(layer: PlayerLayer, state: ClipVisualState): ClipFraming {
		return { ...getClipFraming(layer.clip), x: state.framingX, y: state.framingY };
	}

	function isFramingAnimated(framing: ClipFraming): boolean {
		return framing.x !== 0 || framing.y !== 0;
	}

	// plain <video>/<img> layers follow the same fit/fill + pan/zoom model as the
	// export; graded and keyed layers draw their own rects inside the canvas
	function getFramingStyle(clip: Track['clips'][number]): string | undefined {
		const framing = getClipFraming(clip);
		if (framing.zoom === 1 && framing.x === 0 && framing.y === 0) return undefined;
		return `translate(${framing.x}%, ${framing.y}%) scale(${framing.zoom})`;
	}

	function combineTransforms(...transforms: string[]): string {
		return transforms.filter((transform) => transform && transform !== 'none').join(' ') || 'none';
	}

	function combineFilters(...filters: string[]): string {
		return filters.filter((filter) => filter && filter !== 'none').join(' ') || 'none';
	}

	function applyPendingTransform() {
		if (!pendingTransform) return;
		const transformTarget = visualResize?.transformTarget ?? visualDrag?.transformTarget;
		if (!transformTarget) return;
		transformTarget.style.transform = getTransformStyle(pendingTransform);
		if (!visualResize) return;
		for (const handle of visualResize.resizeHandles) {
			handle.style.transform = `scale(${1 / pendingTransform.scale})`;
		}
	}

	// flush the latest pointer position before committing the transform
	function flushPendingTransform() {
		cancelRaf();
		applyPendingTransform();
		if (!visualDrag) return;
		snapGuideX = pendingSnapGuideX;
		snapGuideY = pendingSnapGuideY;
	}

	// update only the composited layer during pointer movement
	function scheduleTransformUpdate() {
		if (rafId !== null) return;
		rafId = requestAnimationFrame(() => {
			rafId = null;
			applyPendingTransform();
			if (!visualDrag) return;
			snapGuideX = pendingSnapGuideX;
			snapGuideY = pendingSnapGuideY;
		});
	}

	onDestroy(() => {
		cancelRaf();
	});

	const assetsById = $derived(new Map(mediaAssets.map((asset) => [asset.id, asset])));
	const captionPaletteOffsets = $derived(resolveCaptionPaletteOffsets(tracks));
	const activeLayers = $derived(
		getActivePlayerLayers(tracks, assetsById, currentTime).filter(
			(layer) => burnIn || !layer.clip.caption
		)
	);
	// words of the caption currently on screen, with the spoken one marked, so the
	// preview highlights the same word as the exported frame
	function getKaraokeLine(layer: PlayerLayer) {
		if (!karaokeStyle || !layer.clip.caption) return null;
		const text =
			layer.clip.textStyle?.textTransform === 'uppercase'
				? layer.clip.name.toUpperCase()
				: layer.clip.name;
		const localTime = currentTime - layer.clip.startTime;
		const words = buildKaraokeWords(text, 0, layer.clip.duration);
		const active = getActiveKaraokeIndex(words, localTime);
		return words.map((word, index) => ({
			key: `${index}-${word.text}`,
			text: word.text,
			prefix: word.prefix,
			active: index === active
		}));
	}

	const compositedLayers = $derived(
		activeLayers.filter(
			(layer) => !layer.trackHidden && (!layer.asset || layer.asset.kind !== 'audio')
		)
	);
	const visualLayers = $derived(
		compositedLayers.filter((layer) => layer.trackType !== 'adjustment')
	);
	const adjustmentLayers = $derived(
		compositedLayers.filter((layer) => layer.trackType === 'adjustment')
	);
	// same selection rule as the exporter: the bottommost active fit-mode clip
	// with visual media provides the blurred cover background behind the frame
	const blurFillLayer = $derived.by(() => {
		if (!blurFillEnabled) return null;
		for (const layer of visualLayers) {
			if (layer.trackType === 'audio') continue;
			if (!layer.asset || (layer.asset.kind !== 'video' && layer.asset.kind !== 'image')) {
				continue;
			}
			if (layer.clip.textStyle || layer.clip.shapeStyle || layer.clip.sticker) continue;
			if (getClipFraming(layer.clip).mode !== 'fit') continue;
			return layer;
		}
		return null;
	});
	const blurFillRadius = $derived(
		getBlurFillBlurRadius(blurFillStrength, canvasSize.width || 800, canvasSize.height || 450)
	);
	// same gap rule as the exporter: any visible non-adjustment picture layer
	// means the frame is not a gap
	const hasActiveVisualClip = $derived(
		compositedLayers.some(
			(layer) => layer.trackType !== 'audio' && layer.trackType !== 'adjustment'
		)
	);
	const canvasBackgroundFill = $derived(
		resolveCanvasBackgroundColor(
			{ color: canvasBackgroundColor, gapsOnly: canvasBackgroundGapsOnly },
			hasActiveVisualClip
		)
	);

	// nested band tree: each adjustment layer absorbs everything rendered below it
	// (the previous band plus any plain layers in between) into its own wrapper
	const renderTree = $derived.by(() => {
		// caption clips sit on top of the picture even when their track is lower,
		// same paint order as the export
		const orderedLayers = [...compositedLayers].sort(
			(left, right) => Number(Boolean(left.clip.caption)) - Number(Boolean(right.clip.caption))
		);
		const root: PreviewRenderNode[] = [];
		let lastBand: PreviewRenderNode | null = null;
		let index = 0;
		for (const layer of orderedLayers) {
			const key = `${layer.trackId}-${layer.clip.sourceInstanceId ?? layer.clip.id}-${index}`;
			index += 1;
			// audio-track clips render no visual band; their audio is routed
			// through the audio layers below (a linked A/V pair would otherwise
			// double the audio via the band's own media element)
			if (layer.trackType === 'audio') continue;
			if (layer.trackType !== 'adjustment') {
				root.push({ key, kind: 'layer', layer });
				continue;
			}
			const children: PreviewRenderNode[] = [];
			if (lastBand) children.push(lastBand);
			children.push(...root.splice(0));
			const band: PreviewRenderNode = { key, kind: 'band', layer, children };
			root.push(band);
			lastBand = band;
		}
		return root;
	});
	// a linked A/V pair routes audio through the audio-track clip: audio layers
	// include audio-kind assets AND audio-track clips holding a video asset.
	// Hiding a visual track only removes its picture; its own video sound keeps
	// playing unless a linked audio track already carries it.
	const audioLayers = $derived(
		activeLayers.filter(
			(layer) =>
				layer.asset &&
				(layer.asset.kind === 'audio' ||
					layer.trackType === 'audio' ||
					(layer.trackHidden &&
						layer.asset.kind === 'video' &&
						!linkedAudioVisualClipIds.has(layer.clip.id)))
		)
	);
	// visual clips whose audio comes from a linked audio-track clip; their own
	// media element is muted so the pair does not double the audio
	const linkedAudioVisualClipIds = $derived.by(() => {
		const audioInstanceIds = new SvelteSet<string>();
		for (const track of tracks) {
			if (track.type !== 'audio') continue;
			for (const clip of track.clips) {
				if (clip.sourceInstanceId) audioInstanceIds.add(clip.sourceInstanceId);
			}
		}
		const visualIds = new SvelteSet<string>();
		for (const track of tracks) {
			if (track.type === 'audio') continue;
			for (const clip of track.clips) {
				if (clip.sourceInstanceId && audioInstanceIds.has(clip.sourceInstanceId)) {
					visualIds.add(clip.id);
				}
			}
		}
		return visualIds;
	});
	const duckSources = $derived(collectDuckSources(tracks));
	const audioCrossfadeEnvelopes = $derived(collectTrackAudioCrossfades(tracks));
	const currentTimeLabel = $derived(
		formatProjectTimecodeAtTime(currentTime, frameRate, startTimecode)
	);
	const durationLabel = $derived(formatPlayerTime(duration));
	const activePlaybackRange = $derived(
		playbackRange ?? resolvePlaybackRange({ in: null, out: null }, duration)
	);
	const playbackRangeLabel = $derived(
		`${formatProjectTimecodeAtTime(activePlaybackRange.start, frameRate, startTimecode)} – ${formatProjectTimecodeAtTime(activePlaybackRange.end, frameRate, startTimecode)}`
	);
	const loopTitle = $derived(
		loopEnabled
			? activePlaybackRange.hasRange
				? t('playbackRangeLoopTitle', { range: playbackRangeLabel })
				: t('loopTimelineTitle')
			: activePlaybackRange.hasRange
				? t('playbackRangeTitle', { range: playbackRangeLabel })
				: t('toggleLoopPlayback')
	);
	const selectedLayer = $derived(
		activeLayers.find((layer) => layer.clip.id === selectedClipId) ?? null
	);
	const selectedMaskLayer = $derived(
		selectedClipId ? (visualLayers.find((layer) => layer.clip.id === selectedClipId) ?? null) : null
	);
	const selectedColor = $derived(
		selectedLayer?.clip.textStyle?.color ?? selectedLayer?.clip.stickerColor ?? '#ffffff'
	);
	const topVisualLayerId = $derived(visualLayers.at(-1)?.clip.id ?? null);

	const ratioReference = $derived.by(() => {
		for (let index = visualLayers.length - 1; index >= 0; index -= 1) {
			const layer = visualLayers[index];
			const detected = detectPlayerAspectRatio(layer.asset?.width ?? 0, layer.asset?.height ?? 0);
			if (!detected) continue;
			return { key: layer.clip.assetId ?? layer.clip.id, ratio: detected };
		}
		return null;
	});

	// manual presets override auto-detection only for the media they were chosen on
	let aspectRatioOverrideKey: string | null = null;

	$effect(() => {
		if (aspectRatioMode !== 'auto') return;
		const reference = ratioReference;
		if (!reference) return;
		if (aspectRatioOverrideKey === reference.key) return;
		aspectRatioOverrideKey = reference.key;
		aspectRatio = reference.ratio;
	});

	function applyAspectRatioPreset(presetId: PlayerAspectRatioPresetId): boolean {
		const preset = PLAYER_ASPECT_RATIOS[presetId];
		if (!preset) return false;
		aspectRatioMode = presetId;
		aspectRatio = { ...preset };
		aspectRatioOverrideKey = ratioReference?.key ?? null;
		return true;
	}

	function handleAspectRatioChange(value: string) {
		sound.select();
		if (value === 'auto') {
			aspectRatioMode = 'auto';
			aspectRatioOverrideKey = null;
			if (ratioReference) aspectRatio = ratioReference.ratio;
			onAspectSettingsChange();
			return;
		}
		if (value === 'custom') {
			aspectRatioMode = 'custom';
			onAspectSettingsChange();
			return;
		}
		if (applyAspectRatioPreset(value as PlayerAspectRatioPresetId)) {
			onAspectSettingsChange();
		}
	}

	function applySocialTemplate(template: SocialTemplate) {
		sound.select();
		applyAspectRatioPreset(template.ratioLabel);
		moreMenuOpen = false;
		onAspectSettingsChange();
	}

	function handleSafeZoneChange(value: string) {
		const next = parseSafeZoneId(value);
		safeZone = next;
		sound.select();
		writeSafeZoneId(next, typeof window === 'undefined' ? null : window.localStorage);
		moreMenuOpen = false;
	}

	function handlePreviewQualityChange(value: string) {
		const next = parsePreviewQuality(value);
		previewQuality = next;
		sound.select();
		writePreviewQuality(next, typeof window === 'undefined' ? null : window.localStorage);
		moreMenuOpen = false;
	}

	// narrow tall rails (e.g. the like/comment/share column) read better with a
	// vertical label so the region name stays legible instead of truncating
	function usesVerticalSafeZoneLabel(region: SafeZoneRegion): boolean {
		const width = region.rect.width * aspectRatio.width;
		const height = region.rect.height * aspectRatio.height;
		return height > 0 && width / height < 0.6;
	}

	function togglePlayback() {
		if (isPlaying) sound.pause();
		if (!isPlaying) sound.play();
		isPlaying = !isPlaying;
		onPlaybackChange(isPlaying);
	}

	function togglePreviewMute() {
		if (previewMuted) sound.toggleOff();
		if (!previewMuted) sound.toggleOn();
		previewAudio.toggleMute();
	}

	function jumpToCut(direction: CutNavigationDirection) {
		const target = findCutTarget(tracks, currentTime, direction);
		if (target === null) {
			sound.select();
			onNotice(t(direction === 'previous' ? 'noPreviousCut' : 'noNextCut'));
			return;
		}
		sound.seek();
		if (isPlaying) {
			isPlaying = false;
			onPlaybackChange(false);
		}
		currentTime = target;
	}

	function toggleLoop() {
		if (loopEnabled) sound.toggleOff();
		if (!loopEnabled) sound.toggleOn();
		loopEnabled = !loopEnabled;
	}

	function zoomIn() {
		previewZoom = Math.min(200, previewZoom + 10);
	}

	function zoomOut() {
		previewZoom = Math.max(25, previewZoom - 10);
	}

	function fitPreview() {
		previewZoom = 100;
	}

	async function toggleFullscreen() {
		sound.select();
		if (!playerRoot) return;
		try {
			if (document.fullscreenElement) {
				await document.exitFullscreen();
				return;
			}
			await playerRoot.requestFullscreen();
		} catch {
			return;
		}
	}

	function handleFullscreenChange() {
		isFullscreen = document.fullscreenElement === playerRoot;
	}

	function handlePlaybackRateChange(value: string) {
		const nextRate = parsePreviewPlaybackSpeed(value);
		if (nextRate === null) return;
		sound.select();
		playbackRate = nextRate;
	}

	// a ramped clip changes rate while it plays, so its media element is kept on the
// source clock every tick instead of only when the clock drifts
function isSpeedCurveClip(layer: PlayerLayer): boolean {
	return layer.clip.keyframes?.some((keyframe) => keyframe.property === 'speed') === true;
}

function getLayerPlaybackRate(layer: PlayerLayer): number {
		if (layer.clip.frozen === true) return 0;
		// HTMLMediaElement.playbackRate does not accept negative values. Reversed
		// clips are seeked backward every tick via syncEveryTick, so the media
		// element always runs forward at the positive rate.
		return combinePreviewPlaybackRate(playbackRate, layer.playbackSpeed ?? 1);
	}

	function getLayerVolume(layer: PlayerLayer, state: ClipVisualState): number {
		let fadeFactor = 1;
		if (state.audioFadeIn > 0 && layer.clipTime < state.audioFadeIn) {
			fadeFactor = Math.max(0, layer.clipTime / state.audioFadeIn);
		}
		const timeUntilEnd = layer.clip.duration - layer.clipTime;
		if (state.audioFadeOut > 0 && timeUntilEnd < state.audioFadeOut) {
			fadeFactor = Math.min(fadeFactor, Math.max(0, timeUntilEnd / state.audioFadeOut));
		}
		return Math.min(4, Math.max(0, state.volume * fadeFactor));
	}

	function getLayerDuckingFactor(layer: PlayerLayer): number {
		return getDuckingFactorAtTime(duckSources, isDuckSource(layer.clip), currentTime);
	}

	function hasAudioEnhance(layer: PlayerLayer): boolean {
		return isAudioEnhanceActive(layer.clip.audioEnhance);
	}

	function isLayerTrackAudible(layer: PlayerLayer): boolean {
		if (layer.trackMuted) return false;
		// soloing any audio track silences the audio of every other track, including
		// video tracks, the way a mixer does
		if (layer.anyTrackSolo) return layer.trackSolo;
		return true;
	}

	function getLayerEffectiveVolume(layer: PlayerLayer, state: ClipVisualState): number {
		const muted = previewMuted || isLayerTrackAudible(layer) === false || layer.clip.audioMuted === true;
		if (muted) return 0;
		const crossfadeGain = getClipCrossfadeGainAtTime(
			audioCrossfadeEnvelopes.get(layer.clip.id),
			layer.clip.startTime + layer.clipTime
		);
		return (
			previewVolume *
			getLayerVolume(layer, state) *
			getLayerDuckingFactor(layer) *
			crossfadeGain
		);
	}

	function startVisualDrag(event: PointerEvent, layer: PlayerLayer) {
		if (event.button !== 0 || layer.trackLocked || !playerCanvas) return;
		if (!(event.currentTarget instanceof HTMLElement)) return;
		event.preventDefault();
		event.stopPropagation();
		finishVisualDrag();
		cancelRaf();
		pendingTransform = null;
		pendingSnapGuideX = null;
		pendingSnapGuideY = null;
		const target = event.currentTarget;
		const transformTarget = target.firstElementChild;
		if (!(transformTarget instanceof HTMLElement)) return;
		target.setPointerCapture(event.pointerId);
		// keep keyboard focus on the layer so arrow keys nudge it after a drag
		target.focus({ preventScroll: true });
		selectedClipId = layer.clip.id;
		isPlaying = false;
		const rect = playerCanvas.getBoundingClientRect();
		const transform = getClipVisualTransform(layer.clip, layer.clipTime);
		visualDrag = {
			clipId: layer.clip.id,
			pointerId: event.pointerId,
			startClientX: event.clientX,
			startClientY: event.clientY,
			startTransform: { ...transform },
			canvasWidth: Math.max(1, rect.width),
			canvasHeight: Math.max(1, rect.height),
			didMove: false,
			target,
			transformTarget
		};
	}

	function startVisualResize(event: PointerEvent, layer: PlayerLayer) {
		if (event.button !== 0 || layer.trackLocked || !playerCanvas) return;
		if (!(event.currentTarget instanceof HTMLElement)) return;
		event.preventDefault();
		event.stopPropagation();
		finishVisualDrag();
		cancelRaf();
		pendingTransform = null;
		pendingSnapGuideX = null;
		pendingSnapGuideY = null;
		const target = event.currentTarget;
		const transformTarget = target.parentElement;
		if (!(transformTarget instanceof HTMLElement)) return;
		target.setPointerCapture(event.pointerId);
		selectedClipId = layer.clip.id;
		isPlaying = false;
		const canvasRect = playerCanvas.getBoundingClientRect();
		const transform = getClipVisualTransform(layer.clip, layer.clipTime);
		const centerClientX = canvasRect.left + (transform.x / 100) * canvasRect.width;
		const centerClientY = canvasRect.top + (transform.y / 100) * canvasRect.height;
		visualResize = {
			clipId: layer.clip.id,
			pointerId: event.pointerId,
			centerClientX,
			centerClientY,
			startDistance: Math.max(
				1,
				Math.hypot(event.clientX - centerClientX, event.clientY - centerClientY)
			),
			startTransform: transform,
			didResize: false,
			target,
			transformTarget,
			resizeHandles: Array.from(
				transformTarget.querySelectorAll<HTMLElement>('[data-resize-handle]')
			)
		};
	}

	function startVisualRotate(event: PointerEvent, layer: PlayerLayer) {
		if (event.button !== 0 || layer.trackLocked || !playerCanvas) return;
		if (!(event.currentTarget instanceof HTMLElement)) return;
		event.preventDefault();
		event.stopPropagation();
		finishVisualDrag();
		cancelRaf();
		pendingTransform = null;
		pendingSnapGuideX = null;
		pendingSnapGuideY = null;
		const target = event.currentTarget;
		const transformTarget = target.parentElement;
		if (!(transformTarget instanceof HTMLElement)) return;
		target.setPointerCapture(event.pointerId);
		selectedClipId = layer.clip.id;
		isPlaying = false;
		const canvasRect = playerCanvas.getBoundingClientRect();
		const transform = getClipVisualTransform(layer.clip, layer.clipTime);
		const centerClientX = canvasRect.left + (transform.x / 100) * canvasRect.width;
		const centerClientY = canvasRect.top + (transform.y / 100) * canvasRect.height;
		visualRotate = {
			clipId: layer.clip.id,
			pointerId: event.pointerId,
			centerClientX,
			centerClientY,
			startAngle: Math.atan2(event.clientY - centerClientY, event.clientX - centerClientX),
			startTransform: transform,
			didRotate: false,
			target,
			transformTarget
		};
	}

	// in-place title editing: double-click the text on the canvas, type, then
	// Enter or a click outside writes the new text back to the project
	async function startTitleEdit(layer: PlayerLayer) {
		if (layer.trackLocked || !isTitleLayer(layer)) return;
		selectedClipId = layer.clip.id;
		isPlaying = false;
		editingTitleId = layer.clip.id;
		await tick();
		const element = titleEditElement;
		if (!element) return;
		element.focus();
		const range = document.createRange();
		range.selectNodeContents(element);
		const selection = window.getSelection();
		selection?.removeAllRanges();
		selection?.addRange(range);
	}

	function commitTitleText(layer: PlayerLayer) {
		if (editingTitleId !== layer.clip.id) return;
		const element = titleEditElement;
		editingTitleId = null;
		const text = (element?.textContent ?? '').replace(/\s+/g, ' ').trim();
		if (!text || text === layer.clip.name) return;
		onTitleTextChange(layer.clip.id, text);
	}

	function handleTitleTextKeydown(event: KeyboardEvent, layer: PlayerLayer) {
		// keep keystrokes (space, arrows) inside the text box instead of letting
		// the layer shortcut handler turn them into move or select actions
		event.stopPropagation();
		if (event.key === 'Escape') {
			event.preventDefault();
			editingTitleId = null;
			return;
		}
		if (event.key === 'Enter' && !event.shiftKey) {
			event.preventDefault();
			commitTitleText(layer);
		}
}

	function moveVisualDrag(event: PointerEvent) {
		if (visualRotate) {
			if (event.pointerId !== visualRotate.pointerId) return;
			const angle = Math.atan2(
				event.clientY - visualRotate.centerClientY,
				event.clientX - visualRotate.centerClientX
			);
			let rotation =
				visualRotate.startTransform.rotation +
				((angle - visualRotate.startAngle) * 180) / Math.PI;
			if (event.shiftKey) rotation = Math.round(rotation / 15) * 15;
			visualRotate.didRotate ||= Math.abs(rotation - visualRotate.startTransform.rotation) > 0.1;
			pendingTransform = { ...visualRotate.startTransform, rotation };
			pendingSnapGuideX = null;
			pendingSnapGuideY = null;
			scheduleTransformUpdate();
			return;
		}
		if (visualResize) {
			if (event.pointerId !== visualResize.pointerId) return;
			const distance = Math.hypot(
				event.clientX - visualResize.centerClientX,
				event.clientY - visualResize.centerClientY
			);
			const scale = Math.min(
				MAX_VISUAL_SCALE,
				Math.max(
					MIN_VISUAL_SCALE,
					visualResize.startTransform.scale * (distance / visualResize.startDistance)
				)
			);
			visualResize.didResize ||= Math.abs(scale - visualResize.startTransform.scale) > 0.005;
			pendingTransform = { ...visualResize.startTransform, scale };
			pendingSnapGuideX = null;
			pendingSnapGuideY = null;
			scheduleTransformUpdate();
			return;
		}
		if (!visualDrag) return;
		if (event.pointerId !== visualDrag.pointerId) return;
		const deltaX = ((event.clientX - visualDrag.startClientX) / visualDrag.canvasWidth) * 100;
		const deltaY = ((event.clientY - visualDrag.startClientY) / visualDrag.canvasHeight) * 100;
		const snapped = snapVisualPosition(
			{
				...visualDrag.startTransform,
				x: visualDrag.startTransform.x + deltaX,
				y: visualDrag.startTransform.y + deltaY
			},
			{ x: (8 / visualDrag.canvasWidth) * 100, y: (8 / visualDrag.canvasHeight) * 100 }
		);
		visualDrag.didMove ||= Math.hypot(deltaX, deltaY) > 0.2;
		pendingTransform = snapped.transform;
		pendingSnapGuideX = snapped.guideX;
		pendingSnapGuideY = snapped.guideY;
		scheduleTransformUpdate();
	}

	function releaseCapture(target: HTMLElement | null, pointerId: number) {
		if (!target) return;
		try {
			target.releasePointerCapture(pointerId);
		} catch {
			// element may not hold the capture if it was recreated
		}
	}

	function finishVisualDrag(event?: PointerEvent) {
		if (visualRotate) {
			if (event && event.pointerId !== visualRotate.pointerId) return;
			flushPendingTransform();
			const completedRotate = visualRotate;
			const completedTransform = pendingTransform;
			visualRotate = null;
			pendingTransform = null;
			pendingSnapGuideX = null;
			pendingSnapGuideY = null;
			snapGuideX = null;
			snapGuideY = null;
			if (completedRotate.didRotate && completedTransform) {
				onVisualUpdate(completedRotate.clipId, { transform: completedTransform });
			}
			releaseCapture(completedRotate.target, completedRotate.pointerId);
			return;
		}
		if (visualResize) {
			if (event && event.pointerId !== visualResize.pointerId) return;
			flushPendingTransform();
			const completedResize = visualResize;
			const completedTransform = pendingTransform;
			visualResize = null;
			pendingTransform = null;
			pendingSnapGuideX = null;
			pendingSnapGuideY = null;
			snapGuideX = null;
			snapGuideY = null;
			if (completedResize.didResize && completedTransform) {
				onVisualUpdate(completedResize.clipId, { transform: completedTransform });
			}
			releaseCapture(completedResize.target, completedResize.pointerId);
			return;
		}
		if (!visualDrag) return;
		if (event && event.pointerId !== visualDrag.pointerId) return;
		flushPendingTransform();
		const completedDrag = visualDrag;
		const completedTransform = pendingTransform;
		visualDrag = null;
		pendingTransform = null;
		pendingSnapGuideX = null;
		pendingSnapGuideY = null;
		snapGuideX = null;
		snapGuideY = null;
		if (completedDrag.didMove && completedTransform) {
			onVisualUpdate(completedDrag.clipId, { transform: completedTransform });
		}
		releaseCapture(completedDrag.target, completedDrag.pointerId);
	}

	function updateSelectedColor(event: Event) {
		if (!selectedLayer || (!selectedLayer.clip.textStyle && !selectedLayer.clip.sticker)) return;
		onVisualUpdate(selectedLayer.clip.id, {
			color: (event.currentTarget as HTMLInputElement).value
		});
	}

	// region mask editing: drag the box to move it, drag a corner handle to resize.
	// pointer events cover mouse, pen and touch; the box is stored normalized 0-1
	type MaskEditMode = 'move' | 'nw' | 'ne' | 'sw' | 'se';

	type MaskDrag = {
		clipId: string;
		pointerId: number;
		mode: MaskEditMode;
		startClientX: number;
		startClientY: number;
		startMask: ClipRegionMask;
		frameWidth: number;
		frameHeight: number;
		draft: ClipRegionMask;
	};

	let maskDrag = $state<MaskDrag | null>(null);

	const maskHandlePositions = [
		{ mode: 'nw' as const, class: 'left-0 top-0 -translate-x-1/2 -translate-y-1/2 cursor-nwse-resize' },
		{ mode: 'ne' as const, class: 'right-0 top-0 translate-x-1/2 -translate-y-1/2 cursor-nesw-resize' },
		{ mode: 'sw' as const, class: 'bottom-0 left-0 -translate-x-1/2 translate-y-1/2 cursor-nesw-resize' },
		{ mode: 'se' as const, class: 'bottom-0 right-0 translate-x-1/2 translate-y-1/2 cursor-nwse-resize' }
	];

	// the box follows the animated mask (mask follow writes maskX/maskY keyframes)
	function getMaskDraft(layer: PlayerLayer): ClipRegionMask | null {
		const mask = getClipVisualState(layer.clip, layer.clipTime).mask;
		if (!mask) return null;
		return maskDrag?.clipId === layer.clip.id ? maskDrag.draft : mask;
	}

	function startMaskDrag(event: PointerEvent, layer: PlayerLayer, mode: MaskEditMode) {
		const resolvedMask = getClipVisualState(layer.clip, layer.clipTime).mask;
		if (layer.trackLocked || !resolvedMask) return;
		event.preventDefault();
		event.stopPropagation();
		const element = playerCanvas;
		if (!element) return;
		const rect = element.getBoundingClientRect();
		selectedClipId = layer.clip.id;
		(event.currentTarget as HTMLElement).setPointerCapture?.(event.pointerId);
		maskDrag = {
			clipId: layer.clip.id,
			pointerId: event.pointerId,
			mode,
			startClientX: event.clientX,
			startClientY: event.clientY,
			startMask: { ...resolvedMask },
			frameWidth: Math.max(1, rect.width),
			frameHeight: Math.max(1, rect.height),
			draft: { ...resolvedMask }
		};
	}

	function moveMaskDrag(event: PointerEvent) {
		const drag = maskDrag;
		if (!drag || event.pointerId !== drag.pointerId) return;
		event.preventDefault();
		const dx = (event.clientX - drag.startClientX) / drag.frameWidth;
		const dy = (event.clientY - drag.startClientY) / drag.frameHeight;
		const start = drag.startMask;
		let next: ClipRegionMask;
		if (drag.mode === 'move') {
			next = { ...start, x: start.x + dx, y: start.y + dy };
		} else {
			const minSize = MIN_REGION_MASK_SIZE;
			const right = start.x + start.w;
			const bottom = start.y + start.h;
			let x = start.x;
			let y = start.y;
			let x2 = right;
			let y2 = bottom;
			if (drag.mode === 'nw' || drag.mode === 'sw') x = Math.min(right - minSize, start.x + dx);
			if (drag.mode === 'ne' || drag.mode === 'se') x2 = Math.max(start.x + minSize, right + dx);
			if (drag.mode === 'nw' || drag.mode === 'ne') y = Math.min(bottom - minSize, start.y + dy);
			if (drag.mode === 'sw' || drag.mode === 'se') y2 = Math.max(start.y + minSize, bottom + dy);
			next = { ...start, x, y, w: x2 - x, h: y2 - y };
		}
		maskDrag = { ...drag, draft: clampRegionMaskRect(next) };
	}

	function finishMaskDrag(event?: PointerEvent) {
		const drag = maskDrag;
		if (!drag) return;
		if (event && event.pointerId !== drag.pointerId) return;
		maskDrag = null;
		const start = drag.startMask;
		const done = drag.draft;
		if (
			Math.abs(done.x - start.x) < 0.0005 &&
			Math.abs(done.y - start.y) < 0.0005 &&
			Math.abs(done.w - start.w) < 0.0005 &&
			Math.abs(done.h - start.h) < 0.0005
		) {
			return;
		}
		onVisualUpdate(drag.clipId, { mask: done });
	}

	function handleLayerKeydown(event: KeyboardEvent, layer: PlayerLayer) {
		if (layer.trackLocked) return;
		if (event.key === 'Enter' || event.key === ' ') {
			event.preventDefault();
			event.stopPropagation();
			selectedClipId = layer.clip.id;
			return;
		}
		if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return;
		// leave Alt-modified arrows to the timeline clip nudge
		if (event.altKey) return;
		event.preventDefault();
		// do not let the timeline shortcut also nudge the clip in time
		event.stopPropagation();
		const step = event.shiftKey ? 10 : 1;
		const transform = getClipVisualTransform(layer.clip, layer.clipTime);
		const nextTransform = { ...transform };
		if (event.key === 'ArrowLeft') nextTransform.x -= step;
		if (event.key === 'ArrowRight') nextTransform.x += step;
		if (event.key === 'ArrowUp') nextTransform.y -= step;
		if (event.key === 'ArrowDown') nextTransform.y += step;
		selectedClipId = layer.clip.id;
		onVisualUpdate(layer.clip.id, { transform: nextTransform });
	}
</script>

<svelte:document onfullscreenchange={handleFullscreenChange} />
<svelte:window
	onpointermove={(event) => {
		moveVisualDrag(event);
		moveMaskDrag(event);
	}}
	onpointerup={(event) => {
		finishVisualDrag(event);
		finishMaskDrag(event);
	}}
	onpointercancel={(event) => {
		finishVisualDrag(event);
		finishMaskDrag(event);
	}}
	onblur={() => {
		finishVisualDrag();
		finishMaskDrag();
	}}
/>

<section
	bind:this={playerRoot}
	data-guide-target="player"
	class="isolate flex h-full min-h-0 min-w-0 flex-1 flex-col bg-card"
>

	<!-- canvas area -->
	<div
		class="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden bg-muted p-4 sm:p-6"
		style="container-type: size"
	>
		<ContextHelp topic="preview" class="absolute top-2 left-2 z-30 size-7" />
		{#if safeZoneHintKey}
			<div
				class="pointer-events-none absolute top-2 left-1/2 z-30 -translate-x-1/2 rounded-lg border border-border bg-card/95 px-2.5 py-1 text-xs font-medium text-foreground shadow-sm backdrop-blur"
				role="status"
				data-safe-zone-hint
			>
				{t(safeZoneHintKey)}
			</div>
		{/if}
		{#if selectedLayer?.clip.textStyle || selectedLayer?.clip.sticker}
			<label
				class="absolute top-2 right-2 z-30 flex h-7 shrink-0 items-center gap-2 rounded-lg border border-border bg-card/90 px-2 backdrop-blur"
				title={t('selectedLayerColor')}
			>
				<span class="text-xs font-medium text-muted-foreground">{t('color')}</span>
				<input
					type="color"
					value={selectedColor}
					onchange={updateSelectedColor}
					disabled={selectedLayer.trackLocked}
					class="size-4 cursor-pointer border-0 bg-transparent p-0"
					aria-label={t('selectedLayerColor')}
				/>
			</label>
		{/if}
		<div
			bind:this={playerCanvas}
			data-player-canvas
			data-preview-quality={previewQuality}
			class="relative max-h-full max-w-full overflow-hidden rounded-lg bg-black shadow-hw-control ring-1 ring-border-strong"
			style:background-color={canvasBackgroundFill}
			style="aspect-ratio: {aspectRatio.width} / {aspectRatio.height}; width: min(100cqw, calc(100cqh * {aspectRatio.width /
				aspectRatio.height}))"
			role="presentation"
		>
			<div
				class="size-full"
				style="transform: scale({previewZoom / 100}); transform-origin: center center"
			>
				{#snippet renderNode(node: PreviewRenderNode)}
					{#if node.kind === 'band'}
						{@const layer = node.layer}
						{@const bandVisualState = getClipVisualState(layer.clip, layer.clipTime)}
						{@const bandEffectStyle = getEffectVisualState(
							layer.clip.effects ?? [],
							layer.clipTime,
							layer.clip.duration,
							bandVisualState.colorAdjust,
							bandVisualState.opacity
						)}
						{@const bandCurveFilterId = layer.clip.colorGrade
							? getCurveFilterId(layer.clip.id)
							: null}
						{@const bandGradeFilter = getColorGradePreviewFilter(
							layer.clip.colorGrade,
							bandCurveFilterId
						)}
						{@const bandMaskStyle = bandVisualState.transform.mask
							? getClipMaskStyle(bandVisualState.transform.mask)
							: undefined}
						<div
							class="pointer-events-none absolute inset-0"
							style:filter={combineFilters(bandEffectStyle.filter, bandGradeFilter)}
							style:opacity={bandEffectStyle.opacity}
							style:clip-path={bandMaskStyle}
							style:transform={bandEffectStyle.transform !== 'none'
								? bandEffectStyle.transform
								: undefined}
						>
							{#if layer.clip.colorGrade && hasActiveCurves(layer.clip.colorGrade.curves) && bandCurveFilterId}
								{@const curveTables = getCurveFilterTables(layer.clip.colorGrade.curves)}
								<svg class="absolute size-0" aria-hidden="true">
									<defs>
										<filter id={bandCurveFilterId} color-interpolation-filters="sRGB">
											<feComponentTransfer>
												<feFuncR type="table" tableValues={curveTables.red} />
												<feFuncG type="table" tableValues={curveTables.green} />
												<feFuncB type="table" tableValues={curveTables.blue} />
												<feFuncA type="linear" slope="1" />
											</feComponentTransfer>
											<feComponentTransfer>
												<feFuncR type="table" tableValues={curveTables.master} />
												<feFuncG type="table" tableValues={curveTables.master} />
												<feFuncB type="table" tableValues={curveTables.master} />
												<feFuncA type="linear" slope="1" />
											</feComponentTransfer>
										</filter>
									</defs>
								</svg>
							{/if}
							{#each node.children as child (child.key)}
								{@render renderNode(child)}
							{/each}
						</div>
					{:else}
						{@const layer = node.layer}
						{@const visualState = getClipVisualState(layer.clip, layer.clipTime)}
						{@const effectStyle = getEffectVisualState(
							layer.clip.effects ?? [],
							layer.clipTime,
							layer.clip.duration,
							visualState.colorAdjust,
							visualState.opacity
						)}
						{@const styleActive = isClipVisualStyleActive(layer.clip.visualStyle)}
						{@const clipStyleCss =
							styleActive && layer.clip.visualStyle
								? getClipStyleCss(
										layer.clip.visualStyle,
										canvasSize.width || 800,
										canvasSize.height || 450
									)
								: null}
						{@const curveFilterId = layer.clip.colorGrade ? getCurveFilterId(layer.clip.id) : null}
						{@const gradeFilter = styleActive
							? 'none'
							: getColorGradePreviewFilter(layer.clip.colorGrade, curveFilterId)}
						{@const chromaActive = isChromaKeyActive(layer.clip.chromaKey)}
						{@const backgroundRemovalActive = isBackgroundRemovalActive(
							layer.clip.backgroundRemoval
						)}
						{@const framing = getLayerFraming(layer, visualState)}
						{@const styledGrade =
							styleActive &&
							layer.clip.colorGrade &&
							!isNeutralGrade(layer.clip.colorGrade)
								? layer.clip.colorGrade
								: null}
						{@const needsGradedCanvas = Boolean(
							!styleActive &&
							layer.clip.colorGrade &&
							(layer.asset?.kind === 'video' || layer.asset?.kind === 'image') &&
							!isGradeCssExpressible(layer.clip.colorGrade)
						)}
						{@const needsCanvasComposite = Boolean(
							(layer.asset?.kind === 'video' || layer.asset?.kind === 'image') &&
							(visualState.mask ||
								isFramingAnimated(framing) ||
								styleActive ||
								backgroundRemovalActive)
						)}
						{@const transitionState =
							layer.transitionRole && layer.transitionProgress !== undefined
								? getClipTransitionVisualState(
										layer.transitionPresetId ?? '',
										layer.transitionRole,
										layer.transitionProgress
									)
								: null}
						{@const layerOpacity = transitionState
							? effectStyle.opacity * transitionState.opacity
							: effectStyle.opacity}
						{@const layerTransform = transitionState
							? combineTransforms(effectStyle.transform, transitionState.transform)
							: effectStyle.transform}
						{@const captionOffset = layer.clip.caption
							? (captionPaletteOffsets.get(layer.trackId) ?? 0)
							: 0}
						{@const visualTransform = captionOffset
							? {
									...visualState.transform,
									y: applyCaptionOffset(visualState.transform.y, captionOffset)
								}
							: visualState.transform}
						{@const maskStyle = visualTransform.mask
							? getClipMaskStyle(visualTransform.mask)
							: undefined}
						<div
							class={cn(
								'absolute inset-0 cursor-move touch-none',
								(selectedClipId
									? selectedClipId !== layer.clip.id
									: topVisualLayerId !== layer.clip.id) && 'pointer-events-none',
								layer.trackLocked && 'cursor-not-allowed'
							)}
							style:mix-blend-mode={visualTransform.blendMode !== 'normal'
								? visualTransform.blendMode
								: undefined}
							onpointerdown={(event) => startVisualDrag(event, layer)}
							ondblclick={() => startTitleEdit(layer)}
							onlostpointercapture={(event) => finishVisualDrag(event)}
							onkeydown={(event) => handleLayerKeydown(event, layer)}
							role="button"
							tabindex="0"
							aria-label={t('moveX', { name: layer.clip.name })}
						>
							{#if layer.clip.colorGrade && hasActiveCurves(layer.clip.colorGrade.curves) && curveFilterId}
								{@const curveTables = getCurveFilterTables(layer.clip.colorGrade.curves)}
								<svg class="absolute size-0" aria-hidden="true">
									<defs>
										<filter id={curveFilterId} color-interpolation-filters="sRGB">
											<feComponentTransfer>
												<feFuncR type="table" tableValues={curveTables.red} />
												<feFuncG type="table" tableValues={curveTables.green} />
												<feFuncB type="table" tableValues={curveTables.blue} />
												<feFuncA type="linear" slope="1" />
											</feComponentTransfer>
											<feComponentTransfer>
												<feFuncR type="table" tableValues={curveTables.master} />
												<feFuncG type="table" tableValues={curveTables.master} />
												<feFuncB type="table" tableValues={curveTables.master} />
												<feFuncA type="linear" slope="1" />
											</feComponentTransfer>
										</filter>
									</defs>
								</svg>
							{/if}
							<div
								class={cn(
									'absolute inset-0',
									selectedClipId === layer.clip.id &&
										'outline outline-1 -outline-offset-1 outline-primary'
								)}
								style:transform={getTransformStyle(visualTransform, layer)}
							>
								<div class="size-full" style:clip-path={maskStyle}>
									<div
										class={cn('size-full overflow-hidden', styleActive && 'relative')}
										style:filter={combineFilters(
											combineFilters(effectStyle.filter, gradeFilter),
											transitionState?.filter ?? 'none'
										)}
										style:transform={layerTransform}
										style:opacity={layerOpacity}
										style:border-radius={clipStyleCss?.borderRadius}
										style:box-shadow={clipStyleCss?.boxShadow}
										style:clip-path={transitionState?.clipInsetRightPercent
											? `inset(0 ${transitionState.clipInsetRightPercent}% 0 0)`
											: 'none'}
									>
										{#if layer.asset?.playbackSupported === false}
											<div
												class="flex size-full items-center justify-center px-6 text-center text-xs text-muted-foreground"
											>
												{layer.asset.name} requires a compatible proxy
											</div>
										{:else if layer.asset?.kind === 'video' || layer.asset?.kind === 'image'}
											{#if needsCanvasComposite}
												<MaskedLayer
												src={layer.asset.src}
												mediaKind={layer.asset.kind}
												sourceTime={layer.sourceTime}
												{isPlaying}
												muted={previewMuted ||
													layer.trackMuted ||
													layer.clip.reversed === true ||
													linkedAudioVisualClipIds.has(layer.clip.id)}
												syncEveryTick={layer.clip.reversed === true || steppingBackward || isSpeedCurveClip(layer)}
												reversed={layer.clip.reversed === true || steppingBackward}
												playbackRate={getLayerPlaybackRate(layer)}
												volume={getLayerEffectiveVolume(layer, visualState)}
												trackId={layer.trackId}
												mask={visualState.mask}
												{framing}
												grade={styleActive
													? styledGrade
													: needsGradedCanvas
														? layer.clip.colorGrade
														: null}
												chromaConfig={chromaActive
													? getClipChromaKeyState(layer.clip, layer.clipTime)
													: null}
												backgroundRemoval={layer.clip.backgroundRemoval ?? null}
												{previewQuality}
												/>
											{:else if needsGradedCanvas}
												<GradedLayer
													src={layer.asset.src}
													mediaKind={layer.asset.kind}
													sourceTime={layer.sourceTime}
													{isPlaying}
													muted={previewMuted ||
														layer.trackMuted ||
														layer.clip.reversed === true ||
														linkedAudioVisualClipIds.has(layer.clip.id)}
													syncEveryTick={layer.clip.reversed === true || steppingBackward || isSpeedCurveClip(layer)}
													reversed={layer.clip.reversed === true || steppingBackward}
													playbackRate={getLayerPlaybackRate(layer)}
													volume={getLayerEffectiveVolume(layer, visualState)}
													trackId={layer.trackId}
													grade={layer.clip.colorGrade!}
													chromaConfig={chromaActive
														? getClipChromaKeyState(layer.clip, layer.clipTime)
														: null}
													framing={getClipFraming(layer.clip)}
													{previewQuality}
												/>
											{:else if chromaActive}
												<ChromaKeyLayer
													src={layer.asset.src}
													mediaKind={layer.asset.kind}
													sourceTime={layer.sourceTime}
													{isPlaying}
													muted={previewMuted ||
														layer.trackMuted ||
														layer.clip.reversed === true ||
														linkedAudioVisualClipIds.has(layer.clip.id)}
													syncEveryTick={layer.clip.reversed === true || steppingBackward || isSpeedCurveClip(layer)}
													reversed={layer.clip.reversed === true || steppingBackward}
													playbackRate={getLayerPlaybackRate(layer)}
													volume={getLayerEffectiveVolume(layer, visualState)}
													trackId={layer.trackId}
													config={getClipChromaKeyState(layer.clip, layer.clipTime)}
													framing={getClipFraming(layer.clip)}
													{previewQuality}
												/>
																							{:else if layer.asset?.kind === 'video'}
												<video
													src={layer.asset.src}
													playsinline
													preload="auto"
													class="pointer-events-none size-full"
													style:object-fit={layer.clip.framingMode === 'fill' ? 'cover' : 'contain'}
													style:transform={getFramingStyle(layer.clip)}
													use:syncMedia={{
														time: layer.sourceTime,
														playing: isPlaying,
														muted:
															previewMuted ||
															layer.trackMuted ||
															layer.clip.reversed === true ||
															hasAudioEnhance(layer) ||
															linkedAudioVisualClipIds.has(layer.clip.id),
														playbackRate: getLayerPlaybackRate(layer), syncEveryTick: layer.clip.reversed === true || steppingBackward || isSpeedCurveClip(layer),
														reversed: layer.clip.reversed === true || steppingBackward
													}}
													use:syncMediaAudio={{
														trackId: layer.trackId,
														volume: getLayerEffectiveVolume(layer, visualState)
													}}
												>
													<track kind="captions" />
												</video>
												{#if hasAudioEnhance(layer) && !linkedAudioVisualClipIds.has(layer.clip.id)}
													<EnhancedAudioLayer
														assetId={layer.clip.assetId ?? layer.asset.id}
														src={layer.asset.src}
														enhance={layer.clip.audioEnhance ?? DEFAULT_CLIP_AUDIO_ENHANCE}
														reversed={layer.clip.reversed === true}
														sourceTime={layer.sourceTime}
														{isPlaying}
														rate={getLayerPlaybackRate(layer)}
														volume={getLayerEffectiveVolume(layer, visualState)}
														trackId={layer.trackId}
													/>
												{:else if layer.clip.reversed === true && !linkedAudioVisualClipIds.has(layer.clip.id)}
													<ReverseAudioLayer
														src={layer.asset.src}
														sourceTime={layer.sourceTime}
														{isPlaying}
														rate={getLayerPlaybackRate(layer)}
														volume={getLayerEffectiveVolume(layer, visualState)}
														trackId={layer.trackId}
													/>
												{/if}
											{:else}
												<img
													src={layer.asset.src}
													alt={layer.clip.name}
													class="pointer-events-none size-full"
													style:object-fit={layer.clip.framingMode === 'fill' ? 'cover' : 'contain'}
													style:transform={getFramingStyle(layer.clip)}
												/>
											{/if}
										{:else if layer.clip.sticker}
											<StickerLayer
												value={layer.clip.sticker}
												color={layer.clip.stickerColor ?? '#ffffff'}
												clipId={layer.clip.id}
												{previewQuality}
											/>
										{:else if layer.clip.shapeStyle}
											{@const shape = layer.clip.shapeStyle}
											{@const frameWidth = Math.max(1, canvasSize.width)}
											{@const frameHeight = Math.max(1, canvasSize.height)}
											{@const shapeBox = getShapeGeometry(shape, frameWidth, frameHeight)}
											{@const shapeCx = frameWidth / 2}
											{@const shapeCy = frameHeight / 2}
											{@const shapeX1 = shapeCx - shapeBox.width / 2}
											{@const shapeX2 = shapeCx + shapeBox.width / 2}
											{@const shapeFill = shape.fill === 'transparent' ? 'none' : shape.fill}
											{@const shapeStroke = shapeBox.strokeWidth > 0 ? shape.strokeColor : 'none'}
											<div
												class="pointer-events-none absolute inset-0"
												data-shape-layer={layer.clip.id}
												style:opacity={shape.opacity}
											>
												<svg
													class="size-full overflow-visible"
													viewBox={`0 0 ${frameWidth} ${frameHeight}`}
													aria-hidden="true"
												>
													{#if shape.kind === 'rectangle'}
														<rect
															x={shapeX1}
															y={shapeCy - shapeBox.height / 2}
															width={shapeBox.width}
															height={shapeBox.height}
															rx={shapeBox.radius}
															ry={shapeBox.radius}
															fill={shapeFill}
															stroke={shapeStroke}
															stroke-width={shapeBox.strokeWidth}
														/>
													{:else if shape.kind === 'ellipse'}
														<ellipse
															cx={shapeCx}
															cy={shapeCy}
															rx={shapeBox.width / 2}
															ry={shapeBox.height / 2}
															fill={shapeFill}
															stroke={shapeStroke}
															stroke-width={shapeBox.strokeWidth}
														/>
													{:else}
														<line
															x1={shapeX1}
															y1={shapeCy}
															x2={shape.kind === 'arrow' ? shapeX2 - shapeBox.arrowHead * 0.85 : shapeX2}
															y2={shapeCy}
															stroke={shape.strokeColor}
															stroke-width={shapeBox.thickness}
															stroke-linecap="round"
														/>
														{#if shape.kind === 'arrow'}
															<polyline
																points={`${shapeX2 - shapeBox.arrowHead},${shapeCy - shapeBox.arrowHead * 0.55} ${shapeX2},${shapeCy} ${shapeX2 - shapeBox.arrowHead},${shapeCy + shapeBox.arrowHead * 0.55}`}
																fill="none"
																stroke={shape.strokeColor}
																stroke-width={shapeBox.thickness}
																stroke-linecap="round"
																stroke-linejoin="round"
															/>
														{/if}
													{/if}
												</svg>
											</div>
										{:else}
											<div
												class="mx-auto flex size-full items-center justify-center px-6 text-center text-foreground"
												data-title-text={layer.clip.id}
												style={getTitleCss(layer.clip.textStyle)}
												contenteditable={editingTitleId === layer.clip.id ? 'plaintext-only' : undefined}
												bind:this={titleEditElement}
												role={editingTitleId === layer.clip.id ? 'textbox' : undefined}
												onblur={() => commitTitleText(layer)}
												onkeydown={(event) => handleTitleTextKeydown(event, layer)}
												aria-label={t('titleTextX', { name: layer.clip.name })}
											>
												{#if getKaraokeLine(layer)}
													<span
														class="max-w-full px-[2%] py-[0.5%]"
														style:background-color={layer.clip.textStyle?.backgroundColor ??
															'transparent'}
														style:white-space="pre-wrap"
													>
														{#each getKaraokeLine(layer) ?? [] as word (word.key)}{word.prefix}<span
																style:color={word.active ? karaokeStyle?.highlightColor : undefined}
																style:font-weight={word.active ? 800 : undefined}
																>{word.text}</span
															>{/each}
													</span>
												{:else if editingTitleId === layer.clip.id}
													<span style={getTitleBoxCss(layer.clip.textStyle)}></span>
												{:else}
													<span
														class="max-w-full"
														style={getTitleBoxCss(layer.clip.textStyle)}
													>
														{layer.clip.name}
													</span>
												{/if}
											</div>
										{/if}
										{#if styleActive && clipStyleCss?.border}
											<div
												class="pointer-events-none absolute inset-0"
												style:border={clipStyleCss.border}
												style:border-radius={clipStyleCss.borderRadius}
												aria-hidden="true"
											></div>
										{/if}
									</div>
								</div>
								{#if selectedClipId === layer.clip.id && !layer.trackLocked}
									{#each ['left-1 top-1 cursor-nwse-resize', 'right-1 top-1 cursor-nesw-resize', 'bottom-1 left-1 cursor-nesw-resize', 'bottom-1 right-1 cursor-nwse-resize'] as handle (handle)}
										<button
											type="button"
											class={cn(
												'absolute z-10 size-3 touch-none rounded-sm border-2 border-primary bg-background shadow-sm',
												handle
											)}
											style:transform={`scale(${1 / visualTransform.scale})`}
											data-resize-handle
											onpointerdown={(event) => startVisualResize(event, layer)}
											aria-label={t('resizeX', { name: layer.clip.name })}
										></button>
									{/each}
									<button
										type="button"
										class={cn(
											'absolute left-1/2 z-10 size-3 touch-none cursor-grab rounded-full border-2 border-primary bg-background shadow-sm',
											// keep the handle inside the frame when the layer sits off-center
											visualTransform.y < 50 ? 'bottom-1' : 'top-1'
										)}
										style:transform={`translateX(-50%) scale(${1 / visualTransform.scale})`}
										data-rotate-handle
										onpointerdown={(event) => startVisualRotate(event, layer)}
										aria-label={t('rotateX', { name: layer.clip.name })}
										data-title-rotate
									></button>
								{/if}
							</div>
						</div>
					{/if}
				{/snippet}

				{#if blurFillLayer && blurFillLayer.asset}
					{#key blurFillLayer.clip.id}
						<div
							class="pointer-events-none absolute inset-0 overflow-hidden"
							data-blur-fill-background
							aria-hidden="true"
						>
							{#if blurFillLayer.asset.kind === 'video'}
								<video
									src={blurFillLayer.asset.src}
									playsinline
									preload="auto"
									muted
									class="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 object-cover"
									style:width={`${BLUR_FILL_OVERSCAN * 100}%`}
									style:height={`${BLUR_FILL_OVERSCAN * 100}%`}
									style:filter={`blur(${blurFillRadius.toFixed(2)}px) brightness(${(1 - BLUR_FILL_DARKEN_ALPHA).toFixed(2)})`}
									use:syncMedia={{
										time: blurFillLayer.sourceTime,
										playing: isPlaying,
										muted: true,
										playbackRate: getLayerPlaybackRate(blurFillLayer),
										syncEveryTick:
											blurFillLayer.clip.reversed === true ||
											steppingBackward ||
											isSpeedCurveClip(blurFillLayer),
										reversed: blurFillLayer.clip.reversed === true || steppingBackward
									}}
								></video>
							{:else}
								<img
									src={blurFillLayer.asset.src}
									alt=""
									class="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 object-cover"
									style:width={`${BLUR_FILL_OVERSCAN * 100}%`}
									style:height={`${BLUR_FILL_OVERSCAN * 100}%`}
									style:filter={`blur(${blurFillRadius.toFixed(2)}px) brightness(${(1 - BLUR_FILL_DARKEN_ALPHA).toFixed(2)})`}
								/>
							{/if}
						</div>
					{/key}
				{/if}

				{#each renderTree as node (node.key)}
					{@render renderNode(node)}
				{/each}

				{#each selectedMaskLayer ? [selectedMaskLayer] : [] as layer (layer.clip.id)}
					{@const maskEdit = getMaskDraft(layer)}
					{#if maskEdit}
						<div class="pointer-events-none absolute inset-0">
							<div
								class="pointer-events-auto absolute cursor-move touch-none border-2 border-primary/90 bg-primary/10"
								style:left={`${maskEdit.x * 100}%`}
								style:top={`${maskEdit.y * 100}%`}
								style:width={`${maskEdit.w * 100}%`}
								style:height={`${maskEdit.h * 100}%`}
								style:border-radius={maskEdit.shape === 'ellipse' ? '50%' : '2px'}
								role="presentation"
								data-region-mask-box
								onpointerdown={(event) => startMaskDrag(event, layer, 'move')}
							></div>
							{#each maskHandlePositions as handle (handle.mode)}
								<button
									type="button"
									class={cn(
										'pointer-events-auto absolute z-10 size-3 touch-none rounded-sm border-2 border-primary bg-background shadow-sm',
										handle.class
									)}
									style:left={`${(handle.mode.includes('w') ? maskEdit.x : maskEdit.x + maskEdit.w) * 100}%`}
									style:top={`${(handle.mode.includes('n') ? maskEdit.y : maskEdit.y + maskEdit.h) * 100}%`}
									style:transform="translate(-50%, -50%)"
									data-region-mask-handle={handle.mode}
									onpointerdown={(event) => startMaskDrag(event, layer, handle.mode)}
									aria-label={t('resizeMaskAria', { mode: handle.mode })}
								></button>
							{/each}
						</div>
					{/if}
				{/each}

				{#each audioLayers as layer, index (`audio-${layer.trackId}-${layer.clip.sourceInstanceId ?? layer.clip.id}-${index}`)}
					{@const audioState = getClipVisualState(layer.clip, layer.clipTime)}
					{#if layer.asset && layer.asset.playbackSupported !== false}
						{#if hasAudioEnhance(layer)}
							<EnhancedAudioLayer
								assetId={layer.clip.assetId ?? layer.asset.id}
								src={layer.asset.src}
								enhance={layer.clip.audioEnhance ?? DEFAULT_CLIP_AUDIO_ENHANCE}
								reversed={layer.clip.reversed === true}
								sourceTime={layer.sourceTime}
								{isPlaying}
								rate={getLayerPlaybackRate(layer)}
								volume={getLayerEffectiveVolume(layer, audioState)}
								trackId={layer.trackId}
							/>
						{:else if layer.clip.reversed === true}
							<ReverseAudioLayer
								src={layer.asset.src}
								sourceTime={layer.sourceTime}
								{isPlaying}
								rate={getLayerPlaybackRate(layer)}
								volume={getLayerEffectiveVolume(layer, audioState)}
								trackId={layer.trackId}
							/>
						{:else}
							<audio
								src={layer.asset.src}
								preload="auto"
								use:syncMedia={{
									time: layer.sourceTime,
									playing: isPlaying,
									muted: previewMuted || layer.trackMuted,
									playbackRate: getLayerPlaybackRate(layer),
									syncEveryTick: false
								}}
								use:syncMediaAudio={{
									trackId: layer.trackId,
									volume: getLayerEffectiveVolume(layer, audioState)
								}}
							></audio>
						{/if}
					{/if}
				{/each}

				{#if visualLayers.length === 0 && adjustmentLayers.length === 0}
					<div
						class="player-empty flex size-full flex-col items-center justify-center gap-1.5 px-6 text-center text-white"
					>
						<p class="player-empty-title text-[13px] font-medium text-white/80">
							{t('noVisualClipAtThePlayhead')}
						</p>
						<p class="player-empty-hint mx-auto max-w-xs text-xs leading-relaxed text-white/45">
							{mediaAssets.length > 0
								? t('noVisualClipHintHasMedia')
								: t('noVisualClipHintNoMedia')}
						</p>
					</div>
				{/if}

				{#if safeZonePreset && safeZoneLayout}
					{@const layout = safeZoneLayout}
					<div
						class="pointer-events-none absolute inset-0 z-50"
						data-safe-zone-overlay={safeZonePreset.id}
						aria-hidden="true"
					>
						{#each layout.regions as region (region.id)}
							{@const verticalLabel = usesVerticalSafeZoneLabel(region)}
							<div
								class="absolute overflow-hidden border border-white/40"
								style:left={`${region.rect.x * 100}%`}
								style:top={`${region.rect.y * 100}%`}
								style:width={`${region.rect.width * 100}%`}
								style:height={`${region.rect.height * 100}%`}
								style:background={safeZoneRegionBackground}
								data-safe-zone-region={region.id}
							>
								<span
									class="m-1 block truncate rounded bg-black/65 px-1 py-0.5 leading-none font-medium text-white shadow-sm"
									style:font-size={`${safeZoneLabelFont}px`}
									style:writing-mode={verticalLabel ? 'vertical-rl' : undefined}
								>
									{t(region.labelKey)}
								</span>
							</div>
						{/each}
						<div
							class="absolute border border-dashed border-white bg-white/5"
							style:left={`${layout.safeRect.x * 100}%`}
							style:top={`${layout.safeRect.y * 100}%`}
							style:width={`${layout.safeRect.width * 100}%`}
							style:height={`${layout.safeRect.height * 100}%`}
							style:box-shadow="0 0 0 1px rgba(0,0,0,0.5), inset 0 0 0 1px rgba(0,0,0,0.35)"
							data-safe-zone-safe-rect
						>
							<span
								class="absolute top-1 left-1 max-w-[calc(100%-8px)] truncate rounded bg-black/65 px-1 py-0.5 leading-none font-medium text-white shadow-sm"
								style:font-size={`${safeZoneLabelFont}px`}
							>
								{t(safeZonePreset.labelKey)} · {t('safeZoneSafeLabel')}
							</span>
						</div>
					</div>
				{/if}
				{#if showGuides}
					<div class="pointer-events-none absolute inset-[10%] z-50 border border-white/25"></div>
					<div class="pointer-events-none absolute inset-[5%] z-50 border border-white/15"></div>
					<div
						class="pointer-events-none absolute top-0 left-1/2 z-50 h-full w-px bg-white/15"
					></div>
					<div
						class="pointer-events-none absolute top-1/2 left-0 z-50 h-px w-full bg-white/15"
					></div>
				{/if}
				{#if snapGuideX !== null}
					<div
						class="pointer-events-none absolute top-0 bottom-0 z-[60] w-px bg-primary"
						style:left={snapGuideX === 100 ? 'calc(100% - 1px)' : `${snapGuideX}%`}
					></div>
				{/if}
				{#if snapGuideY !== null}
					<div
						class="pointer-events-none absolute right-0 left-0 z-[60] h-px bg-primary"
						style:top={snapGuideY === 100 ? 'calc(100% - 1px)' : `${snapGuideY}%`}
					></div>
				{/if}

				{#if splitViewOpen}
					<SplitViewOverlay
						{tracks}
						{mediaAssets}
						time={currentTime}
						{isPlaying}
						{previewQuality}
					/>
				{/if}
			</div>
		</div>

		{#if scopesOpen}
			<ScopesPanel
				{tracks}
				{mediaAssets}
				time={currentTime}
				{isPlaying}
				{aspectRatio}
				onClose={() => (scopesOpen = false)}
			/>
		{/if}
	</div>

	<!-- bottom transport bar -->
	<div class="relative z-20 shrink-0 border-t border-border bg-card safe-bottom">
		<div class="player-transport flex h-10 items-center justify-between gap-2 px-2 sm:px-3">
			<div class="flex min-w-0 items-center gap-1">
				<Button
					variant="default"
					size="icon"
					class="size-7 shrink-0 rounded-full"
					onclick={togglePlayback}
					aria-label={isPlaying ? t('pause') : t('play')}
					title={isPlaying ? t('pause') : t('play')}
				>
					{#if isPlaying}
						<Icon icon="Pause" class="size-4" />
					{:else}
						<Icon icon="Play" class="size-4" />
					{/if}
				</Button>

				<Button
					variant="ghost"
					size="icon-xs"
					class={transportIconClass}
					onclick={() => jumpToCut('previous')}
					aria-label={t('goToPreviousCut')}
					title={t('goToPreviousCut')}
					data-cut-nav="previous"
				>
					<Icon icon="ArrowLeftToLine" class="size-4" />
				</Button>

				<Button
					variant="ghost"
					size="icon-xs"
					class={transportIconClass}
					onclick={() => jumpToCut('next')}
					aria-label={t('goToNextCut')}
					title={t('goToNextCut')}
					data-cut-nav="next"
				>
					<Icon icon="ArrowRightToLine" class="size-4" />
				</Button>

				<span
					class="flex min-w-0 shrink-0 items-baseline gap-1 font-mono text-xs font-medium tabular-nums"
				>
					<span class="text-foreground">{currentTimeLabel}</span>
					<span class="text-muted-foreground/60">/</span>
					<span class="text-muted-foreground">{durationLabel}</span>
				</span>

				<Button
					variant="ghost"
					size="icon-xs"
					class={cn(transportIconClass, loopEnabled && transportActiveClass)}
					onclick={toggleLoop}
					aria-label={t('toggleLoopPlayback')}
					aria-pressed={loopEnabled}
					title={loopTitle}
					data-loop-state={loopEnabled
						? activePlaybackRange.hasRange
							? 'range'
							: 'timeline'
						: 'off'}
				>
					<Icon icon="Repeat2" class="size-4" />
				</Button>

				{#if activePlaybackRange.hasRange}
					<span
						class={cn(
							'flex h-7 shrink-0 items-center gap-1.5 rounded-md border px-1.5 text-xs font-medium transition-colors',
							loopEnabled
								? 'border-primary/40 bg-wash text-primary'
								: 'border-border text-muted-foreground'
						)}
						title={loopTitle}
						aria-label={loopTitle}
						data-testid="playback-range-indicator"
						data-loop-state={loopEnabled ? 'range' : 'off'}
					>
						<span
							class={cn(
								'size-1.5 shrink-0 rounded-full',
								loopEnabled ? 'bg-primary' : 'bg-muted-foreground/50'
							)}
						></span>
						<span class="transport-range-label"
							>{loopEnabled ? t('playbackRangeLoopBadge') : t('playbackRangeBadge')}</span
						>
					</span>
				{/if}

				<div class="transport-speed shrink-0">
					<Select.Root
						type="single"
						value={String(playbackRate)}
						onValueChange={handlePlaybackRateChange}
					>
						<Select.Trigger
							size="sm"
							class="h-7 min-w-10 shrink-0 border-0 bg-transparent px-1.5 text-xs font-medium text-muted-foreground shadow-none hover:text-foreground"
							aria-label={t('previewPlaybackSpeed')}
							title={t('previewPlaybackSpeedHint')}
							data-testid="preview-playback-speed"
						>
							<span>{formatPreviewPlaybackSpeed(playbackRate)}</span>
						</Select.Trigger>
						<Select.Content align="end" side="top">
							{#each PREVIEW_PLAYBACK_SPEEDS as rate (rate)}
								<Select.Item
									value={String(rate)}
									label={formatPreviewPlaybackSpeed(rate)}
									data-testid={`preview-playback-speed-${rate}`}
								/>
							{/each}
						</Select.Content>
					</Select.Root>
				</div>

				<Button
					variant="ghost"
					size="icon-xs"
					class={cn(transportIconClass, previewMuted && transportActiveClass)}
					onclick={togglePreviewMute}
					aria-label={previewMuted ? t('unmutePreview') : t('mutePreview')}
					title={previewMuted ? t('unmutePreview') : t('mutePreview')}
				>
					{#if previewMuted}
						<Icon icon="VolumeX" class="size-4" />
					{:else}
						<Icon icon="Volume2" class="size-4" />
					{/if}
				</Button>
				<input
					type="range"
					min="0"
					max="1"
					step="0.05"
					bind:value={previewAudio.volume}
					aria-label={t('previewVolume')}
					class="transport-volume h-1 w-14 cursor-pointer accent-primary"
				/>
			</div>

			<div class="flex shrink-0 items-center gap-1">
				<div class="transport-aspect shrink-0">
					<Select.Root type="single" value={aspectRatioMode} onValueChange={handleAspectRatioChange}>
						<Select.Trigger
							size="sm"
							class="h-7 min-w-0 max-w-28 border-0 bg-transparent px-1.5 text-xs font-medium text-muted-foreground shadow-none hover:text-foreground"
							aria-label={t('previewAspectRatio')}
							title={t('previewAspectRatio')}
						>
							<span class="truncate">
								{#if aspectRatioMode === 'auto'}
									<span class="transport-aspect-prefix">Auto </span>{formatPlayerAspectRatio(
										aspectRatio
									)}
								{:else if aspectRatioMode === 'custom'}
									<span class="transport-aspect-prefix">Custom </span>{formatPlayerAspectRatio(
										aspectRatio
									)}
								{:else}
									{aspectRatioMode}
								{/if}
							</span>
						</Select.Trigger>
						<Select.Content align="end" side="top">
							<Select.Item value="auto" label="Auto (fit media)" />
							<Select.Item value="custom" label="Custom (project settings)" />
							{#each PLAYER_ASPECT_RATIO_PRESETS as presetId (presetId)}
								<Select.Item value={presetId} label={presetId} />
							{/each}
						</Select.Content>
					</Select.Root>
				</div>

				<div class="transport-zoom flex shrink-0 items-center">
					<Button
						variant="ghost"
						size="icon-xs"
						class={transportIconClass}
						onclick={zoomOut}
						aria-label={t('zoomOutPreview')}
						title={t('zoomOutPreview')}
					>
						<Icon icon="Minus" class="size-4" />
					</Button>
					<button
						type="button"
						class="h-7 min-w-10 rounded-md px-1 text-center text-xs font-medium text-muted-foreground tabular-nums transition-colors hover:bg-accent hover:text-foreground"
						onclick={fitPreview}
						title={t('fitPreview')}
					>
						{previewZoom}%
					</button>
					<Button
						variant="ghost"
						size="icon-xs"
						class={transportIconClass}
						onclick={zoomIn}
						aria-label={t('zoomInPreview')}
						title={t('zoomInPreview')}
					>
						<Icon icon="Plus" class="size-4" />
					</Button>
					<Button
						variant="ghost"
						size="icon-xs"
						class={transportIconClass}
						onclick={fitPreview}
						aria-label={t('fitPreview')}
						title={t('fitPreview')}
					>
						<Icon icon="Expand" class="size-4" />
					</Button>
				</div>

				<Button
					variant="ghost"
					size="icon-xs"
					class={cn(transportIconClass, isFullscreen && transportActiveClass)}
					onclick={toggleFullscreen}
					aria-label={t('toggleFullscreen')}
					title={t('toggleFullscreen')}
				>
					{#if isFullscreen}
						<Icon icon="Minimize" class="size-4" />
					{:else}
						<Icon icon="Maximize" class="size-4" />
					{/if}
				</Button>

				<DropdownMenu.Root bind:open={moreMenuOpen}>
					<DropdownMenu.Trigger>
						{#snippet child({ props })}
							<Button
								{...props}
								variant="ghost"
								size="icon-xs"
								class={cn(
									transportIconClass,
									(scopesOpen ||
										splitViewOpen ||
										showGuides ||
										safeZone !== 'off' ||
										previewQuality !== 'full') &&
										transportActiveClass
								)}
								aria-label={t('moreTools')}
								title={t('moreTools')}
							>
								<Icon icon="SlidersHorizontal" class="size-4" />
							</Button>
						{/snippet}
					</DropdownMenu.Trigger>
					<DropdownMenu.Content align="end" side="top" sideOffset={8} class="min-w-56">
						<DropdownMenu.Group>
							<DropdownMenu.Label>{t('view')}</DropdownMenu.Label>
							<DropdownMenu.CheckboxItem
								bind:checked={scopesOpen}
								onCheckedChange={() => sound.select()}
								aria-label={t('toggleScopes')}
								title={t('scopesWaveformVectorscopeHistogramParade')}
							>
								<Icon icon="Activity" class="mr-2 size-4" />
								{t('scopes')}
							</DropdownMenu.CheckboxItem>
							<DropdownMenu.CheckboxItem
								bind:checked={showGuides}
								aria-label={t('toggleGuides')}
								title={t('toggleGuides')}
							>
								<Icon icon="Grid3X3" class="mr-2 size-4" />
								{t('guides')}
							</DropdownMenu.CheckboxItem>
							<DropdownMenu.CheckboxItem
								bind:checked={splitViewOpen}
								onCheckedChange={() => sound.select()}
								aria-label={t('toggleBeforeAfterSplitView')}
								title={t('beforeAfterSplitView')}
							>
								<Icon icon="Columns2" class="mr-2 size-4" />
								{t('beforeAfterSplitView')}
							</DropdownMenu.CheckboxItem>
						</DropdownMenu.Group>
						<DropdownMenu.Sub>
							<DropdownMenu.SubTrigger>
								<Icon icon="Gauge" class="mr-2 size-4" />
								{t('previewQuality')}
							</DropdownMenu.SubTrigger>
							<DropdownMenu.SubContent class="w-48">
								<DropdownMenu.RadioGroup
									value={previewQuality}
									onValueChange={handlePreviewQualityChange}
								>
									{#each PREVIEW_QUALITY_OPTIONS as option (option.id)}
										<DropdownMenu.RadioItem
											value={option.id}
											data-preview-quality-option={option.id}
										>
											{t(option.labelKey)}
										</DropdownMenu.RadioItem>
									{/each}
								</DropdownMenu.RadioGroup>
							</DropdownMenu.SubContent>
						</DropdownMenu.Sub>
						<DropdownMenu.Sub>
							<DropdownMenu.SubTrigger>
								<Icon icon="Smartphone" class="mr-2 size-4" />
								{t('safeZone')}
							</DropdownMenu.SubTrigger>
							<DropdownMenu.SubContent class="w-56">
								<DropdownMenu.RadioGroup value={safeZone} onValueChange={handleSafeZoneChange}>
									<DropdownMenu.RadioItem value="off">{t('safeZoneOff')}</DropdownMenu.RadioItem>
									{#each SAFE_ZONE_PRESETS as preset (preset.id)}
										<DropdownMenu.RadioItem value={preset.id}
											>{t(preset.labelKey)}</DropdownMenu.RadioItem
										>
									{/each}
								</DropdownMenu.RadioGroup>
							</DropdownMenu.SubContent>
						</DropdownMenu.Sub>
						<DropdownMenu.Separator />
						<DropdownMenu.Sub>
							<DropdownMenu.SubTrigger>
								<Icon icon="LayoutTemplate" class="mr-2 size-4" />
								{t('socialMediaTemplates')}
							</DropdownMenu.SubTrigger>
							<DropdownMenu.SubContent class="w-64">
								<DropdownMenu.Group>
									<DropdownMenu.Label>{t('socialTemplates')}</DropdownMenu.Label>
									{#each SOCIAL_TEMPLATES as template (template.id)}
										{@const preview = getTemplatePreviewSize(template)}
										<DropdownMenu.Item
											title={t(template.description)}
											onSelect={() => applySocialTemplate(template)}
										>
											<span
												class="flex shrink-0 items-center justify-center rounded-[3px] bg-background ring-1 ring-border"
												style:width={`${preview.width}px`}
												style:height={`${preview.height}px`}
											></span>
											<span class="min-w-0 flex-1">
												<span class="flex items-center gap-1.5">
													<span class="truncate text-xs font-medium text-foreground"
														>{t(template.name)}</span
													>
													<span
														class="shrink-0 rounded-sm bg-secondary px-1 py-px text-xs font-medium text-muted-foreground tabular-nums"
													>
														{template.ratioLabel}
													</span>
												</span>
												<span class="block truncate text-xs text-muted-foreground">
													{t(template.platform)}
												</span>
												<span class="block truncate text-xs text-muted-foreground/70 tabular-nums">
													{template.resolutionLabel} · export keeps this ratio
												</span>
											</span>
										</DropdownMenu.Item>
									{/each}
								</DropdownMenu.Group>
							</DropdownMenu.SubContent>
						</DropdownMenu.Sub>
					</DropdownMenu.Content>
				</DropdownMenu.Root>
			</div>
		</div>
	</div>
</section>

<style>
	.player-transport {
		container-type: inline-size;
	}

	.transport-range-label,
	.transport-aspect-prefix,
	.transport-volume {
		display: none;
	}

	@container (min-width: 740px) {
		.transport-range-label,
		.transport-aspect-prefix {
			display: inline;
		}
	}

	@container (min-width: 860px) {
		.transport-volume {
			display: block;
		}
	}

	@container (max-width: 615px) {
		.transport-speed {
			display: none;
		}
	}

	@container (max-width: 580px) {
		.transport-zoom,
		.transport-aspect {
			display: none;
		}
	}
</style>
