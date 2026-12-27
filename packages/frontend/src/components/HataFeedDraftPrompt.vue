<!-- SPDX-License-Identifier: AGPL-3.0-only -->
<template>
<MkModal ref="modal" preferType="dialog" :returnFocusTo="returnFocusTo" @click="finish(false)" @esc="finish(false)" @closed="emit('closed')">
	<section class="hatady-scope hatafeed-scope" v-bind="feedScope" :class="$style.prompt" role="alertdialog" aria-modal="true" :aria-labelledby="titleId" :aria-describedby="descriptionId">
		<h2 :id="titleId">{{ draftCopy.title }}</h2><p :id="descriptionId">{{ draftCopy.note }}</p>
		<p v-if="error" role="alert">{{ error }}</p>
		<div :class="$style.actions"><button type="button" class="hy-primary" @click="leave(true)">{{ draftCopy.saveAndClose }}</button><button type="button" class="hy-secondary" @click="leave(false)">{{ draftCopy.closeWithoutSaving }}</button><button type="button" class="hy-secondary" @click="finish(false)">{{ draftCopy.backEditing }}</button></div>
	</section>
</MkModal>
</template>
<script setup lang="ts">
import { ref, useId, useTemplateRef } from 'vue';
import MkModal from '@/components/MkModal.vue';
import { useHataFeedScope } from '@/utility/hatafeed-scope.js';
import '@/components/hatady-fonts.scss';
import '@/components/hatafeed-ui.css';
import { i18n } from '@/i18n.js';
const draftCopy = i18n.ts._hata._hatafeed._draftPrompt;

const { attrs: feedScope } = useHataFeedScope();

const props = defineProps<{ save: () => boolean; discard: () => boolean; returnFocusTo: HTMLElement | null }>();
const emit = defineEmits<{ done: [leave: boolean]; closed: [] }>();
const modal = useTemplateRef('modal');
const titleId = useId();
const descriptionId = useId();
const error = ref('');
let finished = false;

function finish(leave: boolean) { if (finished) return; finished = true; emit('done', leave); modal.value?.close(); }

function leave(save: boolean) {
	try {
		if (!(save ? props.save() : props.discard())) { error.value = draftCopy.draftFailed; return; }
		finish(true);
	} catch { error.value = draftCopy.couldNotUpdateDraft; }
}
</script>
<style module>
.prompt { box-sizing: border-box; margin: auto; width: 430px; max-width: 100%; max-height: 100%; overflow-y: auto; padding: 26px; text-align: center; color: var(--hy-ink); background: var(--hy-surface); border: 1px solid var(--hy-border); border-radius: 24px; box-shadow: var(--hy-shadow); }
.prompt h2 { margin: 0 0 14px; font-size: 20px; }
.prompt p { color: var(--hy-muted); font-size: 13px; }
.actions { display: grid; gap: 10px; margin-top: 22px; }
</style>
