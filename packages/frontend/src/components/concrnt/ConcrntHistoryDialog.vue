<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<!--
旗鯖fork: CTL の送信履歴。途中で通信が切れた処理の結果確認と、未送信の段階だけの続行を行う。
同じ内容を自動で再送しない（送信済みかもしれない段階は「結果を確認」でしか解消しない）。
同時投稿の待ち（段を持たない記録）は、再送信・現在の時刻で再送信・取り消し・削除（対応を記録できなかった投稿）を絵だけのカプセルで選ぶ。
下には Hataskey のサーバーにある写しの対応（Hataskey で削除されたノートの投稿・保持している投稿・削除待ち）を並べる。
-->

<template>
<MkModal ref="modal" :preferType="'dialog'" @click="close()" @closed="emit('closed')" @esc="close()">
	<div :class="['_popup', $style.root]" role="dialog" :aria-label="historyCopy.title" @click.stop>
		<header :class="$style.header">
			<i class="ti ti-history" aria-hidden="true"></i><span>{{ historyCopy.title }}</span>
			<button class="_button" :class="$style.close" :aria-label="historyCopy.close" @click="close()"><i class="ti ti-x"></i></button>
		</header>
		<div :class="$style.body">
			<p :class="$style.description">{{ historyCopy.description }}</p>
			<MkInfo v-if="error" warn role="alert">{{ error }}</MkInfo>
			<p v-if="notice" :class="$style.notice" role="status">{{ notice }}</p>
			<div v-for="operation in concrntState.operations" :key="operation.id" :class="$style.operation" :data-status="operation.status" :data-operation-id="operation.id">
				<div :class="$style.operationHead">
					<strong>{{ operationLabels[operation.type] }}</strong>
					<span :class="$style.status">{{ operation.type === 'crosspost' ? crosspostStatus(operation) : statusLabels[operation.status] }}</span>
					<MkTime :class="$style.time" :time="operation.createdAt"/>
				</div>
				<template v-if="operation.type === 'crosspost'">
					<p v-if="operation.status === 'waiting' && operation.crosspost" :class="$style.operationError">{{ historyCopy.nextCheck }}<MkTime :class="$style.nextTime" :time="operation.crosspost.nextAttemptAt"/></p>
					<p v-if="crosspostNote(operation)" :class="$style.operationError">{{ crosspostNote(operation) }}</p>
					<div v-if="crosspostActions(operation).length" :class="$style.capsule" role="group">
						<template v-for="(action, index) in crosspostActions(operation)" :key="action.id">
							<span v-if="index" :class="$style.divider" aria-hidden="true"></span>
							<button type="button" class="_button" :class="$style.capsuleButton" :data-history-action="action.id" :aria-label="action.label" :title="action.label" :disabled="busy" @click="runCrosspost(operation, action.id)"><i :class="['ti', action.icon]" aria-hidden="true"></i></button>
						</template>
					</div>
				</template>
				<template v-else>
					<p v-if="operation.error" :class="$style.operationError">{{ operation.error }}</p>
					<div v-if="operation.status !== 'complete'" :class="$style.actions">
						<MkButton small :disabled="busy" @click="resolve(operation, false)">{{ historyCopy.checkResult }}</MkButton>
						<MkButton v-if="retryable(operation)" small primary :disabled="busy" @click="resolve(operation, true)">{{ historyCopy.continueUnsent }}</MkButton>
					</div>
				</template>
			</div>
			<section v-for="group in copyGroups" :key="group.kind" :class="$style.copies" data-history-copies>
				<h3 :class="$style.copiesTitle">{{ group.title }}</h3>
				<div v-for="item in group.items" :key="item.id" :class="$style.copy" :data-copy-id="item.id" :data-copy-kind="group.kind">
					<div :class="$style.operationHead">
						<strong>{{ historyCopyX.copyTitle({ domain: item.domain }) }}</strong>
						<span v-if="group.kind === 'delete-requested'" :class="$style.status">{{ historyCopy.deleteWaiting }}</span>
						<MkTime :class="$style.time" :time="item.createdAt"/>
					</div>
					<p v-if="concrntCopyNote(item)" :class="$style.operationError">{{ concrntCopyNote(item) }}</p>
					<div :class="$style.capsule" role="group">
						<template v-for="(action, index) in copyActions(group.kind, item)" :key="action.id">
							<span v-if="index" :class="$style.divider" aria-hidden="true"></span>
							<button type="button" class="_button" :class="$style.capsuleButton" :data-copy-action="action.id" :aria-label="action.label" :title="action.label" :disabled="busy" @click="runCopy(item, action.id)"><i :class="['ti', action.icon]" aria-hidden="true"></i></button>
						</template>
					</div>
				</div>
			</section>
			<p v-if="!concrntState.operations.length && !copyGroups.length" :class="$style.empty">{{ historyCopy.empty }}</p>
		</div>
	</div>
</MkModal>
</template>

<script lang="ts" setup>
import { computed, onMounted, ref, useTemplateRef } from 'vue';
import type { ConcrntOperation } from '@/utility/concrnt/types.js';
import MkModal from '@/components/MkModal.vue';
import MkButton from '@/components/MkButton.vue';
import MkInfo from '@/components/MkInfo.vue';
import { concrntState, runConcrntAction } from '@/utility/concrnt/runtime.js';
import { cancelConcrntCrosspost, concrntCopyDeleteRefused, concrntCopyNote, deleteUnrecordedConcrntCopy, kickConcrntQueue, resetConcrntCopyDelete, retryConcrntCrosspost } from '@/utility/concrnt/crosspost-queue.js';
import type { ConcrntQueueCopy } from '@/utility/concrnt/crosspost-queue.js';
import { forgetConcrntCopy } from '@/utility/concrnt/copy-cache.js';
import * as os from '@/os.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { i18n } from '@/i18n.js';
const historyCopy = i18n.ts._hata._concrnt._history;
const historyCopyX = i18n.tsx._hata._concrnt._history;
const queueCopy = i18n.ts._hata._concrnt._queue;

const emit = defineEmits<{ closed: [] }>();
const modal = useTemplateRef('modal');
const busy = ref(false);
const error = ref('');
const notice = ref('');
// 旗鯖fork: リストの項目（list-item）と、リストを作る・直す・消す（list）の送った記録の見出し
const operationLabels = { post: historyCopy.post, reply: historyCopy.reply, quote: historyCopy.quote, reaction: historyCopy.reaction, 'delete-reaction': historyCopy.deleteReaction, 'pinned-lists': historyCopy.pinnedLists, 'emoji-packs': historyCopy.emojiPacks, 'list-item': historyCopy.listItem, list: historyCopy.list, crosspost: historyCopy.crosspost, 'delete-post': historyCopy.deletePost };
const statusLabels = { prepared: historyCopy.prepared, complete: historyCopy.complete, partial: historyCopy.partial, unknown: historyCopy.unknown, cancelled: historyCopy.cancelled, failed: historyCopy.failed, waiting: historyCopy.waiting };

function close(): void { modal.value?.close(); }

function retryable(operation: ConcrntOperation): boolean {
	return operation.steps.some(step => step.state === 'prepared') && operation.steps.every(step => step.state === 'prepared' || step.state === 'confirmed');
}

type CrosspostAction = 'retry' | 'retry-now' | 'cancel' | 'delete-unrecorded';
const CROSSPOST_ICONS = { retry: 'ti-send', 'retry-now': 'ti-clock-play', cancel: 'ti-ban', 'delete-unrecorded': 'ti-trash' } as const;
const crosspostLabels = { retry: historyCopy.retry, 'retry-now': historyCopy.retryNow, cancel: historyCopy.cancelAction, 'delete-unrecorded': historyCopy.delete };
const cancelReasons = { noteGone: historyCopy.cancelReasonNoteGone, noteChanged: historyCopy.cancelReasonNoteChanged, fileGone: historyCopy.cancelReasonFileGone, expired: historyCopy.cancelReasonExpired };

/** 同時投稿の記録の状態の字（段を持つ記録とは言い方が違う）。 */
function crosspostStatus(operation: ConcrntOperation): string {
	if (operation.status === 'failed') return historyCopy.crosspostFailed;
	if (operation.status === 'partial') return historyCopy.crosspostPartial;
	if (operation.status === 'cancelled') return historyCopy.cancelledCrosspost;
	return statusLabels[operation.status];
}

/** 取り消した・送信を中止した理由、または削除済みの一言（理由の無い取り消しは何も添えない）。24 時間で中止したものは送信できなかった（failed）に入る。 */
function crosspostNote(operation: ConcrntOperation): string {
	const crosspost = operation.crosspost;
	if (operation.status === 'cancelled' && crosspost?.copyDeleted) return historyCopy.copyDeletedDone;
	if ((operation.status === 'cancelled' || operation.status === 'failed') && crosspost?.cancelReason) return cancelReasons[crosspost.cancelReason];
	return operation.error ?? '';
}

function crosspostActions(operation: ConcrntOperation): { id: CrosspostAction; label: string; icon: string }[] {
	const crosspost = operation.crosspost;
	if (!crosspost) return [];
	const ids: CrosspostAction[] = [];
	if (operation.status === 'partial' && crosspost.copyNotRecorded && crosspost.messageUri) ids.push('delete-unrecorded');
	else if (!crosspost.messageUri) {
		if (operation.status === 'failed' || operation.status === 'unknown') ids.push('retry', 'retry-now');
		if (operation.status === 'waiting' || operation.status === 'failed') ids.push('cancel');
	}
	return ids.map(id => ({ id, label: crosspostLabels[id], icon: CROSSPOST_ICONS[id] }));
}

/** コンカレントの投稿は削除すると元に戻せないので、削除の前に確かめる。 */
async function confirmDelete(): Promise<boolean> {
	const { canceled } = await os.confirm({ type: 'warning', title: historyCopy.deleteConfirmTitle, text: historyCopy.deleteConfirmText, okText: historyCopy.delete });
	return !canceled;
}

async function runCrosspost(operation: ConcrntOperation, action: CrosspostAction): Promise<void> {
	if (busy.value) return;
	// 確かめの間も busy にして、二度押しで確かめの窓が重ならないようにする。
	busy.value = true;
	error.value = '';
	notice.value = '';
	try {
		if (action === 'delete-unrecorded' && !await confirmDelete()) return;
		if (action === 'cancel') {
			if (!operation.crosspost || !await cancelConcrntCrosspost(operation.crosspost.noteId)) error.value = historyCopy.actionFailed;
		} else if (action === 'delete-unrecorded') {
			if (!await deleteUnrecordedConcrntCopy(operation.id)) error.value = historyCopy.actionFailed;
		} else {
			const result = await retryConcrntCrosspost(operation.id, action === 'retry-now' ? { now: true } : undefined);
			notice.value = result === 'sent' ? queueCopy.sent : result === 'waiting' ? queueCopy.waiting : queueCopy.failed;
		}
	} catch {
		error.value = historyCopy.actionFailed;
	} finally {
		busy.value = false;
	}
}

// ===== Hataskey のサーバーにある写しの対応 =====
const copies = ref<ConcrntQueueCopy[]>([]);
type CopyKind = 'note-deleted' | 'kept' | 'delete-requested';
type CopyAction = 'delete' | 'keep' | 'cancel-delete' | 'retry-delete';

const copyGroups = computed(() => {
	const groups: { kind: CopyKind; title: string; items: ConcrntQueueCopy[] }[] = [
		{ kind: 'note-deleted', title: historyCopy.noteDeletedTitle, items: copies.value.filter(item => item.state === 'sent' && item.noteDeleted) },
		{ kind: 'delete-requested', title: historyCopy.deletingTitle, items: copies.value.filter(item => item.state === 'delete-requested') },
		{ kind: 'kept', title: historyCopy.keptTitle, items: copies.value.filter(item => item.state === 'kept') },
	];
	return groups.filter(group => group.items.length);
});

function copyActions(kind: CopyKind, item: ConcrntQueueCopy): { id: CopyAction; label: string; icon: string }[] {
	if (kind === 'note-deleted') return [{ id: 'delete', label: historyCopy.delete, icon: 'ti-trash' }, { id: 'keep', label: historyCopy.keep, icon: 'ti-archive' }];
	if (kind === 'kept') return [{ id: 'delete', label: historyCopy.delete, icon: 'ti-trash' }];
	// 削除を断られて自動では送らなくなった削除待ちは、再送信も選べる。
	const retry = concrntCopyDeleteRefused(item.messageUri) ? [{ id: 'retry-delete' as const, label: historyCopy.retry, icon: 'ti-send' }] : [];
	return [...retry, { id: 'cancel-delete', label: historyCopy.cancelAction, icon: 'ti-ban' }];
}

async function loadCopies(): Promise<void> {
	try {
		copies.value = await misskeyApi('hata/concrnt/copies/pending', { include: ['delete-requested', 'note-deleted', 'kept'], limit: 100 });
	} catch { /* 前に読んだものを出す。 */ }
}

async function runCopy(item: ConcrntQueueCopy, action: CopyAction): Promise<void> {
	if (busy.value) return;
	busy.value = true;
	error.value = '';
	notice.value = '';
	try {
		if (action === 'delete' && !await confirmDelete()) return;
		// 利用者が選んだ削除なので、前に断られて止めていても、もう一度試す。
		if (action === 'delete' || action === 'retry-delete') await resetConcrntCopyDelete(item.messageUri);
		if (action !== 'retry-delete') await misskeyApi(action === 'delete' ? 'hata/concrnt/copies/request-delete' : 'hata/concrnt/copies/keep', { noteId: item.noteId });
		forgetConcrntCopy(item.noteId);
		// 削除はつないでいれば、待ちの仕組みがすぐ始める。札の数もそこで読み直す。
		await kickConcrntQueue().catch(() => undefined);
		await loadCopies();
	} catch {
		error.value = historyCopy.actionFailed;
	} finally {
		busy.value = false;
	}
}

onMounted(() => { void loadCopies(); });

async function resolve(operation: ConcrntOperation, retry: boolean): Promise<void> {
	if (busy.value) return;
	busy.value = true;
	error.value = '';
	notice.value = '';
	try {
		const copy = JSON.parse(JSON.stringify(operation)) as ConcrntOperation;
		const result = await runConcrntAction(client => retry ? client.retryOperation(copy) : client.resolveOperation(copy));
		notice.value = `${operationLabels[operation.type]}：${statusLabels[result.status]}`;
		// 結果の確認・続行で待ちが動いたかもしれないので、待ちの仕組みを 1 回回す。
		await kickConcrntQueue().catch(() => undefined);
	} catch (failure) {
		error.value = failure instanceof Error ? failure.message : historyCopy.actionFailed;
	} finally {
		busy.value = false;
	}
}
</script>

<style lang="scss" module>
.root {
	display: flex;
	flex-direction: column;
	width: min(560px, calc(100vw - 24px));
	max-height: calc(100dvh - 48px);
	margin: auto;
	overflow: hidden;
	border-radius: 16px;
}

.header {
	display: flex;
	align-items: center;
	gap: 8px;
	padding: 10px 10px 10px 18px;
	border-bottom: 1px solid var(--MI_THEME-divider);
	font-weight: bold;
}

.close {
	width: 40px;
	height: 40px;
	margin-left: auto;
	border-radius: 50%;

	&:hover { background: var(--MI_THEME-buttonHoverBg); }
}

.body {
	display: flex;
	flex-direction: column;
	gap: 10px;
	padding: 14px 18px 18px;
	overflow-y: auto;
	overscroll-behavior: contain;
}

.description,
.notice,
.empty {
	margin: 0;
	font-size: .85em;
	opacity: .75;
}

.empty {
	padding: 20px 0;
	text-align: center;
}

.operation {
	padding: 12px 0;
	border-top: 1px solid var(--MI_THEME-divider);
}

.operationHead {
	display: flex;
	flex-wrap: wrap;
	align-items: baseline;
	gap: 4px 10px;
}

.status {
	padding: 1px 8px;
	border-radius: 999px;
	background: var(--MI_THEME-buttonBg);
	font-size: .8em;
}

.operation[data-status='unknown'] .status,
.operation[data-status='partial'] .status {
	background: color-mix(in srgb, var(--MI_THEME-warn) 20%, transparent);
	color: var(--MI_THEME-warn);
}

.time {
	margin-left: auto;
	font-size: .8em;
	opacity: .7;
}

.operationError {
	margin: 6px 0 0;
	font-size: .85em;
}

.nextTime {
	margin-left: .5em;
}

.copies {
	display: flex;
	flex-direction: column;
	border-top: 1px solid var(--MI_THEME-divider);
	padding-top: 10px;
}

.copiesTitle {
	margin: 0;
	font-size: .85em;
	font-weight: bold;
	opacity: .75;
}

.copy {
	padding: 10px 0;
}

/* 操作は絵だけのボタンを細い仕切りで 1 つのカプセルに入れる。 */
.capsule {
	display: inline-flex;
	align-items: center;
	height: 32px;
	margin-top: 8px;
	border-radius: 999px;
	box-shadow: inset 0 0 0 1px var(--MI_THEME-divider);
}

.capsuleButton {
	display: grid;
	place-items: center;
	width: 36px;
	height: 32px;
	border-radius: 999px;
	color: color-mix(in srgb, var(--MI_THEME-fg) 65%, transparent);

	&:hover { color: var(--MI_THEME-fg); }
	&:focus-visible { outline: 2px solid var(--MI_THEME-accent); outline-offset: -2px; }
	&:disabled { opacity: .5; cursor: default; }
}

.divider {
	width: 1px;
	height: 16px;
	background: var(--MI_THEME-divider);
}

.actions {
	display: flex;
	flex-wrap: wrap;
	gap: 8px;
	margin-top: 8px;
}
</style>
