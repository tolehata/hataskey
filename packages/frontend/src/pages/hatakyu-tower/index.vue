<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<PageWithHeader backPath="/games" :actions="guestActions">
	<div v-if="view === 'solo'" :class="$style.play">
		<XSolo :mode="mode" :best="best" @best="height => best = Math.max(best, height)" @quit="leaveSolo"/>
	</div>
	<XLobby v-else-if="view === 'lobby'" :mode="mode" @back="view = 'home'"/>
	<div v-else class="_spacer" style="--MI_SPACER-w: 560px;">
		<div :class="$style.home">
			<HataTowerPile/>
			<h1 :class="$style.title">{{ copy.title }}</h1>
			<p :class="$style.lead" style="white-space: pre-line;">{{ mode === 'materials' ? copy.leadMaterials : copy.lead }}</p>
			<HataTowerModeSelect v-model="mode"/>
			<div :class="$style.best"><i class="ti ti-trophy" aria-hidden="true"></i><span>{{ copy.best }}</span><span>{{ best > 0 ? formatHeight(best) : copy.noBest }}</span></div>
			<div :class="$style.buttons">
				<MkButton primary rounded full large @click="view = 'solo'"><i class="ti ti-user" aria-hidden="true"></i> {{ copy.solo }}</MkButton>
				<MkButton rounded full large @click="openLobby"><i class="ti ti-users" aria-hidden="true"></i> {{ copy.multi }}</MkButton>
			</div>
			<MkButton v-if="$i != null && mode === 'materials'" link to="/hatakyu-tower/materials" rounded :class="$style.materials"><i class="ti ti-photo" aria-hidden="true"></i> {{ copy._materials.title }}</MkButton>
			<p v-if="$i == null" :class="$style.note">{{ copy.guestNote }}</p>
			<MkButton rounded role="switch" :aria-label="copy.sound" :aria-checked="towerSound" :class="$style.sound" @click="towerSound = !towerSound">
				<i :class="towerSound ? 'ti ti-volume' : 'ti ti-volume-off'" aria-hidden="true"></i> {{ copy.sound }} {{ towerSound ? i18n.ts.on : i18n.ts.off }}
			</MkButton>
			<section :class="$style.ranking">
				<h2>{{ copy.ranking }}</h2>
				<div v-if="rankingState === 'failed'" :class="$style.empty" role="alert">
					<span>{{ copy.rankingFailed }}</span>
					<MkButton rounded @click="loadRanking">{{ i18n.ts.retry }}</MkButton>
				</div>
				<MkLoading v-else-if="ranking == null"/>
				<div v-else-if="ranking.entries.length === 0" :class="$style.empty">{{ copy.noRanking }}</div>
				<template v-else>
					<div v-if="ranking.mine != null" :class="[$style.row, $style.mine]">
						<span :class="$style.rank">{{ copyx.rank({ n: number(ranking.mine.rank) }) }}</span>
						<span :class="$style.name">{{ copy.yourRank }}</span>
						<b>{{ formatHeight(ranking.mine.height) }}</b>
					</div>
					<ol :class="$style.list">
						<li v-for="entry in ranking.entries" :key="entry.user.id">
							<MkA :to="userPage(entry.user)" :class="$style.row">
								<span :class="$style.rank">{{ copyx.rank({ n: number(entry.rank) }) }}</span>
								<MkAvatar :user="entry.user" :class="$style.avatar"/>
								<MkUserName :user="entry.user" :class="$style.name"/>
								<b>{{ formatHeight(entry.height) }}</b>
							</MkA>
						</li>
					</ol>
				</template>
			</section>
		</div>
	</div>
</PageWithHeader>
</template>

<script lang="ts" setup>
import { ref, shallowRef, watch } from 'vue';
import type * as Misskey from 'misskey-js';
import type { HataTowerMode } from 'misskey-bubble-game';
import XLobby from './lobby.vue';
import XSolo from './solo.vue';
import HataTowerModeSelect from '@/components/hatakyu-tower/HataTowerModeSelect.vue';
import HataTowerPile from '@/components/hatakyu-tower/HataTowerPile.vue';
import MkButton from '@/components/MkButton.vue';
import number from '@/filters/number.js';
import { userPage } from '@/filters/user.js';
import { $i } from '@/i.js';
import { i18n } from '@/i18n.js';
import { definePage } from '@/page.js';
import { mainRouter } from '@/router.js';
import { loadLocalBest } from '@/utility/hata-tower/best.js';
import { formatHeight } from '@/utility/hata-tower/format.js';
import { towerSound } from '@/utility/hata-tower/sound.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { pleaseLogin } from '@/utility/please-login.js';

const copy = i18n.ts._hata._games._tower;
const copyx = i18n.tsx._hata._games._tower;
const guestActions = $i ? undefined : [{ icon: 'ti ti-home', text: i18n.ts.home, handler: () => mainRouter.push('/') }];

const view = ref<'home' | 'solo' | 'lobby'>('home');
const mode = ref<HataTowerMode>('hatakyu');
const best = ref(loadLocalBest(mode.value));
const ranking = shallowRef<Misskey.entities.HataTowerRankingResponse | null>(null);
const rankingState = ref<'loading' | 'done' | 'failed'>('loading');

async function loadRanking() {
	const target = mode.value;
	rankingState.value = 'loading';
	try {
		const res = await misskeyApi('hata/tower/ranking', { mode: target });
		if (mode.value !== target) return;
		ranking.value = res;
		best.value = Math.max(best.value, res.mine?.height ?? 0);
		rankingState.value = 'done';
	} catch {
		if (mode.value === target) rankingState.value = 'failed';
	}
}

watch(mode, () => {
	best.value = loadLocalBest(mode.value);
	ranking.value = null;
	loadRanking();
});

function leaveSolo() {
	view.value = 'home';
	loadRanking();
}

function openLobby() {
	if ($i == null) {
		pleaseLogin({ path: '/hatakyu-tower' });
		return;
	}
	view.value = 'lobby';
}

loadRanking();

definePage(() => ({ title: copy.title, icon: 'ti ti-stack-2' }));
</script>

<style module>
.play {
	position: relative;
	/* --MI-page-bottom-inset は、スマートフォンの UI S が下に浮かべるドックの分。操作のボタンと重ねない */
	height: calc(100cqh - var(--MI-stickyTop, 0px) - var(--MI-stickyBottom, 0px) - var(--MI-page-bottom-inset, 0px));
	min-height: 420px;
	overflow: hidden;
}

.home {
	display: grid;
	gap: 18px;
	word-break: auto-phrase;
	line-break: strict;
}

.title {
	margin: 0;
	font-size: 32px;
	font-weight: 800;
	line-height: 1.25;
	text-align: center;
	text-wrap: balance;
}

.lead {
	margin: 0;
	line-height: 1.7;
	text-align: center;
}

.best {
	display: flex;
	justify-content: center;
	align-items: center;
	gap: 0.5em;
	font-weight: 700;
	font-variant-numeric: tabular-nums;
}

.buttons {
	display: grid;
	gap: 10px;
	width: 100%;
	max-width: 360px;
	margin: 0 auto;
}

.materials,
.sound {
	justify-self: center;
}

.note {
	margin: 0;
	font-size: 0.9em;
	text-align: center;
	text-wrap: pretty;
}

.ranking {
	h2 {
		margin: 0 0 8px;
		font-size: 1.1em;
	}
}

.list {
	margin: 0;
	padding: 0;
	list-style: none;
}

.row {
	display: flex;
	align-items: center;
	gap: 10px;
	min-height: 52px;
	padding: 6px 4px;
	border-bottom: 1px solid var(--MI_THEME-divider);
	color: inherit;
	font-variant-numeric: tabular-nums;
}

.mine {
	padding-inline: 12px;
	border: none;
	border-radius: 10px;
	background: var(--MI_THEME-accentedBg);
}

.rank {
	flex: none;
	min-width: 3.5em;
}

.avatar {
	flex: none;
	width: 36px;
	height: 36px;
}

.name {
	flex: 1;
	min-width: 0;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.empty {
	display: grid;
	justify-items: center;
	gap: 10px;
	padding: 20px 0;
	text-align: center;
}
</style>
