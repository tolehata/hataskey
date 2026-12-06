<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork: Hatask 統合の段階⑥。統合ホームの Timeline のカラムの中で開くプロフィール（キャンバス MergedPC の Profile）。
左上の ← で Timeline にもどる。中身は本体のユーザー情報（MkUserInfo）を統合ホームの色で描く。全部見るときはプロフィールの画面へ。
-->
<template>
<div :class="$style.root" role="region" :aria-label="profileCopy.profile" data-home-profile>
	<div :class="$style.head">
		<button ref="backEl" type="button" :class="$style.back" :aria-label="profileCopy.backTimeline" :title="profileCopy.back" @click="emit('close')"><i class="ti ti-arrow-left" aria-hidden="true"></i></button>
		<h2 :class="$style.title">Profile</h2>
	</div>
	<div :class="$style.body">
		<p v-if="state === 'loading'" :class="$style.state">{{ profileCopy.loading }}</p>
		<p v-else-if="state === 'error'" :class="$style.state" role="alert">{{ profileCopy.couldNotLoad }}<button type="button" @click="load">{{ profileCopy.retry }}</button></p>
		<template v-else-if="user">
			<MkUserInfo :class="$style.info" :user="user"/>
			<button type="button" :class="$style.open" @click="emit('navigate', userPage(user))">{{ profileCopy.openProfilePage }}</button>
		</template>
	</div>
</div>
</template>

<script lang="ts" setup>
import { onMounted, ref, shallowRef, watch } from 'vue';
import * as Misskey from 'cherrypick-js';
import MkUserInfo from '@/components/MkUserInfo.vue';
import { misskeyApi } from '@/utility/misskey-api.js';
import { userPage } from '@/filters/user.js';
import { i18n } from '@/i18n.js';
const profileCopy = i18n.ts._hata._hatask._profilePanel;

/** acct は「user」または「user@host」。null なら自分 */
const props = defineProps<{ acct: string | null; selfId: string | null }>();
const emit = defineEmits<{ close: []; navigate: [path: string] }>();

const user = shallowRef<Misskey.entities.UserDetailed | null>(null);
const state = ref<'loading' | 'ready' | 'error'>('loading');
const backEl = shallowRef<HTMLButtonElement | null>(null);
let generation = 0;

async function load(): Promise<void> {
	const request = ++generation;
	state.value = 'loading';
	try {
		const query = props.acct ? Misskey.acct.parse(props.acct) : props.selfId ? { userId: props.selfId } : null;
		if (!query) throw new Error('No user to show');
		const shown = await misskeyApi('users/show', query);
		if (request !== generation) return;
		user.value = shown;
		state.value = 'ready';
	} catch {
		if (request === generation) state.value = 'error';
	}
}

watch(() => [props.acct, props.selfId], () => { void load(); }, { immediate: true });
// 開いたら ← にフォーカスを移す（キーボードでもすぐ戻れる）
onMounted(() => { backEl.value?.focus({ preventScroll: true }); });
</script>

<style lang="scss" module>
.root {
	position: absolute;
	inset: 0;
	z-index: 3;
	display: flex;
	flex-direction: column;
	background: var(--hl-panel);
	color: var(--hl-text);
	// 本体のユーザー情報（MkUserInfo）の色を統合ホームの色に合わせる
	--MI_THEME-panel: var(--hl-panel);
	--MI_THEME-fg: var(--hl-text);
	--MI_THEME-fgTransparentWeak: var(--hl-muted);
	--MI_THEME-divider: var(--hl-line);
	--MI_THEME-accent: var(--hl-accent);
	--MI_THEME-link: var(--hl-accent);
	--MI_THEME-buttonBg: var(--hl-panel2);
	--MI_THEME-buttonHoverBg: var(--hl-line);
}

.head {
	flex: none;
	display: flex;
	align-items: center;
	gap: 6px;
	padding: 8px 10px;
	border-bottom: 1px solid var(--hl-line);
}

.back {
	width: 40px;
	height: 40px;
	padding: 0;
	border: 0;
	border-radius: 999px;
	background: transparent;
	color: var(--hl-sub);
	display: flex;
	align-items: center;
	justify-content: center;
	font-size: 20px;
	cursor: pointer;

	&:focus-visible { outline: 2px solid var(--hl-accent); outline-offset: 2px; }
}

.title {
	margin: 0;
	font-family: 'Righteous', sans-serif;
	font-weight: 400;
	font-size: 16px;
	letter-spacing: 0.02em;
}

.body {
	flex: 1;
	min-height: 0;
	overflow-y: auto;
	padding: 0 0 14px;
	display: flex;
	flex-direction: column;
	gap: 12px;
}

.info { box-shadow: none !important; border-radius: 0 !important; }

.state { margin: 16px; color: var(--hl-muted); font-size: 13px; }

.open {
	margin: 0 16px;
	height: 40px;
	border: 1px solid var(--hl-line2);
	border-radius: 999px;
	background: transparent;
	color: var(--hl-text);
	font: inherit;
	font-size: 13px;
	cursor: pointer;

	&:focus-visible { outline: 2px solid var(--hl-accent); outline-offset: 2px; }
}
</style>
