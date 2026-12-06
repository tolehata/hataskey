<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork(2026-11-25): カスタム絵文字ポータルの絵文字の札（キャンバス HataFeedEmojiManage* の tileLocal / tileRemote）。
PC は札にマウスを乗せると選ぶ印が出る。選択中は札を押して選ぶ。下まで送ると続きを出す。
-->
<template>
<div :class="$style.tiles" :data-phone="phone || undefined" :data-remote="state.source === 'remote' || undefined" :data-picking="state.picking || undefined">
	<template v-if="state.source === 'local'">
		<div v-for="emoji in state.rows" :key="emoji.id" :class="$style.tile" :data-on="state.picked.includes(emoji.id) || undefined" :data-current="!state.picking && state.currentId === emoji.id || undefined">
			<button type="button" :class="$style.body" :aria-pressed="state.picking ? state.picked.includes(emoji.id) : undefined" :aria-current="!state.picking && state.currentId === emoji.id ? 'true' : undefined" :aria-label="`:${emoji.name}:`" @click="state.picking ? state.togglePick(emoji.id) : emit('open', emoji.id)"><img :src="emoji.publicUrl || emoji.originalUrl" alt="" loading="lazy" decoding="async" draggable="false"><span class="hfl-ell" :class="$style.name">:{{ emoji.name }}:</span></button>
			<button type="button" :class="$style.pick" :aria-label="gridCopyX.selectOne({ name: emoji.name })" :aria-pressed="state.picked.includes(emoji.id)" @click="state.togglePick(emoji.id)"><span class="hfp-check" :data-on="state.picked.includes(emoji.id)"><HataFeedIcon name="check" :size="13" :stroke="3.2"/></span></button>
			<span :class="$style.flags"><HataFeedIcon v-if="!emoji.license?.trim()" :class="$style.warn" name="license" :size="18" :stroke="2.2" role="img" aria-hidden="false" :aria-label="gridCopy.noSource"/><HataFeedIcon v-if="emoji.isSensitive" name="eyeOff" :size="18" :stroke="2" role="img" aria-hidden="false" :aria-label="gridCopy.sensitive"/><HataFeedIcon v-if="emoji.localOnly" name="homeSmall" :size="18" :stroke="2" role="img" aria-hidden="false" :aria-label="gridCopy.serverOnly"/><HataFeedIcon v-if="emoji.roleIdsThatCanBeUsedThisEmojiAsReaction.length" name="lock" :size="18" :stroke="2" role="img" aria-hidden="false" :aria-label="gridCopy.roleLimited"/></span>
		</div>
	</template>
	<template v-else>
		<div v-for="emoji in state.remoteRows" :key="emoji.id" :class="$style.tile" :data-on="state.remotePicked.includes(emoji.id) || undefined" :data-current="!state.picking && state.remoteId === emoji.id || undefined">
			<button type="button" :class="$style.body" :aria-pressed="state.picking ? state.remotePicked.includes(emoji.id) : undefined" :aria-current="!state.picking && state.remoteId === emoji.id ? 'true' : undefined" :aria-label="`:${emoji.name}:（${emoji.host}）${emoji.id in state.added ? gridCopy.addedSuffix : ''}`" @click="state.picking ? state.toggleRemotePick(emoji.id) : emit('open', emoji.id)"><img :src="getProxiedImageUrl(emoji.url, 'emoji')" alt="" loading="lazy" decoding="async" draggable="false"><span class="hfl-ell" :class="$style.name">:{{ emoji.name }}:</span><span class="hfl-ell" :class="$style.host">{{ emoji.host }}</span></button>
			<span v-if="emoji.id in state.added" class="hfp-popin" :class="$style.got"><HataFeedIcon name="check" :size="11" :stroke="3.2"/>{{ gridCopy.added }}</span>
			<span v-else-if="state.localNames.has(emoji.name) && !state.picking" :class="[$style.got, $style.same]">{{ gridCopy.sameNameExists }}</span>
			<button v-if="!(emoji.id in state.added)" type="button" :class="$style.pick" :aria-label="gridCopyX.selectOne({ name: emoji.name })" :aria-pressed="state.remotePicked.includes(emoji.id)" @click="state.toggleRemotePick(emoji.id)"><span class="hfp-check" :data-on="state.remotePicked.includes(emoji.id)"><HataFeedIcon name="check" :size="13" :stroke="3.2"/></span></button>
			<span :class="$style.flags"><HataFeedIcon v-if="!emoji.license?.trim()" :class="$style.warn" name="license" :size="18" :stroke="2.2" role="img" aria-hidden="false" :aria-label="gridCopy.noSource"/></span>
		</div>
	</template>
	<div ref="sentinel" :class="$style.sentinel" aria-hidden="true"></div>
</div>
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, useTemplateRef } from 'vue';
import '@/components/hatafeed/hatafeed-look.css';
import '@/components/hatafeed/hatafeed-emoji-portal.css';
import type { HataFeedEmojiPortalState } from '@/utility/use-hatafeed-emoji-portal.js';
import HataFeedIcon from '@/components/hatafeed/HataFeedIcon.vue';
import { getProxiedImageUrl } from '@/utility/media-proxy.js';
import { i18n } from '@/i18n.js';
const gridCopy = i18n.ts._hata._hatafeed._portalGrid;
const gridCopyX = i18n.tsx._hata._hatafeed._portalGrid;

const props = withDefaults(defineProps<{ state: HataFeedEmojiPortalState; phone?: boolean }>(), { phone: false });
const emit = defineEmits<{ open: [id: string] }>();

const sentinel = useTemplateRef('sentinel');
let observer: IntersectionObserver | undefined;

/** 下まで送ったら、続きを出す */
function more(): void {
	if (props.state.source === 'local') props.state.showMore();
	else void props.state.loadRemote(true);
}

onMounted(() => {
	if (typeof IntersectionObserver !== 'function' || !sentinel.value) return;
	observer = new IntersectionObserver(entries => { if (entries.some(entry => entry.isIntersecting)) more(); }, { rootMargin: '400px' });
	observer.observe(sentinel.value);
});
onBeforeUnmount(() => observer?.disconnect());

defineExpose({ more });
</script>

<style module>
.tiles { display: grid; grid-template-columns: repeat(auto-fill, minmax(104px, 1fr)); gap: 8px; align-content: start; }

.tiles[data-phone='true'] { grid-template-columns: repeat(4, minmax(0, 1fr)); }

.tiles[data-phone='true'][data-remote='true'] { grid-template-columns: repeat(3, minmax(0, 1fr)); }

.tile { position: relative; box-sizing: border-box; min-width: 0; height: 112px; border: 1px solid transparent; border-radius: 18px; background: var(--hl-panel2); transition: transform 0.3s cubic-bezier(0.2, 0.75, 0.2, 1), border-color 0.25s, background-color 0.25s, box-shadow 0.3s; }

.tiles[data-remote='true'] > .tile { height: 136px; }

.tiles[data-phone='true'] > .tile { height: 96px; background: var(--hl-panel); }

.tiles[data-phone='true'][data-remote='true'] > .tile { height: 126px; }

.tile:hover { border-color: var(--hl-line2); box-shadow: 0 8px 20px -8px rgb(0 0 0 / 35%); transform: translateY(-2px); }

.tiles > .tile[data-current='true'] { border-color: var(--hl-accent); background: var(--hl-accent-soft); }

.tile[data-on='true'] { border-color: var(--hl-accent); box-shadow: inset 0 0 0 1px var(--hl-accent); }

.body { box-sizing: border-box; width: 100%; height: 100%; padding: 14px 8px 8px; display: flex; flex-direction: column; align-items: center; justify-content: space-between; gap: 4px; border: 0; border-radius: 17px; background: transparent; color: var(--hl-text); font: inherit; cursor: pointer; }

.tiles[data-remote='true'] .body { padding-top: 34px; gap: 2px; }

.tiles[data-phone='true'] .body { padding: 14px 4px 8px; }

.tiles[data-phone='true'][data-remote='true'] .body { padding-top: 32px; }

.body > img { max-width: 92%; height: 46px; object-fit: contain; transition: transform 0.45s cubic-bezier(0.2, 0.75, 0.2, 1); }

.tiles[data-phone='true'] .body > img { height: 40px; }

.tile:hover .body > img { transform: scale(1.12) rotate(-4deg); }

.name { width: 100%; text-align: center; font-size: 11.5px; font-weight: 700; }

.tiles[data-phone='true'] .name { font-size: 10.5px; }

.host { width: 100%; text-align: center; font-size: 10.5px; color: var(--hl-muted); }

.pick { position: absolute; top: 0; left: 0; width: 36px; height: 36px; padding: 0; display: flex; align-items: center; justify-content: center; border: 0; border-radius: 12px; background: transparent; cursor: pointer; }

.pick > span { opacity: 0; transform: scale(0); }

:is(.tiles[data-picking='true'], .tile[data-on='true'], .tile:hover, .tile:focus-within) .pick > span { opacity: 1; transform: none; }

.tiles[data-phone='true'] .pick { pointer-events: none; }

.tiles[data-phone='true']:not([data-picking='true']) .pick { display: none; }

.flags { position: absolute; top: 8px; right: 8px; display: flex; flex-direction: column; gap: 3px; color: var(--hl-muted); pointer-events: none; }

.flags > svg { box-sizing: border-box; padding: 2px; border-radius: 999px; background: var(--hl-panel); }

.flags > .warn { color: var(--hfp-danger); }

.got { position: absolute; top: 8px; left: 8px; height: 20px; padding: 0 7px 0 5px; display: flex; align-items: center; gap: 3px; border-radius: 999px; background: var(--hl-accent); color: var(--hl-on-accent); font-size: 10px; font-weight: 700; pointer-events: none; }

.same { padding: 0 7px; border: 1px solid var(--hl-line2); background: var(--hl-panel); color: var(--hl-sub); }

.tile:hover > .same { opacity: 0; }

.sentinel { grid-column: 1 / -1; height: 1px; }

:is(.body, .pick):focus-visible { outline: 2px solid var(--hl-accent); outline-offset: -2px; }

@media (hover: none) { .tile:hover { transform: none; box-shadow: none; } }

:global([data-motion='false']) :is(.tile, .body > img) { transition: none; }

@media (prefers-reduced-motion: reduce) { .tile, .body > img { transition: none; } }
</style>
