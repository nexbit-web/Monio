<script lang="ts">
	/** Вид: светлый или тёмный режим. Хранится в этом браузере — сервер не нужен. */
	import { onMount } from 'svelte';
	import { resetMode, setMode, userPrefersMode } from 'mode-watcher';
	import { block, hint, title } from './shared';

	// 'system' сбрасывается через resetMode(), остальные — через setMode().
	const themes = [
		{ value: 'light', label: 'Светлый' },
		{ value: 'dark', label: 'Тёмный' },
		{ value: 'system', label: 'Авто' }
	] as const;

	function applyTheme(value: (typeof themes)[number]['value']) {
		if (value === 'system') resetMode();
		else setMode(value);
	}

	// Режим хранится в браузере — на сервере его не знаем, поэтому отмечаем
	// вариант только после загрузки, иначе мигнёт не тот.
	let mounted = $state(false);
	onMount(() => (mounted = true));
	const mode = $derived(mounted ? userPrefersMode.current : null);

	/** Краски миниатюры: окно, сайдбар и «строки» текста. */
	const PALETTE = {
		light: {
			window: '#ffffff',
			sidebar: '#f4f4f6',
			hairline: 'rgba(0,0,0,0.08)',
			ink: 'rgba(0,0,0,0.12)',
			inkStrong: 'rgba(0,0,0,0.62)',
			coin: '#4a4a4a',
			bar: 'rgba(0,0,0,0.09)',
			primary: '#007aff'
		},
		dark: {
			window: '#1c1c1e',
			sidebar: '#2a2a2d',
			hairline: 'rgba(255,255,255,0.08)',
			ink: 'rgba(255,255,255,0.16)',
			inkStrong: 'rgba(255,255,255,0.78)',
			coin: '#d6d6d6',
			bar: 'rgba(255,255,255,0.13)',
			primary: '#0a84ff'
		}
	};

	/** Столбики графика в окне; последний — акцентный. */
	const BARS = [16, 26, 13, 32, 20, 38, 28];
</script>

<!-- Миниатюра — само окно FinTrack, как в настройках macOS: три «светофора»,
     сайдбар с монетой и синим выбранным пунктом, справа сумма и столбики.
     Рисунок векторный: тянется под ширину колонки. -->
{#snippet preview(dark: boolean)}
	{@const c = dark ? PALETTE.dark : PALETTE.light}
	<svg viewBox="0 0 160 104" class="block size-full" aria-hidden="true">
		<rect width="160" height="104" fill={c.window} />
		<rect width="48" height="104" fill={c.sidebar} />
		<rect x="47.6" width="0.8" height="104" fill={c.hairline} />

		<!-- «светофор» -->
		<circle cx="9.5" cy="9.5" r="2.7" fill="#ff5f57" />
		<circle cx="17.5" cy="9.5" r="2.7" fill="#febc2e" />
		<circle cx="25.5" cy="9.5" r="2.7" fill="#28c840" />

		<!-- сайдбар: монета с названием, выбранный пункт, ещё четыре -->
		<circle cx="10" cy="23" r="3.6" fill={c.coin} />
		<rect x="17" y="21.6" width="22" height="2.8" rx="1.4" fill={c.inkStrong} opacity="0.55" />
		<rect x="5" y="31" width="38" height="9" rx="2.5" fill={c.primary} />
		<rect x="8.5" y="33.8" width="3.4" height="3.4" rx="0.9" fill="#fff" opacity="0.9" />
		<rect x="14.5" y="34.5" width="22" height="2" rx="1" fill="#fff" opacity="0.9" />
		{#each [20, 16, 22, 14] as width, i (i)}
			<rect x="8.5" y={45.8 + i * 9} width="3.4" height="3.4" rx="0.9" fill={c.ink} />
			<rect x="14.5" y={46.5 + i * 9} {width} height="2" rx="1" fill={c.ink} />
		{/each}

		<!-- содержимое: заголовок, сумма, подпись и столбики -->
		<rect x="58" y="9" width="30" height="3" rx="1.5" fill={c.ink} />
		<circle cx="150" cy="10.5" r="2.2" fill={c.ink} />
		<rect x="58" y="20" width="46" height="7" rx="2" fill={c.inkStrong} />
		<rect x="108" y="21" width="16" height="5" rx="2.5" fill={c.primary} opacity="0.85" />
		<rect x="58" y="32" width="64" height="2.6" rx="1.3" fill={c.ink} />
		{#each BARS as height, i (i)}
			<rect
				x={60 + i * 13.5}
				y={94 - height}
				width="8"
				{height}
				rx="1.6"
				fill={i === BARS.length - 1 ? c.primary : c.bar}
			/>
		{/each}
	</svg>
{/snippet}

<section class={block}>
	<div>
		<h3 class={title}>Режим</h3>
		<p class={hint}>Светлый или тёмный — или автоматически, как в системе.</p>
	</div>
	<!-- Три миниатюры всегда в один ряд: колонки делят ширину поровну. -->
	<div class="grid max-w-[432px] grid-cols-3 gap-4 p-1">
		{#each themes as item (item.value)}
			{@const selected = mode === item.value}
			<button
				type="button"
				class="group flex min-w-0 flex-col items-center gap-2 outline-none"
				onclick={() => applyTheme(item.value)}
				aria-pressed={selected}
			>
				<span
					class="relative block aspect-[160/104] w-full overflow-hidden rounded-[10px] shadow-[0_0_0_0.5px_rgba(0,0,0,0.14)] outline-[2.5px] outline-offset-2 transition-[outline-color] outline-solid dark:shadow-[0_0_0_0.5px_rgba(255,255,255,0.14)] {selected
						? 'outline-primary'
						: 'outline-transparent group-hover:outline-foreground/15 group-focus-visible:outline-ring/60'}"
				>
					{#if item.value === 'system'}
						<!-- «Авто» — как у Apple: светлый и тёмный, разрезанные по диагонали -->
						{@render preview(false)}
						<span class="absolute inset-0 [clip-path:polygon(100%_0,100%_100%,0_100%)]">
							{@render preview(true)}
						</span>
					{:else}
						{@render preview(item.value === 'dark')}
					{/if}
				</span>
				<span
					class="text-[13px] {selected
						? 'font-semibold text-foreground'
						: 'text-muted-foreground group-hover:text-foreground'}"
				>
					{item.label}
				</span>
			</button>
		{/each}
	</div>
</section>
