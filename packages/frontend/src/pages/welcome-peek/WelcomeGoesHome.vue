<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->
<template>
<div class="welcomeGoesHome" data-welcome-goes-home :inert="!active">
	<HatagoesHomeOverview v-show="!directoryOpen" :daily="preview.homeDaily" :rituals="preview.homeRituals" :featuredRitualIds="['water', 'mood']" :active="active && !directoryOpen" :summaryCards="preview.homeCards" :launcherApps="preview.homeLauncher" :width="preview.homeWidth" :height="preview.homeHeight" :monochrome="preview.dark" @navigate="preview.homeNavigate" @openApp="preview.homeNavigate" @allApps="directoryOpen = !directoryOpen">
		<template #record="{ ritual }">
			<div class="hgh-quick">
				<template v-if="ritual.id === 'mood'">
					<div class="hgh-quick-moods"><button v-for="mood in preview.homeMoodChoices" :key="mood.label" type="button" :aria-label="`きもちを${mood.label}で記録`" :aria-pressed="mood.on" @click="mood.pick"><i :class="mood.icon" aria-hidden="true"></i><small>{{ mood.label }}</small></button></div>
					<button type="button" class="hgh-quick-open" aria-label="きもちを開く" title="きもちを開く" @click="preview.homeNavigate('mood')"><i class="ti ti-chevron-right" aria-hidden="true"></i></button>
				</template>
				<template v-else-if="ritual.id === 'meal'">
					<div class="hgh-quick-meals"><button v-for="meal in preview.meals" :key="meal.label" type="button" :data-recorded="meal.recorded" @click="meal.toggle"><strong><i :class="meal.icon" aria-hidden="true"></i>{{ meal.short }}</strong><small>{{ meal.note }}</small></button></div>
					<button type="button" class="hgh-quick-open" aria-label="ごはんを開く" title="ごはんを開く" @click="preview.homeNavigate('meal')"><i class="ti ti-chevron-right" aria-hidden="true"></i></button>
				</template>
				<template v-else-if="ritual.id === 'todo'">
					<template v-if="preview.homeTodoData.rows[0]"><button type="button" class="hgh-quick-check" :aria-label="`${preview.homeTodoData.rows[0].title}を完了にする`" @click="preview.toggleHomeTodo(preview.homeTodoData.rows[0].id)"><i class="ti ti-square" aria-hidden="true"></i></button><button type="button" class="hgh-quick-copy" :title="preview.homeTodoData.rows[0].title" @click="preview.homeNavigate('todo')"><strong>{{ preview.homeTodoData.rows[0].title }}</strong><small>残り {{ preview.openTodos }}件<template v-if="preview.homeTodoData.rows[0].priority === 'high'"> · 優先度 高</template><template v-else-if="preview.homeTodoData.rows[0].priority === 'medium'"> · 優先度 中</template></small></button></template>
					<p v-else class="hgh-quick-empty">未完了の ToDo はありません。</p>
					<button type="button" class="hgh-quick-open" aria-label="ToDoを開く" title="ToDoを開く" @click="preview.homeNavigate('todo')"><i class="ti ti-chevron-right" aria-hidden="true"></i></button>
				</template>
				<template v-else-if="ritual.id === 'water'">
					<button type="button" class="hgh-quick-flower" :style="{ '--flower-progress': preview.flower.pct }" aria-label="サクラを開く" title="サクラ" @click="preview.homeNavigate('water')"><span class="hgh-quick-flower-icon"><span><HataskEmoji emoji="🌸"/></span></span><span class="hgh-quick-copy"><strong>サクラ</strong><small>成長 {{ preview.flower.progress }}% · 花しずく {{ preview.flower.drops }}個</small><small>1個で8時間</small></span></button><button type="button" class="hgh-quick-action" :disabled="ritual.done" @click="preview.water">{{ ritual.done ? '水やり済み' : '水をあげる' }}</button>
				</template>
				<template v-else-if="ritual.id === 'reading'">
					<button type="button" class="hgh-quick-book" title="日々を編む" @click="preview.homeNavigate('reading')"><span aria-hidden="true"><HyBookCover title="日々を編む" :width="38" :showTitle="true"/></span><span class="hgh-quick-copy"><strong>日々を編む</strong><small>{{ preview.reading.page }}/240 ページ</small><progress max="240" :value="preview.reading.page" aria-label="読書進捗"></progress></span></button><button type="button" class="hgh-quick-action" @click="preview.read"><i class="ti ti-player-play" aria-hidden="true"></i> 続き</button>
				</template>
			</div>
		</template>
		<template #workspace="{ compact, visible }">
			<!-- An absent account ID is the workspace's existing in-memory-only contract. -->
			<HatagoesHomeWorkspace :accountId="undefined" :active="active && !directoryOpen" :visible="visible" :compact="compact" :todoData="preview.homeTodoData" todoStatus="ready" todoPath="todo" @toggleTodo="preview.toggleHomeTodo" @navigate="preview.homeNavigate"/>
		</template>
	</HatagoesHomeOverview>
	<section v-if="directoryOpen" class="previewDirectory" aria-label="すべての App">
		<header><h2>すべての App</h2><button type="button" aria-label="アプリ一覧を閉じる" @click="directoryOpen = false"><i class="ti ti-x" aria-hidden="true"></i></button></header>
		<div><button v-for="app in preview.homeLauncher" :key="app.id" type="button" @click="preview.homeNavigate(app.id)"><HataFeatureIcon v-if="hataFeatureForScreen(app.id)" :feature="hataFeatureForScreen(app.id)!" :size="28" :mode="preview.dark ? 'mono-dark' : 'color'"/><i v-else :class="app.icon" aria-hidden="true"></i><span>{{ app.label }}</span></button></div>
	</section>
</div>
</template>

<script setup lang="ts">
import { ref, watch } from 'vue';
import type { WelcomeAppPreviewModel } from './welcome-app-page.js';
import HatagoesHomeOverview from '@/components/hatagoes/HatagoesHomeOverview.vue';
import HatagoesHomeWorkspace from '@/components/hatagoes/HatagoesHomeWorkspace.vue';
import HataFeatureIcon from '@/components/HataFeatureIcon.vue';
import HataskEmoji from '@/components/HataskEmoji.vue';
import HyBookCover from '@/components/HyBookCover.vue';
import { hataFeatureForScreen } from '@/utility/hata-feature-icon.js';

const props = defineProps<{ preview: WelcomeAppPreviewModel; active: boolean }>();
const directoryOpen = ref(false);
watch(() => props.active, active => { if (!active) directoryOpen.value = false; });
</script>

<style scoped>
.welcomeGoesHome {
	--hgh-fg: var(--fg);
	--hgh-muted: var(--fg-2);
	--hgh-accent: var(--accent);
	--hgh-surface: var(--surface);
	--hgh-faint: color-mix(in srgb, var(--accent) 9%, var(--surface));
	height: 100%;
	min-height: 0;
}
/* These quick controls came from the retired HataGoes home (HatagoesHome.vue, removed in step 7). */
.hgh-quick { display: flex; align-items: center; gap: 2px; min-width: 0; min-height: 56px; line-height: 1.35; }
.hgh-quick button { box-sizing: border-box; min-width: 44px; min-height: 44px; border: 0; border-radius: min(var(--control-radius, 12px), 12px); background: transparent; color: var(--hgh-fg); font: inherit; cursor: pointer; }
.hgh-quick button:focus-visible { outline: 2px solid var(--hgh-accent); outline-offset: -2px; }
.hgh-quick button:disabled { opacity: .6; cursor: default; }
.hgh-quick-moods, .hgh-quick-meals { display: grid; flex: 1; min-width: 0; grid-template-columns: repeat(5, minmax(44px, 1fr)); gap: 2px; }
.hgh-quick-meals { grid-template-columns: repeat(3, minmax(44px, 1fr)); }
.hgh-quick-moods button, .hgh-quick-meals button { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 3px; padding: 4px 2px; background: var(--hgh-faint); }
.hgh-quick-moods button[aria-pressed='true'], .hgh-quick-meals button[data-recorded='true'] { background: var(--hgh-accent); color: var(--on-accent, var(--MI_THEME-fgOnAccent)); }
.hgh-quick-moods i { font-size: 20px; line-height: 1; }
.hgh-quick small { font-size: 12px; line-height: 1.35; }
.hgh-quick-moods small { max-width: 5em; }
.hgh-quick-meals strong { display: flex; align-items: center; gap: 4px; font-size: 14px; }
.hgh-quick-meals small { display: block; max-width: 100%; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.hgh-quick-open, .hgh-quick-check { flex: 0 0 44px; padding: 0; }
.hgh-quick-check { color: var(--hgh-accent) !important; font-size: 22px !important; }
.hgh-quick-copy { display: flex; flex: 1; flex-direction: column; align-items: stretch; gap: 2px; min-width: 0 !important; text-align: left; }
.hgh-quick-copy strong, .hgh-quick-copy small { display: block; min-width: 0; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.hgh-quick-copy strong { font-size: 14px; }
.hgh-quick-copy small { color: var(--hgh-muted); }
.hgh-quick-copy progress { width: 100%; height: 5px; margin: 0; }
.hgh-quick-flower, .hgh-quick-book { display: flex; flex: 1; align-items: center; gap: 8px; min-width: 0 !important; padding: 0; text-align: left; }
.hgh-quick-flower-icon { display: grid; place-items: center; flex: 0 0 44px; width: 44px; height: 44px; border-radius: 50%; background: conic-gradient(var(--hgh-accent) 0 var(--flower-progress), var(--hgh-faint) var(--flower-progress) 100%); }
.hgh-quick-flower-icon > span { display: grid; place-items: center; width: 36px; height: 36px; border-radius: 50%; background: var(--hgh-surface); font-size: 22px; }
.hgh-quick-book > span:first-child { flex: none; line-height: 0; }
.hgh-quick-action { flex: none; padding: 0 10px; background: var(--hgh-accent) !important; color: var(--on-accent, var(--MI_THEME-fgOnAccent)) !important; font-size: 12px !important; font-weight: 700 !important; }
.hgh-quick-empty { flex: 1; min-width: 0; margin: 0; font-size: 12px; }
.hgh-quick-state { display: flex; flex: 1; align-items: center; justify-content: space-between; gap: 8px; font-size: 12px; }

.previewDirectory { margin-top: 12px; padding: 12px; border: 1px solid var(--rule); border-radius: var(--card-radius); background: var(--surface); }
.previewDirectory header { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.previewDirectory h2 { margin: 0; font-size: 16px; }
.previewDirectory > div { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(150px, 100%), 1fr)); gap: 8px; }
.previewDirectory button { display: flex; align-items: center; gap: 8px; min-height: 44px; padding: 8px 12px; border: 0; border-radius: var(--control-radius); background: transparent; color: inherit; font: inherit; text-align: left; cursor: pointer; }
.previewDirectory button:hover { background: var(--hgh-faint); }
</style>
