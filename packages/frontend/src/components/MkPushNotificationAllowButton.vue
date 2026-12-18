<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<MkButton
	v-if="supported && !pushRegistrationInServer"
	type="button"
	primary
	:gradate="gradate"
	:rounded="rounded"
	:inline="inline"
	:autofocus="autofocus"
	:wait="wait"
	:full="full"
	@click="subscribe"
>
	{{ i18n.ts.subscribePushNotification }}
</MkButton>
<MkButton
	v-else-if="!showOnlyToRegister && ($i ? pushRegistrationInServer : pushSubscription)"
	type="button"
	:primary="false"
	:gradate="gradate"
	:rounded="rounded"
	:inline="inline"
	:autofocus="autofocus"
	:wait="wait"
	:full="full"
	@click="unsubscribe"
>
	{{ i18n.ts.unsubscribePushNotification }}
</MkButton>
<MkButton v-else-if="$i && pushRegistrationInServer" disabled :rounded="rounded" :inline="inline" :wait="wait" :full="full">
	{{ i18n.ts.pushNotificationAlreadySubscribed }}
</MkButton>
<MkButton v-else-if="!supported" disabled :rounded="rounded" :inline="inline" :wait="wait" :full="full">
	{{ i18n.ts.pushNotificationNotSupported }}
</MkButton>
</template>

<script setup lang="ts">
import { $i } from '@/i.js';
import MkButton from '@/components/MkButton.vue';
import { promiseDialog } from '@/os.js';
import { i18n } from '@/i18n.js';
import { PushSubscribeError, usePushSubscription } from '@/utility/push-subscription.js';

defineProps<{
	primary?: boolean;
	gradate?: boolean;
	rounded?: boolean;
	inline?: boolean;
	link?: boolean;
	to?: string;
	autofocus?: boolean;
	wait?: boolean;
	danger?: boolean;
	full?: boolean;
	showOnlyToRegister?: boolean;
}>();

// 旗鯖fork: 購読の処理は utility/push-subscription.ts に移した（新しい設定画面と共有する）。見た目と動きは同じ
const push = usePushSubscription();
// If this browser supports push notification
const supported = push.supported;
const pushRegistrationInServer = push.registered;
// If this browser has already subscribed to push notification
const pushSubscription = push.pushSubscription;
push.ready.catch(err => { console.error(err); });

function subscribe() {
	return promiseDialog(push.subscribe().catch(err => {
		// 通知を断られたときと、購読に失敗したとき（購読は解除済み）は、何も出さない
		if (!(err instanceof PushSubscribeError)) throw err;
	}), null, null);
}

function unsubscribe() {
	return promiseDialog(push.unsubscribe(), null, null);
}

defineExpose({
	pushRegistrationInServer: pushRegistrationInServer,
});
</script>
