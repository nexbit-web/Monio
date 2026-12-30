<script lang="ts">
	/**
	 * Настройки — окно поверх любой страницы (settings-dialog.svelte), а здесь
	 * остались только действия форм (+page.server.ts). Сюда попадают по старой
	 * закладке или ссылке, открытой в новой вкладке: открываем окно на нужном
	 * разделе и уходим на обзор.
	 */
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { sectionFromHash } from '$lib/settings';
	import { useSettingsDialog } from '$lib/settings-dialog.svelte';

	const dialog = useSettingsDialog();

	onMount(() => {
		dialog.show(sectionFromHash(location.hash));
		void goto('/', { replaceState: true });
	});
</script>

<svelte:head><title>Настройки · FinTrack</title></svelte:head>
