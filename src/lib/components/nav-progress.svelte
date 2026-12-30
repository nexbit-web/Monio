<script lang="ts">
	/**
	 * Пока SvelteKit грузит следующую страницу: полоска вверху экрана, а на
	 * ссылке, по которой нажали (кнопка-ссылка, вкладка, стрелка месяца, раздел
	 * в колонке), — спиннер. Быстрые переходы ничего не показывают — иначе
	 * мигает на каждый клик.
	 */
	import { navigating } from '$app/state';
	import { markBusy } from '$lib/busy';

	/** Ссылки со спиннером: кнопки-ссылки и всё, где стоит data-spin.
	 *  Крутится сама ссылка или её часть с data-spin-target (иконка раздела). */
	const SPIN_LINKS = 'a[data-spin], a[data-slot="button"]';

	let visible = $state(false);
	let done = $state(false);
	let clicked: HTMLAnchorElement | null = null;

	// Ловим клик раньше SvelteKit (capture), чтобы знать ссылку, когда
	// начнётся переход.
	function onclick(event: MouseEvent) {
		const target = event.target instanceof Element ? event.target : null;
		clicked = target?.closest<HTMLAnchorElement>(SPIN_LINKS) ?? null;
	}

	/** Спиннер — только на ссылке, которая ведёт туда, куда идёт переход. */
	function spinTarget(to: URL): HTMLElement | null {
		const link = clicked;
		clicked = null;
		if (!link?.isConnected || link.pathname !== to.pathname || link.search !== to.search) {
			return null;
		}
		return link.querySelector<HTMLElement>('[data-spin-target]') ?? link;
	}

	$effect(() => {
		const to = navigating.to;
		if (to) {
			done = false;
			const target = spinTarget(to.url);
			let release: (() => void) | undefined;
			const t = setTimeout(() => {
				visible = true;
				if (target) release = markBusy(target);
			}, 150);
			return () => {
				clearTimeout(t);
				release?.();
			};
		}
		if (visible) {
			done = true;
			const t = setTimeout(() => (visible = false), 300);
			return () => clearTimeout(t);
		}
	});
</script>

<svelte:window onclickcapture={onclick} />

{#if visible}
	<div class="nav-progress" data-done={done || undefined} aria-hidden="true">
		<span class="nav-progress-peg"></span>
	</div>
{/if}
