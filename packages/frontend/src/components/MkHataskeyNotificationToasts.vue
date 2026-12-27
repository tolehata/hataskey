<!-- SPDX-License-Identifier: AGPL-3.0-only -->
<template>
<Teleport :to="integrated && target ? target : 'body'">
	<TransitionGroup
		ref="stack"
		tag="div" :class="$style.stack" :data-integrated="integrated" :data-mobile="context.mobile.value" :css="motion"
		:enterActiveClass="$style.enterActive" :leaveActiveClass="$style.leaveActive" :enterFromClass="$style.enterFrom" :leaveToClass="$style.leaveTo" :moveClass="$style.move"
		aria-live="polite" aria-relevant="additions" :aria-label="i18n.ts.notifications"
		@leave="onLeave" @afterLeave="clearLeaveTimer" @leaveCancelled="clearLeaveTimer"
	>
		<component
			:is="hataskeyToastCard"
			v-for="item in hataskeyToastCard ? context.items.value : []" :key="item.id" :item="item" :integrated="integrated" :motion="motion"
			:data-site-welcome="item.source === 'status' && !!item.welcomeUser || undefined"
			@close="context.dismiss(item.id)" @pause="pause(item.id, $event)" @resize="resize(item.id, $event)"
		/>
	</TransitionGroup>
</Teleport>
<!-- 旗鯖fork: UI が自分の輪を描いているとき（nativeRing）は作らない。ページが置き場を貸している間は、これまでどおりその枠に描く -->
<MkNotificationToastRing v-if="integrated && active && (!context.nativeRing || context.surface.value)" :target="context.surface.value?.outline.value ?? context.outline.value" :elapsed="active.elapsed" :duration="getToastDuration(active)" integrated :motion="motion"/>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, shallowReactive, useTemplateRef, watch } from 'vue';
import type { entities } from 'misskey-js';
import type { HataskeyNotificationToasts } from '@/utility/hataskey-notification-toast.js';
import type { ConcrntNotification } from '@/utility/concrnt/types.js';
import { CONCRNT_NOTIFICATION_EVENT } from '@/utility/concrnt/events.js';
import { getNotificationPageContext, getToastDuration, hataskeyToastMotionEnabled } from '@/utility/hataskey-notification-toast.js';
import MkNotificationToastRing from '@/components/MkNotificationToastRing.vue';
import { hataskeyToastCard, loadHataskeyToastCard } from '@/utility/hataskey-toast-card.js';
import { notificationToastsSuppressed } from '@/utility/notification-toast-suppression.js';
import { useWelcomeBackDisplay } from '@/utility/welcome-back-display.js';
import { isOutsideActiveFocusTrap } from '@/utility/focus-trap.js';
import { prefer } from '@/preferences.js';
import { i18n } from '@/i18n.js';

const props = withDefaults(defineProps<{ context: HataskeyNotificationToasts; receiveExternal?: boolean }>(), { receiveExternal: true });
const context = props.context;
const target = computed(() => context.surface.value?.target.value ?? context.target.value);
// Keep an outgoing card in its original Teleport host until its leave animation ends.
// A new item selects the current host; a removed target cannot retain integration.
const integrated = computed<boolean>(previous => {
	if (!target.value) return false;
	return context.items.value.length === 0 ? (previous ?? false) : context.integrated.value;
});
const stack = useTemplateRef<{ $el: HTMLElement }>('stack');
watch(() => integrated.value && target.value ? target.value : null, () => {
	const element = stack.value?.$el;
	// A body-level stack can be made inert before moving into a dialog. Moving
	// the DOM node preserves that flag; clear it only inside the active boundary.
	if (element && !isOutsideActiveFocusTrap(element)) element.inert = false;
}, { flush: 'post' });
const active = computed(() => context.items.value[0]);
const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
const reducedMotion = ref(reducedMotionQuery.matches);
const motion = computed(() => hataskeyToastMotionEnabled(context.surface.value, prefer.r.animation.value, reducedMotion.value));
const paused = new Set<number>();
const heights = new Map<number, number>();
let frame = 0;
let clockTimer: number | undefined;
const leaveTimers = new Map<Element, number>();
const leavingWelcomes = shallowReactive(new Set<Element>());
useWelcomeBackDisplay(() => leavingWelcomes.size > 0 || context.items.value.some(item => item.source === 'status' && !!item.welcomeUser));

function clearLeaveTimer(el: Element) {
	window.clearTimeout(leaveTimers.get(el));
	leaveTimers.delete(el);
	leavingWelcomes.delete(el);
}

function onLeave(el: Element, done: () => void) {
	clearLeaveTimer(el);
	// Vue's CSS leave completion starts after two rAF callbacks. Bound removal
	// independently so suspending a PWA cannot strand an outgoing notification.
	if (!motion.value) { done(); return; }
	if (el.hasAttribute('data-site-welcome')) leavingWelcomes.add(el);
	leaveTimers.set(el, window.setTimeout(done, 350));
}

function stopClock() {
	cancelAnimationFrame(frame);
	window.clearTimeout(clockTimer);
	frame = 0;
	clockTimer = undefined;
}

function scheduleTick() {
	if (window.document.hidden || !context.items.value.length) { stopClock(); return; }
	if (!frame) frame = requestAnimationFrame(tick);
	// The timer keeps expiry independent of animation frames while visible.
	clockTimer ??= window.setTimeout(() => {
		clockTimer = undefined;
		if (!window.document.hidden) advance(performance.now());
		scheduleTick();
	}, 250);
}

// 札を読み終えるまでは描けないので、残り時間を数えない
function advance(now: number) {
	if (hataskeyToastCard.value) context.tick(now, paused);
	else for (const item of context.items.value) item.updatedAt = now;
}

async function prepareCard() {
	try {
		await loadHataskeyToastCard();
	} catch (err) {
		// 描けない札は溜めない。次に届いたとき、もう一度読む
		console.error('Failed to load the notification toast', err);
		context.clear();
	}
}

function pause(id: number, value: boolean) {
	if (value) paused.add(id);
	else paused.delete(id);
}

function resize(id: number, height: number) {
	heights.set(id, height);
	if (id === active.value?.id) context.height.value = height;
}

function tick() {
	frame = 0;
	if (window.document.hidden) return;
	advance(performance.now());
	scheduleTick();
}

watch(context.items, (items) => {
	if (items.length > 0 && !hataskeyToastCard.value) void prepareCard();
	for (const id of paused) if (!items.some(item => item.id === id)) paused.delete(id);
	for (const id of heights.keys()) if (!items.some(item => item.id === id)) heights.delete(id);
	context.height.value = items.length ? (heights.get(items[0].id) ?? context.height.value) : 0;
	scheduleTick();
}, { immediate: true });
watch(integrated, value => {
	if (value && context.items.value.length > 1) context.items.value = context.items.value.slice(0, 1);
});
watch(notificationToastsSuppressed, value => { if (value) context.clear(); });
watch(() => prefer.r['external.disableNotificationToast'].value, value => {
	if (value) context.items.value = context.items.value.filter(item => item.source !== 'external');
});

function onVisibilityChange() {
	// Discard background time and replace any frame request interrupted by suspension.
	stopClock();
	const now = performance.now();
	for (const item of context.items.value) item.updatedAt = now;
	scheduleTick();
}

function onReducedMotion(event: MediaQueryListEvent) { reducedMotion.value = event.matches; }

function onExternalNotification(event: Event) {
	if (!props.receiveExternal || notificationToastsSuppressed.value || prefer.s['external.disableNotificationToast'] || window.document.hidden) return;
	const pageContext = getNotificationPageContext();
	if (pageContext && pageContext !== context) return;
	const notification = (event as CustomEvent<entities.Notification>).detail;
	if (notification) context.enqueue(notification, 'external', performance.now(), prefer.s['external.host'] ?? undefined);
}

// 旗鯖fork: コンカレントの通知も外部連携と同じ受け口で「外部」として出す（受け取り条件も外部通知に揃える）。
function onConcrntNotification(event: Event) {
	if (!props.receiveExternal || notificationToastsSuppressed.value || window.document.hidden) return;
	const pageContext = getNotificationPageContext();
	if (pageContext && pageContext !== context) return;
	const notification = (event as CustomEvent<ConcrntNotification>).detail;
	if (notification) context.enqueueConcrnt(notification, performance.now());
}

onMounted(() => {
	// 最初の通知を待たずに読み始める
	void prepareCard();
	window.addEventListener('external-notification', onExternalNotification);
	window.addEventListener(CONCRNT_NOTIFICATION_EVENT, onConcrntNotification);
	window.document.addEventListener('visibilitychange', onVisibilityChange);
	reducedMotionQuery.addEventListener('change', onReducedMotion);
});
onUnmounted(() => {
	stopClock();
	for (const el of leaveTimers.keys()) clearLeaveTimer(el);
	context.clear();
	context.height.value = 0;
	window.removeEventListener('external-notification', onExternalNotification);
	window.removeEventListener(CONCRNT_NOTIFICATION_EVENT, onConcrntNotification);
	window.document.removeEventListener('visibilitychange', onVisibilityChange);
	reducedMotionQuery.removeEventListener('change', onReducedMotion);
});
</script>

<style module lang="scss">
.stack {
	position: fixed;
	// 旗鯖fork(2026-12-09 切断表示の作り直し): 右下に切断のカードが出ている間は、その上に積む
	bottom: calc(max(20px, env(safe-area-inset-bottom, 0px)) + var(--hata-connection-card-space, 0px));
	right: max(20px, env(safe-area-inset-right, 0px));
	width: min(300px, calc(100dvw - 32px));
	display: flex;
	flex-direction: column-reverse;
	gap: 8px;
	z-index: 3900000;
	pointer-events: none;
	&[data-integrated='true'] {
		position: relative;
		inset: auto;
		width: 100%;
		gap: 0;
		z-index: auto;
	}
}
.enterActive { transition: opacity .28s ease; }
.leaveActive { transition: opacity .26s ease; pointer-events: none; }
.enterFrom, .leaveTo { opacity: 0; }
.move { transition: transform .3s cubic-bezier(.22, 1, .36, 1); }
.stack[data-integrated='true'] {
	.enterActive, .leaveActive { transition: opacity .28s ease, transform .3s cubic-bezier(.22, 1, .36, 1); }
	.enterFrom { transform: translateY(-12px); }
	.leaveActive { position: absolute; top: 0; left: 0; width: 100%; }
	.leaveTo { transform: translateY(var(--hata-toast-leave-offset, calc(100% + 12px))); }
}
</style>
