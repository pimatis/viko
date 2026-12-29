<script lang="ts">
	import Icon from '$lib/icons/Icon.svelte';
	import { t } from '$lib/i18n/index.svelte';
	import type { DeviceOption, MediaInputKind } from '$lib/editor/media-devices';

	type Props = {
		kind: MediaInputKind;
		options: DeviceOption[];
		value: string;
		disabled?: boolean;
		missing?: boolean;
		onchange?: (deviceId: string) => void;
	};

	let {
		kind,
		options,
		value,
		disabled = false,
		missing = false,
		onchange = () => {}
	}: Props = $props();

	let label = $derived(kind === 'camera' ? t('cameraDevice') : t('microphoneDevice'));
	let icon = $derived(kind === 'camera' ? 'Camera' : 'Mic');
	let selectValue = $derived(options.some((option) => option.id === value) ? value : '');

	function handleChange(event: Event) {
		onchange(event.currentTarget instanceof HTMLSelectElement ? event.currentTarget.value : '');
	}
</script>

<div class="space-y-1">
	<label class="flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground">
		<Icon {icon} class="size-3.5" />
		<span>{label}</span>
	</label>
	<select
		data-device-select={kind}
		aria-label={label}
		class="h-8 w-full rounded-md border border-border bg-background px-2 text-xs text-foreground disabled:opacity-60"
		value={selectValue}
		{disabled}
		onchange={handleChange}
	>
		<option value="">{t('deviceDefault')}</option>
		{#each options as option (option.id)}
			<option value={option.id}>{option.label}</option>
		{/each}
	</select>
	{#if missing}
		<p data-device-missing class="flex items-start gap-1.5 text-[11px] leading-snug text-destructive">
			<Icon icon="TriangleAlert" class="mt-0.5 size-3.5 shrink-0" />
			<span>{t('deviceMissingFallback')}</span>
		</p>
	{/if}
</div>
