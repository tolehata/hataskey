<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<section class="exhibit" :data-page="ui.page" :aria-label="copy.gallery">
	<header class="exhibitBar">
		<button class="exhibitBack porcelain" :aria-label="backLabel" :title="backLabel" :disabled="ui.saving && ui.page !== 'list'" @click="back">
			<i class="ti" :class="toStudio ? 'ti-x' : 'ti-chevron-left'" aria-hidden="true"></i>
		</button>
		<h2 class="exhibitHeading">
			<span v-if="ui.page === 'detail' && ui.detail" class="exhibitTitle">
				<bdi class="exhibitWork" :title="ui.detail.title">{{ ui.detail.title }}</bdi>
				<span class="exhibitCredit"><bdi>{{ author(ui.detail.author) }}</bdi> <time :datetime="ui.detail.createdAt">{{ stamp(ui.detail.createdAt) }}</time></span>
			</span>
			<span v-else-if="ui.trial" class="exhibitTitle">
				<bdi class="exhibitWork" :title="ui.trial.title">{{ ui.trial.title }}</bdi>
				<bdi class="exhibitCredit">{{ author(ui.trial.author) }}</bdi>
			</span>
			<template v-else>{{ heading }}</template>
		</h2>
		<button v-if="ui.page !== 'confirm' && ui.page !== 'preview' && !ui.trial" class="exhibitRefresh porcelain" :title="copy.galleryRefresh" :aria-label="copy.galleryRefresh" :disabled="ui.loading || ui.saving" @click="refresh()">
			<i class="ti ti-refresh" aria-hidden="true"></i>
		</button>
	</header>
	<p v-if="ui.loading || ui.saving" class="exhibitLoading" role="status">{{ ui.saving ? copy.gallerySaving : copy.galleryLoading }}</p>
	<p v-if="ui.error && ui.page !== 'preview' && ui.page !== 'confirm'" class="exhibitError" role="alert">{{ ui.error }}</p>
	<div v-if="ui.page === 'list'" class="exhibitShelf">
		<div v-if="canPublish || staff" class="exhibitTools">
			<button v-if="canPublish" class="exhibitPrimary exhibitPublish" :disabled="ui.saving" @click="preview"><i class="ti ti-photo-plus" aria-hidden="true"></i>{{ copy.publishMold }}</button>
			<button v-if="staff" class="exhibitReview porcelain" :disabled="ui.saving" @click="review()"><i class="ti ti-shield-check" aria-hidden="true"></i>{{ copy.reviewWorks }}</button>
		</div>
		<div class="exhibitGrid">
			<p v-if="!ui.loading && !ui.saving && !ui.error && !ui.posts.length" class="exhibitEmpty">{{ copy.galleryEmpty }}</p>
			<button v-for="post in ui.posts" :key="post.id" class="exhibitCard" :data-post="post.id" :data-access="post.access" @click="detail(post.id)">
				<span v-if="covered(post)" class="exhibitCover"><i class="ti ti-eye-off" aria-hidden="true"></i>{{ post.isSensitive ? copy.sensitive : copy.hiddenPreview }}</span>
				<canvas v-else v-picture="post.thumbnail" width="0" height="0" aria-hidden="true"></canvas>
				<span class="exhibitCaption">
					<bdi class="exhibitWork" :title="post.title">{{ post.title }}</bdi>
					<bdi class="exhibitCredit">{{ author(post.author) }}</bdi>
				</span>
				<span class="exhibitAccess"><i class="ti" :class="post.access === 'play' ? 'ti-hand-finger' : 'ti-eye'" aria-hidden="true"></i>{{ post.access === 'play' ? copy.canPlay : copy.onlyView }}</span>
			</button>
		</div>
		<button v-if="ui.more" class="exhibitMore porcelain" :disabled="ui.loading" @click="refresh(true)">{{ copy.galleryMore }}</button>
	</div>
	<template v-else-if="ui.page === 'detail' && ui.detail">
		<div v-if="!visible" class="exhibitHidden">
			<i class="ti ti-eye-off" aria-hidden="true"></i>
			<p>{{ ui.detail.isSensitive ? copy.sensitive : copy.hiddenPreview }}</p>
			<button class="exhibitReveal exhibitPrimary" @click="reveal">{{ copy.revealWork }}</button>
		</div>
		<div class="exhibitControls porcelain">
			<button v-if="visible" class="exhibitFocus" :disabled="!app.gpuReady" :title="copy.resetView" :aria-label="copy.resetView" @click="app.center()"><i class="ti ti-focus" aria-hidden="true"></i></button>
			<button v-if="visible && covered(ui.detail)" class="exhibitCoverWork" :title="copy.coverWork" :aria-label="copy.coverWork" @click="reveal"><i class="ti ti-eye-off" aria-hidden="true"></i></button>
			<button v-if="visible && ui.detail.access === 'play'" class="exhibitPlay exhibitPrimary" @click="play"><i class="ti ti-hand-finger" aria-hidden="true"></i>{{ copy.playCopy }}</button>
			<span v-if="visible && ui.detail.access === 'view'" class="exhibitStill"><i class="ti ti-eye" aria-hidden="true"></i>{{ copy.onlyView }}</span>
			<button v-if="mine" class="exhibitWithdraw" :title="copy.withdraw" :aria-label="copy.withdraw" @click="confirm('withdraw')"><i class="ti ti-archive-off" aria-hidden="true"></i><span>{{ copy.withdraw }}</span></button>
			<button v-else-if="account" class="exhibitReport" :title="copy.report" :aria-label="copy.report" @click="confirm('report')"><i class="ti ti-flag" aria-hidden="true"></i><span>{{ copy.report }}</span></button>
			<button v-if="staff" class="exhibitManage" :title="copy.manage" :aria-label="copy.manage" @click="inspect(ui.detail.id)"><i class="ti ti-shield-check" aria-hidden="true"></i><span>{{ copy.manage }}</span></button>
		</div>
	</template>
	<div v-else-if="ui.page === 'review' && staff && !ui.checking" class="exhibitReviewList exhibitPanel">
		<label class="exhibitCheck"><input v-model="ui.pendingOnly" class="exhibitPendingOnly" type="checkbox" @change="review()">{{ copy.pendingOnly }}</label>
		<p v-if="!ui.loading && !ui.error && !ui.reviews.length" class="exhibitEmpty">{{ copy.reviewEmpty }}</p>
		<button v-for="row in ui.reviews" :key="row.id" class="exhibitRow" :data-review="row.id" @click="inspect(row.id)">
			<span class="exhibitCaption">
				<bdi class="exhibitWork" :title="row.title">{{ row.title }}</bdi>
				<bdi class="exhibitCredit">{{ author(row.author) }}</bdi>
			</span>
			<span v-if="row.pendingReports" class="exhibitState exhibitPending">{{ count(row.pendingReports) }}</span>
			<span v-else class="exhibitState">{{ statuses[row.status] }}</span>
		</button>
		<button v-if="ui.more" class="exhibitMore" :disabled="ui.loading" @click="refresh(true)">{{ copy.galleryMore }}</button>
	</div>
	<div v-else-if="ui.page === 'manage' && ui.record && staff && !ui.checking" class="exhibitRecord exhibitPanel">
		<div class="exhibitRecordTop">
			<div v-if="ui.record.frame" class="exhibitRecordPhoto">
				<canvas v-if="visible && app.gpuReady" v-picture="ui.record.frame" :aria-label="copy.reviewTarget"></canvas>
				<span v-else-if="visible" role="status">{{ copy.galleryLoading }}</span>
				<button v-if="covered(ui.record)" class="exhibitReveal" @click="reveal"><i class="ti" :class="visible ? 'ti-eye-off' : 'ti-eye'" aria-hidden="true"></i>{{ visible ? copy.coverWork : copy.revealWork }}</button>
			</div>
			<div class="exhibitCaption">
				<bdi class="exhibitWork">{{ ui.record.title }}</bdi>
				<bdi class="exhibitCredit">{{ author(ui.record.author) }}</bdi>
				<time class="exhibitCredit" :datetime="ui.record.createdAt">{{ stamp(ui.record.createdAt) }}</time>
			</div>
			<span class="exhibitState">{{ statuses[ui.record.status] }}</span>
		</div>
		<div v-if="decisions.length" class="exhibitDecisions">
			<button v-for="action in decisions" :key="action" :data-action="action" :disabled="ui.loading || ui.saving" @click="confirm(action)">{{ actions[action] }}</button>
		</div>
		<div class="exhibitLog">
			<h3 v-if="ui.record.events.length">{{ copy.reviewLog }}</h3>
			<div v-for="event in ui.record.events" :key="event.revision" class="exhibitEntry">
				<b>{{ actions[event.action] }}</b>
				<span v-if="event.action === 'report'" class="exhibitState" :class="{ exhibitPending: event.pending }">{{ event.pending ? copy.pendingReport : copy.closedReport }}</span>
				<bdi class="exhibitCredit">{{ event.actor ? author(event.actor) : copy.formerMember }}</bdi>
				<time class="exhibitCredit" :datetime="event.createdAt">{{ stamp(event.createdAt) }}</time>
				<p v-if="event.reason" dir="auto">{{ event.reason }}</p>
			</div>
			<button v-if="ui.more" class="exhibitMore" :disabled="ui.loading" @click="refresh(true)">{{ copy.galleryMore }}</button>
		</div>
	</div>
	<div v-else-if="!ui.checking && (ui.page === 'confirm' || ui.page === 'preview')" class="exhibitPanel" :class="ui.page === 'preview' && ui.preview ? 'exhibitPreview' : 'exhibitDecision'">
		<template v-if="ui.page === 'preview' && ui.preview">
			<div v-if="ui.previewReady || (app.displayed && app.gpuReady)" class="exhibitSamples">
				<canvas v-picture="ui.preview" class="exhibitPhoto" :aria-label="copy.publicMold"></canvas>
				<div :id="uid + 'print'" class="exhibitPrintLabel">{{ copy.publicPrint }}</div>
				<div class="exhibitSheet">
					<canvas v-picture:print="ui.preview" class="exhibitPrint" :aria-labelledby="uid + 'print'"></canvas>
				</div>
			</div>
			<span v-else role="status">{{ copy.galleryLoading }}</span>
		</template>
		<div class="exhibitFields">
			<template v-if="ui.page === 'preview' && ui.preview">
				<label :for="uid + 'name'">{{ copy.workName }}</label>
				<input :id="uid + 'name'" v-model="ui.title" class="exhibitName" type="text" autocomplete="off" :disabled="ui.saving" @input.capture="limitText($event, 60)">
				<fieldset :disabled="ui.saving">
					<legend>{{ copy.access }}</legend>
					<label><input v-model="ui.access" type="radio" :name="uid + 'access'" value="view">{{ copy.onlyView }}</label>
					<label><input v-model="ui.access" type="radio" :name="uid + 'access'" value="play">{{ copy.canPlay }}</label>
				</fieldset>
				<label class="exhibitCheck"><input v-model="ui.sensitive" type="checkbox" class="exhibitSensitive" :disabled="ui.saving">{{ copy.sensitive }}</label>
				<p class="exhibitScope"><i class="ti ti-world" aria-hidden="true"></i>{{ copy.scope }}</p>
			</template>
			<template v-if="ui.page === 'confirm' && target">
				<div class="exhibitCaption">
					<bdi class="exhibitWork">{{ target.title }}</bdi>
					<bdi class="exhibitCredit">{{ author(target.author) }}</bdi>
				</div>
				<template v-if="ui.action !== 'withdraw'">
					<label :for="uid + 'reason'">{{ copy.reason }}</label>
					<textarea :id="uid + 'reason'" v-model="ui.reason" class="exhibitReason" rows="4" :disabled="ui.saving" @input.capture="limitText($event, 400)"></textarea>
				</template>
				<p v-if="ui.record?.pendingReports" class="exhibitNote">{{ copy.resolveAll }}</p>
				<p v-if="danger" class="exhibitWarning">{{ copy.irreversible }}</p>
			</template>
			<p v-if="ui.error" class="exhibitError" role="alert">{{ ui.error }}</p>
			<div class="exhibitFooter">
				<button class="exhibitCancel" :disabled="ui.saving" @click="back">{{ i18n.ts.cancel }}</button>
				<button v-if="ui.preview || ui.action" class="exhibitConfirm" :class="danger ? 'exhibitDanger' : 'exhibitPrimary'" :disabled="!confirmable" @click="submit">{{ ui.action ? submissions[ui.action] : copy.publishWork }}</button>
			</div>
		</div>
	</div>
</section>
</template>

<script lang="ts" setup>
import { computed, onBeforeUnmount, useId } from 'vue';
import type { ObjectDirective } from 'vue';
import { lang } from '@@/js/config.js';
import type { createStudio } from './studio.js';
import { useGallery } from './gallery.js';
import { drawPrint, drawThumbnail, photograph, playMold, stillFrame } from './gallery-frame.js';
import { World } from './physics.js';
import { i18n } from '@/i18n.js';

const props = defineProps<{ app: ReturnType<typeof createStudio> }>();
const { ui, account, staff, canPublish, mine, decisions, target, confirmable, covered, visible,
	review, inspect, reveal, detail, play, preview, confirm, submit, back, refresh } = useGallery(props.app);
const uid = useId();
const copy = i18n.locale._hata._games._sponge;
const { reportCount } = i18n.tsx._hata._games._sponge;
const count = (value: number) => reportCount({ count: value.toLocaleString(lang) });
const stamp = (value: string) => new Date(value).toLocaleString(lang, { dateStyle: 'medium', timeStyle: 'short' });
const author = (user: { name: string | null; username: string }) => (user.name ? user.name + ' ' : '') + '@' + user.username;
const statuses = { public: copy.publicWork, hidden: copy.hiddenWork, deleted: copy.deletedWork, withdrawn: copy.withdrawnWork };
const actions = {
	report: copy.report, withdraw: copy.withdraw, hide: copy.hideWork, restore: copy.restoreWork,
	delete: copy.deleteWork, dismiss: copy.dismissReport,
};
const submissions = {
	report: copy.submitReport, withdraw: copy.submitWithdraw, hide: copy.submitHide, restore: copy.submitRestore,
	delete: copy.submitDelete, dismiss: copy.submitDismiss,
};
const danger = computed(() => ui.action === 'delete' || ui.action === 'withdraw');
const toStudio = computed(() => ui.page === 'list' || ui.page === 'play');
const backLabel = computed(() => toStudio.value ? copy.returnStudio : copy.back);
const heading = computed(() => {
	if (ui.action) return actions[ui.action];
	if (ui.page === 'manage' || ui.page === 'review') return copy.reviewWorks;
	if (ui.page === 'preview') return copy.publishPreview;
	return copy.gallery;
});

// maxlength は UTF-16 単位なので、変換確定後の input を v-model が受け取る前に文字単位で整える。
function limitText(event: Event, max: number) {
	const input = event.target as (HTMLInputElement | HTMLTextAreaElement) & { composing?: boolean };
	if (input.composing || (event as InputEvent).isComposing || input.value.length <= max) return;
	const text = Array.from(input.value);
	if (text.length <= max) return;
	// 途中に貼り付けたときは、カーソルより後ろの既存の文を残す。
	const end = input.selectionEnd ?? input.value.length;
	const tail = Array.from(input.value.slice(end)).slice(0, max);
	const start = text.slice(0, max - tail.length).join('');
	input.value = start + tail.join('');
	input.setSelectionRange(start.length, start.length);
}

type Thumbnail = Parameters<typeof drawThumbnail>[1];
type Picture = Thumbnail | Parameters<typeof stillFrame>[0] | Parameters<typeof playMold>[0];
const thumbnails = new WeakMap<Element, Thumbnail>();
let observer: IntersectionObserver | undefined;

// 一覧のボタンと説明は残し、画面外の描画面だけを解放する。再表示には取得済みの縮小画像を使う。
function observeThumbnail(canvas: HTMLCanvasElement, thumbnail: Thumbnail) {
	if (!window.IntersectionObserver) return drawThumbnail(canvas, thumbnail);
	observer ??= new window.IntersectionObserver(entries => {
		for (const { target, isIntersecting } of entries) {
			const image = thumbnails.get(target);
			if (!image || !(target instanceof HTMLCanvasElement)) continue;
			if (!isIntersecting) {
				target.width = target.height = 0;
			} else if (!target.width) {
				try {
					drawThumbnail(target, image);
				} catch {
					ui.error = copy.galleryError;
				}
			}
		}
	});
	thumbnails.set(canvas, thumbnail);
	observer.observe(canvas);
}

onBeforeUnmount(() => observer?.disconnect());

const vPicture: ObjectDirective<HTMLCanvasElement, Picture> = {
	mounted(canvas, { value, arg }) {
		try {
			if ('data' in value) {
				const mold = playMold(value);
				if (arg === 'print') drawPrint(canvas, mold);
				else ui.previewReady = photograph(props.app.scene, canvas, new World(mold));
			} else if ('vertices' in value) photograph(props.app.scene, canvas, stillFrame(value));
			else observeThumbnail(canvas, value);
		} catch {
			if ('data' in value) {
				ui.preview = null;
				ui.error = copy.moldRejected;
			} else {
				ui.error = copy.galleryError;
			}
		}
	},
	beforeUnmount(canvas) {
		if (thumbnails.delete(canvas)) observer?.unobserve(canvas);
		canvas.width = 0;
	},
};
</script>

<style lang="scss" src="./gallery.scss"></style>
