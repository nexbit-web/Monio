<script lang="ts">
	/** Страница окна настроек с контекстами лейаута — для тестов. */
	import type { Component } from 'svelte';
	import { provideSettingsDialog } from '$lib/settings-dialog.svelte';
	import type { SettingsData } from '$lib/settings';

	let { page: Page, data }: { page: Component<{ data: SettingsData }>; data: SettingsData } =
		$props();

	provideSettingsDialog();
</script>

<Page {data} />
