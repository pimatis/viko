<script lang="ts" module>
	import { addCollection } from '@iconify/svelte';
	import solar from './solar.json';

	// The Solar subset ships with the app, so icons render with no network.
	addCollection(solar);

	/** Map of the icon names used across the UI to their Solar icon names. */
	export const iconNames = {
		Activity: 'solar:pulse-linear',
		AlignCenter: 'solar:text-align-center-linear',
		AlignHorizontalDistributeCenter: 'solar:align-horizontal-center-linear',
		AlignLeft: 'solar:align-left-linear',
		AlignRight: 'solar:align-right-linear',
		Aperture: 'solar:camera-minimalistic-linear',
		ArrowDownToLine: 'solar:arrow-down-to-line-linear',
		ArrowLeftRight: 'solar:square-transfer-horizontal-linear',
		ArrowLeftToLine: 'solar:arrow-left-to-line-linear',
		ArrowRight: 'solar:arrow-right-linear',
		ArrowRightToLine: 'solar:arrow-right-to-line-linear',
		AudioLines: 'solar:music-notes-linear',
		AudioWaveform: 'solar:graph-linear',
		BetweenHorizontalStart: 'solar:chevrons-right-left-linear',
		Bold: 'solar:text-bold-linear',
		BookMarked: 'solar:bookmark-linear',
		BookOpen: 'solar:book-linear',
		Camera: 'solar:camera-linear',
		Captions: 'solar:subtitles-linear',
		Check: 'solar:check-linear',
		ChevronDown: 'solar:alt-arrow-down-linear',
		ChevronLeft: 'solar:alt-arrow-left-linear',
		ChevronRight: 'solar:alt-arrow-right-linear',
		ChevronUp: 'solar:alt-arrow-up-linear',
		Circle: 'solar:circle-linear',
		CirclePlus: 'solar:add-circle-linear',
		Clapperboard: 'solar:clapperboard-linear',
		ClipboardPaste: 'solar:clipboard-paste-linear',
		Clock: 'solar:clock-circle-linear',
		Cloud: 'solar:cloud-linear',
		Columns2: 'solar:columns-2-linear',
		Compass: 'solar:compass-linear',
		Contrast: 'solar:contrast-linear',
		Copy: 'solar:copy-linear',
		CopyPlus: 'solar:copy-plus-linear',
		Crosshair: 'solar:target-linear',
		Diamond: 'solar:diamond-linear',
		Download: 'solar:download-linear',
		Droplet: 'solar:waterdrop-linear',
		Eraser: 'solar:eraser-linear',
		Expand: 'solar:maximize-linear',
		Eye: 'solar:eye-linear',
		EyeOff: 'solar:eye-closed-linear',
		FileImage: 'solar:file-image-linear',
		FileVideo: 'solar:file-video-camera-linear',
		Film: 'solar:video-frame-linear',
		FlipHorizontal2: 'solar:flip-horizontal-linear',
		Focus: 'solar:text-field-focus-linear',
		Folder: 'solar:folder-linear',
		FolderInput: 'solar:move-to-folder-linear',
		FolderOpen: 'solar:folder-open-linear',
		FolderPlus: 'solar:folder-plus-linear',
		Gauge: 'solar:graph-up-linear',
		Grid3X3: 'solar:grid-3x3-linear',
		GripHorizontal: 'solar:grip-horizontal-linear',
		GripVertical: 'solar:grip-vertical-linear',
		Group: 'solar:layers-minimalistic-linear',
		Hand: 'solar:hand-linear',
		Heart: 'solar:heart-linear',
		HelpCircle: 'solar:question-circle-linear',
		History: 'solar:history-linear',
		Image: 'solar:gallery-linear',
		ImagePlus: 'solar:gallery-plus-linear',
		KeyRound: 'solar:key-linear',
		Keyboard: 'solar:keyboard-linear',
		Languages: 'solar:translate-linear',
		Layers: 'solar:layers-linear',
		LayoutTemplate: 'solar:layout-list-linear',
		Lightbulb: 'solar:lightbulb-linear',
		ListFilter: 'solar:filter-linear',
		ListPlus: 'solar:playlist-linear',
		Loader2: 'solar:refresh-linear',
		Lock: 'solar:lock-linear',
		Magnet: 'solar:magnet-linear',
		MapPin: 'solar:map-point-linear',
		Maximize: 'solar:maximize-linear',
		Maximize2: 'solar:maximize-linear',
		Merge: 'solar:git-merge-linear',
		Menu: 'solar:hamburger-menu-linear',
	MessageCircle: 'solar:chat-round-linear',
		Mic: 'solar:microphone-linear',
		Minimize: 'solar:minimize-linear',
		Minus: 'solar:minus-linear',
		MonitorPlay: 'solar:monitor-linear',
		Moon: 'solar:moon-linear',
		MousePointer2: 'solar:cursor-linear',
		MoveRight: 'solar:arrow-right-linear',
		Music: 'solar:music-note-linear',
		Music2: 'solar:music-notes-linear',
		Palette: 'solar:palette-linear',
		PanelLeft: 'solar:panel-left-linear',
		PanelLeftClose: 'solar:panel-left-close-linear',
		PanelRightClose: 'solar:panel-right-close-linear',
		Pause: 'solar:pause-linear',
		Pencil: 'solar:pen-linear',
		Pipette: 'solar:pipette-linear',
		Play: 'solar:play-linear',
		Plus: 'solar:add-square-linear',
		Redo2: 'solar:undo-right-round-linear',
		RefreshCw: 'solar:refresh-linear',
		Repeat2: 'solar:repeat-linear',
		RotateCcw: 'solar:rotate-anticlockwise-linear',
		Save: 'solar:diskette-linear',
		Scan: 'solar:eye-scan-linear',
		ScanEye: 'solar:eye-scan-linear',
		Scissors: 'solar:scissors-linear',
		Search: 'solar:magnifier-linear',
		Settings: 'solar:settings-linear',
		Share: 'solar:share-linear',
		Share2: 'solar:share-linear',
		Shuffle: 'solar:shuffle-linear',
		SkipBack: 'solar:skip-previous-linear',
		SkipForward: 'solar:skip-next-linear',
		Slice: 'solar:video-frame-cut-linear',
		SlidersHorizontal: 'solar:tuning-linear',
		Smartphone: 'solar:smartphone-2-linear',
		Snowflake: 'solar:snowflake-linear',
		Sparkles: 'solar:sparkles-linear',
		Square: 'solar:box-minimalistic-linear',
		SquareDashed: 'solar:square-dashed-linear',
		Star: 'solar:star-linear',
		Sticker: 'solar:sticker-smile-circle-linear',
		SunMedium: 'solar:sun-linear',
		ThermometerSnowflake: 'solar:thermometer-linear',
		ThermometerSun: 'solar:thermometer-linear',
		TimerReset: 'solar:clock-circle-linear',
		Trash: 'solar:trash-bin-minimalistic-linear',
		Trash2: 'solar:trash-bin-minimalistic-linear',
		TriangleAlert: 'solar:danger-triangle-linear',
		Type: 'solar:text-align-left-linear',
		Undo: 'solar:undo-left-round-linear',
		Undo2: 'solar:undo-left-linear',
		Ungroup: 'solar:layers-linear',
		Unlock: 'solar:lock-unlocked-linear',
		Upload: 'solar:upload-linear',
		Vibrate: 'solar:pulse-linear',
		Volume2: 'solar:volume-linear',
		VolumeX: 'solar:volume-off-linear',
		Wand2: 'solar:magic-wand-linear',
		Workflow: 'solar:workflow-linear',
		X: 'solar:close-linear',
		Zap: 'solar:bolt-linear',
		ZoomIn: 'solar:magnifier-zoom-in-linear',
		ZoomOut: 'solar:magnifier-zoom-out-linear'
	} as const;

	export type IconName = keyof typeof iconNames;

	/** Lucide's default stroke width, kept so the Solar strokes stay as light. */
	const STROKE = 1.5;

	/**
	 * `IconifyIcon` with the old Lucide import shape: an icon name plus a
	 * `default` export, so data-driven `icon:` fields keep working.
	 */
	export type Icon = string & { readonly __icon: unique symbol };

	export function icon(name: IconName): Icon {
		return iconNames[name] as Icon;
	}
</script>

<script lang="ts">
	import Iconify from '@iconify/svelte';

	let {
		icon,
		class: className = 'size-4',
		strokeWidth = STROKE,
		...rest
	}: {
		icon: IconName | Icon | (string & {});
		class?: string;
		strokeWidth?: number;
		[label: string]: unknown;
	} = $props();

	const name = $derived(icon.includes(':') ? icon : (iconNames[icon as IconName] ?? 'solar:circle-linear'));
</script>

<Iconify
	icon={name}
	class={className}
	style="--iconify-stroke-width: {strokeWidth};"
	aria-hidden="true"
	{...rest}
/>
