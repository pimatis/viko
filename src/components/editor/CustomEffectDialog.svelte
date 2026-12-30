<script lang="ts">
	import Icon from '$lib/icons/Icon.svelte';
	import { Button } from '$lib/components/ui/button';
	import { Input } from '$lib/components/ui/input';
	import * as Dialog from '$lib/components/ui/dialog';
	import {
		CUSTOM_EFFECT_PARAM_KEYS,
		CUSTOM_EFFECT_PARAM_SPECS,
		DEFAULT_CUSTOM_EFFECT_PARAMS,
		MAX_CUSTOM_EFFECT_NAME_LENGTH,
		clampCustomEffectParam,
		customEffectCssFilter,
		type CustomEffectParamKey,
		type CustomEffectParams,
		type CustomEffectPreset
	} from '$lib/effects/custom-effects';
	import { t } from '$lib/i18n/index.svelte';
	import type { MessageKey } from '$lib/i18n/en';

	const PARAM_LABELS: Record<CustomEffectParamKey, MessageKey> = {
		brightness: 'customEffectBrightness',
		contrast: 'customEffectContrast',
		saturate: 'customEffectSaturation',
		hueRotate: 'customEffectHueRotate',
		blur: 'customEffectBlur',
		grayscale: 'customEffectGrayscale',
		sepia: 'customEffectSepia'
	};

	let {
		open = $bindable(false),
		preset = null,
		onSave
	}: {
		open?: boolean;
		preset?: CustomEffectPreset | null;
		onSave: (input: { name: string; params: CustomEffectParams }) =>
			| { ok: true }
			| { ok: false; error: string };
	} = $props();

	let draftName = $state('');
	let draftParams = $state<CustomEffectParams>({ ...DEFAULT_CUSTOM_EFFECT_PARAMS });
	let error = $state<string | null>(null);
	let wasOpen = false;

	$effect(() => {
		if (!open) {
			wasOpen = false;
			return;
		}
		if (wasOpen) return;
		wasOpen = true;
		draftName = preset?.name ?? '';
		draftParams = preset ? { ...preset.params } : { ...DEFAULT_CUSTOM_EFFECT_PARAMS };
		error = null;
	});

	const previewFilter = $derived(customEffectCssFilter(draftParams, 100));
	const isEditing = $derived(preset !== null);

	function setParam(key: CustomEffectParamKey, value: unknown) {
		draftParams = { ...draftParams, [key]: clampCustomEffectParam(key, value) };
		error = null;
	}

	function handleNumberInput(event: Event, key: CustomEffectParamKey) {
		const value = (event.currentTarget as HTMLInputElement).valueAsNumber;
		if (!Number.isFinite(value)) return;
		setParam(key, value);
	}

	function submit() {
		const result = onSave({ name: draftName, params: draftParams });
		if (!result.ok) {
			error = result.error;
			return;
		}
		open = false;
	}
</script>

<Dialog.Root bind:open>
	<Dialog.Content
		data-custom-effect-dialog
		overlayClass="z-[120] bg-black/45"
		class="hw-dialog z-[121] max-h-[calc(100dvh-2rem)] sm:max-w-lg"
	>
		<Dialog.Header class="hw-dialog-header">
			<Dialog.Title class="text-sm leading-tight font-medium">
				{isEditing ? t('editCustomEffect') : t('createCustomEffect')}
			</Dialog.Title>
			<Dialog.Description class="text-xs leading-snug">
				{t('customEffectDialogHint')}
			</Dialog.Description>
		</Dialog.Header>

		<div class="hw-dialog-body space-y-4">
			<div class="space-y-2">
				<label class="block text-xs font-medium text-foreground" for="custom-effect-name">
					{t('customEffectName')}
				</label>
				<Input
					id="custom-effect-name"
					bind:value={draftName}
					maxlength={MAX_CUSTOM_EFFECT_NAME_LENGTH}
					placeholder={t('customEffectNamePlaceholder')}
					data-custom-effect-name
					oninput={() => (error = null)}
				/>
			</div>

			<div class="space-y-1.5">
				<span class="block text-xs font-medium text-foreground">{t('customEffectPreview')}</span>
				<div
					class="relative h-24 overflow-hidden rounded-lg border border-border bg-black"
					data-custom-effect-preview
				>
					<div
						class="absolute inset-0"
						style={`filter: ${previewFilter}; background: radial-gradient(circle at 25% 30%, #ff9f43 0%, transparent 42%), radial-gradient(circle at 78% 24%, #4dabf7 0%, transparent 42%), radial-gradient(circle at 58% 82%, #d63384 0%, transparent 45%), linear-gradient(135deg, #2b2d42, #8d99ae);`}
					>
						<div class="absolute inset-x-4 bottom-3 flex items-end justify-between">
							<span class="rounded bg-white/80 px-2 py-0.5 text-[11px] font-semibold text-black">
								Aa
							</span>
							<Icon icon="Sparkles" class="size-5 text-white" />
						</div>
					</div>
				</div>
			</div>

			<div class="space-y-3 border-t border-border pt-3">
				{#each CUSTOM_EFFECT_PARAM_KEYS as key (key)}
					{@const spec = CUSTOM_EFFECT_PARAM_SPECS[key]}
					<div class="grid grid-cols-[5.5rem_1fr_5.5rem] items-center gap-2.5">
						<label class="text-xs text-muted-foreground" for={`custom-effect-${key}`}>
							{t(PARAM_LABELS[key])}
						</label>
						<input
							id={`custom-effect-${key}`}
							type="range"
							min={spec.min}
							max={spec.max}
							step={spec.step}
							value={draftParams[key]}
							class="h-1.5 w-full accent-primary"
							data-custom-effect-param={key}
							oninput={(event) => setParam(key, Number(event.currentTarget.value))}
						/>
						<div class="relative">
							<input
								type="number"
								min={spec.min}
								max={spec.max}
								step={spec.step}
								value={draftParams[key]}
								class="h-7 w-full rounded-md border border-input bg-card px-2 pr-6 text-right text-xs tabular-nums text-foreground outline-none focus-visible:border-ring"
								data-custom-effect-number={key}
								oninput={(event) => handleNumberInput(event, key)}
							/>
							<span
								class="pointer-events-none absolute top-1/2 right-1.5 -translate-y-1/2 text-[10px] text-muted-foreground"
							>
								{spec.unit}
							</span>
						</div>
					</div>
				{/each}
			</div>

			{#if error}
				<p class="text-xs text-destructive" role="alert" data-custom-effect-error>{error}</p>
			{/if}
		</div>

		<Dialog.Footer class="hw-dialog-footer">
			<Button variant="ghost" size="sm" onclick={() => (open = false)}>{t('cancel')}</Button>
			<Button size="sm" data-custom-effect-save onclick={submit}>{t('save')}</Button>
		</Dialog.Footer>
	</Dialog.Content>
</Dialog.Root>

<style>
	input[type='number'] {
		appearance: textfield;
		-moz-appearance: textfield;
	}

	input[type='number']::-webkit-inner-spin-button,
	input[type='number']::-webkit-outer-spin-button {
		-webkit-appearance: none;
		margin: 0;
	}
</style>
