<script lang="ts" module>
	// Геометрия в сетке 24×24: квадрат 20×20, внутри вырезана панель.
	const n = (v: number) => +v.toFixed(2);

	/** Скруглённый прямоугольник одним контуром. */
	function box(x: number, y: number, w: number, h: number, r: number): string {
		const sw = n(w - 2 * r);
		const sh = n(h - 2 * r);
		return (
			`M${n(x + r)} ${y}h${sw}a${r} ${r} 0 0 1 ${r} ${r}v${sh}` +
			`a${r} ${r} 0 0 1 -${r} ${r}h-${sw}a${r} ${r} 0 0 1 -${r} -${r}v-${sh}` +
			`a${r} ${r} 0 0 1 ${r} -${r}z`
		);
	}

	/** Три точки-пункта меню столбиком. */
	function dots(cx: number): string {
		const r = 1.3;
		return [8.6, 12, 15.4]
			.map(
				(cy) => `M${n(cx - r)} ${cy}a${r} ${r} 0 1 0 ${n(2 * r)} 0a${r} ${r} 0 1 0 -${n(2 * r)} 0z`
			)
			.join('');
	}

	const FRAME = box(2, 2, 20, 20, 5);
	/** Меню открыто: широкая колонка слева. */
	const OPEN = FRAME + box(4.2, 4.2, 7.6, 15.6, 2.6);
	const OPEN_DOTS = dots(8);
	/** Меню свёрнуто: узкая полоска с пунктами, справа — широкое окно. */
	const CLOSED = FRAME + box(8.8, 4.2, 11, 15.6, 2.6) + dots(5.4);
</script>

<script lang="ts">
	/**
	 * Значок кнопки «свернуть / развернуть меню» — по рисунку пользователя.
	 *
	 * - Меню открыто: квадрат с широкой светлой колонкой слева. При наведении на
	 *   кнопку (`group/toggle`) в колонке проступают три пункта.
	 * - Меню свёрнуто: узкая полоска с тремя пунктами и широкое окно справа.
	 *
	 * Вырезы — дырки (evenodd), сквозь них виден фон кнопки, так что значок
	 * одинаково смотрится в светлой и тёмной теме. Цвет — от текста.
	 */
	let { collapsed = false, size = 20 }: { collapsed?: boolean; size?: number } = $props();
</script>

<svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
	{#if collapsed}
		<path d={CLOSED} fill-rule="evenodd" />
	{:else}
		<path d={OPEN} fill-rule="evenodd" />
		<path
			d={OPEN_DOTS}
			class="opacity-0 transition-opacity duration-150 group-hover/toggle:opacity-100 group-focus-visible/toggle:opacity-100"
		/>
	{/if}
</svg>
