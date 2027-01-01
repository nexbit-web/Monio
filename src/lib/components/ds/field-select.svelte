<script lang="ts" module>
	export type FieldOption = { value: string; label: string; disabled?: boolean };
</script>

<script lang="ts">
	/**
	 * Строка окна со списком (Категория, Счёт…): подпись слева, значение со
	 * стрелкой справа. Нажатие на строку открывает компактную карточку, как
	 * «Фильтр» в «Операциях»: галочка у выбранного, синяя строка под мышью и
	 * стрелками, длинный список прокручивается внутри. За край экрана карточка
	 * не вылезает: мало места снизу — откроется вверх. Клавиатура, поиск по
	 * первым буквам и Escape — от bits-ui Select.
	 *
	 * В форму значение уходит скрытым полем `name`. Пустое значение («Без
	 * категории») — обычный пункт.
	 */
	import { Select } from 'bits-ui';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import { fieldRow } from '$lib/ui';

	let {
		label,
		name,
		value = $bindable(),
		options,
		placeholder = 'Выбрать'
	}: {
		label: string;
		name: string;
		value: string;
		options: FieldOption[];
		placeholder?: string;
	} = $props();

	/** bits-ui считает '' «ничего не выбрано» — у пустого пункта своё значение. */
	const NONE = '__none__';
	const encode = (v: string) => (v === '' ? NONE : v);
	const decode = (v: string) => (v === NONE ? '' : v);

	const id = $props.id();
	const current = $derived(options.find((o) => o.value === value));
	const items = $derived(
		options.map((o) => ({ value: encode(o.value), label: o.label, disabled: o.disabled }))
	);

	let menu = $state<HTMLElement | null>(null);

	/**
	 * Открыли список — выбранный пункт сразу на виду, посередине; последний —
	 * список прокручен до низа. Высоту карточке bits-ui ставит не сразу, поэтому
	 * докручиваем, пока она меняет размер, и перестаём, как только человек сам
	 * крутит колёсико, тянет пальцем или жмёт стрелки.
	 */
	$effect(() => {
		const el = menu;
		if (!el) return;
		const reveal = () => {
			const item = el.querySelector<HTMLElement>('[data-selected]');
			if (item) el.scrollTop = item.offsetTop - (el.clientHeight - item.offsetHeight) / 2;
		};
		const observer = new ResizeObserver(reveal);
		observer.observe(el);
		const stop = () => observer.disconnect();
		const events = ['wheel', 'touchstart', 'keydown'] as const;
		for (const e of events) el.addEventListener(e, stop, { once: true, passive: true });
		const timer = setTimeout(stop, 600);
		return () => {
			stop();
			clearTimeout(timer);
			for (const e of events) el.removeEventListener(e, stop);
		};
	});
</script>

<div class="{fieldRow} relative pr-2">
	<span id="{id}-label">{label}</span>
	<Select.Root type="single" {items} bind:value={() => encode(value), (v) => (value = decode(v))}>
		<Select.Trigger
			class="flex min-h-11 min-w-0 cursor-pointer items-center gap-1 text-[16px] font-medium text-foreground outline-none after:absolute after:inset-0 sm:min-h-8 sm:text-[14px] focus-visible:[&>span]:underline [&>svg]:transition-transform [&>svg]:duration-200 data-[state=open]:[&>svg]:rotate-180 motion-reduce:[&>svg]:transition-none"
			aria-labelledby="{id}-label {id}-value"
		>
			<span id="{id}-value" class="truncate">{current?.label ?? placeholder}</span>
			<ChevronDown size={16} strokeWidth={2} class="shrink-0" />
		</Select.Trigger>
		<Select.Portal>
			<Select.Content
				bind:ref={menu}
				class="field-menu"
				side="bottom"
				align="end"
				sideOffset={6}
				collisionPadding={12}
			>
				{#each items as o (o.value)}
					<Select.Item
						class="field-menu-item"
						value={o.value}
						label={o.label}
						disabled={o.disabled}
					>
						{#snippet children({ selected })}
							<svg
								class="tick"
								class:on={selected}
								width="13"
								height="13"
								viewBox="0 0 24 24"
								stroke-width="2.8"
								aria-hidden="true"
							>
								<path d="M5 12.5l4.5 4.5L19 7.5" />
							</svg>
							<span class="text">{o.label}</span>
						{/snippet}
					</Select.Item>
				{/each}
			</Select.Content>
		</Select.Portal>
	</Select.Root>
	<input type="hidden" {name} {value} />
</div>

<style>
	/* Карточка — как меню фильтра: 5 px внутри, скругление 14, строки 32 px
	   со скруглением 9. Цвет — меню приложения: поверх окна видно и в тёмной теме. */
	:global(.field-menu) {
		/* от неё считается положение пунктов — докрутка до выбранного */
		position: relative;
		z-index: 60;
		width: 240px;
		max-width: calc(100vw - 24px);
		max-height: min(272px, var(--bits-select-content-available-height, 272px));
		overflow-y: auto;
		overscroll-behavior: contain;
		box-sizing: border-box;
		padding: 5px;
		border-radius: 14px;
		background: var(--menu);
		color: var(--foreground);
		box-shadow:
			0 0 0 0.5px rgb(0 0 0 / 0.12),
			0 24px 64px rgb(0 0 0 / 0.24);
		outline: none;
		transform-origin: var(--bits-select-content-transform-origin);
		animation: -global-field-menu-in 0.16s cubic-bezier(0.32, 0.72, 0, 1);
	}
	:global(.dark .field-menu) {
		box-shadow:
			0 0 0 0.5px rgb(255 255 255 / 0.16),
			0 24px 64px rgb(0 0 0 / 0.6);
	}
	@keyframes -global-field-menu-in {
		from {
			opacity: 0;
			transform: scale(0.96);
		}
	}
	:global(.field-menu-item) {
		display: flex;
		align-items: center;
		gap: 8px;
		min-height: 32px;
		padding: 0 10px 0 8px;
		border-radius: 9px;
		font-size: 14px;
		line-height: 20px;
		cursor: pointer;
		user-select: none;
		outline: none;
	}
	/* синяя всегда одна строка: мышь и стрелки двигают одно и то же выделение */
	:global(.field-menu-item[data-highlighted]) {
		background: var(--primary);
		color: #ffffff;
	}
	:global(.field-menu-item[data-disabled]) {
		opacity: 0.4;
		cursor: default;
	}
	.text {
		flex: 1 1 auto;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.tick {
		flex: 0 0 auto;
		display: block;
		fill: none;
		stroke: currentColor;
		stroke-linecap: round;
		stroke-linejoin: round;
		opacity: 0;
	}
	.tick.on {
		opacity: 1;
	}

	/* телефон: строки 44 px, текст 16 — как остальные поля окна */
	@media (max-width: 639.98px) {
		:global(.field-menu) {
			max-height: min(320px, var(--bits-select-content-available-height, 320px));
		}
		:global(.field-menu-item) {
			min-height: 44px;
			font-size: 16px;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		:global(.field-menu) {
			animation: none;
		}
	}
</style>
