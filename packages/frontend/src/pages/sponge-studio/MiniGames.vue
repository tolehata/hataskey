<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<section ref="root" class="game" :aria-label="copy.games" :data-stage="ui?.phase" :data-kind="ui?.kind">
	<template v-if="ui">
		<div v-if="ui.phase === 'menu'" class="gameBook">
			<header>
				<h2><i class="ti ti-device-gamepad-2" aria-hidden="true"></i>{{ copy.games }}</h2>
				<button class="gameExit" :title="copy.returnStudio" :aria-label="copy.returnStudio" @click="ui.exit()"><i class="ti ti-x" aria-hidden="true"></i></button>
			</header>
			<div class="gameList">
				<section v-for="game in ui.games" :key="game.id">
					<h3><i class="ti" :class="game.icon" aria-hidden="true"></i>{{ game.name }}</h3>
					<button v-for="(topic, level) in game.topics" :key="topic" :data-game="game.id" :data-level="level" @click="ui.start(game.id, level)">
						<span v-if="ui.solved.has(game.id + level)"><i class="ti ti-check" aria-hidden="true"></i><span class="gameSr">{{ copy.solved }}</span></span>
						<span v-else>{{ level + 1 }}</span>
						<span class="gameTopic"><template v-for="(part, i) in topic.split('\n')" :key="i"><wbr v-if="i">{{ part }}</template></span>
						<i class="ti ti-chevron-right" aria-hidden="true"></i>
					</button>
				</section>
			</div>
		</div>
		<template v-else>
			<div class="gameBar">
				<div class="porcelain">
					<button class="gameExit" :title="copy.returnStudio" :aria-label="copy.returnStudio" @click="ui.exit()"><i class="ti ti-x" aria-hidden="true"></i></button>
					<button class="gameMenu" :title="copy.challenges" :aria-label="copy.challenges" @click="ui.menu()"><i class="ti ti-layout-grid" aria-hidden="true"></i></button>
				</div>
				<h2>{{ ui.title }}</h2>
				<div class="porcelain">
					<button class="gameFocus" :disabled="!app.gpuReady" :title="copy.resetView" :aria-label="copy.resetView" @click="ui.center()"><i class="ti ti-focus" aria-hidden="true"></i></button>
					<button v-if="ui.phase !== 'result'" class="gameRetry" :disabled="!app.gpuReady" :title="copy.restart" :aria-label="copy.restart" @click="ui.retry()"><i class="ti ti-refresh" aria-hidden="true"></i></button>
				</div>
			</div>
			<template v-if="ui.phase === 'result'">
				<div class="gameResult porcelain" role="status" :data-pass="ui.pass">
					<h3><i class="ti" :class="ui.pass ? 'ti-rosette-discount-check' : 'ti-scale'" aria-hidden="true"></i>{{ ui.pass ? copy.passed : copy.almost }}</h3>
					<div><span v-for="line in ui.measures" :key="line">{{ line }}</span></div>
					<p v-if="ui.hint">{{ ui.hint }}</p>
				</div>
				<div class="gameChoices porcelain">
					<button class="gameRetry" :class="{gamePrimary: !ui.pass}" @click="ui.retry()"><i class="ti ti-refresh" aria-hidden="true"></i>{{ copy.retryGame }}</button>
					<button v-if="ui.kind === 'order'" class="gameEdit" @click="ui.edit()"><i class="ti ti-brush" aria-hidden="true"></i>{{ copy.fixMold }}</button>
					<button class="gameNext" :class="{gamePrimary: ui.pass}" @click="ui.next()">
						<template v-if="ui.level < 2">{{ copy.nextChallenge }}<i class="ti ti-arrow-right" aria-hidden="true"></i></template>
						<template v-else><i class="ti ti-layout-grid" aria-hidden="true"></i>{{ copy.challenges }}</template>
					</button>
				</div>
			</template>
			<section v-else-if="ui.phase === 'select'" class="gameParts porcelain">
				<h3>{{ copy.selectPart }}</h3>
				<div>
					<button v-for="piece in ui.pieces" :key="piece.id" :data-piece="piece.id" @click="ui.send(piece.id)"><canvas aria-hidden="true"></canvas>{{ piece.dry.toFixed(2) }} g</button>
				</div>
				<button class="gameBack" @click="ui.play()"><i class="ti ti-chevron-left" aria-hidden="true"></i>{{ copy.back }}</button>
			</section>
			<template v-else>
				<div class="gameAim porcelain" :data-state="ui.kind === 'exam' && !ui.tear ? ui.gauge.state : undefined">
					<template v-if="ui.kind === 'order'">
						<canvas class="gameExample" :aria-label="copy.example"></canvas>
						<div>{{ orderGoal({outline: ui.outline, relief: ui.relief}) }}<br>{{ copy.finishMarks }}</div>
					</template>
					<template v-else-if="ui.tear">{{ ui.level === 0 ? copy.halfGoal : copy.flowerGoal }}</template>
					<template v-else-if="ui.kind === 'exam'">
						<span>{{ copy.leaveWater }}</span><b class="gameMl">{{ ui.left }}</b><span>/ 38 ±1 mL</span>
						<span class="gameScale" :style="ui.gauge.style"><span></span></span>
					</template>
					<template v-else>
						<div class="gameMeters">
							<div v-for="bowl in ui.bowls" :key="bowl.label" class="gameGauge" :style="{ '--glaze': bowl.glaze }" :data-state="bowl.state">
								<div><strong>{{ bowl.label }}</strong><b>{{ bowl.amount }}</b><span> mL</span></div>
								<span class="gameScale" :style="bowl.style"><span></span></span>
								<small>{{ copy.target }} {{ bowl.goal }} ±{{ bowl.tolerance }}</small>
							</div>
						</div>
						<p><span class="gameHint">{{ ui.hint }}</span> <span>{{ copy.remaining }} <b class="gameMl">{{ ui.left }}</b></span> <span>{{ copy.spilled }} <b class="gameSpill">{{ ui.spill }}</b> mL</span></p>
					</template>
				</div>
				<div class="gameFoot">
					<button v-if="ui.kind === 'order'" class="gameEdit porcelain" @click="ui.edit()"><i class="ti ti-brush" aria-hidden="true"></i>{{ copy.fixMold }}</button>
					<button v-if="!ui.tear" class="gameSubmit gamePrimary" :disabled="!app.gpuReady || ui.phase === 'settling'" @click="ui.submit()">
						<i class="ti ti-check" aria-hidden="true"></i>{{ ui.phase === 'settling' ? copy.weighing : ui.kind === 'order' ? copy.submit : copy.weigh }}
					</button>
				</div>
			</template>
		</template>
	</template>
</section>
</template>

<script lang="ts" setup>
import { onBeforeUnmount, onMounted, shallowRef, useTemplateRef } from 'vue';
import type { createStudio } from './studio.js';
import { createGames } from './game-ui.js';
import { i18n } from '@/i18n.js';

const props = defineProps<{ app: ReturnType<typeof createStudio> }>();
const root = useTemplateRef('root');
const ui = shallowRef<ReturnType<typeof createGames>>();
const copy = i18n.locale._hata._games._sponge;
const { orderGoal } = i18n.tsx._hata._games._sponge;

onMounted(() => {
	ui.value = createGames(props.app, root.value, i18n.tsx._hata._games._sponge);
});
onBeforeUnmount(() => ui.value?.dispose());
</script>
