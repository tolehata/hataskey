<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<PageWithHeader backPath="/">
	<div class="_spacer" style="--MI_SPACER-w: 800px;">
		<div class="_gaps">
			<div v-if="!inHataGoes" class="_panel" :class="$style.link">
				<MkA to="/bubble-game">
					<img src="/client-assets/drop-and-fusion/logo.png" style="display: block; max-width: 100%; max-height: 200px; margin: auto;"/>
				</MkA>
			</div>
			<div v-if="!inHataGoes" class="_panel" :class="$style.link">
				<MkA to="/reversi">
					<img src="/client-assets/reversi/logo.png" style="display: block; max-width: 100%; max-height: 200px; margin: auto;"/>
				</MkA>
			</div>
			<!-- 旗鯖fork: つみつみハタキュ。名前は画像に含めず、表示言語に合わせる。 -->
			<div v-if="!inHataGoes" class="_panel" :class="$style.link">
				<MkA to="/hatakyu-tower" :class="$style.tower">
					<span :class="$style.towerTitle">{{ copy._tower.title }}</span>
					<span :class="$style.towerPile" aria-hidden="true"><img v-for="name in TOWER_PILE" :key="name" :src="`${HATAKYU_ASSET_BASE}/${name}.png`" alt="" loading="lazy"/></span>
				</MkA>
			</div>
			<!-- 旗鯖fork: スポンジ工房の名前は画像に含めず、表示言語に合わせる。 -->
			<div v-if="!inHataGoes" class="_panel" :class="[$style.link, $style.studio]">
				<MkA to="/sponge-studio" :class="$style.banner">
					<span :class="$style.logo" :lang="studioLang"><span :class="$style.sponge" aria-hidden="true"><b></b></span>{{ studioTitle }}</span>
				</MkA>
			</div>
		</div>
	</div>
</PageWithHeader>
</template>

<script lang="ts" setup>
import { inject } from 'vue';
import { lang } from '@@/js/config.js';
import { i18n } from '@/i18n.js';
import { definePage } from '@/page.js';
import { HATA_GOES_HOST } from '@/utility/hatagoes-context.js';
import { HATAKYU_ASSET_BASE } from '@/utility/hatakyu-asset-table.js';

const TOWER_PILE = ['treasure-found', 'dog-paw-up', 'heart-hug'];

const copy = i18n.ts._hata._games;
const studioTitle = copy._sponge.title;
// 旗鯖fork: 工房名の訳がない場合も、読み上げと字幅を locales/index.js の補完先に合わせる。
const locale = lang === 'ja-KS' ? 'ja-JP' : lang;
const studioLang = ['ja-JP', 'en-US', 'zh-CN', 'zh-TW'].includes(locale) ? locale : 'en';
const inHataGoes = inject(HATA_GOES_HOST, null) != null;

definePage(() => ({
	title: copy._index.pageTitle,
	icon: 'ti ti-device-gamepad',
}));
</script>

<style lang="scss">
@use '../jp-font-faces.scss' as jp;
@include jp.faces((HataSpongeBanner, 900, 'zmg', 900));
</style>

<style module>
.link:focus-within {
	outline: 2px solid var(--MI_THEME-focus);
	outline-offset: -2px;
}

/* 旗鯖fork: つみつみハタキュの見出し。台の上に 3 匹を積む */
.tower {
	display: grid;
	grid-template-columns: 1fr auto;
	align-items: center;
	gap: 12px;
	height: 190px;
	padding: 0 6%;
	overflow: hidden;
	color: #143a6b;
	background: linear-gradient(#bfe0ee 0 calc(100% - 26px), #143a6b 0 calc(100% - 24px), #e7b768 0);
}

.towerTitle {
	font-size: clamp(20px, 5vw, 34px);
	font-weight: 800;
	line-height: 1.3;
	word-break: auto-phrase;
	text-wrap: balance;
}

.towerPile {
	position: relative;
	align-self: end;
	width: 170px;
	height: 164px;
	margin-bottom: 24px;

	img {
		position: absolute;
		bottom: 0;
		left: 0;
		width: 88px;
		height: 88px;
	}

	img:nth-child(2) {
		left: 82px;
	}

	img:nth-child(3) {
		bottom: 62px;
		left: 40px;
		rotate: 6deg;
	}
}

/* 旗鯖fork: ゲーム一覧では工房の描画処理を読み込まず、カラム幅に合わせて撮影した構図を選ぶ。 */
.studio {
	container-type: inline-size;
}

.banner {
	display: block;
	position: relative;
	height: min(200px, 31.75cqi);
	background: #a6c6cd url('/client-assets/sponge-studio/banner-wide.webp') center / cover no-repeat;
}

.banner:focus-visible {
	outline: 3px solid #143945;
	outline-offset: -5px;
	box-shadow: inset 0 0 0 6px white;
	border-radius: inherit;
}

.logo {
	position: absolute;
	top: 50%;
	left: 5.75%;
	transform: translateY(-50%);
	display: flex;
	align-items: center;
	gap: .36em;
	font: 900 5.42cqi/1.2 HataSpongeBanner, sans-serif;
	letter-spacing: .012em;
	white-space: nowrap;
	color: #143945;
	-webkit-text-stroke: .115em white;
	paint-order: stroke fill;
	text-shadow: 0 .09em .06em #0b455524;
	filter: drop-shadow(0 .06em 0 #efffff) drop-shadow(0 .07em .075em #104f5a47);
}

.logo:lang(en) {
	font-size: 4.6cqi;
}

.sponge {
	position: relative;
	width: 1.29em;
	height: .77em;
	margin: -.21em .06em 0 .07em;
	transform: rotate(-13deg);
	border-radius: .24em;
	background: #ffdb5e;
	box-shadow: 0 .105em 0 #eda431, 0 .227em 0 #0b6566, 0 .24em .17em #11434b44, inset 0 1px 0 #fff3c3;
}

.sponge b, .sponge::before, .sponge::after {
	content: '';
	position: absolute;
	border-radius: 50%;
}

.sponge b {
	top: .38em;
	left: .19em;
	width: .2em;
	height: .2em;
	background: #eda12c;
	box-shadow: .45em -.21em 0 -.03em #eda12c, .72em .06em 0 -.018em #eda12c;
}

.sponge::before, .sponge::after {
	top: -.29em;
	right: .04em;
	width: .26em;
	height: .26em;
	background: #f7ffff;
	border: .067em solid #128687;
}

.sponge::after {
	top: -.38em;
	right: .44em;
	width: .12em;
	height: .12em;
}

@container (max-width: 370px) {
	.banner {
		height: min(200px, 62.1cqi);
		background-image: url('/client-assets/sponge-studio/banner-compact.webp');
		background-position: center 53%;
	}

	.logo {
		top: 15.5%;
		left: 8%;
		font-size: min(28px, 8.55cqi);
	}

	.logo:lang(en) {
		font-size: min(25px, 7.6cqi);
	}
}
</style>
