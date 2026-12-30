<script lang="ts">
	/** Данные и справка. */
	import { Button } from '$lib/components/ui/button';
	import { useSettingsDialog } from '$lib/settings-dialog.svelte';
	import BookOpen from '@lucide/svelte/icons/book-open';
	import Download from '@lucide/svelte/icons/download';
	import { block, hint, title } from './shared';

	const dialog = useSettingsDialog();
</script>

<section class={block}>
	<div>
		<h3 class={title}>Выгрузка</h3>
		<p class={hint}>
			Все операции текущей страны одним файлом — открывается в Excel и Google Таблицах.
		</p>
	</div>
	<Button
		variant="outline"
		size="sm"
		class="w-fit"
		href="/transactions/export?m=all"
		data-sveltekit-reload
	>
		<Download /> Скачать всё в CSV
	</Button>
</section>

<section class={block}>
	<div>
		<h3 class={title}>Как пользоваться</h3>
		<p class={hint}>CRM, Telegram-бот и наставник — коротко и с примерами.</p>
	</div>
	<Button
		variant="outline"
		size="sm"
		class="w-fit"
		href="/help"
		onclick={() => (dialog.open = false)}
	>
		<BookOpen /> Открыть справку
	</Button>
</section>
