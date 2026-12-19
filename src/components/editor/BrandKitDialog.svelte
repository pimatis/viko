<script lang="ts">
	import { onDestroy } from 'svelte';
	import Icon from '$lib/icons/Icon.svelte';
	import { Button } from '$lib/components/ui/button';
	import * as Dialog from '$lib/components/ui/dialog';
	import { CAPTION_PRESETS } from '$lib/editor/captions';
	import { TITLE_FONTS } from '$lib/editor/text';
	import {
		BRAND_LOWER_THIRD_PRESETS,
		buildBrandCaptionPreset,
		buildBrandLowerThirdPreset,
		cloneBrandKit,
		DEFAULT_BRAND_KIT,
		MAX_BRAND_LOGO_BYTES,
		type BrandKit,
		type BrandPalette
	} from '$lib/editor/brand';
	import { brand } from '$lib/editor/brand.svelte';
	import type { EditorState } from '$lib/editor/state.svelte';
	import { sound } from '$lib/sound';
	import { t, type MessageKey } from '$lib/i18n/index.svelte';

	let { editor }: { editor: EditorState } = $props();

	let draft = $state<BrandKit>(cloneBrandKit(DEFAULT_BRAND_KIT));
	let logoBlob = $state<Blob | null>(null);
	let logoPreviewUrl = $state<string | null>(null);
	let saving = $state(false);
	let applying = $state(false);
	let error = $state<string | null>(null);
	let notice = $state<string | null>(null);
	let dirty = $state(false);
	let fileInput = $state<HTMLInputElement | null>(null);
	let scrollBody = $state<HTMLElement | null>(null);
	let initializedForOpen = false;

	const busy = $derived(saving || applying);
	const captionPreview = $derived(buildBrandCaptionPreset(draft));
	const lowerThirdPreview = $derived(buildBrandLowerThirdPreset(draft));

	const paletteRoles: { key: keyof BrandPalette; label: MessageKey }[] = [
		{ key: 'primary', label: 'brandKitPrimary' },
		{ key: 'accent', label: 'brandKitAccent' },
		{ key: 'text', label: 'brandKitTextColor' },
		{ key: 'background', label: 'brandKitBackground' }
	];

	function revokePreview() {
		if (logoPreviewUrl) {
			URL.revokeObjectURL(logoPreviewUrl);
			logoPreviewUrl = null;
		}
	}

	function setLogoPreview(blob: Blob | null) {
		revokePreview();
		logoBlob = blob;
		if (blob) logoPreviewUrl = URL.createObjectURL(blob);
	}

	$effect(() => {
		if (!editor.brandKitOpen) {
			if (initializedForOpen) {
				initializedForOpen = false;
				revokePreview();
			}
			return;
		}
		if (!brand.loaded) {
			void brand.load();
			return;
		}
		if (initializedForOpen) return;
		initializedForOpen = true;
		draft = cloneBrandKit(brand.kit);
		setLogoPreview(brand.logoBlob);
		saving = false;
		applying = false;
		error = null;
		notice = null;
		dirty = false;
		requestAnimationFrame(() => {
			if (scrollBody) scrollBody.scrollTop = 0;
		});
	});

	onDestroy(revokePreview);

	function clearStatus() {
		error = null;
		notice = null;
	}

	function updatePalette(key: keyof BrandPalette, value: string) {
		draft = { ...draft, palette: { ...draft.palette, [key]: value } };
		dirty = true;
		clearStatus();
	}

	function updateFont(event: Event) {
		draft = {
			...draft,
			fontFamily:
				event.currentTarget instanceof HTMLSelectElement
					? event.currentTarget.value
					: draft.fontFamily
		};
		dirty = true;
		clearStatus();
	}

	function updateCaptionPreset(event: Event) {
		draft = {
			...draft,
			captionPresetId:
				event.currentTarget instanceof HTMLSelectElement
					? event.currentTarget.value
					: draft.captionPresetId
		};
		dirty = true;
		clearStatus();
	}

	function updateLowerThirdPreset(event: Event) {
		draft = {
			...draft,
			lowerThirdPresetId:
				event.currentTarget instanceof HTMLSelectElement
					? event.currentTarget.value
					: draft.lowerThirdPresetId
		};
		dirty = true;
		clearStatus();
	}

	function imageMimeFromName(name: string): string {
		const extension = name.split('.').at(-1)?.toLowerCase() ?? '';
		if (extension === 'svg') return 'image/svg+xml';
		if (extension === 'jpg' || extension === 'jpeg') return 'image/jpeg';
		if (extension === 'webp') return 'image/webp';
		if (extension === 'gif') return 'image/gif';
		if (extension === 'avif') return 'image/avif';
		return 'image/png';
	}

	function handleLogoChange(event: Event) {
		const input = event.currentTarget as HTMLInputElement;
		const file = input.files?.[0];
		input.value = '';
		if (!file) return;
		clearStatus();
		const looksLikeImage =
			file.type.startsWith('image/') || /\.(png|jpe?g|webp|gif|svg|avif)$/i.test(file.name);
		if (!looksLikeImage || file.size <= 0 || file.size > MAX_BRAND_LOGO_BYTES) {
			error = t('brandKitLogoInvalid');
			return;
		}
		setLogoPreview(file);
		draft = {
			...draft,
			logo: {
				id: crypto.randomUUID(),
				name: file.name,
				mimeType: file.type || imageMimeFromName(file.name),
				size: file.size
			}
		};
		dirty = true;
	}

	function removeLogo() {
		setLogoPreview(null);
		draft = { ...draft, logo: null };
		dirty = true;
		clearStatus();
	}

	async function persistDraft(): Promise<BrandKit> {
		const clean = await brand.save(cloneBrandKit(draft), logoBlob);
		draft = cloneBrandKit(clean);
		dirty = false;
		return clean;
	}

	async function handleSave() {
		if (busy) return;
		clearStatus();
		saving = true;
		try {
			await persistDraft();
			notice = t('brandKitSavedNotice');
			sound.success();
		} catch {
			error = t('brandKitSaveFailed');
			sound.error();
		} finally {
			saving = false;
		}
	}

	async function handleApply() {
		if (busy) return;
		clearStatus();
		applying = true;
		try {
			const clean = await persistDraft();
			await editor.applyBrandKit(clean, brand.logoBlob);
			editor.brandKitOpen = false;
			sound.success();
		} catch {
			error = t('brandKitApplyFailed');
			sound.error();
		} finally {
			applying = false;
		}
	}

	const captionPreviewStyle = $derived.by(() => {
		const style = captionPreview.textStyle;
		const size = Math.max(12, Math.min(18, Math.round(style.fontSize * 0.34)));
		return `font-family: ${style.fontFamily}; font-size: ${size}px; font-weight: ${style.fontWeight}; color: ${style.color}; background-color: ${style.backgroundColor}; text-transform: ${style.textTransform === 'uppercase' ? 'uppercase' : 'none'}; text-align: ${style.textAlign}; padding: 2px 7px; border-radius: 4px; line-height: 1.25; max-width: 100%;`;
	});

	const lowerThirdPreviewStyle = $derived.by(() => {
		const style = lowerThirdPreview.textStyle;
		const size = Math.max(12, Math.min(16, Math.round(style.fontSize * 0.4)));
		return `font-family: ${style.fontFamily}; font-size: ${size}px; font-weight: ${style.fontWeight}; color: ${style.color}; background-color: ${style.backgroundColor}; text-transform: ${style.textTransform === 'uppercase' ? 'uppercase' : 'none'}; padding: 3px 8px; border-radius: 4px; line-height: 1.25; max-width: 100%; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;`;
	});
</script>

<Dialog.Root bind:open={editor.brandKitOpen}>
	<Dialog.Content
		data-brand-kit-dialog
		overlayClass="z-[120]"
		class="z-[121] max-h-[calc(100dvh-2rem)] grid-rows-[auto_minmax(0,1fr)_auto] overflow-hidden sm:max-w-2xl"
	>
		<Dialog.Header>
			<div class="flex items-start gap-3 pr-7">
				<div
					class="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary"
				>
					<Icon icon="Palette" class="size-5" />
				</div>
				<div class="min-w-0">
					<Dialog.Title class="text-base leading-tight font-medium">
						{t('brandKit')}
					</Dialog.Title>
					<Dialog.Description class="mt-1.5 text-xs leading-relaxed">
						{t('brandKitSubtitle')}
					</Dialog.Description>
				</div>
			</div>
		</Dialog.Header>

		<div bind:this={scrollBody} class="min-h-0 space-y-3 overflow-y-auto pr-1">
			<div class="flex items-start gap-2.5 rounded-xl border border-border bg-background p-3">
				<span
					class="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary"
				>
					<Icon icon={brand.saved ? 'Check' : 'Palette'} class="size-4" />
				</span>
				<p class="min-w-0 flex-1 pt-1 text-xs leading-relaxed text-muted-foreground">
					{dirty
						? t('brandKitUnsavedChanges')
						: brand.saved
							? t('brandKitSavedLocally')
							: t('brandKitNotSaved')}
				</p>
			</div>

			<section class="rounded-xl border border-border bg-background p-3.5">
				<h3 class="text-xs font-medium text-foreground">{t('brandKitLogoTitle')}</h3>
				<p class="mt-1 text-xs leading-relaxed text-muted-foreground">
					{t('brandKitLogoHint')}
				</p>
				<div class="mt-3 flex items-center gap-3">
					<div
						class="flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border bg-[#0b0d12]"
					>
						{#if logoPreviewUrl}
							<img
								src={logoPreviewUrl}
								alt={t('brandLogo')}
								class="max-h-full max-w-full object-contain p-1"
							/>
						{:else}
							<Icon icon="Image" class="size-5 text-muted-foreground" />
						{/if}
					</div>
					<div class="min-w-0 flex-1">
						<p class="truncate text-xs font-medium text-foreground">
							{draft.logo?.name ?? t('brandKitNoLogo')}
						</p>
						<div class="mt-2 flex flex-wrap gap-1.5">
							<input
								bind:this={fileInput}
								type="file"
								accept="image/*"
								class="hidden"
								onchange={handleLogoChange}
							/>
							<Button
								variant="outline"
								size="sm"
								disabled={busy}
								onclick={() => fileInput?.click()}
							>
								<Icon icon="Upload" class="size-3.5" />
								{draft.logo ? t('brandKitReplaceLogo') : t('brandKitChooseLogo')}
							</Button>
							{#if draft.logo}
								<Button variant="ghost" size="sm" disabled={busy} onclick={removeLogo}>
									{t('remove')}
								</Button>
							{/if}
						</div>
					</div>
				</div>
			</section>

			<section class="rounded-xl border border-border bg-background p-3.5">
				<h3 class="text-xs font-medium text-foreground">{t('brandKitPaletteTitle')}</h3>
				<p class="mt-1 text-xs leading-relaxed text-muted-foreground">
					{t('brandKitPaletteHint')}
				</p>
				<div class="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
					{#each paletteRoles as role (role.key)}
						<label
							class="flex min-w-0 items-center gap-2 rounded-lg border border-border bg-card p-2"
						>
							<input
								type="color"
								value={draft.palette[role.key]}
								oninput={(event) =>
									updatePalette(
										role.key,
										event.currentTarget instanceof HTMLInputElement
											? event.currentTarget.value
											: draft.palette[role.key]
									)}
								class="size-8 shrink-0 cursor-pointer rounded-lg border border-border bg-transparent p-0.5"
								aria-label={t(role.label)}
							/>
							<span class="min-w-0">
								<span class="block truncate text-xs font-medium text-foreground"
									>{t(role.label)}</span
								>
								<span class="block font-mono text-xs text-muted-foreground"
									>{draft.palette[role.key]}</span
								>
							</span>
						</label>
					{/each}
				</div>
			</section>

			<section class="rounded-xl border border-border bg-background p-3.5">
				<h3 class="text-xs font-medium text-foreground">{t('brandKitFontTitle')}</h3>
				<p class="mt-1 text-xs leading-relaxed text-muted-foreground">
					{t('brandKitFontHint')}
				</p>
				<select
					value={draft.fontFamily}
					onchange={updateFont}
					aria-label={t('brandKitFontTitle')}
					class="mt-3 h-8 w-full rounded-lg border border-input bg-card px-2 text-xs text-foreground shadow-hw-control outline-none focus:border-primary"
				>
					{#each TITLE_FONTS as font (font.stack)}
						<option value={font.stack}>{font.label}</option>
					{/each}
				</select>
			</section>

			<div class="grid gap-3 sm:grid-cols-2">
				<section class="rounded-xl border border-border bg-background p-3.5">
					<h3 class="text-xs font-medium text-foreground">{t('brandKitCaptionTitle')}</h3>
					<select
						value={draft.captionPresetId}
						onchange={updateCaptionPreset}
						aria-label={t('brandKitCaptionTitle')}
						class="mt-2 h-8 w-full rounded-lg border border-input bg-card px-2 text-xs text-foreground shadow-hw-control outline-none focus:border-primary"
					>
						{#each CAPTION_PRESETS as preset (preset.id)}
							<option value={preset.id}>{t(preset.name)}</option>
						{/each}
					</select>
					<div
						class="mt-3 flex h-24 items-center justify-center overflow-hidden rounded-lg bg-[#0b0d12] p-3"
					>
						<span style={captionPreviewStyle}>{t('brandKitCaptionSample')}</span>
					</div>
					<p class="mt-2 text-xs leading-relaxed text-muted-foreground">
						{t('brandKitCaptionHint')}
					</p>
				</section>

				<section class="rounded-xl border border-border bg-background p-3.5">
					<h3 class="text-xs font-medium text-foreground">{t('brandKitLowerThirdTitle')}</h3>
					<select
						value={draft.lowerThirdPresetId}
						onchange={updateLowerThirdPreset}
						aria-label={t('brandKitLowerThirdTitle')}
						class="mt-2 h-8 w-full rounded-lg border border-input bg-card px-2 text-xs text-foreground shadow-hw-control outline-none focus:border-primary"
					>
						{#each BRAND_LOWER_THIRD_PRESETS as preset (preset.id)}
							<option value={preset.id}>{t(preset.name)}</option>
						{/each}
					</select>
					<div
						class="relative mt-3 flex h-24 items-end overflow-hidden rounded-lg bg-[linear-gradient(135deg,#1f2937,#0b0d12)] p-3"
					>
						<span style={lowerThirdPreviewStyle}>{t('brandKitLowerThirdSample')}</span>
					</div>
					<p class="mt-2 text-xs leading-relaxed text-muted-foreground">
						{t('brandKitLowerThirdHint')}
					</p>
				</section>
			</div>
		</div>

		<div class="space-y-2">
			{#if error}
				<p
					role="alert"
					class="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive"
				>
					{error}
				</p>
			{/if}
			{#if notice}
				<p
					role="status"
					class="rounded-lg border border-primary/30 bg-primary/10 px-3 py-2 text-xs text-foreground"
				>
					{notice}
				</p>
			{/if}
			<div
				class="flex flex-col-reverse gap-3 border-t border-border pt-4 sm:flex-row sm:items-center sm:justify-between"
			>
				<p class="text-xs leading-relaxed text-muted-foreground">
					{t('brandKitFooterNote')}
				</p>
				<div class="flex flex-wrap justify-end gap-2">
					<Button variant="outline" disabled={busy} onclick={() => (editor.brandKitOpen = false)}>
						{t('close')}
					</Button>
					<Button variant="outline" disabled={busy} onclick={() => void handleSave()}>
						{saving ? t('brandKitSaving') : t('brandKitSave')}
					</Button>
					<Button disabled={busy} onclick={() => void handleApply()}>
						{applying ? t('brandKitApplying') : t('brandKitApply')}
					</Button>
				</div>
			</div>
		</div>
	</Dialog.Content>
</Dialog.Root>
