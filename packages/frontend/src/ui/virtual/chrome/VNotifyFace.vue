<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!--
通知の顔（モック ui/notifications.js の face と TYPE_ICON の写し）。浮かぶ札（VNotifyIsland）と鐘の一覧の行（Task 20b）が使う。
人がいれば景色と同じ作り方の顔（vFace。本人の絵が読めたら描き直す）、いなければ種類の絵。
リアクションは印にリアクションの字（カスタム絵文字は sw と同じ「:名前:」）、人の通知で種類の絵があれば小さな印に種類の絵。
DOM・class 名・CSS の値はモックのまま。要素には CSS モジュールの class とモックの素の class 名の両方を付ける。
-->

<template>
<div :class="[c('nf-face'), person ? [] : c('icon')]">
	<canvas v-if="person" v-face="{ person, image, size: 72 }"></canvas>
	<i v-else :class="`ti ti-${icon ?? 'bell'}`" aria-hidden="true"></i>
	<span v-if="reaction != null" :class="c('nf-badge')">{{ reaction }}</span>
	<span v-else-if="person && icon" :class="c('nf-badge', 'ti-badge')"><i :class="`ti ti-${icon}`"></i></span>
</div>
</template>

<script lang="ts" setup>
import { computed, onBeforeUnmount, shallowRef, useCssModule, watch } from 'vue';
import { loadAvatarImage } from '../data/avatar.js';
import { toPerson } from '../data/presence.js';
import { reactionText } from '../data/notify-text.js';
import { vFace } from './face.js';
import type * as Misskey from 'cherrypick-js';
import { notificationBrand } from '@/utility/notification-brand.js';

const props = defineProps<{
	notification: Misskey.entities.Notification;
}>();

const css = useCssModule();
/** モジュールの class と、モックの素の class 名を一緒に */
const c = (...names: string[]) => names.flatMap(n => (css[n] ? [css[n], n] : [n]));

// 種類の絵（モックの TYPE_ICON に、本物の種類を足したもの。足した絵は本物の通知の画面 MkNotification.vue の印）。
// Hatask・Hatady・HataFeed は種類ではなく、本物の分け方（notificationBrand）で引く
const TYPE_ICON: Record<string, string> = {
	hatask: 'checkbox', achievementEarned: 'medal', renote: 'repeat', reply: 'arrow-back-up', follow: 'user-plus', receiveFollowRequest: 'user-question', mention: 'at', hatady: 'book-2', hataFeed: 'message-report',
	quote: 'quote', followRequestAccepted: 'check', pollEnded: 'chart-arrows', groupInvited: 'users-group', chatRoomInvitationReceived: 'messages',
	scheduledNotePosted: 'send', scheduledNotePostFailed: 'alert-triangle', autoRenoteStopped: 'alert-triangle', exportCompleted: 'archive', login: 'login-2', createToken: 'key',
	roleAssigned: 'badges', earthquake: 'activity', addedToPrivateChannel: 'lock-square', removedFromPrivateChannel: 'door-exit',
};

const user = computed(() => {
	const u = (props.notification as { user?: Misskey.entities.UserLite | null }).user;
	return u ?? null;
});
const person = computed(() => (user.value ? toPerson(user.value, false) : null));
const icon = computed<string | null>(() => {
	const brand = notificationBrand(props.notification);
	return TYPE_ICON[brand === 'standard' ? props.notification.type : brand] ?? null;
});
const reaction = computed(() => (props.notification.type === 'reaction' ? reactionText(props.notification.reaction) : null));

// 本人の絵（読めなければ作った顔のまま）
const image = shallowRef<HTMLImageElement | null>(null);
let disposed = false;

watch(person, p => {
	image.value = null;
	if (!p) return;
	loadAvatarImage(p).then(img => {
		// 読んでいる間に通知が替わった・外れたなら使わない
		if (disposed || img == null || person.value !== p) return;
		image.value = img;
	}).catch(() => {});
}, { immediate: true });

onBeforeUnmount(() => {
	disposed = true;
});
</script>

<style lang="scss" module>
/* 通知の顔（モック index.html 339〜343 行） */
.nf-face { position: relative; width: 38px; height: 38px; flex: none; }
.nf-face canvas { width: 38px; height: 38px; border-radius: 50%; }
.nf-face.icon { border-radius: 50%; display: grid; place-items: center; background: radial-gradient(circle at 35% 30%, rgba(159,232,255,.35), rgba(159,232,255,.08)); border: 1px solid rgba(159,232,255,.35); font-size: 19px; color: var(--cool); }
.nf-badge { position: absolute; right: -5px; bottom: -4px; font-size: 14px; line-height: 1; filter: drop-shadow(0 1px 3px rgba(0,0,0,.6)); }
.nf-badge.ti-badge { width: 18px; height: 18px; border-radius: 50%; background: rgba(20,24,34,.9); border: 1px solid rgba(255,255,255,.2); display: grid; place-items: center; font-size: 11px; color: var(--warm); }
</style>
