<script lang="ts">
	import * as DropdownMenu from '$lib/components/ui/dropdown-menu';
	import Icon from '$lib/icons/Icon.svelte';
	import { t, i18n, setLocale } from '$lib/i18n/index.svelte';
</script>

<!-- language picker: an icon control that opens a menu, matching the desk chrome -->
<DropdownMenu.Root>
	<DropdownMenu.Trigger>
		{#snippet child({ props })}
			<button
				{...props}
				class="flex h-8 items-center gap-1.5 rounded-lg px-2 text-foreground/70 transition-colors hover:bg-accent hover:text-foreground"
				aria-label={t('language')}
			>
				<Icon icon="Languages" class="size-4" />
				<span class="text-xs font-medium">{i18n.locale.toUpperCase()}</span>
				<Icon icon="ChevronDown" class="size-3.5 text-muted-foreground" />
			</button>
		{/snippet}
	</DropdownMenu.Trigger>
	<DropdownMenu.Content align="end" class="min-w-44">
		<DropdownMenu.Label class="text-xs text-muted-foreground">{t('language')}</DropdownMenu.Label>
		{#each i18n.languages as language (language.id)}
			<DropdownMenu.Item
				data-locale={language.id}
				onSelect={() => setLocale(language.id)}
				class="justify-between"
			>
				<span>{language.label}</span>
				{#if i18n.locale === language.id}
					<Icon icon="Check" class="size-3.5 text-primary" />
				{/if}
			</DropdownMenu.Item>
		{/each}
	</DropdownMenu.Content>
</DropdownMenu.Root>
