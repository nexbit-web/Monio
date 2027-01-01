<script lang="ts">
	/**
	 * Тостер по правилам дизайнера: тёмная
	 * пилюля снизу, высота 40 px (на телефоне 44), скругление 20, текст 13, отступ от края 24 px,
	 * появляется за 0,25 с. Всегда одна — новая заменяет прежнюю.
	 *
	 * Ctrl Z / ⌘Z — «Отменить», пока пилюля на экране (и фокус не в поле).
	 * Если в системе отключена анимация — появляется сразу.
	 */
	import { cubicIn, cubicOut } from 'svelte/easing';
	// Иконки по одной: импорт всего @lucide/svelte в dev грузит тысячи модулей.
	import Archive from '@lucide/svelte/icons/archive';
	import Check from '@lucide/svelte/icons/check';
	import LoaderCircle from '@lucide/svelte/icons/loader-circle';
	import Trash2 from '@lucide/svelte/icons/trash-2';
	import TriangleAlert from '@lucide/svelte/icons/triangle-alert';
	import { toasts, type SnackMark, type ToastAction, type ToastItem } from '$lib/toast.svelte';

	let { class: className = '' }: { class?: string } = $props();

	/** Значки: зелёная галочка, белые корзина и архив, бурштиновый треугольник. */
	const MARKS: Record<SnackMark, { icon: typeof Check; class: string }> = {
		check: { icon: Check, class: 'text-[#30d158]' },
		trash: { icon: Trash2, class: 'text-[#f5f5f7]' },
		archive: { icon: Archive, class: 'text-[#f5f5f7]' },
		warning: { icon: TriangleAlert, class: 'text-[#ffb340]' }
	};

	/** Горячие клавиши не перехватываем, пока человек печатает. */
	function typing(target: EventTarget | null): boolean {
		return (
			target instanceof HTMLElement &&
			(target.isContentEditable || target.closest('input, textarea, select') !== null)
		);
	}

	function runAction(item: ToastItem, action: ToastAction) {
		toasts.dismiss(item.id);
		action.run();
	}

	function runUndo(item: ToastItem) {
		toasts.dismiss(item.id);
		item.undo?.();
	}

	function onkeydown(event: KeyboardEvent) {
		if (event.altKey || event.shiftKey || typing(event.target)) return;
		if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 'z') return;
		const item = [...toasts.items].reverse().find((candidate) => candidate.undo);
		if (!item) return;
		event.preventDefault();
		runUndo(item);
	}

	/** Пилюля выныривает на 16 px за 0,25 с и так же прячется. */
	function rise(node: HTMLElement, { duration = 250, easing = cubicOut } = {}) {
		const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
		return {
			duration: reduce ? 0 : duration,
			easing,
			css: (t: number, u: number) => `transform: translateY(${u * 16}px); opacity: ${t}`
		};
	}

	/**
	 * Курсор над пилюлей — таймер на паузе. Но пилюля может исчезнуть прямо
	 * из-под курсора: нажали «Отменить» или её сменила новая. mouseleave тогда
	 * не приходит, и без этого пауза не снималась бы — следующая пилюля
	 * («Отменено») висела бы, пока не наведёшь на неё и не уведёшь курсор.
	 */
	let hovered: HTMLElement | null = null;

	function hover(node: HTMLElement) {
		const enter = () => {
			hovered = node;
			toasts.pause();
		};
		const leave = () => {
			if (hovered !== node) return;
			hovered = null;
			toasts.resume();
		};
		node.addEventListener('mouseenter', enter);
		node.addEventListener('mouseleave', leave);
		return {
			destroy() {
				node.removeEventListener('mouseenter', enter);
				node.removeEventListener('mouseleave', leave);
				leave();
			}
		};
	}

	/** Одна за раз: показываем самую свежую. */
	const current = $derived(toasts.items.at(-1));

	const action =
		'min-h-11 shrink-0 rounded-full px-2.5 text-[13px] font-semibold text-[#5ab0ff] sm:min-h-8 transition-colors outline-none hover:bg-white/8 focus-visible:ring-2 focus-visible:ring-[#5ab0ff]/60';
</script>

<svelte:window {onkeydown} />

<!-- На телефоне — над нижней навигацией и левее круглой кнопки «+». Сменяющие
     друг друга пилюли лежат в одной клетке сетки, а не рядом. -->
<section
	aria-label="Уведомления"
	aria-live="polite"
	class="pointer-events-none fixed z-100 grid justify-items-center max-md:right-22 max-md:bottom-23 max-md:left-4 md:bottom-6 md:left-1/2 md:-translate-x-1/2 {className}"
>
	{#if current}
		{@const item = current}
		{@const glyph = item.mark ? MARKS[item.mark] : null}
		{@const buttons = item.undo || item.actions?.length}
		{#key item}
			<div
				in:rise
				out:rise={{ duration: 200, easing: cubicIn }}
				role={item.tone === 'error' ? 'alert' : 'status'}
				class="pointer-events-auto col-start-1 row-start-1 flex min-h-11 max-w-full min-w-0 items-center gap-2.5 rounded-[22px] bg-toast text-[13px] text-[#f5f5f7] shadow-[0_12px_40px_rgba(0,0,0,0.3)] sm:min-h-10 sm:rounded-[20px] dark:ring-1 dark:ring-white/8 {buttons
					? 'pr-1.5'
					: 'pr-4'} {glyph || item.tone === 'loading' ? 'pl-3.5' : 'pl-4'}"
				use:hover
			>
				{#if item.tone === 'loading'}
					<LoaderCircle size={16} strokeWidth={1.75} class="shrink-0 animate-spin text-white/70" />
				{:else if glyph}
					<glyph.icon
						size={16}
						strokeWidth={1.75}
						class="shrink-0 {glyph.class}"
						aria-hidden="true"
					/>
				{/if}
				<p class="min-w-0 py-2.5 leading-[18px] {buttons ? 'pr-1.5' : ''}">{item.title}</p>
				{#if item.undo}
					<button type="button" class={action} onclick={() => runUndo(item)}>Отменить</button>
				{/if}
				{#each item.actions ?? [] as act (act.label)}
					<button type="button" class={action} onclick={() => runAction(item, act)}>
						{act.label}
					</button>
				{/each}
			</div>
		{/key}
	{/if}
</section>
