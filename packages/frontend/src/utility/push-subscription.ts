/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { ref } from 'vue';
import type { Ref } from 'vue';
import { $i } from '@/i.js';
import { instance } from '@/instance.js';
import { getAccounts } from '@/accounts.js';
import { encodePushSubscriptionKey } from '@/utility/encode-push-subscription-key.js';
import { misskeyApi } from '@/utility/misskey-api.js';

// 旗鯖fork: MkPushNotificationAllowButton の購読の処理を移した。ボタンと新しい設定画面が同じ処理を使う

/** サーバーにある、この端末の購読 */
export type PushRegistration = { state?: string; key?: string; userId: string; endpoint: string; sendReadMessage: boolean };

/** ブラウザに購読を断られたか、購読そのものに失敗した。サーバーへの登録の失敗は、これではない */
export class PushSubscribeError extends Error {
	constructor(readonly original: unknown) {
		super('Failed to subscribe to push notifications');
		this.name = 'PushSubscribeError';
	}

	/** 通知の許可を断られた */
	get denied(): boolean {
		return (this.original as { name?: string } | null)?.name === 'NotAllowedError';
	}
}

/**
 * Convert the URL safe base64 string to a Uint8Array
 * @param base64String base64 string
 */
function urlBase64ToUint8Array(base64String: string): BufferSource {
	const padding = '='.repeat((4 - base64String.length % 4) % 4);
	const base64 = (base64String + padding)
		.replace(/-/g, '+')
		.replace(/_/g, '/');

	const rawData = window.atob(base64);
	const outputArray = new Uint8Array(rawData.length);

	for (let i = 0; i < rawData.length; ++i) {
		outputArray[i] = rawData.charCodeAt(i);
	}
	return outputArray;
}

/**
 * この端末のプッシュ通知の購読。呼ぶと、今の状態を調べはじめる（ready）。
 * 購読できなかったときは reject する（購読の失敗は PushSubscribeError）
 */
export function usePushSubscription(): {
	supported: Ref<boolean>;
	/** このブラウザの購読。サーバーへの登録（registered）とは別 */
	pushSubscription: Ref<PushSubscription | null>;
	registered: Ref<PushRegistration | null>;
	ready: Promise<void>;
	subscribe(): Promise<void>;
	unsubscribe(): Promise<void>;
	setSendReadMessage(v: boolean): Promise<void>;
} {
	// ServiceWorker registration
	const registration = ref<ServiceWorkerRegistration | undefined>();
	// If this browser supports push notification
	const supported = ref(false);
	// If this browser has already subscribed to push notification
	const pushSubscription = ref<PushSubscription | null>(null);
	const registered = ref<PushRegistration | null>(null);

	async function subscribe(): Promise<void> {
		if (!registration.value || !supported.value || !instance.swPublickey) return;

		let subscription: PushSubscription;
		try {
			// SEE: https://developer.mozilla.org/en-US/docs/Web/API/PushManager/subscribe#Parameters
			subscription = await registration.value.pushManager.subscribe({
				userVisibleOnly: true,
				applicationServerKey: urlBase64ToUint8Array(instance.swPublickey),
			});
		} catch (err) {
			// 通知が許可されていなかったとき
			if ((err as { name?: string } | null)?.name === 'NotAllowedError') {
				console.info('User denied the notification permission request.');
				throw new PushSubscribeError(err);
			}

			// 違うapplicationServerKey (または gcm_sender_id)のサブスクリプションが
			// 既に存在していることが原因でエラーになった可能性があるので、
			// そのサブスクリプションを解除しておく
			// （これは実行されなさそうだけど、おまじない的に古い実装から残してある）
			await unsubscribe();
			throw new PushSubscribeError(err);
		}

		pushSubscription.value = subscription;

		// Register
		registered.value = await misskeyApi('sw/register', {
			endpoint: subscription.endpoint,
			auth: encodePushSubscriptionKey(subscription.getKey('auth')),
			publickey: encodePushSubscriptionKey(subscription.getKey('p256dh')),
		});
	}

	async function unsubscribe(): Promise<void> {
		if (!pushSubscription.value) return;

		const params = {
			endpoint: pushSubscription.value.endpoint,
			auth: encodePushSubscriptionKey(pushSubscription.value.getKey('auth')),
			publickey: encodePushSubscriptionKey(pushSubscription.value.getKey('p256dh')),
		};
		const accounts = await getAccounts();

		registered.value = null;

		if ($i && accounts.length >= 2) {
			// ブラウザの購読は他アカウントと共有しているので、このアカウントの登録のみ解除する
			await misskeyApi('sw/unregister', params, $i.token);
		} else {
			// ブラウザの購読ごと解除するので、この購読に紐づく全アカウントの登録を解除する
			const current = pushSubscription.value;
			pushSubscription.value = null;
			const [, unregistered] = await Promise.allSettled([current.unsubscribe(), misskeyApi('sw/unregister', params, null)]);
			if (unregistered.status === 'rejected') throw unregistered.reason;
		}
	}

	async function setSendReadMessage(v: boolean): Promise<void> {
		if (!registered.value) return;
		registered.value = await misskeyApi('sw/update-registration', {
			endpoint: registered.value.endpoint,
			sendReadMessage: v,
		});
	}

	// 旗鯖fork: 失敗は呼んだ側が知らせるので、reject のままにする
	const ready: Promise<void> = navigator.serviceWorker == null
		? Promise.resolve()
		: navigator.serviceWorker.ready.then(async swr => {
			registration.value = swr;

			pushSubscription.value = await registration.value.pushManager.getSubscription();

			if (instance.swPublickey && ('PushManager' in window) && $i && $i.token) {
				supported.value = true;

				if (pushSubscription.value) {
					const res = await misskeyApi('sw/show-registration', {
						endpoint: pushSubscription.value.endpoint,
					});

					if (res) {
						registered.value = res;
					}
				}
			}
		});

	return { supported, pushSubscription, registered, ready, subscribe, unsubscribe, setSendReadMessage };
}
