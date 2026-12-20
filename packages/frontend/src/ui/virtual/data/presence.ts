/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 同じ火（2F は閲覧室）を囲む人のつなぎ（設計 6.7）。ストリームの hataUiVPresence のチャンネルを 1 本開き、
// 階と「姿を見せずに過ごす」を join で送り、届いた集まりの人を、自分を除いて来た順の VPerson にする。
//
// - room は集まりの全体なので、others を丸ごと置き換える。joined は最後に足す（同じ人がもういれば足さない）。left は外す。
// - 自分についての joined・left・waved は others に入れないが、「この画面がいま座っているか」を知るのに使う
//   （room の人に自分がいれば座っている・自分の left で見るだけ・自分の joined で座っている。姿を見せない画面は座らない）。
// - 同じ人の画面が複数あると、最後に join した画面が勝ち、前の画面は見るだけになる（設計 6.7.3）。
//   見るだけの画面で操作があったら reclaim() で join を送り直し、またその画面が勝つ。
// - タブが表に戻ったら（visibilitychange）、姿を見せない画面も join を 1 回送る（裏の間に掃除で居場所が外れていても戻る）。
//   見える画面は reclaim と同じ（座っていなければ送る）。返事を待つ 5 秒の内は重ねない。
// - ストリームが切れてつながり直したら、join を 1 回だけ送り直す。cherrypick-js の Stream は、開いたとき
//   _connected_ を出してからチャンネルの connect を送り直すので、join はその後（マイクロタスク）で送る。
//   切れている間に送ったものは、開いたときにチャンネルの connect より先に流れて捨てられるので、切れている間は何も送らない。
// - ping は 20 秒ごと。手を振るのは画面の側でも 4 秒に 1 回（logic/presence.js の Throttle(4000)）。
// - floorRevoked は revoked で知らせるだけ。1F へ下りる（floor を変える）のは呼び手。

import { computed, ref, shallowRef, watch } from 'vue';
import { Throttle } from '../logic/presence.js';
import { createEmitter } from '../world-events.js';
import { personLook } from '../person-look.js';
import type * as Misskey from 'cherrypick-js';
import type { Ref } from 'vue';
import type { VEmitter, VFloor, VPerson } from '../world-types.js';

/** ping の間隔（サーバーは 60 秒届かない画面を外す。設計 6.7.3） */
const PING_INTERVAL_MS = 20000;
/** 手を振る間隔（サーバーと同じ。設計 6.7.2） */
const WAVE_GAP_MS = 4000;
/** 入り直しの join を送ってから、返事の room を待つ間（この間は reclaim で重ねて送らない） */
const JOIN_ANSWER_WAIT_MS = 5000;

export type VPresence = {
	/** 同じ集まりの人（来た順。自分を除く） */
	others: Readonly<Ref<VPerson[]>>;
	/** others がいる集まりの階（サーバーが入れた階。2F を求めても 1F に入れられることがある）。最初の room までは null */
	roomFloor: Readonly<Ref<VFloor | null>>;
	/** 手を振る。送ったら true。4 秒の内・姿を見せない間・2F・切れている間は false */
	wave(): boolean;
	/** 見るだけになった画面で操作があった。座っていない（姿を見せない設定でもない）ときだけ join を送り直す */
	reclaim(): void;
	/** ほかの人が手を振った */
	waves: VEmitter<{ waved: { userId: string } }>;
	/** 2F に入れなくなった（呼び手が 1F へ下ろす） */
	revoked: VEmitter<{ floorRevoked: Record<string, never> }>;
	dispose(): void;
};

/** 「オンライン状態を隠す」を有効にしている人は、姿を見せずに始める（設計 6.7.2［決定］。保存しない） */
export function initialHidden(me: { hideOnlineStatus?: boolean }): boolean {
	return me.hideOnlineStatus === true;
}

/** 本物の人を、景色と左上の一覧が描く VPerson にする（顔の色と形は id から） */
export function toPerson(u: Misskey.entities.UserLite, muted: boolean): VPerson {
	return {
		id: u.id,
		name: u.name ?? u.username,
		handle: u.host ? `@${u.username}@${u.host}` : `@${u.username}`,
		avatarUrl: u.avatarUrl,
		muted,
		...personLook(u.id),
	};
}

export function usePresence(o: {
	stream: Misskey.IStream;
	me: Pick<Misskey.entities.MeDetailed, 'id'>;
	floor: Ref<VFloor>;
	hidden: Ref<boolean>;
	/** ミュートしている人か（反応する値を読めば、others もそれに合わせて作り直す） */
	muted: (id: string) => boolean;
}): VPresence {
	const meId = o.me.id;
	const conn = o.stream.useChannel('hataUiVPresence');
	const members = shallowRef<Misskey.entities.UserLite[]>([]);
	const roomFloor = ref<VFloor | null>(null);
	const waves = createEmitter<{ waved: { userId: string } }>();
	const revoked = createEmitter<{ floorRevoked: Record<string, never> }>();
	const waveGate = new Throttle(WAVE_GAP_MS);

	let disposed = false;
	/** 送ったものがサーバーのチャンネルに届くか（つながり直したあとは、join を送り直すまで false） */
	let live = true;
	/** この画面がいま席に座っているか */
	let seated = false;
	/** 送った join の返事（room）を待っている間、その送った時刻 */
	let joinSentAt: number | null = null;

	// 2F から屋上へ向かう間は、退室後でも到着まで floor が 2 のままになる。
	let studyRevoked = false;

	function sendJoin() {
		if (studyRevoked && o.floor.value === 2) return;
		joinSentAt = Date.now();
		conn.send('join', { floor: o.floor.value, hidden: o.hidden.value });
	}

	function reclaim() {
		if (disposed || !live || seated || o.hidden.value) return;
		if (joinSentAt != null && Date.now() - joinSentAt < JOIN_ANSWER_WAIT_MS) return;
		sendJoin();
	}

	function wave(): boolean {
		reclaim();
		if (disposed || !live || o.hidden.value || o.floor.value === 2) return false;
		if (!waveGate.tryAt(Date.now())) return false;
		conn.send('wave', null);
		return true;
	}

	conn.on('room', p => {
		joinSentAt = null;
		roomFloor.value = p.floor;
		// 自分を除き、同じ人が重なっていれば先のほうだけ
		const seen = new Set<string>([meId]);
		const list: Misskey.entities.UserLite[] = [];
		for (const u of p.members) {
			if (seen.has(u.id)) continue;
			seen.add(u.id);
			list.push(u);
		}
		members.value = list;
		seated = !o.hidden.value && p.members.some(u => u.id === meId);
	});
	conn.on('joined', ({ user }) => {
		if (user.id === meId) {
			seated = !o.hidden.value;
			return;
		}
		if (members.value.some(u => u.id === user.id)) return;
		members.value = [...members.value, user];
	});
	conn.on('left', ({ userId }) => {
		if (userId === meId) {
			seated = false;
			return;
		}
		if (!members.value.some(u => u.id === userId)) return;
		members.value = members.value.filter(u => u.id !== userId);
	});
	conn.on('waved', ({ userId }) => {
		if (userId !== meId) waves.emit('waved', { userId });
	});
	conn.on('floorRevoked', () => {
		studyRevoked = o.floor.value === 2;
		revoked.emit('floorRevoked', {});
	});

	function onDisconnected() {
		live = false;
		seated = false;
		joinSentAt = null;
	}

	function onConnected() {
		// 初めてつながったとき：チャンネルの connect と最初の join は、送った順に流れている
		if (live) return;
		window.queueMicrotask(() => {
			if (disposed || live || o.stream.state !== 'connected') return;
			live = true;
			sendJoin();
		});
	}

	o.stream.on('_disconnected_', onDisconnected);
	o.stream.on('_connected_', onConnected);

	/** タブが表に戻った。姿を見せない画面は居場所が外れていても気づけないので 1 回送る。見える画面は座っていなければ送る */
	function onVisibilityChange() {
		if (window.document.visibilityState !== 'visible') return;
		if (!o.hidden.value) {
			reclaim();
			return;
		}
		if (disposed || !live) return;
		if (joinSentAt != null && Date.now() - joinSentAt < JOIN_ANSWER_WAIT_MS) return;
		sendJoin();
	}

	window.document.addEventListener('visibilitychange', onVisibilityChange);

	const pingTimer = window.setInterval(() => {
		if (!disposed && live) conn.send('ping', null);
	}, PING_INTERVAL_MS);

	const stopWatch = watch([o.floor, o.hidden], () => {
		if (disposed) return;
		if (o.floor.value !== 2) studyRevoked = false;
		if (o.hidden.value) seated = false;
		// 切れている間は送らない（つながり直したとき、今の値で送る）
		if (live) sendJoin();
	});
	const others = computed(() => members.value.map(u => toPerson(u, o.muted(u.id))));

	sendJoin();

	return {
		others,
		roomFloor,
		wave,
		reclaim,
		waves,
		revoked,
		dispose() {
			if (disposed) return;
			disposed = true;
			window.clearInterval(pingTimer);
			o.stream.off('_disconnected_', onDisconnected);
			o.stream.off('_connected_', onConnected);
			window.document.removeEventListener('visibilitychange', onVisibilityChange);
			stopWatch();
			conn.dispose();
			waves.clear();
			revoked.clear();
		},
	};
}
