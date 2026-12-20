<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!-- 画像・リンク・コードを含むノート。節約するものは、読み込まれない形で出る -->
<template>
<MiniNote person="waving" :name="copy.taro" :class="$style.note">
	<span></span>
	<span :class="$style.photo" :data-saved="media" data-media>
		<img v-if="!media" :src="hatakyuAssetUrl('vacation')" alt="">
		<i v-else class="ti ti-photo" aria-hidden="true"></i>
	</span>
	<span v-if="!url" :class="$style.link" data-link>
		<span :class="$style.thumb" :data-saved="thumb"><i v-if="thumb" class="ti ti-photo-off" aria-hidden="true"></i></span>
		<span :class="$style.lines"><span></span><span></span></span>
	</span>
	<span :class="$style.code" :data-plain="code" data-code>
		<span></span><span></span><span></span>
	</span>
</MiniNote>
</template>

<script lang="ts" setup>
import { computed } from 'vue';
import MiniNote from './MiniNote.vue';
import { useSampleValue } from './use-sample-value.js';
import { i18n } from '@/i18n.js';
import { hatakyuAssetUrl } from '@/utility/hatakyu-asset-table.js';

const copy = i18n.ts._hata._settingsHub._sample;
const valueOf = useSampleValue();
// オンで、その物を読み込まない
const media = computed(() => valueOf<boolean>('dsMedia'));
const url = computed(() => valueOf<boolean>('dsUrl'));
const thumb = computed(() => valueOf<boolean>('dsThumb'));
const code = computed(() => valueOf<boolean>('dsCode'));
</script>

<style lang="scss" module>
// MiniNote の本文の線（span）の決めより優先するため、.note の下に書く
.note {
	zoom: var(--st-zoom, 1);
	width: 380px;
	align-items: flex-start;

	.photo {
		display: grid;
		place-items: center;
		width: 100%;
		height: 96px;
		overflow: hidden;
		border-radius: 12px;
		background: var(--hl-line2);
		color: var(--hl-muted);
		font-size: 26px;

		> img {
			width: 100%;
			height: 100%;
			object-fit: cover;
		}

		// 読み込まない画像は、ぼかしの四角になる
		&[data-saved='true'] {
			background: color-mix(in oklab, var(--st-color) 22%, var(--hl-line2));
			filter: blur(2px);
		}
	}

	.link {
		display: flex;
		width: 100%;
		height: 44px;
		gap: 8px;
		overflow: hidden;
		border-radius: 10px;
		background: var(--hl-bg);
	}

	.thumb {
		flex: none;
		display: grid;
		place-items: center;
		width: 56px;
		height: auto;
		border-radius: 0;
		background: var(--st-soft);
		color: var(--hl-muted);

		&[data-saved='true'] {
			background: var(--hl-line2);
		}
	}

	.lines {
		display: grid;
		flex: 1;
		align-content: center;
		width: auto;
		height: auto;
		gap: 6px;
		padding-right: 10px;
		background: none;

		> span {
			height: 5px;
			border-radius: 3px;
			background: var(--hl-line2);

			&:last-child {
				width: 60%;
			}
		}
	}

	.code {
		display: grid;
		width: 100%;
		height: auto;
		box-sizing: border-box;
		gap: 5px;
		padding: 8px 10px;
		border-radius: 10px;
		background: var(--hl-bg);

		> span {
			height: 5px;
			border-radius: 3px;
			background: var(--st-color);

			&:nth-child(2) {
				width: 70%;
				background: color-mix(in oklab, var(--st-color) 50%, var(--hl-muted));
			}

			&:nth-child(3) {
				width: 45%;
				background: color-mix(in oklab, var(--st-color) 25%, var(--hl-muted));
			}
		}

		// 色分けを読み込まないと、同じ色になる
		&[data-plain='true'] > span {
			background: var(--hl-line2);
		}
	}
}
</style>
