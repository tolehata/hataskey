<!-- SPDX-License-Identifier: AGPL-3.0-only -->
<template>
<template v-if="hostMobile">
	<Transition :enterActiveClass="$style.scrimMoving" :leaveActiveClass="$style.scrimMoving" :enterFromClass="$style.scrimHidden" :leaveToClass="$style.scrimHidden">
		<div v-if="open" :class="$style.scrim" :data-motion-style="motionStyle" aria-hidden="true" @click="emit('close')"></div>
	</Transition>
	<Transition :enterActiveClass="$style.moving" :leaveActiveClass="$style.moving" :enterFromClass="$style.collapsed" :leaveToClass="$style.collapsed" @afterLeave="closed">
		<div v-if="open" ref="panel" :class="$style.mobilePanel" data-hatagoes-mobile-create="" :data-look="look || undefined" :data-motion-style="motionStyle">
			<div ref="mobileScroll" :class="$style.mobileScroll" :style="{ maxHeight: `${Math.max(0, maxHeight)}px` }"><slot/></div>
		</div>
	</Transition>
</template>
<Teleport v-else to="body">
	<HatagoesDialog :open="open" :anchorElement="anchor ?? null" @close="emit('close')" @closed="closed"><slot/></HatagoesDialog>
</Teleport>
</template>

<script setup lang="ts">
import { nextTick, onBeforeUnmount, ref, watch } from 'vue';
import HatagoesDialog from './HatagoesDialog.vue';
import { i18n } from '@/i18n.js';

// motionStyle: 旗鯖fork(2026-11-24)。'feed' は HataFeed のスマホ。キャンバス HataFeedMobile の下のナビが伸びる動き
//   （開く：すぐ伸び始め .52s、中身は .16s 遅れて浮かぶ。閉じる：中身が先に .14s で消え、.1s 遅れて縮む .42s）
// anchor: 旗鯖fork。PC で＋ボタンの直下に出すときの基準（無ければ画面の真ん中のダイアログ）。
// look: 旗鯖fork(2026-11-20 利用者の指摘)。新しいデザインのときは、つながる下のナビ（--hl-panel）と同じ色でケースを塗る。
//   旧来の --surface はテーマによってナビと違う色になり、作成欄だけ背景がずれて見えていた
const props = defineProps<{ open: boolean; mobile: boolean; maxHeight: number; returnFocus?: HTMLElement | null; anchor?: HTMLElement | null; look?: boolean; motionStyle?: 'feed' }>();
const emit = defineEmits<{ close: []; closed: [] }>();
const panel = ref<HTMLElement>();
const mobileScroll = ref<HTMLElement>();
// Keep the mounted form intact if the viewport changes while creation is open.
const hostMobile = ref(props.mobile);

watch(() => props.open, open => { if (open) hostMobile.value = props.mobile; });

function closed() {
	emit('closed');
	if (hostMobile.value) props.returnFocus?.focus({ preventScroll: true });
}

function onKeydown(event: KeyboardEvent) {
	if (!hostMobile.value || !props.open) return;
	if (event.target instanceof Element && event.target.closest('[data-modal-content], [role="dialog"]:not([data-hatagoes-create-menu])')) return;
	if (event.key === 'Escape') { event.preventDefault(); emit('close'); return; }
	if (event.key !== 'Tab' || !panel.value) return;
	const focusable = [...panel.value.querySelectorAll<HTMLElement>('button:not(:disabled), a[href], input:not(:disabled), textarea:not(:disabled), select:not(:disabled), [tabindex]:not([tabindex="-1"])')].filter(element => element.getClientRects().length > 0);
	if (!focusable.length) return;
	const first = focusable[0];
	const last = focusable.at(-1)!;
	if (event.shiftKey && (window.document.activeElement === first || !panel.value.contains(window.document.activeElement))) { event.preventDefault(); last.focus(); } else if (!event.shiftKey && (window.document.activeElement === last || !panel.value.contains(window.document.activeElement))) { event.preventDefault(); first.focus(); }
}

watch(() => hostMobile.value && props.open, async active => {
	if (active) {
		window.addEventListener('keydown', onKeydown, true);
		await nextTick();
		if (!props.open || !hostMobile.value) return;
		(panel.value?.querySelector<HTMLElement>(`button[aria-label="${CSS.escape(i18n.ts.close)}"]`) ?? panel.value?.querySelector<HTMLElement>('button:not(:disabled)'))?.focus({ preventScroll: true });
		if (mobileScroll.value) mobileScroll.value.scrollTop = 0;
	} else window.removeEventListener('keydown', onKeydown, true);
}, { immediate: true });
onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown, true));
</script>

<style module>
.scrim { position: absolute; inset: 0; z-index: 5; background: #0005; }
.scrimMoving { transition: opacity 260ms ease; }
.scrimHidden { opacity: 0; }
.mobilePanel { position: relative; z-index: 6; flex: none; display: grid; grid-template-rows: 1fr; min-height: 0; margin: 0 12px; overflow: hidden; border: 1px solid var(--rule); border-bottom: 0; border-radius: 24px 24px 0 0; background: var(--surface); box-shadow: var(--shadow, 0 12px 32px -24px #0004); }
.mobilePanel[data-look='true'] { border-color: var(--hl-line, var(--rule)); background: var(--hl-panel, var(--surface)); }
.mobileScroll { min-height: 0; overflow: auto; overscroll-behavior: contain; }
.moving { transition: grid-template-rows 360ms cubic-bezier(.22,1,.36,1), opacity 260ms ease, transform 360ms cubic-bezier(.22,1,.36,1); }
.collapsed { grid-template-rows: 0fr; opacity: 0; transform: translateY(16px); }
/* 旗鯖fork(2026-11-24): HataFeed のスマホ（キャンバス HataFeedMobile の hf-dock-fold / hf-dock-panel）。下のナビそのものが上へ伸びる。左右の余白も少し詰まる */
.scrim[data-motion-style='feed'] { background: rgb(0 0 0 / 45%); }
.scrim[data-motion-style='feed'].scrimMoving { transition: opacity 350ms ease; }
.mobilePanel[data-motion-style='feed'] { margin: 0 8px; border-radius: 28px 28px 0 0; box-shadow: 0 -18px 48px rgb(0 0 0 / 38%); }
.mobilePanel[data-motion-style='feed'] > .mobileScroll { border-bottom: 1px solid var(--hl-line); }
.mobilePanel[data-motion-style='feed'].moving { transition: grid-template-rows 520ms cubic-bezier(.2,.75,.2,1), margin 520ms cubic-bezier(.2,.75,.2,1), box-shadow 520ms; }
.mobilePanel[data-motion-style='feed'].moving > .mobileScroll { transition: opacity 320ms ease 160ms, transform 500ms cubic-bezier(.2,.75,.2,1) 100ms; }
.mobilePanel[data-motion-style='feed'].collapsed { margin: 0 12px; opacity: 1; transform: none; box-shadow: none; }
.mobilePanel[data-motion-style='feed'].collapsed > .mobileScroll { opacity: 0; transform: translateY(14px); }
.mobilePanel[data-motion-style='feed'].moving.collapsed { transition: grid-template-rows 420ms cubic-bezier(.4,0,.2,1) 100ms, margin 520ms cubic-bezier(.2,.75,.2,1), box-shadow 520ms; }
.mobilePanel[data-motion-style='feed'].moving.collapsed > .mobileScroll { transition: opacity 140ms ease, transform 200ms ease; }
@media (prefers-reduced-motion: reduce) { .mobilePanel[data-motion-style='feed'].moving, .mobilePanel[data-motion-style='feed'].moving > .mobileScroll { transition: none; } }
:global([data-motion='false']) .mobilePanel[data-motion-style='feed'].moving, :global([data-motion='false']) .mobilePanel[data-motion-style='feed'].moving > .mobileScroll { transition: none; }
</style>
