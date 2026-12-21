<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div ref="root" :class="$style.root" :style="[themeStyle, themeVars]" :data-motion="motion" :data-collapsed="collapsed" @keydown.esc="closeDrawers">
	<Transition :css="motion" :enterActiveClass="$style.fadeIn" :leaveActiveClass="$style.fadeOut">
		<button v-if="drawer" class="_button" type="button" :class="$style.backdrop" tabindex="-1" :aria-label="i18n.ts.close" @click="closeDrawers"></button>
	</Transition>
	<div ref="side" :class="$style.left" :data-open="drawer === 'menu'" :inert="compact ? drawer !== 'menu' : collapsed || !!drawer" tabindex="-1">
		<Sidebar ref="sidebar" :visible="compact ? drawer === 'menu' : !collapsed && !drawer" :path="path" :draft="draft" :selected="selected" @edit="openModal('menu')" @close="toggleLeft" @navigate="go" @select="select"/>
	</div>
	<main :class="$style.main" :inert="!!drawer">
		<header v-if="!hasAppHeader" :class="$style.header">
			<button v-if="compact || collapsed" ref="menuToggle" class="_button" type="button" :title="simple.expandMenu" :aria-label="simple.expandMenu" :aria-expanded="drawer === 'menu'" @click="toggleLeft"><PanelLeft :size="18"/></button>
			<button v-if="compact && path === '/hatabo'" type="button" class="_button" :title="i18n.ts.close" :aria-label="i18n.ts.close" @click="back"><X :size="19"/></button>
			<button v-else-if="!onHome || isConversation" type="button" class="_button" :class="$style.back" :title="copy.back" :aria-label="copy.back" @click="back"><ArrowLeft :size="18"/></button>
			<div ref="routeHeader" :class="$style.routeHeader"></div>
			<h1 :class="['_ellipsis', branded && $style.brand]">{{ title }}</h1>
			<button v-if="routeThread && pageMetadata?.title && !threadItems.some(t => t.id === routeThread)" type="button" class="_button" :title="copy.addToThread" :aria-label="copy.addToThread" @click="choose({ id: routeThread, name: pageMetadata.title, visible: true, pinned: false })"><MessageSquarePlus :size="18"/></button>
			<button v-if="onHome && current" type="button" class="_button" :title="copy.options" :aria-label="copy.options" aria-haspopup="menu" @click="options"><Ellipsis :size="18"/></button>
			<div :class="$style.spacer"></div>
			<button v-if="linked && linked !== 'ctl'" type="button" class="_button" :aria-label="i18n.ts.note" :title="i18n.ts.note" @click="linkedPane?.compose()"><SquarePen :size="16"/></button>
			<button v-if="onHome && current && current.id !== 'hatady'" type="button" class="_button" :aria-label="copy.refresh" :title="copy.refresh" @click="linked ? linkedPane?.refresh() : timeline?.refresh()"><RefreshCw :size="16"/></button>
			<button v-if="!wide && workspace?.showWidgets" ref="widgetToggle" type="button" class="_button" :aria-label="copy.showWidgets" :title="copy.showWidgets" @click="openDrawer('widgets')"><PanelRight :size="18"/></button>
			<MkMascotRestoreButton priority/>
		</header>
		<!-- 設定には独自の見出しがある。折りたたんだペインの操作だけ残す -->
		<Teleport v-else-if="isSettings && settingsTools && (compact || collapsed || (!wide && workspace?.showWidgets))" :to="settingsTools">
			<button v-if="compact || collapsed" ref="menuToggle" class="_button" :class="$style.settingsControl" data-chat-menu type="button" :title="simple.expandMenu" :aria-label="simple.expandMenu" :aria-expanded="drawer === 'menu'" @click="toggleLeft"><PanelLeft :size="18"/></button>
			<button v-if="!wide && workspace?.showWidgets" ref="widgetToggle" type="button" class="_button" :class="$style.settingsControl" data-chat-widgets :aria-label="copy.showWidgets" :title="copy.showWidgets" @click="openDrawer('widgets')"><PanelRight :size="18"/></button>
		</Teleport>
		<div v-if="layoutError && !unsaved" role="alert" :class="$style.error">
			{{ layoutError }} <button type="button" class="_button" @click="ensureWorkspace(true)">{{ i18n.ts.retry }}</button>
		</div>
		<div v-if="unsaved" ref="saveNotice" role="status" :aria-busy="retryingSave" :class="$style.unsaved">
			<span>{{ copy.threadNotSaved }}<template v-if="!hasThreadSpace(workspace, unsaved.id)"> {{ limitHint }}</template></span>
			<button type="button" class="_button" :aria-disabled="retryingSave" @click="retrySave(unsaved)">
				{{ hasThreadSpace(workspace, unsaved.id) ? i18n.ts.save : copy.manageThreads }}
			</button>
			<button type="button" class="_button" :aria-label="i18n.ts.close" @click="pendingSave = null"><X :size="16"/></button>
		</div>
		<div ref="target" tabindex="-1" :class="$style.page">
			<LinkedTimelinePane v-if="linked" ref="linkedPane" :key="linked" :source="linked" :title="title"/>
			<KeepAlive :max="6">
				<TimelinePane v-if="onHome && current && !linked" ref="timeline" :key="current.id" :item="current" :saveReply="draft ? saveThread : undefined" :compact="compact" @conversation="conversation" @message="message"/>
			</KeepAlive>
			<RouterView v-if="!onHome" :class="$style.route"/>
			<MkLoading v-if="onHome && !workspace && !layoutError"/>
			<button v-if="onHome && workspace && !current" type="button" class="_button" :class="$style.recover" @click="openModal('menu')">{{ copy.editMenu }}</button>
		</div>
	</main>
	<div v-if="workspace?.showWidgets && (wide || drawer === 'widgets')" ref="right" :class="$style.right" :data-collapsed="wide && rightCollapsed" :inert="drawer === 'menu'" tabindex="-1">
		<Hk3RightPane :mobile="!wide" :collapsible="wide" :collapsed="wide && rightCollapsed" @toggleCollapse="rightCollapsed = !rightCollapsed">
			<template #close>
				<button type="button" class="_button" :class="$style.close" :aria-label="i18n.ts.close" @click="closeDrawers"><X :size="18"/></button>
			</template>
		</Hk3RightPane>
	</div>
	<MkModalWindow v-if="modal" ref="dialog" :width="540" :height="680" fitContent @close="dialog?.close()" @esc="dialog?.close()" @closed="modal = null">
		<template #header>{{ modal === 'threads' ? copy.manageThreads : copy.editMenu }}</template>
		<div :class="$style.modal" :style="[themeStyle, themeVars]" @keydown.esc.stop.prevent="dialog?.close()">
			<LayoutEditor :threadsOnly="modal === 'threads'"/>
		</div>
	</MkModalWindow>
	<ThreadChoice v-if="choice && !modal" :item="choice.item" :limitHint="hasThreadSpace(workspace, choice.item.id) ? undefined : limitHint" :dm="isDm(choice.item)" :reply="!!choice.reply" :existing="threadItems.some(item => item.id === choice?.item.id)" @closed="continueConversation"/>
	<XCommon/>
</div>
</template>

<script lang="ts" setup>
import { computed, nextTick, onBeforeUnmount, onMounted, provide, ref, shallowRef, useTemplateRef, watch } from 'vue';
import { ArrowLeft, Ellipsis, MessageSquarePlus, PanelLeft, PanelRight, RefreshCw, SquarePen, X } from '@lucide/vue';
import type { entities } from 'cherrypick-js';
import { instanceName } from '@@/js/config.js';
import XCommon from './_common_/common.vue';
import { createChatSession } from './chat/session.js';
import { chatSessionKey, incomingThreadKey } from './chat/keys.js';
import { chatHeaderKey } from './chat/route-header.js';
import { hasThreadSpace, isLinkedTimeline, maxThreads, rememberThread } from './chat/layout-model.js';
import type { ChatItem } from './chat/layout-model.js';
import { chatLook, editWorkspace, ensureWorkspace, label, layoutError, motion, themeVars, threadItems, timelineItems, updateItem, workspace } from './chat/workspace.js';
import { addTimeline } from './chat/items.js';
import Sidebar from './chat/Sidebar.vue';
import LayoutEditor from './chat/LayoutEditor.vue';
import ThreadChoice from './chat/ThreadChoice.vue';
import TimelinePane from './chat/TimelinePane.vue';
import LinkedTimelinePane from './chat/LinkedTimelinePane.vue';
import { HK3_THEME_CONTEXT, hk3ThemeStyle } from '@/components/hataskey3/hk3-theme.js';
import Hk3RightPane from '@/components/hataskey3/Hk3RightPane.vue';
import { hataLookControlVars, isLightHataLook, toHataLook } from '@/utility/hata-look.js';
import type { PageMetadata } from '@/page.js';
import { provideMetadataReceiver, provideReactiveMetadata } from '@/page.js';
import { mainRouter } from '@/router.js';
import { isHatagoesPath } from '@/utility/hatagoes-navigation.js';
import { useHatagoesBarCollapse } from '@/utility/hatagoes-bar-collapse.js';
import { rightWidgetsCollapsed as savedRightWidgetsCollapsed, setRightWidgetsCollapsed } from '@/utility/hatasaba-device-prefs.js';
import { DI } from '@/di.js';
import { attachIOSViewportRecovery } from '@/utility/ios-viewport-recovery.js';
import { concrntPagePostContextKey } from '@/utility/concrnt/post-interceptor.js';
import { i18n } from '@/i18n.js';
import { $i } from '@/i.js';
import { prefer } from '@/preferences.js';
import { store } from '@/store.js';
import * as os from '@/os.js';
import MkMascotRestoreButton from '@/components/MkMascotRestoreButton.vue';
import MkModalWindow from '@/components/MkModalWindow.vue';
import RouterView from '@/components/global/RouterView.vue';

const copy = i18n.ts._hata._uiC;
const simple = i18n.ts._hata._hatasabaUi._simple;
const pageMetadata = ref<PageMetadata | null>(null);
const root = useTemplateRef('root');
const side = useTemplateRef('side');
const sidebar = useTemplateRef('sidebar');
const right = useTemplateRef('right');
const dialog = useTemplateRef('dialog');
const target = useTemplateRef('target');
const saveNotice = useTemplateRef('saveNotice');
const routeHeader = useTemplateRef('routeHeader');
const timeline = useTemplateRef('timeline');
const linkedPane = useTemplateRef('linkedPane');
const menuToggle = useTemplateRef('menuToggle');
const widgetToggle = useTemplateRef('widgetToggle');
const compact = ref(window.innerWidth < 880);
const wide = ref(window.innerWidth >= 1120);
const collapsed = ref(false);
const drawer = ref<'menu' | 'widgets' | null>(null);
const modal = ref<'menu' | 'threads' | null>(null);
const path = computed(() => mainRouter.currentRef.value._parsedRoute.fullPath.split(/[?#]/, 1)[0]);
// /hatask はメインルーターでは /hatagoes に変換される。専用バーのあるアプリ本体でだけ隠す。
const isHatagoes = computed(() => isHatagoesPath(path.value) || path.value === '/hatask');
// 設定画面は自前で見出しと戻る操作を持つため、UI C 側のタイトルバーと二重にならないように隠す。
const isSettings = computed(() => path.value === '/settings' || path.value.startsWith('/settings/'));
const hasAppHeader = computed(() => isHatagoes.value || isSettings.value);
const incoming = shallowRef<ChatItem | null>(null);
// 開閉は Hataskey UI の右のウィジェットバーと同じ端末の設定に残し、HataGoes では閉じて始める。
const rightCollapsed = useHatagoesBarCollapse(isHatagoes, () => savedRightWidgetsCollapsed.value, setRightWidgetsCollapsed);
const onHome = computed(() => path.value === '/' || !!incoming.value);
const choice = shallowRef<{ item: ChatItem; reply?: entities.Note } | null>(null);
const draft = shallowRef<ChatItem | null>(null);
let temporaryDm = '';
const activeId = ref('');
const transient = shallowRef<ChatItem | null>(null);
const lastTimeline = ref('');
const routeThread = computed(() => {
	const [, kind, id] = path.value.match(/^\/chat\/(user|room)\/([\w-]+)$/) ?? [];
	return id ? (kind === 'user' ? 'dm:' : 'room:') + id : '';
});
const current = computed(() => incoming.value
	? threadItems.value.find(t => t.id === incoming.value?.id) ?? incoming.value
	: transient.value ?? [...timelineItems.value, ...threadItems.value].find(t => t.id === activeId.value && !isDm(t)) ?? timelineItems.value[0]);
const selected = computed(() => onHome.value ? current.value?.id ?? '' : routeThread.value);
const linked = computed(() => isLinkedTimeline(selected.value) ? selected.value : null);
const pendingSave = shallowRef<ChatItem | null>(null);
const retryingSave = ref(false);
const limitHint = i18n.tsx._hata._uiC.threadLimit({ count: String(maxThreads) });
const unsaved = computed(() => pendingSave.value?.id === selected.value && !threadItems.value.some(t => t.id === selected.value) ? pendingSave.value : null);
// 保存中もボタンに留まり、案内が消えるときだけ会話へ戻す。別の操作に移った人のフォーカスは動かさない。
watch(unsaved, (next, before) => {
	if (next || before?.id !== selected.value || !saveNotice.value?.contains(window.document.activeElement)) return;
	if (onHome.value && timeline.value) timeline.value.focusTimeline();
	else target.value?.focus({ preventScroll: true });
});
watch(selected, id => {
	if (pendingSave.value?.id !== id) pendingSave.value = null;
	if (onHome.value && isLinkedTimeline(activeId.value) && activeId.value !== id) activeId.value = id;
});
const isConversation = computed(() => current.value?.id.startsWith('note:'));
const scope = computed(() => current.value?.id || 'home');
const title = computed(() => onHome.value && current.value ? label(current.value, 'timelines') : path.value === '/hatabo' ? 'HATabo' : pageMetadata.value?.title ?? instanceName);
const branded = computed(() => /^(?:hatask|hatady|hatafeed|hatabo)$/i.test(title.value));
const chatScope = computed(() => path.value === '/hatabo' ? 'hatabo' : routeThread.value);
const session = createChatSession(scope, target, onHome, chatScope);
const themeStyle = computed(() => {
	// 旗鯖fork(2026-12-19): テーマを引き継いだアカウントでは、当てているテーマの配色
	const t = toHataLook(chatLook.value).tokens;
	return {
		...hk3ThemeStyle(isLightHataLook(chatLook.value) ? 'light' : 'dark', { bg: t.bg, fg: t.text, accent: t.accent }),
		'--hk3-bg': t.bg, '--hk3-surface': t.panel, '--hk3-text': t.text,
		'--hk3-divider': t.line, '--hk3-accent': t.accent, '--hk3-ui-scale': '1',
		'--MI_THEME-bg': t.bg, '--MI_THEME-windowHeader': t.panel, '--MI_THEME-panel': t.panel, '--MI_THEME-fg': t.text, '--MI_THEME-divider': t.line,
		...hataLookControlVars(chatLook.value),
	};
});
provide(HK3_THEME_CONTEXT, themeStyle);
provide(chatSessionKey, session);
provide(concrntPagePostContextKey, () => !onHome.value);
provide(incomingThreadKey, {
	note(note) {
		if (!$i || note.isHidden || note.userId === $i.id || path.value !== '/notes/' + note.id) return;
		const addressed = note.visibility === 'specified' && (note.visibleUserIds?.includes($i.id) || note.mentions?.includes($i.id));
		if (!addressed && (note.reply?.userId ?? note.reply?.user?.id) !== $i.id) return;
		const item = noteItem(note);
		incoming.value = item;
		void saveThread(item);
	},
	message(user) {
		const id = 'dm:' + user.id;
		if (id !== routeThread.value || id === temporaryDm || !$i || user.id === $i.id || $i.policies.chatAvailability !== 'available') return;
		void saveThread({ id, name: '@' + user.username, visible: true, pinned: false });
	},
});
const settingsTools = shallowRef<HTMLElement | null>(null);
provide(chatHeaderKey, { slot: routeHeader, page: target, settingsTools });
provide(DI.router, mainRouter);
provideMetadataReceiver(get => {
	if (!onHome.value) pageMetadata.value = get();
});
provideReactiveMetadata(pageMetadata);
watch([title, onHome], () => {
	if (onHome.value) pageMetadata.value = { title: title.value, icon: 'ti ti-home' };
	window.document.title = title.value === instanceName ? instanceName : title.value + ' | ' + instanceName;
}, { immediate: true });
watch(path, () => {
	closeDrawers();
	choice.value = null;
	incoming.value = null;
	if (routeThread.value !== temporaryDm) temporaryDm = '';
	if (path.value !== '/' && draft.value) {
		activeId.value = lastTimeline.value;
		transient.value = null;
		draft.value = null;
		session.pendingReply.value = null;
	}
});
watch(() => workspace.value?.showWidgets, enabled => {
	if (!enabled && drawer.value === 'widgets') closeDrawers();
});

function closeDrawers() {
	const before = drawer.value;
	drawer.value = null;
	if (before) void nextTick(() => (before === 'menu' ? menuToggle : widgetToggle).value?.focus());
}

function openDrawer(key: 'menu' | 'widgets') {
	drawer.value = key;
	void nextTick(() => (key === 'menu' ? side : right).value?.focus());
}

function toggleLeft() {
	if (!compact.value) {
		collapsed.value = !collapsed.value;
		void nextTick(() => {
			if (collapsed.value) (menuToggle.value ?? target.value)?.focus({ preventScroll: true });
			else sidebar.value?.focusToggle();
		});
	} else if (drawer.value) closeDrawers();
	else openDrawer('menu');
}

function openModal(key: 'menu' | 'threads') {
	closeDrawers();
	modal.value = key;
}

function go(to: string) {
	closeDrawers();
	if (to !== path.value) mainRouter.pushByPath(to);
}

function isDm(item: ChatItem) {
	return /^(dm|room):/.test(item.id);
}

function select(item: ChatItem, temporary = false) {
	if (draft.value?.id === item.id) {
		closeDrawers();
		return;
	}
	if (isDm(item)) {
		const [kind, id] = item.id.split(':');
		go('/chat/' + (kind === 'dm' ? 'user' : 'room') + '/' + id);
		return;
	}
	draft.value = null;
	if (!item.id.startsWith('note:')) lastTimeline.value = item.id;
	else if (!isConversation.value) lastTimeline.value = current.value?.id ?? '';
	if (item.id !== 'note:' + session.pendingReply.value?.id) session.pendingReply.value = null;
	transient.value = temporary ? item : null;
	activeId.value = item.id;
	go('/');
}

function back() {
	if (onHome.value) {
		const item = timelineItems.value.find(t => t.id === lastTimeline.value) ?? timelineItems.value[0];
		if (item) select(item);
	} else {
		go('/');
	}
}

function noteItem(note: entities.Note): ChatItem {
	const author = '@' + note.user.username;
	// 公開範囲を確認できない場合や限定公開の会話は、本文・CWを保存用の名前に転記しない。
	const name = (note.visibility === 'public' || note.visibility === 'home') && !note.channelId
		? (note.cw || note.text || author).replace(/\s+/g, ' ').trim() : author;
	return { id: 'note:' + note.id, name: Array.from(name || author).slice(0, 80).join(''), visible: true, pinned: false };
}

async function retrySave(item: ChatItem) {
	if (retryingSave.value) return;
	if (!hasThreadSpace(workspace.value, item.id)) {
		openModal('threads');
		return;
	}
	retryingSave.value = true;
	try {
		await saveThread(item, true);
	} finally {
		retryingSave.value = false;
	}
}

async function saveThread(item: ChatItem, retry = false) {
	if (!threadItems.value.some(t => t.id === item.id)) {
		try {
			await editWorkspace(next => {
				// 応答だけが失われた場合は、サーバー上の名前・順番・表示設定をそのまま使う。
				if (retry && (pendingSave.value !== item || selected.value !== item.id || next.threads.some(t => t.id === item.id))) return false;
				return rememberThread(next, item.id, item.name || copy.thread);
			}, retry);
		} catch {
			// 返信は既に送信済み。上限・通信断・競合のどの場合も一覧への保存だけをやり直す。
			if (selected.value !== item.id || (retry && pendingSave.value !== item)) return;
			layoutError.value = '';
			if (!threadItems.value.some(t => t.id === item.id)) {
				pendingSave.value = item;
				if (draft.value?.id === item.id) draft.value = null;
				return;
			}
		}
	}
	if (pendingSave.value?.id === item.id) pendingSave.value = null;
	if (draft.value?.id === item.id) draft.value = null;
	if (transient.value?.id === item.id && threadItems.value.some(t => t.id === item.id)) transient.value = null;
}

function choose(item: ChatItem, reply?: entities.Note) {
	choice.value = { item, reply };
}

function continueConversation(selection?: 'here' | 'save' | 'manage') {
	if (selection === 'manage' && choice.value) {
		openModal('threads');
		return;
	}
	const request = choice.value;
	choice.value = null;
	if (!request || !selection) return;
	const { item, reply } = request;
	if (selection === 'here') {
		if (reply) {
			const open = reply.visibility === 'specified' ? os.postDirect : os.post;
			void open({ reply, channel: reply.channel });
			return;
		}
		if (isDm(item)) temporaryDm = item.id;
		select(item, true);
		return;
	}

	const saved = threadItems.value.find(t => t.id === item.id);
	select(saved ?? item, !saved);
	if (reply) {
		// 未送信の新規スレッドは表示だけ。確定した返信だけを保存し、既存の会話は削除しない。
		if (!saved) draft.value = item;
		session.pendingReply.value = reply;
	} else if (!saved) {
		void saveThread(item);
	}
}

function conversation(note: entities.Note, reply: boolean) {
	if (current.value?.id === 'note:' + note.id) {
		if (reply) session.pendingReply.value = note;
		return;
	}
	choose(noteItem(note), reply ? note : undefined);
}

function message(user: entities.UserLite) {
	if (user.host != null || user.id === $i?.id || $i?.policies.chatAvailability !== 'available') return;
	choose({ id: 'dm:' + user.id, name: '@' + user.username, visible: true, pinned: false });
}

function options(ev: MouseEvent) {
	const item = current.value;
	if (!item) return;
	const filter = (key: 'withRenotes' | 'onlyFiles' | 'withReplies' | 'hideBots' | 'localOnly' | 'withSensitive' | 'formTop', text: string, fallback: boolean) => {
		const enabled = item[key] ?? fallback;
		return { text, icon: enabled ? 'ti ti-checkbox' : 'ti ti-square', action: () => updateItem('timelines', item.id, { [key]: !enabled }).catch(() => {}) };
	};
	const configurable = !isConversation.value && item.id !== 'hatady' && !isLinkedTimeline(item.id);
	os.popupMenu([
		...(configurable ? [
			filter('withRenotes', copy.withRenotes, store.s.tl.filter.withRenotes),
			filter('withReplies', i18n.ts.withReplies, !['local', 'social'].includes(item.id)),
			filter('onlyFiles', i18n.ts.withFiles, store.s.tl.filter.onlyFiles),
			filter('hideBots', copy.hideBots, prefer.s['simpleUi.hideBotsInTimeline']),
			filter('withSensitive', i18n.ts.withSensitive, store.s.tl.filter.withSensitive),
			filter('formTop', copy.formTop, false),
			...(item.id === 'local' ? [] : [filter('localOnly', i18n.ts.localOnly, false)]),
			null,
		] : []),
		{ text: copy.addTimeline, icon: 'ti ti-plus', action: addTimeline },
		{ text: copy.editMenu, icon: 'ti ti-adjustments', action: () => openModal('menu') },
		{ text: i18n.ts.settings, icon: 'ti ti-settings', action: () => go('/settings/ui/each?focusSetting=cProgress') },
	], ev.currentTarget);
}

let recovery: (() => void) | undefined;
let observer: ResizeObserver | undefined;
onMounted(() => {
	void ensureWorkspace();
	recovery = attachIOSViewportRecovery(mainRouter);
	observer = new ResizeObserver(([entry]) => {
		const width = entry.contentRect.width;
		const small = width < 880;
		const large = width >= 1120;
		if (small !== compact.value || large !== wide.value) closeDrawers();
		compact.value = small;
		wide.value = large;
	});
	if (root.value) observer.observe(root.value);
});
onBeforeUnmount(() => {
	recovery?.();
	observer?.disconnect();
});
</script>

<style lang="scss" module>
.root {
	display: flex;
	width: 100%;
	height: var(--MI-viewport-height, 100dvh);
	position: relative;
	isolation: isolate;
	overflow: clip;
	color: var(--hl-text);
	background-color: var(--hl-bg);
	background-image: var(--hl-bg-image);
	button:focus-visible { outline: 2px solid var(--hl-accent); outline-offset: -2px; }
}
.left, .right { position: relative; flex: none; min-height: 0; }
.left { width: 254px; z-index: 3; }
.right { display: flex; flex-direction: column; overflow: clip; width: 290px; background: var(--hl-panel); border-left: 1px solid var(--hl-line); }
.main, .page { display: flex; flex: 1; flex-direction: column; min-width: 0; min-height: 0; }
// 投稿欄や新着ボタンも含め、ページ全体をメニューの暗幕より下に置く。
.main { isolation: isolate; }
.page { position: relative; overflow: clip; }
.route { flex: 1; height: 100%; min-height: 0; }
.route > :global(._pageContainer), .route > :first-child { height: 100%; max-height: 100%; }
.header {
	display: flex;
	align-items: center;
	flex: none;
	height: 54px;
	padding: env(safe-area-inset-top) 16px 0;
	gap: 5px;
	> h1 { margin: 0 3px; font-size: 17px; font-weight: 650; }
	.brand { font: 400 19px 'Righteous', system-ui, sans-serif; }
}
.settingsControl {
	display: grid;
	place-items: center;
	width: 40px;
	height: 40px;
	flex: none;
	border-radius: 50%;
	color: var(--hl-text);
	&:hover { background: var(--hl-panel2); }
	&[data-chat-menu] { order: -1; }
}
.routeHeader {
	display: none;
	min-width: 0;
	flex: 1;
	align-items: center;
	container-type: inline-size;
	&:has(> *) { display: flex; }
}
.header:has(.routeHeader > *) {
	> h1, > .spacer { display: none; }
}
.header:has(.routeHeader [data-chat-back]) > .back { display: none; }
.header > button:not([data-mascot-restore]), .close { display: grid; place-items: center; height: 34px; width: 34px; flex: none; border-radius: 10px; color: var(--hl-sub); &:hover { background: var(--hl-panel2); color: var(--hl-text); } }
.header > [data-mascot-restore] { width: 40px; height: 40px; padding: 4px; &:hover { background: var(--hl-panel2); } }
.spacer { flex: 1; }
.backdrop { position: absolute; inset: 0; z-index: 2; background: #0006; }
.close { background: var(--hl-panel); }
.unsaved {
	display: flex;
	align-items: center;
	gap: 8px;
	box-sizing: border-box;
	width: min(100%, 792px);
	margin: 0 auto;
	padding: 8px 16px;
	color: var(--hl-sub);
	font-size: 13px;
	line-height: 1.5;
	> span { flex: 1; text-wrap: balance; word-break: auto-phrase; overflow-wrap: anywhere; }
	> button { display: grid; place-items: center; min-height: 32px; min-width: 32px; border-radius: 10px; color: var(--hl-text); }
	> button[aria-disabled="true"] { opacity: .6; cursor: wait; }
	> button:first-of-type { padding-inline: 10px; background: var(--hl-panel2); font-weight: 600; }
}
.error, .recover { display: flex; gap: 12px; justify-content: center; margin: 12px auto; color: var(--hl-sub); button { color: var(--hl-accent); } }
.modal { padding: 16px 18px; color: var(--hl-text); background: var(--hl-panel); }
@media (min-width: 880px) {
	.root[data-collapsed='true'] .left { margin-left: -254px; }
}
@media (max-width: 879px) {
	.left { position: absolute; inset: 0 auto 0 0; width: min(300px, 87%); transform: translateX(-100%); }
	.left[data-open='true'] { transform: none; }
	.header { padding-inline: 10px; gap: 2px; }
}
@media (min-width: 1120px) {
	.right { --hk3-pane-width: 290px; }
	.right[data-collapsed='true'] { overflow: visible; width: 0; border-left-width: 0; }
}
@media (max-width: 1119px) {
	.right { position: absolute; inset: 0 0 0 auto; z-index: 3; width: min(360px, 92%); box-sizing: border-box; }
}
@media (prefers-reduced-motion: no-preference) {
	.root[data-motion='true'] {
		.left { transition: margin-left .22s ease, transform .24s cubic-bezier(.2,.8,.2,1); }
		.right { transition: width .28s cubic-bezier(.22,1,.36,1); }
	}
	.fadeIn { animation: fade .18s ease; }
	.fadeOut { animation: fade .14s ease reverse; }
}
@keyframes fade { from { opacity: 0; } }
</style>
