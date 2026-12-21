<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork: Hatask リデザインの新しいホーム。PC は4カラムを1画面に収め、スマホは1列。
Hatask 統合の段階①b: HataGoes のシェルの中の PC では、これが統合ホーム。カルーセル（1枚目が日付カード）・定番5アプリ・Frequent・
HataFeed・ログイン日数・Hatady・通知・タイムラインを足して5列にする（キャンバス MergedPC）。足したカードの行き先はシェルに任せる。
見た目の正本はキャンバス「HataGoes ホーム リデザイン」（HataskPC / HataskHome）。
記録の保存・画面の移動は親（pages/hatask.vue）が actions で受け持つ。上の見出しとタブの入れ物はシェル（段階6.5）。
-->
<template>
<div ref="rootEl" :class="$style.root" class="hg-new-home" :data-layout="layout" :data-fit="(shellHome && !lowNarrow) || undefined" :data-flow="(shellHome && lowNarrow) || undefined" :data-motion="String(motion)" :style="rootStyle">
	<!-- 旗鯖fork(2026-11-26 利用者の指摘): 列がスクロールしないように、RSS の記事を下から隠す CSS（件数は utility/hatask-home-fit.ts が測って決める） -->
	<component :is="'style'" v-if="rssLimitCss" data-hatask-rss-limit>{{ rssLimitCss }}</component>
	<!-- 段階②・③: シェルの中のスマホの Today（キャンバス MergedMobile、1列）と、デッキ UI の窓（キャンバス MergedDeck、2列）。
	     どちらも同じカードを名前で並べる。スマホの Timeline のタブはシェルが別に出す。デッキは後ろの列で通知もタイムラインも見えているので出さない -->
	<div v-if="shellMobile || shellDeck" :class="shellDeck ? $style.deckGrid : $style.stack" :data-shell-mobile="shellMobile || undefined" :data-shell-deck="shellDeck || undefined">
		<div v-for="(column, columnIndex) in compactColumns" :key="columnIndex" :class="$style.col">
			<template v-for="(id, index) in column" :key="id">
				<HatagoesTodayWindow v-if="id === 'carousel'" :class="$style.rise" :theme="theme" :layout="shellDeck ? 'desktop' : 'mobile'" :userName="$i ? $i.name || $i.username : null" :carousel="homeData.carousel.data" @navigate="href => host?.home?.navigate(href)">
					<template v-if="mascotUrl" #mascot><span :class="$style.ring"><img :class="$style.mascot" :src="mascotUrl" :alt="homeCopy.mascot" decoding="async" @error="onMascotError"></span></template>
				</HatagoesTodayWindow>

				<nav v-else-if="id === 'quick'" data-kyu-card="after" data-kyu-static :class="[$style.card, $style.rise, $style.quick]" :style="delay(index + columnIndex)" :aria-label="homeCopy.hataskApps">
					<button v-for="app in quickApps" :key="app.id" type="button" :class="[$style.quickTile, $style.press]" :title="app.label" @click="actions.openApp(app.id)">
						<span :class="$style.tileIcon"><HataFeatureIcon :feature="app.feature" :size="shellDeck ? 34 : 40" mode="theme"/><span v-if="app.count" :class="$style.badge">{{ app.count }}</span></span>
						<span :class="$style.tileLabel">{{ app.label }}</span>
					</button>
				</nav>

				<HataskHomeExtra v-else-if="id === 'login'" kind="login" :class="$style.rise" :style="delay(index + columnIndex)" :active="homeActive"/>

				<template v-else-if="id === 'quake'">
					<button v-if="quake" type="button" :class="[$style.quake, $style.rise, $style.press]" :style="delay(index + columnIndex)" aria-label="地震・津波の情報をひらく" @click="actions.openEarthquake()">
						<span :class="$style.quakeBadge" :style="{ background: quake.color }" aria-hidden="true">{{ quake.badge }}</span>
						<span :class="$style.quakeCopy"><small>地震・津波 ・ <span :class="$style.num">{{ quake.time }}</span></small><b>{{ quake.title }} <span v-if="quake.magnitude" :class="$style.num">{{ quake.magnitude }}</span></b></span>
						<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>
					</button>
				</template>

				<div v-else-if="id === 'weekly'" data-kyu-card="after" data-kyu-static :class="[$style.card, $style.rise]" :style="delay(index + columnIndex)">
					<!-- 旗鯖fork(2026-12-02): ハタキュテーマのスマホでは、見出しの右にハートを抱くハタキュ -->
					<HataKyuArt name="heartHug" spot="sticker" size="54px" top="-6px" right="48px" :when="shellMobile"/>
					<div :class="$style.head"><h2 :class="[$style.title, $style.fill]" data-season-heading>{{ HATASK_COMPACT_HEADINGS.feeling }}</h2><button type="button" :class="[$style.iconButton, $style.edge, $style.press]" :aria-label="homeCopy.review" :title="homeCopy.review" @click="actions.navigate('mood')"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg></button></div>
					<p v-if="!known.moods && !loading" :class="$style.state" role="alert">{{ homeCopy.couldNotLoad }}</p>
					<!-- 段階⑥：今週まだ記録が無いときは「Nothing」 -->
					<HataskHomeEmpty v-else-if="known.moods && !loading && !moodWeek.some(day => day.color)" label="Nothing felt yet"/>
					<div v-else :class="$style.week">
						<div v-for="day in moodWeek" :key="day.key" :class="$style.day"><span :class="$style.bar" :data-empty="!day.color" :style="day.color ? { background: day.color } : undefined" :title="day.title"></span><span>{{ day.label }}</span></div>
					</div>
				</div>

				<div v-else-if="id === 'feeling'" data-kyu-card="after" data-kyu-static :class="[$style.card, $style.rise, $style.feeling]" :style="delay(index + columnIndex)">
					<HataKyuArt name="heartHug" spot="sticker" size="50px" top="-4px" right="44px"/>
					<div :class="$style.head"><h2 :class="[$style.title, $style.fill]" data-season-heading>Now Feeling</h2><button type="button" :class="[$style.iconButton, $style.edge, $style.press]" :aria-label="homeCopy.review" :title="homeCopy.review" @click="actions.navigate('mood')"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg></button></div>
					<p v-if="!known.moods && !loading" :class="$style.state" role="alert">{{ homeCopy.couldNotLoad }}</p>
					<div :class="$style.moods">
						<button v-for="mood in HATA_MOODS" :key="mood.level" type="button" :class="[$style.mood, $style.press]" :aria-label="homeCopyX.recordMoodAs({ label: mood.label })" :title="mood.label" :aria-pressed="todayMood === mood.level" :disabled="readOnly || !known.moods || moodBusy" @click="recordMood(mood.level)">
							<svg width="22" height="22" viewBox="0 0 28 28" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" aria-hidden="true"><circle cx="14" cy="14" r="11"/><circle cx="10" cy="11.5" r="0.9" fill="currentColor"/><circle cx="18" cy="11.5" r="0.9" fill="currentColor"/><path :d="mood.mouth"/></svg>
							<span>{{ mood.label }}</span>
						</button>
					</div>
				</div>

				<div v-else-if="id === 'meal'" data-kyu-card="after" data-kyu-static :class="[$style.card, $style.rise]" :style="delay(index + columnIndex)">
					<div :class="$style.head"><h2 :class="[$style.title, $style.fill]" data-season-heading>{{ HATASK_COMPACT_HEADINGS.meal }}<span :class="$style.circ" data-season-count>{{ known.meals ? mealCount : '—' }}</span></h2><span :class="[$style.num, $style.muted]">/ 3</span><button type="button" :class="[$style.iconButton, $style.edge, $style.press]" :aria-label="homeCopy.recordMeal" :title="homeCopy.recordMeal" :disabled="readOnly" @click="recordMealFromHome"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg></button></div>
					<p v-if="!known.meals && !loading" :class="$style.state" role="alert">{{ homeCopy.couldNotLoad }}</p>
					<HataskHomeEmpty v-else-if="mealEmpty" label="Nothing eaten yet"/>
					<button v-for="meal in mealEmpty ? [] : mealRows" :key="meal.slot" type="button" :class="[$style.mealRow, $style.press]" :aria-pressed="meal.recorded" :disabled="readOnly || !known.meals" @click="actions.recordMeal(meal.slot)">
						<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path :d="MEAL_ICONS[meal.slot]"/></svg>
						<span :class="$style.mealEn">{{ meal.en }}</span>
						<span :class="$style.mealNote">{{ meal.recorded ? meal.note : homeCopy.logMeal }}</span>
					</button>
				</div>

				<template v-else-if="id === 'rsvp'">
					<div v-if="rsvpRows.length" data-kyu-card="after" data-kyu-static :class="[$style.card, $style.rise, $style.list]" :style="delay(index + columnIndex)">
						<h2 :class="$style.title" data-season-heading>Invitations<span :class="[$style.circ, $style.circAccent]" data-season-count>{{ rsvpPending }}</span></h2>
						<div v-for="row in rsvpRows" :key="row.eventId" :class="$style.collapse" :data-open="row.phase !== 'leaving'">
							<div>
								<div v-if="row.phase" :class="$style.thanks" role="status"><svg :class="$style.popIcon" width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2.5a9.5 9.5 0 1 0 0 19a9.5 9.5 0 0 0 0-19zm-1.2 13.2l-3.5-3.5 1.4-1.4 2.1 2.1 4.9-4.9 1.4 1.4z"/></svg>Thanks!</div>
								<div v-else :class="$style.rsvp">
									<div :class="$style.rsvpHead"><b>{{ row.title }}</b><span :class="$style.num">{{ row.dateLabel }}</span></div>
									<div role="group" :aria-label="homeCopyX.response({ title: row.title })" :class="$style.rsvpChoices">
										<button v-for="choice in RSVP_CHOICES" :key="choice.id" type="button" :class="[$style.choice, $style.press]" :data-kind="choice.id" :aria-pressed="row.myStatus === choice.id" :disabled="readOnly || rsvpBusy.includes(row.eventId)" @click="answerRsvp(row, choice.id)">{{ choice.label }}</button>
									</div>
								</div>
							</div>
						</div>
					</div>
				</template>

				<div v-else-if="id === 'next'" data-kyu-card="after" data-kyu-static :class="[$style.card, $style.rise]" :style="delay(index + columnIndex)">
					<div :class="$style.mobileNext">
						<div :class="$style.nextCopy">
							<h2 :class="$style.title" data-season-heading>{{ HATASK_COMPACT_HEADINGS.calendar }}</h2>
							<button v-if="next" type="button" :class="$style.nextEvent" @click="actions.openEvent(next.id)"><small>{{ next.time ? `${next.time} ・ ${next.until}` : next.until }}</small><span>{{ next.title }}</span></button>
							<p v-else-if="!showEvents || !known.planner || loading" :class="$style.mincho">{{ showEvents ? loading ? homeCopy.dayWideOpen : homeCopy.couldNotLoad : homeCopy.eventsHiddenSettings }}</p>
						</div>
						<button v-if="showEvents" type="button" :class="[$style.softButton, $style.press]" :aria-label="homeCopy.addEvent" :title="homeCopy.addEvent" :disabled="readOnly" @click="actions.createEvent()"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg></button>
					</div>
					<!-- 段階⑥：次の予定が無いときは「Nothing」 -->
					<HataskNextDog v-if="!next && showEvents && known.planner && !loading" :class="$style.nextDogCard" :motion="motion" :playable="dogPlayable" @play="openDogGame"/>
				</div>

				<div v-else-if="id === 'stats'" data-kyu-card="after" data-kyu-static :class="[$style.card, $style.rise, $style.stats]" :style="delay(index + columnIndex)">
					<h2 :class="$style.title" data-season-heading>{{ HATASK_COMPACT_HEADINGS.stats }}</h2>
					<div :class="$style.statGrid">
						<button v-for="stat in stats" :key="stat.id" type="button" :class="[$style.stat, $style.press]" @click="actions.navigate(STAT_TABS[stat.id])"><span :class="$style.statValue">{{ stat.value }}</span><span :class="$style.statUnit">{{ stat.unit }}</span><span :class="$style.statLabel">{{ stat.label }}</span></button>
					</div>
				</div>

				<template v-else-if="id === 'plan'">
					<!-- 旗鯖fork(2026-11-26 利用者の指摘): 予定が無いときは「今日はまっさら。」を見出しの右に1行で出す（下の段に置かない） -->
					<div v-if="showEvents" data-kyu-card="after" data-kyu-static :class="[$style.card, $style.rise, $style.list]" :style="delay(index + columnIndex)" :data-plan-empty="planEmptyInline || undefined">
						<div :class="$style.head"><h2 :class="[$style.title, !planEmptyInline && $style.fill]" data-season-heading>{{ HATASK_COMPACT_HEADINGS.plan }}<span :class="$style.circ" data-season-count>{{ known.planner ? plan.count : '—' }}</span></h2><p v-if="planEmptyInline" :class="[$style.mincho, $style.headEmpty]" data-plan-empty-text>{{ homeCopy.dayWideOpen }}</p><button type="button" :class="[$style.iconButton, $style.edge, $style.press]" :aria-label="homeCopy.addEventShort" :title="homeCopy.addEventShort" :disabled="readOnly" @click="actions.createEvent()"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg></button></div>
						<p v-if="!known.planner && !loading" :class="$style.state" role="alert">{{ homeCopy.couldNotLoad }}</p>
						<button v-for="event in plan.allDay" :key="event.id" type="button" :class="[$style.planRow, $style.press]" @click="actions.openEvent(event.id)"><span :class="$style.planDot" aria-hidden="true"></span><span :class="$style.num">ALL DAY</span><b>{{ event.title }}</b></button>
						<button v-for="item in plan.items" :key="item.id" type="button" :class="[$style.planRow, $style.press]" :data-state="item.state" @click="actions.openEvent(item.id)"><span :class="$style.planDot" aria-hidden="true"></span><span :class="$style.num">{{ item.time }}</span><b>{{ item.title }}</b></button>
					</div>
				</template>

				<template v-else-if="id === 'focus'">
					<div data-kyu-card="after" data-kyu-static :class="[$style.card, $style.rise, $style.focus]" :style="delay(index + columnIndex)">
						<div :class="$style.timerRing">
							<svg width="104" height="104" viewBox="0 0 104 104" fill="none" aria-hidden="true"><circle cx="52" cy="52" r="46" stroke="var(--hl-line)" stroke-width="6"/><circle cx="52" cy="52" r="46" stroke="var(--hl-accent)" stroke-width="6" stroke-linecap="round" stroke-dasharray="289" :stroke-dashoffset="timerOffset" transform="rotate(-90 52 52)" :class="$style.timerArc"/></svg>
							<span role="timer" aria-live="off">{{ timerText }}</span>
						</div>
						<div :class="$style.focusBody">
							<div :class="$style.head"><h2 :class="[$style.title, $style.fill]" data-season-heading>{{ HATASK_COMPACT_HEADINGS.focus }}</h2><button type="button" :class="[$style.iconButton, $style.edge, $style.press]" :aria-label="homeCopy.changeFocusBreakLengths" :title="homeCopy.changeLengths" :aria-expanded="focusSettingsOpen" @click="focusSettingsOpen = !focusSettingsOpen"><i class="ti ti-settings" aria-hidden="true"></i></button></div>
							<div v-if="focusSettingsOpen" :class="$style.focusSettings">
								<template v-for="row in TIMER_LENGTHS" :key="row.mode">
									<span :class="$style.focusLengthLabel" aria-hidden="true">{{ row.label }}</span>
									<div role="group" :aria-label="row.group" :class="$style.focusLengths">
										<button v-for="minutes in row.minutes" :key="minutes" type="button" :class="$style.mode" :aria-pressed="timerView.durationsMinutes[row.mode] === minutes" :disabled="timerView.status === 'running'" @click="setTimerMinutes(row.mode, minutes)">{{ homeCopyX.min({ minutes }) }}</button>
									</div>
								</template>
							</div>
							<div role="group" :aria-label="homeCopy.mode" :class="$style.modes">
								<button type="button" :class="$style.mode" :aria-pressed="timer.mode === 'focus'" @click="chooseTimerMode('focus')">{{ homeCopy.focus }}</button>
								<button type="button" :class="$style.mode" :aria-pressed="timer.mode === 'break'" @click="chooseTimerMode('break')">{{ homeCopy.break }}</button>
							</div>
							<button type="button" :class="[$style.primary, $style.press]" @click="toggleTimer">{{ timerAction }}</button>
						</div>
					</div>
					<div v-if="focusDone != null" data-kyu-card="after" data-kyu-static :class="[$style.card, $style.focusDone, $style.settle]" role="status">
						<p :class="$style.focusDoneTitle">{{ homeCopyX.niceWorkMinutesFocus({ focusDone }) }}</p>
						<p :class="$style.focusDoneAsk">{{ homeCopy.recordHatady }}</p>
						<div :class="$style.focusDoneActions"><button type="button" :class="[$style.primary, $style.press]" @click="recordFocusToHatady">{{ homeCopy.record }}</button><button type="button" :class="[$style.secondary, $style.press]" @click="focusDone = null">{{ homeCopy.later }}</button></div>
					</div>
				</template>

				<HataskHomeWidgets v-else-if="id === 'widgets'" :class="$style.rise" :layout="homeLayout" :save="host?.saveHomeLayout"/>

				<div v-else-if="id === 'todo'" data-kyu-card="after" data-kyu-static :class="[$style.card, $style.rise, $style.todoCard]" :style="delay(index + columnIndex)">
					<div :class="$style.head">
						<h2 :class="[$style.title, $style.fill]" data-season-heading>{{ HATASK_COMPACT_HEADINGS.todo }}<span :class="$style.circ" data-season-count>{{ known.planner ? openCount : '—' }}</span></h2>
						<button type="button" :class="[$style.all, $style.press]" @click="actions.navigate('todo')">ALL</button>
						<button type="button" :class="[$style.iconButton, $style.edge, $style.press]" :aria-label="homeCopy.addTodo" :title="homeCopy.addTodo" :disabled="readOnly" @click="host?.home?.create('hatask', 'todo')"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg></button>
					</div>
					<p v-if="!known.planner && !loading" :class="$style.state" role="alert">{{ homeCopy.couldNotLoad }}</p>
					<HataskHomeEmpty v-else-if="todoEmpty" label="Nothing to do"/>
					<div v-for="row in todoEmpty ? [] : mobileTodos" :key="row.id" :class="[$style.todoRow, $style.fadeIn]">
						<button type="button" role="checkbox" :class="[$style.check, $style.press]" :aria-checked="row.done" :aria-label="row.title" :disabled="readOnly || busyTodos.includes(row.id)" @click="toggleTodo(row)"><span :class="$style.box" :data-done="row.done"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7"/></svg></span></button>
						<span :class="$style.todoText" :data-done="row.done">{{ row.title }}</span>
						<span :class="[$style.due, $style.num]" :data-overdue="row.overdue">{{ row.due }}</span>
						<button v-if="row.canSkip && actions.skipTodo" type="button" :class="[$style.skipBtn, $style.press]" :aria-label="homeCopyX.skipTodo({ title: row.title })" :title="homeCopy.skip" :disabled="readOnly || busyTodos.includes(row.id)" @click="skipTodo(row)"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 5l9 7-9 7V5zM19 5v14"/></svg></button>
					</div>
					<div v-if="undoCount > 0" :class="[$style.undo, $style.dropIn]" role="status">
						<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2.5a9.5 9.5 0 1 0 0 19a9.5 9.5 0 0 0 0-19zm-1.2 13.2l-3.5-3.5 1.4-1.4 2.1 2.1 4.9-4.9 1.4 1.4z"/></svg>
						<span>{{ homeCopyX.completed({ undoCount }) }}</span>
						<button type="button" :class="[$style.restore, $style.press]" :disabled="readOnly || undoing" @click="undo">{{ homeCopy.restore }}</button>
					</div>
					<div v-if="skipUndoCount > 0 && actions.undoSkip" :class="[$style.undo, $style.dropIn]" role="status">
						<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 5l9 7-9 7V5zM19 5v14"/></svg>
						<span>{{ homeCopyX.skipped({ skipUndoCount }) }}</span>
						<button type="button" :class="[$style.restore, $style.press]" :disabled="readOnly || undoingSkip" @click="undoSkip">{{ homeCopy.restore }}</button>
					</div>
				</div>

				<div v-else-if="id === 'pair'" :class="$style.pair" :data-single="!shown('flowers') || !shown('reading') || undefined">
					<div v-if="shown('flowers')" data-kyu-card="after" data-kyu-static :class="[$style.card, $style.rise, $style.mini, $style.center]" :style="delay(index + columnIndex)">
						<HataKyuArt name="wateringFlower" spot="sticker" size="58px" top="-10px" right="6px"/>
						<h2 :class="[$style.title, $style.small, $style.start]" data-season-heading>{{ HATASK_COMPACT_HEADINGS.flowers }}</h2>
						<template v-if="flower">
							<button type="button" :class="[$style.flowerRing, $style.flowerRingLarge]" :style="{ '--progress': `${flower.progress}%` }" :aria-label="`${flower.name} ${flower.progress}%`" @click="actions.navigate('garden')"><span><HataskFlowerImage :flower="flower"/></span></button>
							<p :class="$style.flowerName">{{ flower.name }} <span :class="[$style.num, $style.muted]">{{ flower.progress }}%</span></p>
							<button v-if="flower.progress >= 100" type="button" :class="[$style.water, $style.press, $style.wide, $style.harvest]" @click="actions.navigate('garden')"><HataShellIcon name="harvest" :size="15"/>Harvest</button>
							<button v-else type="button" :class="[$style.water, $style.press, $style.wide]" :disabled="readOnly || !flower.canWater || watering" @click="water"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><path d="M12 3.5c3 4 5.5 7 5.5 10a5.5 5.5 0 0 1-11 0c0-3 2.5-6 5.5-10z"/></svg>Water</button>
						</template>
						<p v-else-if="!known.flower && !loading" :class="$style.state" role="alert">{{ homeCopy.couldNotLoad }}</p>
						<button v-else type="button" :class="[$style.water, $style.press, $style.wide]" @click="actions.navigate('garden')">{{ homeCopy.openFlowers }}</button>
					</div>
					<HataskHomeExtra v-if="shown('reading')" kind="reading" :class="$style.rise" :style="delay(index + columnIndex)" :active="homeActive"/>
				</div>

				<HataskHomeExtra v-else-if="id === 'feed'" kind="feed" :class="$style.rise" :style="delay(index + columnIndex)" :active="homeActive"/>
				<HataskHomeExtra v-else-if="id === 'support'" kind="support" :class="$style.rise" :style="delay(index + columnIndex)" :active="homeActive"/>
				<HataskHomeExtra v-else-if="id === 'notices'" kind="notices" :class="$style.rise" :style="delay(index + columnIndex)" :active="homeActive"/>

				<div v-else-if="id === 'frequent'" data-kyu-card="after" data-kyu-static :class="[$style.card, $style.rise]" :style="delay(index + columnIndex)">
					<div :class="$style.head"><h2 :class="[$style.title, $style.fill]" data-season-heading>Frequent</h2><button type="button" :class="[$style.all, $style.press]" @click="host?.openAllApps?.()">ALL</button></div>
					<div :class="$style.frequentGrid">
						<button v-for="app in frequentApps" :key="app.id" type="button" :class="[$style.quickTile, $style.press]" :aria-label="app.label" :title="app.label" @click="host?.openLauncherScreen?.(app.id)">
							<span :class="$style.tileIcon"><HataFeatureIcon v-if="hataFeatureForScreen(app.id)" :feature="hataFeatureForScreen(app.id)!" :size="34" mode="theme"/><i v-else :class="app.icon" aria-hidden="true"></i></span>
							<span :class="$style.tileLabel">{{ app.label }}</span>
						</button>
					</div>
				</div>

				<div v-else-if="id === 'tools'" data-kyu-card="after" data-kyu-static :class="[$style.card, $style.rise, $style.apps]" :style="delay(index + columnIndex)">
					<div :class="$style.head"><h2 :class="[$style.title, $style.fill]" data-season-heading>{{ HATASK_COMPACT_HEADINGS.frequent }}<span :class="$style.circ" data-season-count>{{ toolApps.length }}</span></h2><button type="button" :class="[$style.all, $style.press]" @click="openAllAppsOf('hataskey')">ALL</button></div>
					<div :class="$style.appGrid">
						<button v-for="app in shownTools" :key="app.id" type="button" :class="$style.tile" :title="app.label" @click="actions.openApp(app.id)">
							<span :class="$style.tileIcon"><HataFeatureIcon :feature="app.feature" :size="48" mode="theme"/><span v-if="app.count" :class="$style.badge">{{ app.count }}</span></span>
							<span :class="$style.tileLabel">{{ app.label }}</span>
						</button>
					</div>
					<div v-if="toolApps.length > 12" :class="$style.more"><button type="button" :class="[$style.moreButton, $style.press]" :aria-expanded="toolsOpen" :aria-label="toolsOpen ? homeCopy.collapse : homeCopy.showAll" :title="toolsOpen ? homeCopy.collapse : homeCopy.showAll" @click="toolsOpen = !toolsOpen"><svg :class="$style.chev" :data-open="toolsOpen" style="transform-origin: center" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></button></div>
				</div>
			</template>
		</div>
	</div>
	<div v-else ref="mainEl" :class="layout === 'desktop' ? $style.main : $style.stack" :data-cols="shellHome ? 5 : 4" :data-editing="editing || undefined" data-hatask-home-main>
		<!-- 旗鯖fork(2026-11-29 利用者の指示): シェルの中の PC は、カード1枚ずつを好きな列の好きな位置へ置ける。
		     カードの中身は今までの場所に書いたまま、置き場所どおりの差し込み口（HataskHomeSlot）へ Teleport で送る。
		     差し込み口が無い表示（シェルの外・スマホ）では送らないので、今までの場所にそのまま出る。カルーセルは1列目のいちばん上に固定 -->
		<template v-for="column in HATASK_HOME_DEFAULT_COLUMNS" :key="column">
		<!-- PC 1列目・スマホの先頭: 日付カード -->
		<section v-if="column === 'today'" :class="$style.col" :aria-label="columnName('today', 'Today')" v-bind="columnAttrs(0)">
			<!-- 段階①b: シェルの中の PC では、日付カードをカルーセルの1枚目にする。2枚目からは管理者のお知らせ -->
			<component :is="shellHome ? HatagoesTodayWindow : 'div'" v-if="shown('carousel')" :class="shellHome ? [$style.rise, $style.window] : $style.contents" v-bind="shellHome ? windowProps : {}" data-home-carousel>
			<div :class="[$style.today, !shellHome && $style.rise]" :data-in-window="shellHome">
				<!-- 旗鯖fork(2026-12-02): ハタキュテーマの PC では、日付の右で手を振るハタキュ（夜は星を見る） -->
				<HataKyuArt name="waving" night="stargazing" spot="hero" size="82px" top="12px" right="6px" :when="layout === 'desktop' && !mascotUrl"/>
				<!-- 旗鯖fork(2026-11-27 利用者の指示): 背景はバナー画像をやめ、さわやかな草原と季節の木を日替わりで（草原は明るいテーマのときだけ） -->
				<!-- 旗鯖fork(2026-12-13 利用者の指摘「ただ色を変えただけで全然季節感がありません」): 季節テーマ（クリスマス・お正月）では、草原・木・ベールのかわりに季節の景色だけを敷く -->
				<div :class="$style.todayBg" aria-hidden="true" :data-backdrop="backdrop">
					<HataSeasonScene v-if="season" :class="$style.todayArt" :season="season" :animated="motion"/>
					<template v-else>
						<HataTodayMeadow v-if="backdrop === 'meadow'" :class="$style.todayArt" :animated="motion"/>
						<MkSeasonalTree v-else :class="$style.todayArt" fit="cover" :animated="motion" :showCaption="false"/>
						<span :class="$style.todayVeil" :data-backdrop="backdrop"></span>
					</template>
				</div>
				<div :class="$style.todayHead">
					<div :class="$style.todayDate">
						<p><span :class="$style.dateNum">{{ header.date }}</span><span :class="$style.dow">{{ header.dow }}</span></p>
						<span :class="$style.clock">{{ header.clock }}</span>
					</div>
					<span v-if="mascotUrl" :class="$style.ring"><img :class="$style.mascot" :src="mascotUrl" :alt="homeCopy.mascot" decoding="async" @error="onMascotError"></span>
				</div>
				<template v-if="layout === 'desktop'">
					<button v-if="next" type="button" :class="[$style.nextRow, $style.press]" @click="actions.openEvent(next.id)">
						<span :class="$style.nextCopy"><span :class="$style.kicker">Next Task</span><b>{{ next.time ? `${next.time} ` : '' }}{{ next.title }}</b></span>
						<span :class="$style.until">{{ next.until }}</span>
					</button>
					<div v-else :class="[$style.nextRow, $style.nextEmpty]">
						<span :class="$style.nextCopy"><span :class="$style.kicker">Next Task</span><HataskNextDog v-if="showEvents && known.planner && shellHome && !loading" :class="$style.nextDog" :motion="motion" :playable="dogPlayable" @play="openDogGame"/><span v-else :class="$style.mincho">{{ showEvents ? known.planner || loading ? homeCopy.dayWideOpen : homeCopy.couldNotLoad : homeCopy.eventsHiddenSettings }}</span></span>
						<button v-if="showEvents" type="button" :class="[$style.softButton, $style.press]" :aria-label="homeCopy.addEvent" :title="homeCopy.addEvent" :disabled="readOnly" @click="actions.createEvent()"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg></button>
					</div>
				</template>
				<template v-else>
					<div :class="$style.rule"></div>
					<div :class="$style.mobileNext">
						<div :class="$style.nextCopy">
							<h2 :class="[$style.title, $style.muted]">Next Task</h2>
							<button v-if="next" type="button" :class="$style.nextEvent" @click="actions.openEvent(next.id)"><small>{{ next.time ? `${next.time} ・ ${next.until}` : next.until }}</small><span>{{ next.title }}</span></button>
							<p v-else :class="$style.mincho">{{ showEvents ? known.planner || loading ? homeCopy.dayWideOpen : homeCopy.couldNotLoad : homeCopy.eventsHiddenSettings }}</p>
						</div>
						<button v-if="showEvents" type="button" :class="[$style.softButton, $style.press]" :aria-label="homeCopy.addEvent" :title="homeCopy.addEvent" :disabled="readOnly" @click="actions.createEvent()"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg></button>
					</div>
				</template>
			</div>
			</component>
			<!-- 旗鯖fork(2026-12-13): 季節テーマの PC では、今日の窓の右上の角にリボン（お正月は水引）を結ぶ。窓ははみ出しを隠すので、窓の外（列）に置く。絵は hata-season-look.scss -->
			<span v-if="seasonKnot" :class="$style.knot" data-season-knot aria-hidden="true"></span>
			<HataskHomeSlot v-for="id in shownPlacement[0]" :key="id" v-bind="slotAttrs(id)" @ready="slotReady(id, $event)" @gone="slotGone(id, $event)"><template v-if="editing"><HataskHomeCardBar :label="slotLabel(id)" :can="slotMoves(id)" :moved="slotMoved(id)" @move="nudgeCard(id, $event)"/><p v-if="!slotPresent(id)" :class="$style.slotPlaceholder">{{ SLOT_PLACEHOLDERS[id] ?? homeCopy.appearsOnlyWhenThere }}</p></template></HataskHomeSlot>

			<template v-if="layout === 'mobile'">
				<div v-if="rsvpRows.length" data-kyu-card="after" data-kyu-static :class="[$style.card, $style.rise, $style.list]" :style="delay(1)">
					<h2 :class="$style.title" data-season-heading>Invitations<span :class="[$style.circ, $style.circAccent]" data-season-count>{{ rsvpPending }}</span></h2>
					<div v-for="row in rsvpRows" :key="row.eventId" :class="$style.collapse" :data-open="row.phase !== 'leaving'">
						<div>
							<div v-if="row.phase" :class="$style.thanks" role="status"><svg :class="$style.popIcon" width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2.5a9.5 9.5 0 1 0 0 19a9.5 9.5 0 0 0 0-19zm-1.2 13.2l-3.5-3.5 1.4-1.4 2.1 2.1 4.9-4.9 1.4 1.4z"/></svg>Thanks!</div>
							<div v-else :class="$style.rsvp">
								<div :class="$style.rsvpHead"><b>{{ row.title }}</b><span :class="$style.num">{{ row.dateLabel }}</span></div>
								<div role="group" :aria-label="homeCopyX.response({ title: row.title })" :class="$style.rsvpChoices">
									<button v-for="choice in RSVP_CHOICES" :key="choice.id" type="button" :class="[$style.choice, $style.press]" :data-kind="choice.id" :aria-pressed="row.myStatus === choice.id" :disabled="readOnly || rsvpBusy.includes(row.eventId)" @click="answerRsvp(row, choice.id)">{{ choice.label }}</button>
								</div>
							</div>
						</div>
					</div>
				</div>
				<button v-if="quake" type="button" :class="[$style.quake, $style.rise, $style.press]" :style="delay(2)" aria-label="地震・津波の情報をひらく" @click="actions.openEarthquake()">
					<span :class="$style.quakeBadge" :style="{ background: quake.color }" aria-hidden="true">{{ quake.badge }}</span>
					<span :class="$style.quakeCopy"><small>地震・津波 ・ <span :class="$style.num">{{ quake.time }}</span></small><b>{{ quake.title }} <span v-if="quake.magnitude" :class="$style.num">{{ quake.magnitude }}</span></b></span>
					<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>
				</button>
				<div v-if="showEvents" data-kyu-card="after" data-kyu-static :class="[$style.card, $style.rise, $style.weekStrip]" :style="delay(3)" role="group" :aria-label="homeCopy.week">
					<button v-for="day in weekStrip" :key="day.key" type="button" :class="[$style.weekDay, $style.press]" :aria-current="day.today ? 'date' : undefined" :aria-label="homeCopyX.openDay({ num: day.num })" @click="actions.openDate(day.key)">
						<span :class="$style.weekDow">{{ day.dow }}</span><span :class="$style.weekNum">{{ day.num }}</span><span :class="$style.weekDot" :data-on="day.hasEvent"></span>
					</button>
				</div>
				<div data-kyu-card="after" data-kyu-static :class="[$style.card, $style.rise, $style.apps]" :style="delay(4)">
					<div :class="$style.head"><h2 :class="$style.title" data-season-heading>Hatask App</h2><button type="button" :class="[$style.all, $style.press]" @click="openAllAppsOf('hatask')">ALL</button></div>
					<div :class="$style.appGrid">
						<button v-for="app in hataskApps" :key="app.id" type="button" :class="$style.tile" :title="app.label" @click="actions.openApp(app.id)">
							<span :class="$style.tileIcon"><HataFeatureIcon :feature="app.feature" :size="48" mode="theme"/><span v-if="app.count" :class="$style.badge">{{ app.count }}</span><span v-if="app.isNew" :class="[$style.badge, $style.newBadge]">NEW</span></span>
							<span :class="$style.tileLabel">{{ app.label }}</span>
						</button>
					</div>
				</div>
			</template>

			<template v-else>
				<Teleport :to="slotEls.quick" :disabled="!slotEls.quick"><div :class="$style.slotBody">
				<nav v-if="shellHome && shown('quick')" data-kyu-card="after" data-kyu-static :class="[$style.card, $style.rise, $style.quick]" :style="delay(1)" :aria-label="homeCopy.hataskApps">
					<button v-for="app in quickApps" :key="app.id" type="button" :class="[$style.quickTile, $style.press]" :title="app.label" @click="actions.openApp(app.id)">
						<span :class="$style.tileIcon"><HataFeatureIcon :feature="app.feature" :size="34" mode="theme"/><span v-if="app.count" :class="$style.badge">{{ app.count }}</span></span>
						<span :class="$style.tileLabel">{{ app.label }}</span>
					</button>
				</nav>
				</div></Teleport>
				<Teleport :to="slotEls.calendar" :disabled="!slotEls.calendar"><div :class="$style.slotBody">
				<div v-if="shown('calendar')" data-kyu-card="after" data-kyu-static :class="[$style.card, $style.rise, $style.month]" :style="delay(1)">
					<div :class="$style.head">
						<h2 :class="[$style.title, $style.small]" data-season-heading>{{ month.title }}</h2>
						<span :class="$style.monthNav">
							<button type="button" :class="[$style.smallIcon, $style.press]" :aria-label="homeCopy.previousMonth" @click="moveMonth(-1)"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 6l-6 6 6 6"/></svg></button>
							<button type="button" :class="[$style.smallIcon, $style.press]" :aria-label="homeCopy.nextMonth" @click="moveMonth(1)"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg></button>
						</span>
					</div>
					<div :class="$style.monthGrid">
						<span v-for="dow in month.dows" :key="dow" :class="$style.monthDow">{{ dow }}</span>
						<button v-for="cell in month.cells" :key="cell.key" type="button" :class="[$style.monthCell, $style.press]" :data-in="cell.inMonth" :data-weekend="cell.weekend" :aria-current="cell.today ? 'date' : undefined" :aria-label="homeCopyX.open({ key: cell.key })" @click="actions.openDate(cell.key)"><span>{{ cell.n }}</span><span :class="$style.monthDot" :data-on="cell.hasEvent"></span></button>
					</div>
				</div>
				</div></Teleport>
				<Teleport :to="slotEls.stats" :disabled="!slotEls.stats"><div :class="$style.slotBody">
				<div data-kyu-card="after" data-kyu-static :class="[$style.card, $style.rise, $style.stats]" :style="delay(2)">
					<h2 :class="[$style.title, $style.small]" data-season-heading>This Week</h2>
					<div :class="$style.statGrid">
						<button v-for="stat in stats" :key="stat.id" type="button" :class="[$style.stat, $style.press]" @click="actions.navigate(STAT_TABS[stat.id])"><span :class="$style.statValue">{{ stat.value }}</span><span :class="$style.statUnit">{{ stat.unit }}</span><span :class="$style.statLabel">{{ stat.label }}</span></button>
					</div>
				</div>
				</div></Teleport>
				<Teleport :to="slotEls.frequent" :disabled="!slotEls.frequent"><div :class="$style.slotBody">
				<div v-if="shellHome" data-kyu-card="after" data-kyu-static :class="[$style.card, $style.rise]" :style="delay(3)">
					<div :class="$style.head"><h2 :class="[$style.title, $style.small]" data-season-heading>Frequent</h2><button type="button" :class="[$style.all, $style.press]" @click="host?.openAllApps?.()">ALL</button></div>
					<div :class="$style.frequentGrid">
						<button v-for="app in frequentApps" :key="app.id" type="button" :class="[$style.quickTile, $style.press]" :aria-label="app.label" :title="app.label" @click="host?.openLauncherScreen?.(app.id)">
							<span :class="$style.tileIcon"><HataFeatureIcon v-if="hataFeatureForScreen(app.id)" :feature="hataFeatureForScreen(app.id)!" :size="34" mode="theme"/><i v-else :class="app.icon" aria-hidden="true"></i></span>
							<span :class="$style.tileLabel">{{ app.label }}</span>
						</button>
					</div>
				</div>
				</div></Teleport>
				<div v-if="!shellHome" data-kyu-card="after" data-kyu-static :class="[$style.card, $style.rise, $style.apps, $style.grow]" :style="delay(3)">
					<div :class="$style.appHead">
						<div role="group" :aria-label="homeCopy.appType" :class="$style.segment">
							<span :class="$style.segmentPill" :data-tab="appTab" aria-hidden="true"></span>
							<button type="button" :class="$style.segmentButton" :aria-pressed="appTab === 'hatask'" @click="appTab = 'hatask'">Hatask App</button>
							<button type="button" :class="$style.segmentButton" :aria-pressed="appTab === 'tools'" @click="appTab = 'tools'">Hataskey App</button>
						</div>
						<button type="button" :class="[$style.all, $style.press]" @click="openAllAppsOf(appTab === 'hatask' ? 'hatask' : 'hataskey')">ALL</button>
					</div>
					<div :class="$style.scroll">
						<div :class="$style.appGrid">
							<button v-for="app in appTab === 'hatask' ? hataskApps : toolApps" :key="app.id" type="button" :class="$style.tile" :title="app.label" @click="actions.openApp(app.id)">
								<span :class="$style.tileIcon"><HataFeatureIcon :feature="app.feature" :size="40" mode="theme"/><span v-if="app.count" :class="$style.badge">{{ app.count }}</span><span v-if="app.isNew" :class="[$style.badge, $style.newBadge]">NEW</span></span>
								<span :class="$style.tileLabel">{{ app.label }}</span>
							</button>
						</div>
					</div>
				</div>
			</template>
		</section>

		<!-- PC 2列目: 今日の時間割・参加確認・集中 -->
		<section v-else-if="column === 'plan' && layout === 'desktop'" :class="$style.col" :aria-label="columnName('plan', homeCopy.todaysSchedule)" v-bind="columnAttrs(1)">
			<HataskHomeSlot v-for="id in shownPlacement[1]" :key="id" v-bind="slotAttrs(id)" @ready="slotReady(id, $event)" @gone="slotGone(id, $event)"><template v-if="editing"><HataskHomeCardBar :label="slotLabel(id)" :can="slotMoves(id)" :moved="slotMoved(id)" @move="nudgeCard(id, $event)"/><p v-if="!slotPresent(id)" :class="$style.slotPlaceholder">{{ SLOT_PLACEHOLDERS[id] ?? homeCopy.appearsOnlyWhenThere }}</p></template></HataskHomeSlot>
			<Teleport :to="slotEls.plan" :disabled="!slotEls.plan"><div :class="$style.slotBody">
			<div v-if="shown('plan')" data-kyu-card="after" data-kyu-static :class="[$style.card, $style.rise, $style.grow, $style.plan]" :style="delay(1)">
				<div :class="$style.head"><h2 :class="[$style.title, $style.large]" data-season-heading>Today's Plan<span :class="$style.circ" data-season-count>{{ known.planner ? plan.count : '—' }}</span></h2><button type="button" :class="[$style.iconButton, $style.edge, $style.press]" :aria-label="homeCopy.addEventShort" :title="homeCopy.addEventShort" :disabled="readOnly || !showEvents" @click="actions.createEvent()"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg></button></div>
				<p v-if="!showEvents" :class="$style.state">{{ homeCopy.eventsHiddenSettings }}</p>
				<p v-else-if="!known.planner && !loading" :class="$style.state" role="alert">{{ homeCopy.couldNotLoad }}</p>
				<div v-if="showEvents && plan.allDay.length" :class="$style.allDay">
					<button v-for="event in plan.allDay" :key="event.id" type="button" :class="[$style.allDayItem, $style.press]" @click="actions.openEvent(event.id)"><span :class="$style.num">ALL DAY</span>{{ event.title }}</button>
				</div>
				<div v-if="showEvents" ref="planScrollEl" :class="$style.scroll">
					<div :class="$style.hours" :style="{ height: `${24 * HTN_HOUR_PX + 16}px` }">
						<div v-for="hour in 24" :key="hour" :class="$style.hour" :style="{ top: `${(hour - 1) * HTN_HOUR_PX + 8}px` }"><span>{{ `${String(hour - 1).padStart(2, '0')}:00` }}</span><span></span></div>
						<button v-for="item in plan.items" :key="item.id" type="button" :class="[$style.planItem, $style.press]" :data-state="item.state" :style="{ top: `${item.top}px`, height: `${item.height}px` }" @click="actions.openEvent(item.id)"><span :class="$style.num">{{ item.time }}</span><b>{{ item.title }}</b></button>
						<div :class="$style.nowLine" :style="{ top: `${plan.nowTop}px` }" role="img" :aria-label="homeCopyX.now({ clock: header.clock })"><span></span><span></span></div>
					</div>
				</div>
			</div>
			</div></Teleport>

			<Teleport :to="slotEls.rsvp" :disabled="!slotEls.rsvp"><div :class="$style.slotBody">
			<div v-if="rsvpRows.length" data-kyu-card="after" data-kyu-static :class="[$style.card, $style.rise, $style.list]" :style="delay(2)">
				<h2 :class="$style.title" data-season-heading>Invitations<span :class="[$style.circ, $style.circAccent]" data-season-count>{{ rsvpPending }}</span></h2>
				<div v-for="row in rsvpRows" :key="row.eventId" :class="$style.collapse" :data-open="row.phase !== 'leaving'">
					<div>
						<div v-if="row.phase" :class="[$style.thanks, $style.thanksSmall]" role="status"><svg :class="$style.popIcon" width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2.5a9.5 9.5 0 1 0 0 19a9.5 9.5 0 0 0 0-19zm-1.2 13.2l-3.5-3.5 1.4-1.4 2.1 2.1 4.9-4.9 1.4 1.4z"/></svg>Thanks!</div>
						<div v-else :class="$style.rsvpRow">
							<div :class="$style.rsvpCopy"><b>{{ row.title }}</b><small><span :class="$style.num">{{ row.dateLabel }}</span><template v-if="row.host"> ・ {{ row.host }}</template></small></div>
							<div role="group" :aria-label="homeCopyX.response({ title: row.title })" :class="$style.rsvpChoicesRow">
								<button v-for="choice in RSVP_CHOICES" :key="choice.id" type="button" :class="[$style.choice, $style.choiceSmall, $style.press]" :data-kind="choice.id" :aria-pressed="row.myStatus === choice.id" :disabled="readOnly || rsvpBusy.includes(row.eventId)" @click="answerRsvp(row, choice.id)">{{ choice.label }}</button>
							</div>
						</div>
					</div>
				</div>
			</div>
			</div></Teleport>

			<!-- Focus と、集中が終わったときの「Hatady に記録しますか？」は、まとめて1枚として動かす -->
			<Teleport :to="slotEls.focus" :disabled="!slotEls.focus"><div :class="$style.slotBody">
			<div v-if="shown('focus')" data-kyu-card="after" data-kyu-static :class="[$style.card, $style.rise, $style.focus]" :style="delay(3)">
				<div :class="$style.timerRing">
					<svg width="104" height="104" viewBox="0 0 104 104" fill="none" aria-hidden="true"><circle cx="52" cy="52" r="46" stroke="var(--hl-line)" stroke-width="6"/><circle cx="52" cy="52" r="46" stroke="var(--hl-accent)" stroke-width="6" stroke-linecap="round" stroke-dasharray="289" :stroke-dashoffset="timerOffset" transform="rotate(-90 52 52)" :class="$style.timerArc"/></svg>
					<span role="timer" aria-live="off">{{ timerText }}</span>
				</div>
				<div :class="$style.focusBody">
					<div :class="$style.head"><h2 :class="[$style.title, $style.large, $style.fill]" data-season-heading>Focus</h2><button v-if="shellHome" type="button" :class="[$style.iconButton, $style.edge, $style.press]" :aria-label="homeCopy.changeFocusBreakLengths" :title="homeCopy.changeLengths" :aria-expanded="focusSettingsOpen" @click="focusSettingsOpen = !focusSettingsOpen"><i class="ti ti-settings" aria-hidden="true"></i></button></div>
					<div v-if="shellHome && focusSettingsOpen" :class="$style.focusSettings">
						<template v-for="row in TIMER_LENGTHS" :key="row.mode">
							<span :class="$style.focusLengthLabel" aria-hidden="true">{{ row.label }}</span>
							<div role="group" :aria-label="row.group" :class="$style.focusLengths">
								<button v-for="minutes in row.minutes" :key="minutes" type="button" :class="$style.mode" :aria-pressed="timerView.durationsMinutes[row.mode] === minutes" :disabled="timerView.status === 'running'" @click="setTimerMinutes(row.mode, minutes)">{{ homeCopyX.min({ minutes }) }}</button>
							</div>
						</template>
					</div>
					<div role="group" :aria-label="homeCopy.mode" :class="$style.modes">
						<button type="button" :class="$style.mode" :aria-pressed="timer.mode === 'focus'" @click="chooseTimerMode('focus')">{{ homeCopy.focus }}</button>
						<button type="button" :class="$style.mode" :aria-pressed="timer.mode === 'break'" @click="chooseTimerMode('break')">{{ homeCopy.break }}</button>
					</div>
					<button type="button" :class="[$style.primary, $style.press]" @click="toggleTimer">{{ timerAction }}</button>
				</div>
			</div>
			<!-- 段階⑥：集中が終わったら、Hatady に記録するかをカラムの中で聞く（キャンバス MergedPC「Focus が終わったとき」） -->
			<div v-if="shellHome && focusDone != null" data-kyu-card="after" data-kyu-static :class="[$style.card, $style.focusDone, $style.settle]" role="status">
				<p :class="$style.focusDoneTitle">{{ homeCopyX.niceWorkMinutesFocus({ focusDone }) }}</p>
				<p :class="$style.focusDoneAsk">{{ homeCopy.recordHatady }}</p>
				<div :class="$style.focusDoneActions"><button type="button" :class="[$style.primary, $style.press]" @click="recordFocusToHatady">{{ homeCopy.record }}</button><button type="button" :class="[$style.secondary, $style.press]" @click="focusDone = null">{{ homeCopy.later }}</button></div>
			</div>
			</div></Teleport>
			<Teleport :to="slotEls.widgets" :disabled="!slotEls.widgets"><div :class="$style.slotBody">
			<HataskHomeWidgets v-if="shellHome" :class="$style.rise" :layout="homeLayout" :save="host?.saveHomeLayout"/>
			</div></Teleport>
		</section>

		<!-- PC 3列目・スマホの中ほど: ToDo -->
		<section v-else-if="column === 'todo'" :class="$style.col" :aria-label="columnName('todo', 'Hatask ToDo')" v-bind="columnAttrs(2)">
			<HataskHomeSlot v-for="id in shownPlacement[2]" :key="id" v-bind="slotAttrs(id)" @ready="slotReady(id, $event)" @gone="slotGone(id, $event)"><template v-if="editing"><HataskHomeCardBar :label="slotLabel(id)" :can="slotMoves(id)" :moved="slotMoved(id)" @move="nudgeCard(id, $event)"/><p v-if="!slotPresent(id)" :class="$style.slotPlaceholder">{{ SLOT_PLACEHOLDERS[id] ?? homeCopy.appearsOnlyWhenThere }}</p></template></HataskHomeSlot>
			<Teleport :to="slotEls.todo" :disabled="!slotEls.todo"><div :class="$style.slotBody">
			<div v-if="shown('todo')" data-kyu-card="after" data-kyu-static :class="[$style.card, $style.rise, $style.todoCard, layout === 'desktop' ? $style.grow : undefined]" :style="delay(layout === 'desktop' ? 1 : 5)">
				<!-- 旗鯖fork(2026-12-02): ハタキュテーマの PC で、やることが無いときは下の空いた所でくつろぐハタキュ（夜は寝ころぶ） -->
				<HataKyuArt name="vacation" night="lyingDown" spot="sticker" size="150px" bottom="18px" left="calc(50% - 75px)" :when="layout === 'desktop' && todoEmpty"/>
				<div :class="$style.head">
					<h2 :class="[$style.title, layout === 'desktop' ? $style.large : undefined, $style.fill]" data-season-heading>Hatask ToDo<span :class="$style.circ" data-season-count>{{ known.planner ? openCount : '—' }}</span></h2>
					<span v-if="layout === 'desktop' && known.planner" :class="$style.todayRing" role="img" :aria-label="homeCopyX.dosDoneToday({ total: progress.total, done: progress.done })"><svg width="22" height="22" viewBox="0 0 22 22" fill="none" aria-hidden="true"><circle cx="11" cy="11" r="8.5" stroke="var(--hl-line)" stroke-width="3"/><circle cx="11" cy="11" r="8.5" stroke="var(--hl-accent)" stroke-width="3" stroke-linecap="round" stroke-dasharray="53.4" :stroke-dashoffset="Math.round(53.4 * (1 - (progress.total ? progress.done / progress.total : 0)))" transform="rotate(-90 11 11)"/></svg>{{ progress.done }}/{{ progress.total }}</span>
					<button type="button" :class="[$style.all, $style.press]" @click="actions.navigate('todo')">ALL</button>
				</div>
				<form v-if="layout === 'desktop'" :class="$style.addForm" @submit.prevent="submitTodo">
					<label for="htn-new-todo" :class="$style.srOnly">{{ homeCopy.addTodo }}</label>
					<input id="htn-new-todo" v-model="draft" :class="$style.input" :placeholder="homeCopy.addTodo" maxlength="500" :disabled="readOnly || !known.planner" autocomplete="off">
					<button type="submit" :class="[$style.addButton, $style.press]" :aria-label="homeCopy.add" :disabled="readOnly || !known.planner || !draft.trim() || adding"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg></button>
				</form>
				<p v-if="!known.planner && !loading" :class="$style.state" role="alert">{{ homeCopy.couldNotLoad }}</p>
				<div v-if="folderChips.length > 1" role="group" :aria-label="homeCopy.folders" :class="$style.folders">
					<button v-for="chip in folderChips" :key="chip.id" type="button" :class="[$style.folder, $style.press]" :aria-pressed="folder === chip.id" @click="folder = chip.id">{{ chip.label }}<span v-if="layout === 'desktop'" :class="$style.num">{{ chip.count }}</span></button>
				</div>
				<HataskHomeEmpty v-if="layout === 'desktop' && todoEmpty" label="Nothing to do"/>
				<div v-if="layout === 'desktop' && !todoEmpty" :class="[$style.scroll, $style.sections]">
					<div v-for="section in sections" :key="section.id" :class="$style.section">
						<button type="button" :class="[$style.sectionHead, $style.press]" :aria-expanded="openSections[section.id]" @click="openSections[section.id] = !openSections[section.id]">
							<svg :class="$style.chev" :data-open="openSections[section.id]" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>{{ section.title }}<span :class="$style.sectionCount">{{ section.items.length }}</span><span :class="$style.sectionRule"></span>
						</button>
						<div :class="$style.collapse" :data-open="openSections[section.id]">
							<div>
								<div v-for="row in section.items" :key="row.id" :class="[$style.todoRow, $style.fadeIn]">
									<button type="button" role="checkbox" :class="[$style.check, $style.press]" :aria-checked="row.done" :aria-label="row.title" :disabled="readOnly || busyTodos.includes(row.id)" @click="toggleTodo(row)"><span :class="$style.box" :data-done="row.done"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7"/></svg></span></button>
									<span :class="$style.todoCopy"><span :class="$style.todoText" :data-done="row.done">{{ row.title }}</span><span v-if="row.folderLabel || row.sub" :class="$style.todoMeta"><template v-if="row.folderLabel"><span :class="$style.folderDot" :style="{ background: row.folderColor ?? 'var(--hl-line2)' }"></span>{{ row.folderLabel }}</template><span v-if="row.sub" :class="[$style.sub, $style.num]"><svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6 4v10a4 4 0 0 0 4 4h8M14 14l4 4-4 4"/></svg>{{ row.sub }}</span></span></span>
									<svg v-if="row.flag" width="15" height="15" viewBox="0 0 24 24" fill="var(--hl-accent)" role="img" :aria-label="homeCopy.important"><path d="M6 3v18M7 4h11l-2.5 4L18 12H7z"/></svg>
									<span :class="[$style.due, $style.num]" :data-overdue="row.overdue">{{ row.due }}</span>
									<button v-if="row.canSkip && actions.skipTodo" type="button" :class="[$style.skipBtn, $style.press]" :aria-label="homeCopyX.skipTodo({ title: row.title })" :title="homeCopy.skip" :disabled="readOnly || busyTodos.includes(row.id)" @click="skipTodo(row)"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 5l9 7-9 7V5zM19 5v14"/></svg></button>
								</div>
							</div>
						</div>
					</div>
				</div>
				<template v-else>
					<div v-for="row in mobileTodos" :key="row.id" :class="[$style.todoRow, $style.fadeIn]">
						<button type="button" role="checkbox" :class="[$style.check, $style.press]" :aria-checked="row.done" :aria-label="row.title" :disabled="readOnly || busyTodos.includes(row.id)" @click="toggleTodo(row)"><span :class="$style.box" :data-done="row.done"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7"/></svg></span></button>
						<span :class="$style.todoText" :data-done="row.done">{{ row.title }}</span>
						<span :class="[$style.due, $style.num]" :data-overdue="row.overdue">{{ row.due }}</span>
						<button v-if="row.canSkip && actions.skipTodo" type="button" :class="[$style.skipBtn, $style.press]" :aria-label="homeCopyX.skipTodo({ title: row.title })" :title="homeCopy.skip" :disabled="readOnly || busyTodos.includes(row.id)" @click="skipTodo(row)"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 5l9 7-9 7V5zM19 5v14"/></svg></button>
					</div>
				</template>
				<div v-if="undoCount > 0" :class="[$style.undo, $style.dropIn]" role="status">
					<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2.5a9.5 9.5 0 1 0 0 19a9.5 9.5 0 0 0 0-19zm-1.2 13.2l-3.5-3.5 1.4-1.4 2.1 2.1 4.9-4.9 1.4 1.4z"/></svg>
					<span>{{ homeCopyX.completed({ undoCount }) }}</span>
					<button type="button" :class="[$style.restore, $style.press]" :disabled="readOnly || undoing" @click="undo">{{ homeCopy.restore }}</button>
				</div>
				<div v-if="skipUndoCount > 0 && actions.undoSkip" :class="[$style.undo, $style.dropIn]" role="status">
					<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 5l9 7-9 7V5zM19 5v14"/></svg>
					<span>{{ homeCopyX.skipped({ skipUndoCount }) }}</span>
					<button type="button" :class="[$style.restore, $style.press]" :disabled="readOnly || undoingSkip" @click="undoSkip">{{ homeCopy.restore }}</button>
				</div>
			</div>
			</div></Teleport>
			<Teleport :to="slotEls.feed" :disabled="!slotEls.feed"><div :class="$style.slotBody">
			<HataskHomeExtra v-if="shellHome && shown('feed')" kind="feed" :class="$style.rise" :style="delay(2)" :active="homeActive"/>
			</div></Teleport>
			<Teleport :to="slotEls.support" :disabled="!slotEls.support"><div :class="$style.slotBody">
			<HataskHomeExtra v-if="shellHome && shown('support')" kind="support" :class="$style.rise" :style="delay(3)" :active="homeActive"/>
			</div></Teleport>
		</section>

		<!-- PC 4列目・スマホの後半: きろく -->
		<section v-else-if="column === 'kiroku'" :class="$style.col" :aria-label="columnName('kiroku', homeCopy.records)" v-bind="columnAttrs(3)">
			<HataskHomeSlot v-for="id in shownPlacement[3]" :key="id" v-bind="slotAttrs(id)" @ready="slotReady(id, $event)" @gone="slotGone(id, $event)"><template v-if="editing"><HataskHomeCardBar :label="slotLabel(id)" :can="slotMoves(id)" :moved="slotMoved(id)" @move="nudgeCard(id, $event)"/><p v-if="!slotPresent(id)" :class="$style.slotPlaceholder">{{ SLOT_PLACEHOLDERS[id] ?? homeCopy.appearsOnlyWhenThere }}</p></template></HataskHomeSlot>
			<Teleport :to="slotEls.login" :disabled="!slotEls.login"><div :class="$style.slotBody">
			<HataskHomeExtra v-if="shellHome && shown('login')" kind="login" :class="$style.rise" :active="homeActive"/>
			</div></Teleport>
			<Teleport :to="slotEls.feeling" :disabled="!slotEls.feeling"><div :class="$style.slotBody">
			<div v-if="shown('feeling')" data-kyu-card="after" data-kyu-static :class="[$style.card, $style.rise, $style.feeling]" :style="delay(layout === 'desktop' ? 1 : 6)">
				<!-- 旗鯖fork(2026-12-02): ハタキュテーマでは、見出しの右にハートを抱くハタキュ -->
				<HataKyuArt name="heartHug" spot="sticker" size="50px" top="-4px" right="44px"/>
				<div :class="$style.head"><h2 :class="[$style.title, layout === 'desktop' ? $style.small : undefined]" data-season-heading>Now Feeling</h2><button type="button" :class="[$style.iconButton, $style.edge, $style.press]" :aria-label="homeCopy.review" :title="homeCopy.review" @click="actions.navigate('mood')"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg></button></div>
				<p v-if="!known.moods && !loading" :class="$style.state" role="alert">{{ homeCopy.couldNotLoad }}</p>
				<div :class="$style.moods">
					<button v-for="mood in HATA_MOODS" :key="mood.level" type="button" :class="[$style.mood, $style.press]" :aria-label="homeCopyX.recordMoodAs({ label: mood.label })" :title="mood.label" :aria-pressed="todayMood === mood.level" :disabled="readOnly || !known.moods || moodBusy" @click="recordMood(mood.level)">
						<svg :width="layout === 'desktop' ? 22 : 24" :height="layout === 'desktop' ? 22 : 24" viewBox="0 0 28 28" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" aria-hidden="true"><circle cx="14" cy="14" r="11"/><circle cx="10" cy="11.5" r="0.9" fill="currentColor"/><circle cx="18" cy="11.5" r="0.9" fill="currentColor"/><path :d="mood.mouth"/></svg>
						<span>{{ mood.label }}</span>
					</button>
				</div>
				<template v-if="layout === 'desktop'">
					<label for="htn-mood-note" :class="$style.srOnly">{{ homeCopy.moodNote }}</label>
					<input id="htn-mood-note" v-model="moodNote" :class="[$style.input, $style.inputSmall]" :placeholder="homeCopy.addNote" maxlength="200" :disabled="readOnly || !known.moods" autocomplete="off">
					<div :class="$style.week">
						<div v-for="day in moodWeek" :key="day.key" :class="$style.day"><span :class="$style.bar" :data-empty="!day.color" :style="day.color ? { background: day.color } : undefined" :title="day.title"></span><span>{{ day.label }}</span></div>
					</div>
				</template>
			</div>
			</div></Teleport>

			<Teleport :to="slotEls.flowers" :disabled="!slotEls.flowers"><div :class="$style.slotBody">
			<div v-if="layout === 'desktop' && shown('flowers')" data-kyu-card="after" data-kyu-static :class="[$style.card, $style.rise, $style.flowerCard]" :style="delay(2)">
				<HataKyuArt name="wateringFlower" spot="sticker" size="58px" top="-10px" right="6px"/>
				<template v-if="flower">
					<button type="button" :class="$style.flowerRing" :style="{ '--progress': `${flower.progress}%` }" :aria-label="`${flower.name} ${flower.progress}%`" @click="actions.navigate('garden')"><span><HataskFlowerImage :flower="flower"/></span></button>
					<div :class="$style.flowerBody">
						<div :class="$style.flowerHead"><h2 :class="[$style.title, $style.small]" data-season-heading>Flowers</h2><span :class="[$style.num, $style.accent]">{{ flower.progress }}%</span></div>
						<p :class="$style.flowerName">{{ flower.name }}</p>
						<div :class="$style.flowerFacts">
							<span v-if="flower.drops != null" :title="homeCopy.drops"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M12 3.5c3 4 5.5 7 5.5 10a5.5 5.5 0 0 1-11 0c0-3 2.5-6 5.5-10z"/></svg><b :class="$style.num">{{ flower.drops }}</b></span>
							<span v-if="flower.collected != null" :title="homeCopy.flowersGrown"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M12 21v-7M12 14a3 3 0 1 1 0-6a3 3 0 1 1 0 6"/></svg><b :class="$style.num">{{ flower.collected }}</b></span>
						</div>
						<!-- 旗鯖fork: 咲ききったら（100%）水やりの代わりに「Harvest」。おはなの画面で収穫する -->
						<button v-if="flower.progress >= 100" type="button" :class="[$style.water, $style.press, $style.harvest]" @click="actions.navigate('garden')"><HataShellIcon name="harvest" :size="14"/>Harvest</button>
						<button v-else type="button" :class="[$style.water, $style.press]" :disabled="readOnly || !flower.canWater || watering" @click="water"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><path d="M12 3.5c3 4 5.5 7 5.5 10a5.5 5.5 0 0 1-11 0c0-3 2.5-6 5.5-10z"/></svg>Water</button>
					</div>
				</template>
				<template v-else>
					<h2 :class="[$style.title, $style.small]" data-season-heading>Flowers</h2>
					<p v-if="!known.flower && !loading" :class="$style.state" role="alert">{{ homeCopy.couldNotLoad }}</p>
					<button v-else type="button" :class="[$style.water, $style.press]" @click="actions.navigate('garden')">{{ homeCopy.openFlowers }}</button>
				</template>
			</div>
			</div></Teleport>

			<Teleport :to="slotEls.quake" :disabled="!slotEls.quake"><div :class="$style.slotBody">
			<button v-if="layout === 'desktop' && quake" type="button" :class="[$style.quake, $style.rise, $style.press]" :style="delay(3)" aria-label="地震・津波の情報をひらく" @click="actions.openEarthquake()">
				<span :class="$style.quakeBadge" :style="{ background: quake.color }" aria-hidden="true">{{ quake.badge }}</span>
				<span :class="$style.quakeCopy"><small>地震・津波 ・ <span :class="$style.num">{{ quake.time }}</span></small><b>{{ quake.title }} <span v-if="quake.magnitude" :class="$style.num">{{ quake.magnitude }}</span></b></span>
				<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>
			</button>
			</div></Teleport>

			<Teleport :to="slotEls.meal" :disabled="!slotEls.meal"><div :class="$style.slotBody">
			<div v-if="layout === 'desktop' && shown('meal')" data-kyu-card="after" data-kyu-static :class="[$style.card, $style.rise, $style.grow, $style.mealCard]" :style="delay(4)">
				<!-- 旗鯖fork(2026-12-02): ハタキュテーマでは、右下で料理するハタキュ（夜はおやつ）。まだ食べていないときは真ん中の「Nothing eaten yet」に重なるので出さない -->
				<HataKyuArt name="chefCooking" night="eatingSnack" spot="sticker" size="96px" bottom="6px" right="8px" :when="!mealEmpty"/>
				<div :class="$style.head"><h2 :class="[$style.title, $style.small, $style.fill]" data-season-heading>Meal<span :class="$style.circ" data-season-count>{{ known.meals ? mealCount : '—' }}</span></h2><span :class="[$style.num, $style.muted]">/ 3</span><button type="button" :class="[$style.iconButton, $style.edge, $style.press]" :aria-label="homeCopy.recordMeal" :title="homeCopy.recordMeal" :disabled="readOnly" @click="recordMealFromHome"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg></button></div>
				<p v-if="!known.meals && !loading" :class="$style.state" role="alert">{{ homeCopy.couldNotLoad }}</p>
				<HataskHomeEmpty v-else-if="mealEmpty" label="Nothing eaten yet"/>
				<button v-for="meal in mealEmpty ? [] : mealRows" :key="meal.slot" type="button" :class="[$style.mealRow, $style.press]" :aria-pressed="meal.recorded" :disabled="readOnly || !known.meals" @click="actions.recordMeal(meal.slot)">
					<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path :d="MEAL_ICONS[meal.slot]"/></svg>
					<span :class="$style.mealEn">{{ meal.en }}</span>
					<span :class="$style.mealNote">{{ meal.recorded ? meal.note : homeCopy.logMeal }}</span>
				</button>
				<button v-if="recipe" type="button" :class="[$style.recipe, $style.press]" @click="actions.openRecipe(recipe.id)">
					<span :class="$style.recipeIcon" aria-hidden="true"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 13.9A4 4 0 0 1 7.5 6a5 5 0 0 1 9 0A4 4 0 0 1 18 13.9V20H6zM6 17h12"/></svg></span>
					<span :class="$style.recipeCopy"><small>TODAY'S RECIPE</small><b>{{ recipe.title }}</b></span>
					<span v-if="recipe.minutes" :class="[$style.num, $style.muted]">{{ recipe.minutes }}min</span>
				</button>
			</div>
			</div></Teleport>

			<Teleport :to="slotEls.reading" :disabled="!slotEls.reading"><div :class="$style.slotBody">
			<HataskHomeExtra v-if="shellHome && shown('reading')" kind="reading" :class="$style.rise" :style="delay(5)" :active="homeActive"/>
			</div></Teleport>

			<template v-if="layout === 'mobile'">
				<div :class="$style.pair">
					<div data-kyu-card="after" data-kyu-static :class="[$style.card, $style.rise, $style.mini, $style.center]" :style="delay(7)">
						<HataKyuArt name="wateringFlower" spot="sticker" size="58px" top="-10px" right="6px"/>
						<h2 :class="[$style.title, $style.small, $style.start]" data-season-heading>Flowers</h2>
						<template v-if="flower">
							<button type="button" :class="[$style.flowerRing, $style.flowerRingLarge]" :style="{ '--progress': `${flower.progress}%` }" :aria-label="`${flower.name} ${flower.progress}%`" @click="actions.navigate('garden')"><span><HataskFlowerImage :flower="flower"/></span></button>
							<p :class="$style.flowerName">{{ flower.name }} <span :class="[$style.num, $style.muted]">{{ flower.progress }}%</span></p>
							<button v-if="flower.progress >= 100" type="button" :class="[$style.water, $style.press, $style.wide, $style.harvest]" @click="actions.navigate('garden')"><HataShellIcon name="harvest" :size="15"/>Harvest</button>
							<button v-else type="button" :class="[$style.water, $style.press, $style.wide]" :disabled="readOnly || !flower.canWater || watering" @click="water"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><path d="M12 3.5c3 4 5.5 7 5.5 10a5.5 5.5 0 0 1-11 0c0-3 2.5-6 5.5-10z"/></svg>Water</button>
						</template>
						<p v-else-if="!known.flower && !loading" :class="$style.state" role="alert">{{ homeCopy.couldNotLoad }}</p>
						<button v-else type="button" :class="[$style.water, $style.press, $style.wide]" @click="actions.navigate('garden')">{{ homeCopy.openFlowers }}</button>
					</div>
					<div data-kyu-card="after" data-kyu-static :class="[$style.card, $style.rise, $style.mini]" :style="delay(8)">
						<h2 :class="[$style.title, $style.small]" data-season-heading>Meal</h2>
						<button v-for="meal in mealRows" :key="meal.slot" type="button" :class="[$style.mealRow, $style.mealRowMobile, $style.press]" :aria-pressed="meal.recorded" :disabled="readOnly || !known.meals" @click="actions.recordMeal(meal.slot)"><span :class="$style.mealEn">{{ meal.en }}</span><span :class="$style.mealNote">{{ meal.recorded ? meal.note : '—' }}</span></button>
					</div>
				</div>
				<div data-kyu-card="after" data-kyu-static :class="[$style.card, $style.rise, $style.apps]" :style="delay(9)">
					<div :class="$style.head"><h2 :class="$style.title" data-season-heading>Hataskey App<span :class="$style.circ" data-season-count>{{ toolApps.length }}</span></h2><button type="button" :class="[$style.all, $style.press]" @click="openAllAppsOf('hataskey')">ALL</button></div>
					<div :class="$style.appGrid">
						<button v-for="app in shownTools" :key="app.id" type="button" :class="$style.tile" :title="app.label" @click="actions.openApp(app.id)">
							<span :class="$style.tileIcon"><HataFeatureIcon :feature="app.feature" :size="48" mode="theme"/><span v-if="app.count" :class="$style.badge">{{ app.count }}</span></span>
							<span :class="$style.tileLabel">{{ app.label }}</span>
						</button>
					</div>
					<div v-if="toolApps.length > 12" :class="$style.more"><button type="button" :class="[$style.moreButton, $style.press]" :aria-expanded="toolsOpen" :aria-label="toolsOpen ? homeCopy.collapse : homeCopy.showAll" :title="toolsOpen ? homeCopy.collapse : homeCopy.showAll" @click="toolsOpen = !toolsOpen"><svg :class="$style.chev" :data-open="toolsOpen" style="transform-origin: center" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></button></div>
				</div>
			</template>
		</section>

		<!-- 段階①b: PC 5列目（シェルの中だけ）: 通知とタイムライン -->
		<section v-else-if="column === 'social' && shellHome" :class="$style.col" :aria-label="columnName('social', homeCopy.notificationsTimeline)" v-bind="columnAttrs(4)">
			<HataskHomeSlot v-for="id in shownPlacement[4]" :key="id" v-bind="slotAttrs(id)" @ready="slotReady(id, $event)" @gone="slotGone(id, $event)"><template v-if="editing"><HataskHomeCardBar :label="slotLabel(id)" :can="slotMoves(id)" :moved="slotMoved(id)" @move="nudgeCard(id, $event)"/><p v-if="!slotPresent(id)" :class="$style.slotPlaceholder">{{ SLOT_PLACEHOLDERS[id] ?? homeCopy.appearsOnlyWhenThere }}</p></template></HataskHomeSlot>
			<Teleport :to="slotEls.notices" :disabled="!slotEls.notices"><div :class="$style.slotBody">
			<HataskHomeExtra v-if="shown('notices')" kind="notices" :class="$style.rise" :style="delay(1)" :active="homeActive"/>
			</div></Teleport>
			<Teleport :to="slotEls.timeline" :disabled="!slotEls.timeline"><div :class="$style.slotBody">
			<div v-if="shown('timeline')" data-kyu-card="after" data-kyu-static :class="[$style.card, $style.rise, $style.grow, $style.timeline]" :style="[delay(2), hk3Style]">
				<HatagoesTimelineCard ref="timelineRef" layout="desktop" @navigate="path => host?.home?.navigate(path)"/>
			</div>
			</div></Teleport>
		</section>
		</template>
	</div>
	<!-- 段階⑥：並べ替え中の案内（キャンバス MergedPC）。完了で終える。2026-11-29：カード1枚ずつを動かす。はじめの並びにも戻せる -->
	<div v-if="editing" :class="$style.editBar" role="status"><span>{{ homeCopy.rearrangingHint }}</span><button type="button" :class="[$style.secondary, $style.press]" :disabled="placementIsDefault" data-home-reset @click="resetPlacement">{{ homeCopy.restoreOriginalLayout }}</button><button type="button" :class="[$style.primary, $style.press]" @click="host?.endHomeEdit?.()">{{ homeCopy.done }}</button></div>
</div>
</template>

<script setup lang="ts">
import { computed, inject, nextTick, onBeforeUnmount, onMounted, provide, reactive, ref, shallowReactive, shallowRef, watch } from 'vue';
import type { CSSProperties } from 'vue';
import type { HataFeature } from '@/utility/hata-feature-icon.js';
import type { HataLookInput, HataTodayWindowLayout } from '@/utility/hata-look.js'; // 旗鯖fork(2026-12-19): 組み込みの id のほか、当てているテーマの配色も受け取る
import type { HataMoodLevel } from '@/utility/hata-home-data.js';
import type { HatagoesFocusMode, HatagoesFocusTimerState } from '@/utility/hatagoes-focus-timer.js';
import type { HataskNewHomeActions, HataskNewHomeFlower, HataskNewHomeRsvp, HtnEvent, HtnFolder, HtnMeal, HtnMood, HtnRecipe, HtnTodo, HtnTodoRow, HtnWeekStart } from '@/utility/hatask-new-home.js';
import HataFeatureIcon from '@/components/HataFeatureIcon.vue';
import HataKyuArt from '@/components/hatakyu/HataKyuArt.vue';
import HataskFlowerImage from '@/components/hatask/HataskFlowerImage.vue';
import HataShellIcon from '@/components/hatagoes/HataShellIcon.vue';
import HatagoesTodayWindow from '@/components/hatagoes/HatagoesTodayWindow.vue';
import HatagoesTimelineCard from '@/components/hatagoes/HatagoesTimelineCard.vue';
import HataskHomeExtra from '@/components/hatask/HataskHomeExtra.vue';
import HataskHomeEmpty from '@/components/hatask/HataskHomeEmpty.vue';
import HataskNextDog from '@/components/hatask/HataskNextDog.vue';
import HataskDogGame from '@/components/hatask/dog-game/HataskDogGame.vue';
import HataskHomeWidgets from '@/components/hatask/HataskHomeWidgets.vue';
import { HATASK_HOME_RSS_MIN_ITEMS, hataskRssLimitCss, useHataskHomeFit } from '@/utility/hatask-home-fit.js';
import HataskHomeCardBar from '@/components/hatask/HataskHomeCardBar.vue';
import type { HataskHomeCardMove } from '@/components/hatask/HataskHomeCardBar.vue';
import HataskHomeSlot from '@/components/hatask/HataskHomeSlot.vue';
import { HATASK_COMPACT_HEADINGS, HATASK_HOME_COLUMN_COUNT, HATASK_HOME_DEFAULT_COLUMNS, HATASK_HOME_SLOTS, defaultHataskHomeLayout, hataskCompactCards, hataskHomePlacement, isDefaultHataskHomePlacement, isHataskHomeCardShown, nudgeHataskHomeCard, placeHataskHomeCard, planHataskHomeOverflow, resetHataskHomePlacement } from '@/utility/hatask-home-layout.js';
import type { HataskCompactCard, HataskHomeCardId, HataskHomeColumnId, HataskHomeLayout, HataskHomePlacement, HataskHomeSlotId } from '@/utility/hatask-home-layout.js';
import type { PostFormProps } from '@/types/post-form.js';
import { HK3_THEME_CONTEXT } from '@/components/hataskey3/hk3-theme.js';
import { hk3CanAdoptPostForm } from '@/components/hataskey3/hk3-state.js';
import * as os from '@/os.js';
import { HATA_GOES_HOST } from '@/utility/hatagoes-context.js';
import { hataFeatureForScreen } from '@/utility/hata-feature-icon.js';
import { useHataHomeData } from '@/utility/hata-home-data.js';
import { hataHk3Style } from '@/utility/hata-hk3-bridge.js';
import { $i } from '@/i.js';
import { prefer } from '@/preferences.js';
import { hataLookSeason, hataLookVars, isLightHataLook } from '@/utility/hata-look.js';
import { hataTodayBackdrop } from '@/utility/hata-today-window.js';
import MkSeasonalTree from '@/components/MkSeasonalTree.vue';
import HataTodayMeadow from '@/components/hatagoes/HataTodayMeadow.vue';
import HataSeasonScene from '@/components/hataseason/HataSeasonScene.vue';
import { HATA_MOODS } from '@/utility/hata-home-data.js';
import { configureHatagoesFocusTimer, createHatagoesFocusTimer, normalizeHatagoesFocusTimer, pauseHatagoesFocusTimer, readHatagoesFocusTimer, resetHatagoesFocusTimer, startHatagoesFocusTimer, writeHatagoesFocusTimer } from '@/utility/hatagoes-focus-timer.js';
import { HTN_HATASK_APPS, HTN_HOUR_PX, htnFolderChips, htnMeals, htnMonthGrid, htnMoodWeek, htnNextEvent, htnPlan, htnQuakeBand, htnTodayHeader, htnTodayMood, htnTodayProgress, htnTodoList, htnTodoSections, htnWeekStats, htnWeekStrip, loadHtnRecipe } from '@/utility/hatask-new-home.js';
import { currentExpression, expressionDisplayUrl, loadMascot } from '@/utility/mascot-store.js';
import { i18n } from '@/i18n.js';
const homeCopy = i18n.ts._hata._hatask._newHome;
const homeCopyX = i18n.tsx._hata._hatask._newHome;

const props = withDefaults(defineProps<{
	theme: HataLookInput;
	layout?: HataTodayWindowLayout;
	now: Date;
	actions: HataskNewHomeActions;
	loading?: boolean;
	known?: { planner: boolean; moods: boolean; meals: boolean; flower: boolean };
	readOnly?: boolean;
	showEvents?: boolean;
	weekStart?: HtnWeekStart;
	events?: readonly HtnEvent[];
	todos?: readonly HtnTodo[];
	folders?: readonly HtnFolder[];
	moods?: readonly HtnMood[];
	meals?: readonly HtnMeal[];
	flower?: HataskNewHomeFlower | null;
	rsvps?: readonly HataskNewHomeRsvp[];
	quakes?: readonly unknown[];
	tsunami?: readonly unknown[];
	counts?: { calendar: number; todo: number; meal: number; feedback: number };
	countsKnown?: boolean;
	tools?: readonly string[];
	undoCount?: number;
	skipUndoCount?: number;
}>(), {
	layout: 'desktop',
	loading: false,
	known: () => ({ planner: true, moods: true, meals: true, flower: true }),
	readOnly: false,
	showEvents: true,
	weekStart: 'mon',
	events: () => [],
	todos: () => [],
	folders: () => [],
	moods: () => [],
	meals: () => [],
	flower: null,
	rsvps: () => [],
	quakes: () => [],
	tsunami: () => [],
	counts: () => ({ calendar: 0, todo: 0, meal: 0, feedback: 0 }),
	countsKnown: false,
	tools: () => [],
	undoCount: 0,
	skipUndoCount: 0,
});

const RSVP_CHOICES = [{ id: 'going', label: homeCopy.going }, { id: 'maybe', label: homeCopy.maybe }, { id: 'declined', label: homeCopy.decline }] as const;
const STAT_TABS = { events: 'cal', todo: 'todo', mood: 'mood', meal: 'meal' } as const;
const MEAL_ICONS = {
	breakfast: 'M12 4v2M5.6 6.6l1.4 1.4M18.4 6.6L17 8M4 15h16M7 15a5 5 0 0 1 10 0',
	lunch: 'M12 8a4 4 0 1 0 0 8a4 4 0 1 0 0-8M12 3v2M12 19v2M3 12h2M19 12h2',
	dinner: 'M20 14.5A8 8 0 0 1 9.5 4a7 7 0 1 0 10.5 10.5z',
} as const;
// キャンバスの短い名前。アイコンは既存の HataFeatureIcon の形（キャンバスのアイコン集はこれを写したもの）。
const APP_LABELS: Record<string, string> = {
	cal: homeCopy.calendar, todo: 'ToDo', mood: homeCopy.mood, meal: homeCopy.meals, recipe: homeCopy.recipes, garden: homeCopy.flowers, ranking: homeCopy.rankings, settings: homeCopy.appearance,
	hatabo: 'HATabo', feed: 'HataFeed', hatady: 'Hatady', analyze: 'HATAlyze', studio: 'HataSideStudio', earthquake: '地震・津波', mascot: homeCopy.mascot, games: homeCopy.games, whatsnew: homeCopy.whatsNew, hatasettings: homeCopy.hataskeySettings,
};
const APP_FEATURES: Record<string, HataFeature> = {
	cal: 'cal', todo: 'todo', mood: 'mood', meal: 'meal', recipe: 'recipe', garden: 'garden', ranking: 'ranking', settings: 'settings',
	hatabo: 'hatabo', feed: 'hatafeed-home', hatady: 'hatady-home', analyze: 'analyze', studio: 'studio', earthquake: 'earthquake', mascot: 'mascot', games: 'games', whatsnew: 'whatsnew', hatasettings: 'hatady-settings',
};

const rootEl = shallowRef<HTMLElement | null>(null);
// 旗鯖fork(2026-11-26 設計 docs/superpowers/specs/2026-11-26-hatask-dog-game-design.md): Next Task の犬の隠しゲーム。PC（細かく指せて乗せられる道具）の統合ホームだけ
const dogPlayable = computed(() => shellHome.value && (window.matchMedia?.('(hover: hover) and (pointer: fine)')?.matches ?? false));

function openDogGame(origin: { x: number; y: number }): void {
	const home = rootEl.value;
	if (!home) return;
	const { dispose } = os.popup(HataskDogGame, { home, origin }, { closed: () => dispose() });
}

const planScrollEl = shallowRef<HTMLElement | null>(null);

// 旗鯖fork: Hatask 統合の段階①b。シェルの中の PC だけ、HataGoes のカードを足して5列の統合ホームにする（キャンバス MergedPC）。
const host = inject(HATA_GOES_HOST, null);

// Hataskey fork(2026-11-30 利用者の指示): 「Hataskey App」「Hatask App」の列の ALL は、Hatask の中の古いアプリ一覧（?tab=apps / hataskapps）ではなく
// シェルの Apps タブの、その種類のほうを開く。古い一覧はもう使わない。シェルの外（単独の Hatask・見本）だけ今までどおり
function openAllAppsOf(kind: 'hatask' | 'hataskey'): void {
	if (host?.openAllApps) { host.openAllApps(kind); return; }
	props.actions.navigate(kind === 'hatask' ? 'hataskapps' : 'apps');
}

/** 段階③: デッキ UI の窓の中のシェル。キャンバス MergedDeck の2列（通知とタイムラインは後ろの列で見えているので出さない） */
// 旗鯖fork(2026-11-19 利用者の指摘): 窓を最大化するなど広い（960px 以上）ときは、2列ではなく PC と同じ5列の統合ホームにする
const windowWide = ref(false);
const shellDeck = computed(() => !!host?.home && host.windowed?.value === true && !windowWide.value);
const HTN_DECK_WIDE_PX = 960;
let windowResize: ResizeObserver | null = null;
const shellHome = computed(() => props.layout === 'desktop' && !!host?.home && !shellDeck.value);
// Hataskey fork(2026-11-30 利用者の裁定「低い画面は縦にスクロール」): 幅が狭く（1280px 以下）高さも低い（800px 以下）画面
// （iPad mini の横向き 1133×744 など）は、5列を1画面に押し込むとカードが重なって崩れていた。
// そのときは1画面に収めず、カードを今の大きさのまま段組みに並べてホームを縦にスクロールする（data-flow）
const HTN_FLOW_MAX_WIDTH = 1280;
const HTN_FLOW_MAX_HEIGHT = 800;
const lowNarrow = ref(false);

function measureLowNarrow(): void {
	const width = rootEl.value?.clientWidth ?? 0;
	lowNarrow.value = width > 0 && width <= HTN_FLOW_MAX_WIDTH && window.innerHeight <= HTN_FLOW_MAX_HEIGHT;
}

let flowResize: ResizeObserver | null = null;
/** 段階②: シェルの中のスマホ。Today をキャンバス MergedMobile の並びの1列にする */
const shellMobile = computed(() => props.layout === 'mobile' && !!host?.home && !shellDeck.value);
const homeActive = computed(() => (shellHome.value || shellMobile.value || shellDeck.value) && host?.active.value === true);
// 段階⑥：ウィジェット（widgets）は Focus のすぐ下。PC と同じ。
const HTN_COMPACT_MOBILE: HataskCompactCard[] = ['carousel', 'quick', 'login', 'quake', 'weekly', 'meal', 'rsvp', 'next', 'stats', 'plan', 'focus', 'widgets', 'todo', 'pair', 'support', 'feed', 'notices', 'tools'];
// デッキはキャンバスの並び。地震と参加確認は、あるときだけ出るカードなのでデッキでも出す（見落とすと困るもの）。
const HTN_COMPACT_DECK: HataskCompactCard[][] = [
	['carousel', 'quick', 'login', 'quake', 'feeling', 'meal', 'pair'],
	['todo', 'next', 'rsvp', 'plan', 'focus', 'widgets', 'feed', 'support', 'frequent'],
];
// 段階⑥：ホームの配置（表示・非表示と列の並び）。シェルが registry から読み、ここでは読むだけ。保存もシェルに任せる。
const homeLayout = computed<HataskHomeLayout>(() => host?.homeLayout?.value ?? defaultHataskHomeLayout());
const inShell = computed(() => shellHome.value || shellMobile.value || shellDeck.value);

/** シェルの外（旧デッキの列など）では今までどおり全部出す */
function shown(id: HataskHomeCardId): boolean {
	return !inShell.value || isHataskHomeCardShown(homeLayout.value, id);
}

const compactColumns = computed(() => (shellDeck.value ? HTN_COMPACT_DECK : [HTN_COMPACT_MOBILE]).map(column => hataskCompactCards(column, homeLayout.value)));
const editing = computed(() => shellHome.value && host?.homeEditing?.value === true);

// ===== 旗鯖fork(2026-11-29 利用者の指示): カード1枚ずつの置き場所 =====
// シェルの中の PC だけ。カードの中身は今までの列の中に書いたまま、置き場所どおりの差し込み口（HataskHomeSlot）へ Teleport で送る。
// 画面の高さに入りきらない列のカードは、表示だけ隣の列へ送る（保存した置き場所は変えない）。並べ替え中は置いたとおりに出す。
const savedPlacement = computed(() => hataskHomePlacement(homeLayout.value));
const placementIsDefault = computed(() => isDefaultHataskHomePlacement(homeLayout.value));
/** 設定の「表示するカラム」で隠したカード */
const SLOT_SETTING: Partial<Record<HataskHomeSlotId, HataskHomeCardId>> = {
	quick: 'quick', calendar: 'calendar', plan: 'plan', focus: 'focus', todo: 'todo', feed: 'feed', support: 'support',
	login: 'login', feeling: 'feeling', flowers: 'flowers', meal: 'meal', reading: 'reading', notices: 'notices', timeline: 'timeline',
};
/** 伸びるカード（残りの高さを分け合う） */
const GROW_SLOTS = new Set<HataskHomeSlotId>(['calendar', 'plan', 'todo', 'meal', 'timeline']);
/** あるときだけ出るカードの、並べ替え中の説明 */
const SLOT_PLACEHOLDERS: Partial<Record<HataskHomeSlotId, string>> = {
	rsvp: homeCopy.appearsOnlyWhenEvent,
	quake: '地震・津波の情報があるときだけ出ます',
};

function slotEnabled(id: HataskHomeSlotId): boolean {
	if (id === 'widgets') return homeLayout.value.widgets.length > 0;
	const setting = SLOT_SETTING[id];
	return !setting || shown(setting);
}

/** いま中身があるか（参加確認・地震は、あるときだけ） */
function slotPresent(id: HataskHomeSlotId): boolean {
	if (id === 'rsvp') return rsvpRows.value.length > 0;
	if (id === 'quake') return quake.value != null;
	return slotEnabled(id);
}

const slotLabel = (id: HataskHomeSlotId): string => HATASK_HOME_SLOTS.find(slot => slot.id === id)?.label ?? id;

/** 入りきらない分を隣の列へ送った並び。測ったときの置き場所と今の置き場所が違えば使わない */
const overflow = shallowRef<{ source: string; plan: HataskHomePlacement } | null>(null);
const overflowPlan = computed(() => overflow.value && overflow.value.source === JSON.stringify(savedPlacement.value) ? overflow.value.plan : null);

/** いま差し込み口を出す並び（隠したカードは出さない）。シェルの外・スマホは差し込み口を出さず、今までの場所にそのまま出る */
const shownPlacement = computed<HataskHomePlacement>(() => {
	if (!shellHome.value) return Array.from({ length: HATASK_HOME_COLUMN_COUNT }, () => []);
	const base = !editing.value && overflowPlan.value ? overflowPlan.value : savedPlacement.value;
	return base.map(column => column.filter(slotEnabled));
});

/** 差し込み口の要素（カードの行き先）。無いあいだは Teleport を止めて、今までの場所に出す */
const slotEls = shallowReactive<Partial<Record<HataskHomeSlotId, HTMLElement | null>>>({});

function slotReady(id: HataskHomeSlotId, el: HTMLElement): void { slotEls[id] = el; }

function slotGone(id: HataskHomeSlotId, el: HTMLElement): void { if (slotEls[id] === el) slotEls[id] = null; }

/** 並べ替え中、いまは置いたとおりに出しているが、ふだんは入りきらずに隣の列へ送られるカード */
function slotMoved(id: HataskHomeSlotId): boolean {
	const plan = overflowPlan.value;
	if (!plan) return false;
	return plan.findIndex(column => column.includes(id)) !== savedPlacement.value.findIndex(column => column.includes(id));
}

function slotMoves(id: HataskHomeSlotId): Record<HataskHomeCardMove, boolean> {
	const columns = savedPlacement.value.map(column => column.filter(slotEnabled));
	const column = columns.findIndex(items => items.includes(id));
	const index = column < 0 ? -1 : columns[column].indexOf(id);
	return { up: index > 0, down: index >= 0 && index < columns[column].length - 1, left: column > 0, right: column >= 0 && column < HATASK_HOME_COLUMN_COUNT - 1 };
}

/** 列の名前。はじめの並びなら中身の名前、動かしたあとは「何列目」 */
function columnName(id: HataskHomeColumnId, fallback: string): string {
	return !shellHome.value || placementIsDefault.value ? fallback : homeCopyX.column({ p: HATASK_HOME_DEFAULT_COLUMNS.indexOf(id) + 1 });
}

function saveLayout(next: HataskHomeLayout): void {
	if (next === homeLayout.value) return;
	// 保存に失敗したときの知らせはシェルが出す。並びは保存できた値のまま
	void host?.saveHomeLayout?.(next).catch(() => {});
}

function nudgeCard(id: HataskHomeSlotId, direction: HataskHomeCardMove): void {
	saveLayout(nudgeHataskHomeCard(homeLayout.value, id, direction, slotEnabled));
}

function resetPlacement(): void {
	saveLayout(resetHataskHomePlacement(homeLayout.value));
}

// ---- ドラッグ：カードをつかんで、列の中の落とした高さへ（カードの真ん中より上なら、そのカードの上） ----
const dragging = ref<HataskHomeSlotId | null>(null);
const drop = ref<{ column: number; before: HataskHomeSlotId | null } | null>(null);

function endDrag(): void { dragging.value = null; drop.value = null; }

function slotAttrs(id: HataskHomeSlotId): Record<string, unknown> {
	const base = { editing: editing.value, grow: GROW_SLOTS.has(id), 'data-home-slot': id };
	if (!editing.value) return base;
	return {
		...base,
		draggable: 'true',
		'data-dragging': dragging.value === id ? '' : undefined,
		'data-drop': drop.value?.before === id && dragging.value !== id ? 'before' : undefined,
		onDragstart: (event: DragEvent) => {
			event.stopPropagation();
			dragging.value = id;
			event.dataTransfer?.setData('text/plain', id);
			if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move';
		},
		onDragend: endDrag,
	};
}

/** 並べ替え中、列はカードを落とす場所になる。落とす高さは、列の中のカードの真ん中との上下で決める */
function columnAttrs(index: number): Record<string, unknown> {
	if (!editing.value) return {};
	return {
		'data-drop-target': drop.value?.column === index && drop.value.before == null ? '' : undefined,
		onDragover: (event: DragEvent) => {
			if (!dragging.value) return;
			event.preventDefault();
			if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
			const slots = [...(event.currentTarget as HTMLElement).querySelectorAll<HTMLElement>(':scope > [data-home-slot]')];
			const next = slots.find(el => { const rect = el.getBoundingClientRect(); return event.clientY < rect.top + rect.height / 2; });
			const before = (next?.dataset.homeSlot as HataskHomeSlotId | undefined) ?? null;
			if (drop.value?.column !== index || drop.value.before !== before) drop.value = { column: index, before };
		},
		onDrop: (event: DragEvent) => {
			event.preventDefault();
			const id = dragging.value, target = drop.value;
			endDrag();
			if (!id || !target || target.before === id) return;
			saveLayout(placeHataskHomeCard(homeLayout.value, id, target.column, target.before ? { id: target.before, after: false } : null));
		},
	};
}

// ---- 入りきらない列のカードを隣の列へ送る（表示だけ）。高さは実際に測る ----
const RSS_ITEMS = '[data-widget="rss"] [data-testid="mkw-rss"] a[href]';

/** カードがどうしても要る高さ。伸びるカードはいちばん縮めたとき（min-height）、RSS は最低3件まで減らせる分を引く */
function cardNeed(card: Element | null | undefined): number {
	if (!(card instanceof HTMLElement)) return 0;
	const style = window.getComputedStyle(card);
	if (style.display === 'none') return 0;
	if (Number.parseFloat(style.flexGrow) > 0) return Number.parseFloat(style.minHeight) || 0;
	// レイアウトの値で測る（getBoundingClientRect は UI V の板の CSS3D の傾き・縮尺で、画面の上の大きさになる）
	let height = Math.max(card.offsetHeight, card.scrollHeight);
	const items = [...card.querySelectorAll<HTMLElement>(RSS_ITEMS)];
	const visible = items.filter(item => item.getClientRects().length > 0);
	if (visible.length > 0) height -= Math.max(0, visible.length - Math.min(HATASK_HOME_RSS_MIN_ITEMS, items.length)) * visible[0].offsetHeight;
	return Math.max(0, height);
}

function measureOverflow(): void {
	const main = mainEl.value;
	const sections = main ? [...main.children].filter((child): child is HTMLElement => child instanceof HTMLElement && child.tagName === 'SECTION') : [];
	// 画面に収める5列のときだけ（段組みのときは CSS がカード1枚ずつ流す）
	if (!main || !shellHome.value || sections.length !== HATASK_HOME_COLUMN_COUNT || window.getComputedStyle(main).display !== 'grid') {
		if (overflow.value) overflow.value = null;
		return;
	}
	const style = window.getComputedStyle(sections[0]);
	const capacity = sections[0].clientHeight - (Number.parseFloat(style.paddingTop) || 0) - (Number.parseFloat(style.paddingBottom) || 0);
	const gap = Number.parseFloat(style.rowGap) || 0;
	const carousel = cardNeed(sections[0].querySelector(':scope > [data-home-carousel]'));
	const source = JSON.stringify(savedPlacement.value);
	const plan = planHataskHomeOverflow(savedPlacement.value, {
		need: id => slotEnabled(id) ? cardNeed(slotEls[id]?.firstElementChild?.firstElementChild) : 0,
		capacity, gap, fixed: [carousel],
	});
	if (overflow.value?.source === source && JSON.stringify(overflow.value.plan) === JSON.stringify(plan)) return;
	overflow.value = { source, plan };
}

// 旗鯖fork(2026-11-26 利用者の指摘): 3列表示（段組み）の下の端をそろえ、画面に収める表示では RSS を列がスクロールしない件数にする。並べ替え中はしない
const mainEl = shallowRef<HTMLElement | null>(null);
const homeFitActive = computed(() => shellHome.value && !editing.value);
const { rssLimit } = useHataskHomeFit(mainEl, { flat: homeFitActive, rss: homeFitActive, onLayout: measureOverflow });
const rssLimitCss = computed(() => hataskRssLimitCss(rssLimit.value));

const homeData = useHataHomeData();
watch(homeActive, active => { if (active) void homeData.loaders.carousel(); }, { immediate: true });
const windowProps = computed(() => ({ theme: props.theme, layout: 'desktop', carousel: homeData.carousel.data, onNavigate: (href: string) => host?.home?.navigate(href) }));
// UI S のタイムライン・投稿欄に渡す色。body に出るポップアップ（絵文字ピッカーなど）にも届くよう provide もする。
const hk3Style = computed(() => hataHk3Style(props.theme));
provide(HK3_THEME_CONTEXT, hk3Style);
const timelineRef = ref<InstanceType<typeof HatagoesTimelineCard> | null>(null);
// 定番5アプリ（キャンバスの並び）。Frequent はよく使う順で、定番5つと Hatask の入口は除く。
const QUICK_APPS = ['cal', 'todo', 'meal', 'mood', 'garden'] as const;
const FREQUENT_SKIP = new Set(['hatask.today', 'hatask.cal', 'hatask.todo', 'hatask.meal', 'hatask.mood', 'hatask.garden', 'hatask.apps', 'hatask.tools']);
const frequentApps = computed(() => (host?.launcherApps?.value ?? []).filter(screen => !FREQUENT_SKIP.has(screen.id) && !screen.action).slice(0, 5));

// ノートの返信・引用（os.post）を、統合ホームが見えている間はタイムラインの投稿欄で受け取る。受け取れないものは通常の投稿フォームへ。
function interceptPostForm(request: PostFormProps): boolean {
	const root = rootEl.value;
	if (!homeActive.value || !root || root.offsetParent === null || !hk3CanAdoptPostForm(request)) return false;
	return timelineRef.value?.adopt(request) ?? false;
}

let releaseInterceptor: (() => void) | undefined;
const systemReduced = ref(false);
let media: MediaQueryList | undefined;

const motion = computed(() => prefer.r.animation.value && !systemReduced.value);
const rootStyle = computed(() => hataLookVars(props.theme));

function delay(index: number): CSSProperties {
	return { animationDelay: `${0.05 * index}s` };
}

// 日付カード。ヘッダー画像（無ければアイコン）を大きくぼかして敷く。
const header = computed(() => htnTodayHeader(props.now));
// 旗鯖fork(2026-11-27 利用者の指示): 日付カードの背景。日本時間の日付で決まるので、その日のあいだは同じ
// 旗鯖fork(2026-12-13): 季節テーマ（クリスマス・お正月）のときは、日付カードの背景を季節の景色にし、PC の窓の角に結び目を付ける
const season = computed(() => hataLookSeason(props.theme));
const backdrop = computed(() => hataTodayBackdrop(props.now, isLightHataLook(props.theme), season.value));
const mascotSource = computed(() => expressionDisplayUrl(currentExpression.value) || null);
// 旗鯖fork(2026-11-19 利用者の指示): マスコットが無いときは丸い枠ごと出さない。設定はあっても画像が読めない（消したファイルなど）ときも、空の枠を残さない
const mascotFailedUrl = ref<string | null>(null);
const mascotUrl = computed(() => mascotSource.value && mascotSource.value !== mascotFailedUrl.value ? mascotSource.value : null);
// 結び目は窓の右上の角に重ねる。今日の窓を隠したとき（結び目だけが次のカードに乗る）と、同じ角にマスコットの○があるときは付けない
const seasonKnot = computed(() => shellHome.value && props.layout === 'desktop' && season.value != null && shown('carousel') && mascotUrl.value == null);

function onMascotError(): void { mascotFailedUrl.value = mascotSource.value; }

const next = computed(() => props.showEvents && props.known.planner ? htnNextEvent(props.events, props.now) : null);

// PC 1列目
const monthOffset = ref(0);
const month = computed(() => {
	const base = new Date(props.now.getFullYear(), props.now.getMonth() + monthOffset.value, 1, 12);
	return htnMonthGrid(props.showEvents ? props.events : [], base.getFullYear(), base.getMonth(), props.now, props.weekStart);
});

function moveMonth(step: number): void { monthOffset.value += step; }

const stats = computed(() => htnWeekStats({ events: props.events, todos: props.todos, moods: props.moods, meals: props.meals, now: props.now, weekStart: props.weekStart, known: props.known }));
const weekStrip = computed(() => htnWeekStrip(props.events, props.now, props.weekStart));

const appTab = ref<'hatask' | 'tools'>('hatask');
const toolsOpen = ref(false);

function appCount(id: string): number {
	if (!props.countsKnown) return 0;
	return id === 'cal' ? props.counts.calendar : id === 'todo' ? props.counts.todo : id === 'meal' ? props.counts.meal : id === 'feed' ? props.counts.feedback : 0;
}

const hataskApps = computed(() => HTN_HATASK_APPS.map(id => ({ id, label: APP_LABELS[id], feature: APP_FEATURES[id], count: appCount(id), isNew: id === 'recipe' })));
const quickApps = computed(() => QUICK_APPS.map(id => ({ id, label: APP_LABELS[id], feature: APP_FEATURES[id], count: appCount(id) })));
const toolApps = computed(() => props.tools.filter(id => APP_FEATURES[id]).map(id => ({ id, label: APP_LABELS[id], feature: APP_FEATURES[id], count: appCount(id), isNew: false })));
const shownTools = computed(() => toolsOpen.value ? toolApps.value : toolApps.value.slice(0, 12));

// PC 2列目
const plan = computed(() => htnPlan(props.showEvents ? props.events : [], props.now));
/** 予定の札が空のとき（読み込めなかったときは除く）。「今日はまっさら。」を見出しの右に出す */
const planEmptyInline = computed(() => (props.known.planner || props.loading) && !plan.value.allDay.length && !plan.value.items.length);

type RsvpStatus = 'going' | 'maybe' | 'declined';
type RsvpView = HataskNewHomeRsvp & { phase?: 'thanks' | 'leaving' };
// 答えると「Thanks!」を一瞬出して消える。親の一覧から消えても、動きが終わるまでは写しを出し続ける。
const rsvpPhases = reactive(new Map<string, { phase: 'thanks' | 'leaving'; row: HataskNewHomeRsvp }>());
const rsvpBusy = ref<string[]>([]);
const rsvpTimers = new Set<number>();
// 旗鯖fork(2026-11-29 利用者の報告): 返事をした招待が「Thanks!」のあとにまた出てきて、何を押しても消えなかった。
// 親の一覧は、自分が主催の予定を返事のあとも残す（前のホームで返事を変えられるようにするため）うえ、読み直しが終わるまでは前のままなので、
// ここでは「まだ返事をしていない招待」だけを出す。ここで返事を送ったもの（rsvpAnswered）は、親の一覧が変わるのを待たずに外す。
const rsvpAnswered = reactive(new Set<string>());
const rsvpOpen = (row: HataskNewHomeRsvp): boolean => !row.myStatus && !rsvpAnswered.has(row.eventId);
const rsvpRows = computed<RsvpView[]>(() => {
	// 返事の動きの途中のものは、動きが終わるまで写しを出す（親の一覧にあるあいだは、その位置のまま）
	const rows: RsvpView[] = props.rsvps.flatMap((row): RsvpView[] => {
		const entry = rsvpPhases.get(row.eventId);
		return entry ? [{ ...entry.row, phase: entry.phase }] : rsvpOpen(row) ? [row] : [];
	});
	for (const [id, entry] of rsvpPhases) if (!props.rsvps.some(row => row.eventId === id)) rows.push({ ...entry.row, phase: entry.phase });
	return rows;
});
const rsvpPending = computed(() => props.rsvps.filter(row => rsvpOpen(row) && !rsvpPhases.has(row.eventId)).length);

async function answerRsvp(row: HataskNewHomeRsvp, status: RsvpStatus): Promise<void> {
	if (props.readOnly || rsvpBusy.value.includes(row.eventId) || rsvpPhases.has(row.eventId) || row.myStatus === status) return;
	rsvpBusy.value = [...rsvpBusy.value, row.eventId];
	try {
		await props.actions.answerRsvp(row.eventId, status);
	} catch {
		return;
	} finally {
		rsvpBusy.value = rsvpBusy.value.filter(id => id !== row.eventId);
	}
	rsvpAnswered.add(row.eventId);
	rsvpPhases.set(row.eventId, { phase: 'thanks', row: { ...row, myStatus: status } });
	const leave = window.setTimeout(() => { rsvpTimers.delete(leave); const entry = rsvpPhases.get(row.eventId); if (entry) rsvpPhases.set(row.eventId, { ...entry, phase: 'leaving' }); }, motion.value ? 950 : 1200);
	const done = window.setTimeout(() => { rsvpTimers.delete(done); rsvpPhases.delete(row.eventId); }, motion.value ? 1550 : 1250);
	rsvpTimers.add(leave);
	rsvpTimers.add(done);
}

// 集中タイマー。HataGoes のタイマーと同じ記録（端末ごと）を使う。
const timer = ref<HatagoesFocusTimerState>(createHatagoesFocusTimer());
const clockNow = ref(Date.now());
let timerTick: number | undefined;
const timerView = computed(() => normalizeHatagoesFocusTimer(timer.value, clockNow.value));
const timerText = computed(() => {
	const seconds = Math.ceil(timerView.value.remainingMs / 1000);
	return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
});
const timerOffset = computed(() => Math.round(289 * (1 - timerView.value.remainingMs / Math.max(1, timerView.value.sessionDurationMs))));
const timerAction = computed(() => timerView.value.status === 'running' ? 'Pause' : timerView.value.status === 'paused' ? 'Resume' : 'Start');

function saveTimer(state: HatagoesFocusTimerState): void {
	timer.value = state;
	clockNow.value = Date.now();
	writeHatagoesFocusTimer($i?.id, state, clockNow.value);
	syncTick();
}

function toggleTimer(): void {
	const now = Date.now();
	saveTimer(timerView.value.status === 'running' ? pauseHatagoesFocusTimer(timer.value, now) : startHatagoesFocusTimer(timer.value, now));
}

function chooseTimerMode(mode: HatagoesFocusMode): void {
	if (timerView.value.mode === mode && timerView.value.status === 'idle') return;
	saveTimer(resetHatagoesFocusTimer(timerView.value, mode));
}

// 段階⑥：Focus の歯車で集中する時間を選ぶ（キャンバス MergedPC の 15・25・45・60分）。
// 旗鯖fork(2026-11-28 利用者の指示): 休憩する時間も同じ歯車で選ぶ（既定の5分を入れた 5・10・15・20分）。保存先・動いているあいだの扱いは集中と同じ
const TIMER_LENGTHS: readonly { mode: HatagoesFocusMode; label: string; group: string; minutes: readonly number[] }[] = [
	{ mode: 'focus', label: homeCopy.focus, group: homeCopy.focusLength, minutes: [15, 25, 45, 60] },
	{ mode: 'break', label: homeCopy.break, group: homeCopy.breakLength, minutes: [5, 10, 15, 20] },
];
const focusSettingsOpen = ref(false);
/** 終わった集中の分数。出ているあいだ「Hatady に記録しますか？」を出す */
const focusDone = ref<number | null>(null);

function setTimerMinutes(mode: HatagoesFocusMode, minutes: number): void {
	if (timerView.value.status === 'running') return;
	saveTimer(configureHatagoesFocusTimer(timerView.value, { ...timerView.value.durationsMinutes, [mode]: minutes }, Date.now()));
}

watch(() => timerView.value.status, (status, previous) => {
	if (status === 'finished' && previous === 'running' && timerView.value.mode === 'focus' && inShell.value) focusDone.value = timerView.value.durationsMinutes.focus;
});

/** Hatady の記録の画面を開く（分数はまだ記録の画面へ渡せないので、開くところまで） */
function recordFocusToHatady(): void {
	focusDone.value = null;
	host?.home?.create('hatady', 'activity');
}

function syncTick(): void {
	const running = timerView.value.status === 'running';
	// Focus を出すのは PC と、シェルの中のスマホ（段階②）。
	const shown = props.layout === 'desktop' || shellMobile.value || shellDeck.value;
	if (running && timerTick === undefined && shown) timerTick = window.setInterval(() => { clockNow.value = Date.now(); if (timerView.value.status !== 'running') syncTick(); }, 1000);
	if ((!running || !shown) && timerTick !== undefined) { window.clearInterval(timerTick); timerTick = undefined; }
}

// ToDo
const folder = ref('all');
const openSections = reactive({ today: true, upcoming: true, done: false });
const draft = ref('');
const adding = ref(false);
const busyTodos = ref<string[]>([]);
const undoing = ref(false);
const undoingSkip = ref(false);
// いま完了にしたばかりのものは、復元できるあいだ打ち消し線で残す。
const justDone = ref<string[]>([]);
watch(() => props.undoCount, count => { if (count === 0) justDone.value = []; });
const folderChips = computed(() => htnFolderChips(props.todos, props.folders));
watch(folderChips, chips => { if (!chips.some(chip => chip.id === folder.value)) folder.value = 'all'; });
const openCount = computed(() => props.todos.filter(todo => !todo.done && !todo.archivedAt).length);
const progress = computed(() => htnTodayProgress(props.todos, props.now));
const sections = computed(() => htnTodoSections(props.todos, props.folders, folder.value, props.now, justDone.value));
const mobileTodos = computed(() => htnTodoList(props.todos, props.folders, folder.value, props.now, justDone.value));
const todoEmpty = computed(() => inShell.value && props.known.planner && !props.loading && openCount.value === 0 && justDone.value.length === 0 && props.undoCount === 0 && props.skipUndoCount === 0);

async function toggleTodo(row: HtnTodoRow): Promise<void> {
	if (props.readOnly || busyTodos.value.includes(row.id)) return;
	const done = !row.done;
	busyTodos.value = [...busyTodos.value, row.id];
	try {
		await props.actions.completeTodo(row.id, done);
		if (done) justDone.value = [...new Set([...justDone.value, row.id])];
		else justDone.value = justDone.value.filter(id => id !== row.id);
	} catch { /* 親が知らせる */ } finally {
		busyTodos.value = busyTodos.value.filter(id => id !== row.id);
	}
}

async function skipTodo(row: HtnTodoRow): Promise<void> {
	if (props.readOnly || !props.actions.skipTodo || busyTodos.value.includes(row.id)) return;
	busyTodos.value = [...busyTodos.value, row.id];
	try {
		await props.actions.skipTodo(row.id);
	} catch { /* 親が知らせる */ } finally {
		busyTodos.value = busyTodos.value.filter(id => id !== row.id);
	}
}

async function undo(): Promise<void> {
	if (undoing.value) return;
	undoing.value = true;
	try { await props.actions.undo(); } catch { /* 親が知らせる */ } finally { undoing.value = false; }
}

async function undoSkip(): Promise<void> {
	if (undoingSkip.value || !props.actions.undoSkip) return;
	undoingSkip.value = true;
	try { await props.actions.undoSkip(); } catch { /* 親が知らせる */ } finally { undoingSkip.value = false; }
}

async function submitTodo(): Promise<void> {
	const text = draft.value.trim();
	if (!text || adding.value || props.readOnly) return;
	adding.value = true;
	try {
		await props.actions.addTodo(text, folder.value === 'all' ? null : folder.value);
		draft.value = '';
		openSections.today = true;
	} catch { /* 親が知らせる。入力は残す */ } finally {
		adding.value = false;
	}
}

// きろく
const todayMood = computed(() => htnTodayMood(props.moods, props.now));
const moodWeek = computed(() => htnMoodWeek(props.moods, props.now));
const moodNote = ref('');
const moodBusy = ref(false);

async function recordMood(level: HataMoodLevel): Promise<void> {
	if (moodBusy.value || props.readOnly) return;
	moodBusy.value = true;
	try {
		await props.actions.recordMood(level, props.layout === 'desktop' ? moodNote.value.trim() : '');
		moodNote.value = '';
	} catch { /* 親が知らせる */ } finally {
		moodBusy.value = false;
	}
}

const mealRows = computed(() => htnMeals(props.meals, props.now));
// 段階⑥：空のときの表示（キャンバス MergedPC「空のとき（Nothing）」）。シェルの中だけ
const mealEmpty = computed(() => inShell.value && props.known.meals && !props.loading && mealRows.value.every(meal => !meal.recorded));

/** Meal の＋。シェルの中ではごはんの記録の画面へ、外では Hatask のごはんの画面へ */
function recordMealFromHome(): void {
	if (host?.home) host.home.create('hatask', 'meal');
	else props.actions.navigate('meal');
}

const mealCount = computed(() => mealRows.value.filter(meal => meal.recorded).length);
const watering = ref(false);

async function water(): Promise<void> {
	if (watering.value || !props.flower?.canWater) return;
	watering.value = true;
	try { await props.actions.water(); } catch { /* 親が知らせる */ } finally { watering.value = false; }
}

const quake = computed(() => htnQuakeBand(props.quakes, props.tsunami));

// TODAY'S RECIPE（PC だけ）。フォローしている人がフォロワーに公開したレシピから日ごとに1つ。
const recipe = ref<HtnRecipe | null>(null);
let recipeDay = '';

async function refreshRecipe(): Promise<void> {
	const day = props.now.toDateString();
	// 旗鯖fork(2026-11-28): ログイン前（ログイン画面のアプリ紹介の見本）は読まない（401 になるだけ）
	// 旗鯖fork(2026-12-19): 読むだけの見本（設定画面のテーマの見本）も読まない
	if (!$i || props.readOnly || props.layout !== 'desktop' || recipeDay === day) return;
	recipeDay = day;
	try { recipe.value = await loadHtnRecipe(props.now); } catch { recipe.value = null; recipeDay = ''; }
}

watch(() => [props.layout, props.now.toDateString()], () => { void refreshRecipe(); });

function onMediaChange(): void { systemReduced.value = media?.matches ?? false; }

onMounted(() => {
	media = window.matchMedia?.('(prefers-reduced-motion: reduce)');
	onMediaChange();
	media?.addEventListener?.('change', onMediaChange);
	timer.value = readHatagoesFocusTimer($i?.id);
	clockNow.value = Date.now();
	syncTick();
	void refreshRecipe();
	// 旗鯖fork(2026-11-28): ログイン前（ログイン画面のアプリ紹介の見本）は読まない。前に使った人の手元の控えを出さず、通信もしない
	if ($i && !props.readOnly && ($i.policies as Record<string, unknown> | undefined)?.canUseMascot !== false) void loadMascot().catch(() => { /* マスコットが読めなくてもホームは出す */ });
	// 時間割はいまの1時間前から見せる。
	void nextTick(() => { if (planScrollEl.value) planScrollEl.value.scrollTop = Math.max(0, plan.value.nowTop - HTN_HOUR_PX - 8); });
	releaseInterceptor = os.registerPostFormInterceptor(interceptPostForm);
	if (host?.windowed?.value === true && rootEl.value && typeof ResizeObserver !== 'undefined') {
		// 窓の幅で決める（中身の並びを変えても root の幅は窓が決めるので、行ったり来たりしない）
		windowResize = new ResizeObserver(entries => { windowWide.value = (entries[0]?.contentRect.width ?? 0) >= HTN_DECK_WIDE_PX; });
		windowResize.observe(rootEl.value);
	}
	measureLowNarrow();
	window.addEventListener('resize', measureLowNarrow, { passive: true });
	if (rootEl.value && typeof ResizeObserver !== 'undefined') {
		flowResize = new ResizeObserver(measureLowNarrow);
		flowResize.observe(rootEl.value);
	}
});

watch(() => props.layout, () => syncTick());

onBeforeUnmount(() => {
	window.removeEventListener('resize', measureLowNarrow);
	flowResize?.disconnect();
	flowResize = null;
	media?.removeEventListener?.('change', onMediaChange);
	if (timerTick !== undefined) window.clearInterval(timerTick);
	for (const id of rsvpTimers) window.clearTimeout(id);
	releaseInterceptor?.();
	windowResize?.disconnect();
});
</script>

<style lang="scss">
@use "./hatask-fonts.scss";
</style>

<style lang="scss" module>
// 寸法・色・動きはキャンバス（HataskPC / HataskHome と hg-motion.css）に合わせる。色は --hl-*（utility/hata-look.ts）だけを使う。
$ease: cubic-bezier(0.2, 0.75, 0.2, 1);

.root {
	container: htn / inline-size;
	box-sizing: border-box;
	width: 100%;
	min-height: 100%;
	padding: 14px 28px 16px;
	background-color: var(--bambu-inner-bg, var(--hl-bg));
	background-image: var(--hl-bg-image, none);
	// 段階⑤: オーロラ系統のにじみは画面に固定する（入れ子の面どうしで継ぎ目が出ない）
	background-attachment: fixed;
	color: var(--hl-text);
	font-family: 'Zen Kaku Gothic New', system-ui, sans-serif;
	font-size: 14px;
	line-height: 1.5;
	word-break: auto-phrase;
	line-break: strict;
	transition: background-color 0.5s, color 0.5s;

	// 旗鯖fork: 狭い PC 窓で中身が画面より高くなっても、地の色が途中で切れないように中でスクロールする（実機で確認 2026-11-17）。
	&[data-layout='desktop'] { height: 100%; overflow-y: auto; scrollbar-width: thin; }
	&[data-layout='mobile'] { padding: 14px 16px 100px; font-size: 15px; line-height: 1.55; }

	button, input { font-family: inherit; }
	button:focus-visible, input:focus-visible { outline: 2px solid var(--hl-accent); outline-offset: 2px; }
}

// 旗鯖fork: 広い画面でも左右に余白を残さず、幅いっぱいに使う（利用者の指摘 2026-11-17）。
.main {
	height: 100%;
	min-height: 640px;
	margin: 0 auto;
	display: grid;
	grid-template-columns: 300px minmax(0, 1fr) minmax(0, 1.12fr) 330px;
	gap: 14px;
}

// 旗鯖fork: Hatask 統合の段階①b。シェルの中の5列。高さは中身なりにして、ホーム全体を縦にスクロールする。
.main[data-cols='5'] {
	height: auto;
	min-height: 100%;
	// 5列とも同じ幅にそろえる（利用者の指摘 2026-11-18）
	grid-template-columns: repeat(5, minmax(0, 1fr));
}

// 伸びるカード（時間割・ToDo・タイムライン）は中身で行の高さを決めず、いちばん高い列にそろえて残りを埋める。
.main[data-cols='5'] .grow { flex: 1 1 0px; min-height: 320px; }

// 2026-11-18 利用者の指示：PC の統合ホームはスクロールせずに画面の高さに収める。960〜1480px も5列のまま（下の fit）にし、段組みは 959px 以下だけ（1280×720 の実機で中身の幅が 1095px だった）
@container htn (max-width: 959px) {
	.main[data-cols='5'] { display: block; columns: 280px 3; column-gap: 14px; }
	.main[data-cols='5'] > .col { break-inside: avoid; margin-bottom: 14px; }
	// 旗鯖fork(2026-11-26 利用者の指摘・裁定「カード単位で詰め直す」): まとまり（Today・時間割…）のまま流すと段の高さが大きく食い違うので、
	// 並べ替え中でなければまとまりを崩してカード1枚ずつ段に流す。残った差は utility/hatask-home-fit.ts が段の最後のカードで埋める
	.main[data-cols='5']:not([data-editing]) > .col { display: contents; }
	.main[data-cols='5']:not([data-editing]) > .col > *, .main[data-cols='5']:not([data-editing]) .slotBody > * { break-inside: avoid; margin-bottom: 14px; }
	// 並べ替え中の段組みでは、カードの差し込み口（枠）ごと段をまたがない
	.main[data-cols='5'][data-editing] > .col { display: flex; }
	.main[data-cols='5'] .grow { flex: none !important; }
	.main[data-cols='5'] .timeline { height: 640px; }
	// 段組みのときは時間割を伸ばしきらず、中でスクロールする（実機で確認 2026-11-17）
	.main[data-cols='5'] .plan { height: 560px; }
}

// Hataskey fork(2026-11-30 利用者の裁定): 幅 1280px 以下・高さ 800px 以下（iPad mini の横向きなど）は、
// 959px 以下と同じ段組みにしてカードの大きさを保ち、ホームを縦にスクロールする（data-flow は script の measureLowNarrow が付ける）
@container htn (min-width: 960px) {
	.root[data-flow] .main[data-cols='5'] { display: block; columns: 280px 3; column-gap: 14px; }
	.root[data-flow] .main[data-cols='5'] > .col { break-inside: avoid; margin-bottom: 14px; }
	.root[data-flow] .main[data-cols='5']:not([data-editing]) > .col { display: contents; }
	.root[data-flow] .main[data-cols='5']:not([data-editing]) > .col > *, .root[data-flow] .main[data-cols='5']:not([data-editing]) .slotBody > * { break-inside: avoid; margin-bottom: 14px; }
	.root[data-flow] .main[data-cols='5'][data-editing] > .col { display: flex; }
	.root[data-flow] .main[data-cols='5'] .grow { flex: none !important; }
	.root[data-flow] .main[data-cols='5'] .timeline { height: 640px; }
	.root[data-flow] .main[data-cols='5'] .plan { height: 560px; }
}

// Hataskey fork(2026-12-09 利用者の指摘): UI V の板（この段組み）で、カードを押すとその段が消えたり、少しして戻ったりした（Safari）。
// Safari は段組み（columns）の中で transform を持った物を描き損ねる（3D の中に置いた板ではとくに）。段組みの間は、乗せて浮く・押して縮む・
// 出てくる・弾む動きに transform を使わない（浮く代わりの影、出てくるときのフェードは残す）。カードの中の .press は HataskHomeExtra も同じ。
.root[data-flow] .main[data-cols='5'] {
	.card:hover, .tile:hover, .tile:active, .press:active { transform: none; }
}
.root[data-flow][data-motion='true'] .main[data-cols='5'] {
	.rise, .dropIn, .ring, .thanks, .settle { animation-name: hgFade; }
	.popIcon, .mood[aria-pressed='true'], .choice[aria-pressed='true'] { animation: none; }
}

// 2026-11-18 利用者の指示：PC の統合ホーム（シェルの中の5列）は、ページをスクロールせずに画面の高さに収める。
// 列は画面の高さいっぱい。伸びるカード（時間割・ToDo・Meal・タイムライン）とカレンダーが残りの高さを分け合って伸び縮みし、
// それでも入らない短い画面のときだけ、その列の中でスクロールする（ページ全体は動かない）。
@container htn (min-width: 960px) {
	// 旧 PC ホーム向けの「1180px 以下は2段組み」（display: block・columns・.grow の flex: none !important・.scroll の max-height）を打ち消す
	.root[data-fit] .main[data-cols='5'] { display: grid; columns: auto; height: 100%; min-height: 0; grid-template-rows: minmax(0, 1fr); }
	.root[data-fit] .main[data-cols='5'] .scroll { max-height: none; }
	.root[data-fit] .main[data-cols='5'] > .col {
		min-height: 0;
		// カードが浮く動きと影が列の縁で切れないよう、少しだけ内側に余白を取って外へ戻す
		margin: -6px;
		padding: 6px;
		overflow-x: hidden;
		overflow-y: auto;
		scrollbar-width: thin;
	}
	// 下から浮かび上がる入りの動き（16px）は、その間だけ列からはみ出してスクロールバーが一瞬出るので、収めるときはフェードだけにする
	.root[data-fit][data-motion='true'] .main[data-cols='5'] .rise { animation-name: hgFade; }
	// 並べ替え中は、カードごとの帯の分だけ列が伸びるので、列の中でスクロールする（ページは動かさない）
	.root[data-fit] .main[data-cols='5'][data-editing] > .col { overflow-y: auto; }
	// 縮んだカードの中身が下のカードに重ならないよう、カードの中で切る（中の一覧は自分でスクロールする。1280×720 の実機で重なっていた）
	.root[data-fit] .main[data-cols='5'] .grow { flex: 1 1 0px !important; min-height: 120px; overflow: hidden; }
	.root[data-fit] .main[data-cols='5'] .month { flex: 1 1 0px; min-height: 196px; }
	.root[data-fit] .main[data-cols='5'] .monthGrid { flex: 1; min-height: 0; grid-template-rows: auto; grid-auto-rows: minmax(0, 1fr); }
	.root[data-fit] .main[data-cols='5'] .monthCell { height: auto; min-height: 22px; }
}
// 画面が低い（ブラウザの高さ 960px 以下）ときは、カードの間隔と上下の余白、空の表示（犬）を少し詰めて列に収める（1440×900 の実機で「きろく」が 36px はみ出していた 2026-11-18）
@container htn (min-width: 960px) {
	@media (max-height: 960px) {
		.root[data-fit] .main[data-cols='5'] > .col { gap: 8px; }
		// デッキの窓を最大化したときは窓の枠の分だけ低い（1440×900 の窓で「きろく」が 5px はみ出していた）。伸びるカードの下限を少し下げる
		.root[data-fit] .main[data-cols='5'] .grow { min-height: 104px; }
		.root[data-fit] .main[data-cols='5'] .card { padding-top: 10px; padding-bottom: 10px; }
		.root[data-fit] .main[data-cols='5'] .grow :global([data-home-empty]) { min-height: 0; gap: 4px; }
		.root[data-fit] .main[data-cols='5'] .grow :global([data-home-empty] > span:first-child) { width: 36px; height: 36px; font-size: 20px; }
		// 旗鯖fork(2026-12-13 見直しで見つかった): 季節テーマの空の絵（リース・鏡餅。64×70px）も、犬と同じ高さに縮める
		.root[data-fit] .main[data-cols='5'] .grow :global([data-home-empty])::before { width: 33px; height: 36px; }
	}
}

// 960〜1480px は列が細い（1列 170〜270px）。大きな文字を折り返さないよう、日付と Focus の輪を少し小さくする（実機で確認 2026-11-18）
@container htn (min-width: 960px) and (max-width: 1480px) {
	.root[data-fit] .todayDate p { flex-wrap: nowrap; white-space: nowrap; }
	.root[data-fit] .dateNum { font-size: 38px; }
	.root[data-fit] .focus { gap: 10px; padding: 12px; }
	.root[data-fit] .timerRing { width: 84px; height: 84px; }
	.root[data-fit] .timerRing svg { width: 84px; height: 84px; }
	.root[data-fit] .timerRing span { font-size: 20px; }
	// 見出しは折り返さない。大きい見出しは少し小さく（「Hat／ask／ToD／o」と折り返していた）
	// 件数の丸まで切れないよう、切らずに1行のまま。細い列では ToDo の進み具合の輪を省いて場所を空ける
	.root[data-fit] .title { white-space: nowrap; }
	.root[data-fit] .todayRing { display: none; }
	.root[data-fit] .title.large { font-size: 16px; }
	// 2026-11-19 利用者の指摘：左上の日付のカードは、幅の比率で高さが決まるので細い列では低くなりすぎ、Next Task が下にはみ出していた（1180px 幅の実機で 57px）。
	// 高さの下限を決めて、中の文字・余白を小さくする
	.root[data-fit] .main[data-cols='5'] .window { min-height: 132px; }
	.root[data-fit] .main[data-cols='5'] .today[data-in-window='true'] { gap: 6px; padding: 12px 12px; }
	.root[data-fit] .main[data-cols='5'] .dateNum { font-size: 30px; }
	.root[data-fit] .main[data-cols='5'] .dow { font-size: 13px; }
	.root[data-fit] .main[data-cols='5'] .clock { font-size: 14px; }
	.root[data-fit] .main[data-cols='5'] .ring { width: 46px; height: 46px; }
	.root[data-fit] .main[data-cols='5'] .window:has(.ring) { --hgt-slot-dots-right: calc(12px + 46px + 8px); }
	.root[data-fit] .main[data-cols='5'] .nextRow { gap: 6px; padding: 6px 8px 6px 10px; border-radius: 12px; }
	.root[data-fit] .main[data-cols='5'] .nextRow b { font-size: 13px; }
	.root[data-fit] .main[data-cols='5'] .nextRow .kicker { font-size: 10.5px; }
	.root[data-fit] .main[data-cols='5'] .nextRow .mincho { font-size: 13px; }
	.root[data-fit] .main[data-cols='5'] .nextRow .softButton { width: 30px; height: 30px; }
}
// さらに細い（1列 200px 未満）ときは、日付が右へはみ出さないようマスコットの丸を省く（1180px 幅の実機で 16〜21px はみ出していた）
@container htn (min-width: 960px) and (max-width: 1180px) {
	.root[data-fit] .main[data-cols='5'] .ring { display: none; }
	.root[data-fit] .main[data-cols='5'] .window:has(.ring) { --hgt-slot-dots-right: 12px; }
}
// 旗鯖fork(2026-12-13 利用者の指摘「タイムラインのカラムが幅が狭いと背景側に表示がはみ出してしまう」): 季節テーマの見出しの模様（柊・梅）が細い列で場所を取り、
// Focus の歯車や月送りの矢印がカードの外へ押し出されていた。模様は縮むようにした（hata-season-look.scss）が、縮みきると点が残るので、列が細い間はまとめてやめる
@container htn (min-width: 960px) and (max-width: 1239px) {
	.root[data-fit] .main[data-cols='5'] :global([data-season-heading])::before { display: none; }
}
// 2026-11-19 利用者の指示：細い列で「ALL」が「AL／L」、Focus の「集中／休憩」が1文字ずつ縦に折り返していた（1180px 幅の実機）。
// ALL は縮めない。Focus は輪を小さくして、モードのボタンの文字を1行に
@container htn (min-width: 960px) {
	.root[data-fit] .main[data-cols='5'] .all { flex: none; white-space: nowrap; }
}
@container htn (min-width: 960px) and (max-width: 1280px) {
	.root[data-fit] .main[data-cols='5'] .focus { gap: 8px; padding-left: 10px; padding-right: 10px; }
	.root[data-fit] .main[data-cols='5'] .timerRing, .root[data-fit] .main[data-cols='5'] .timerRing svg { width: 66px; height: 66px; }
	.root[data-fit] .main[data-cols='5'] .timerRing span { font-size: 16px; }
	.root[data-fit] .main[data-cols='5'] .mode { padding: 0 2px; white-space: nowrap; font-size: 11px; }
}

// 2026-11-19 利用者の選択「中身を縮めて収める」：さらに低い画面（ブラウザの高さ 800px 以下。1280×720 など）では、
// カードは減らさずに、絵・アイコン・行の高さを小さくして5列を1画面に収める（1280×720 の実機で Today が約100px、きろくが約170px はみ出していた）
@mixin htnCompact {
	.root[data-fit] .main[data-cols='5'] > .col { gap: 5px; }
	.root[data-fit] .main[data-cols='5'] .card { padding-top: 7px; padding-bottom: 7px; }
	.root[data-fit] .main[data-cols='5'] .grow { min-height: 84px; }
	// Today：カルーセルは横長の比率をやめて低くする。アプリのアイコンは少し小さく
	.root[data-fit] .main[data-cols='5'] .window { aspect-ratio: auto; height: 116px; min-height: 0; }
	.root[data-fit] .main[data-cols='5'] .today[data-in-window='true'] { gap: 4px; padding: 8px 12px; }
	.root[data-fit] .main[data-cols='5'] .card.quick { padding-top: 6px; padding-bottom: 6px; }
	.root[data-fit] .main[data-cols='5'] .quickTile { gap: 2px; }
	.root[data-fit] .main[data-cols='5'] .tileIcon { zoom: 0.8; }
	.root[data-fit] .main[data-cols='5'] .month { min-height: 146px; }
	.root[data-fit] .main[data-cols='5'] .monthCell { min-height: 14px; }
	// 「This Week」は数字・単位・名前を1行に（細い列で2行目が折り返していた）
	.root[data-fit] .main[data-cols='5'] .statGrid { gap: 4px; }
	.root[data-fit] .main[data-cols='5'] .stat { flex-wrap: nowrap; gap: 4px; min-width: 0; padding: 4px 8px; }
	.root[data-fit] .main[data-cols='5'] .statLabel { min-width: 0; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; font-size: 10px; }
	.root[data-fit] .main[data-cols='5'] .statValue { font-size: 18px; }
	// きろく：きもち・おはな・ごはん
	.root[data-fit] .main[data-cols='5'] .feeling { gap: 6px; }
	.root[data-fit] .main[data-cols='5'] .head .iconButton { width: 32px; height: 32px; }
	.root[data-fit] .main[data-cols='5'] .mood { height: 36px; gap: 1px; }
	.root[data-fit] .main[data-cols='5'] .mood svg { width: 16px; height: 16px; }
	.root[data-fit] .main[data-cols='5'] .mood span { font-size: 9px; }
	.root[data-fit] .main[data-cols='5'] .inputSmall { height: 28px; }
	.root[data-fit] .main[data-cols='5'] .day { gap: 2px; font-size: 9px; }
	.root[data-fit] .main[data-cols='5'] .bar { height: 10px; border-radius: 4px; }
	.root[data-fit] .main[data-cols='5'] .flowerRing { width: 64px; height: 64px; padding: 4px; }
	.root[data-fit] .main[data-cols='5'] .flowerBody { gap: 3px; }
	.root[data-fit] .main[data-cols='5'] .flowerName { font-size: 14px; }
	// 花しずく・咲かせた花の数は、おはなの画面で見られるので省く
	.root[data-fit] .main[data-cols='5'] .flowerFacts { display: none; }
	.root[data-fit] .main[data-cols='5'] .water { height: 28px; }
	// 地震・津波は2行に（細い列で「地震・津波 ・ 時刻」が2行に折り返していた）
	.root[data-fit] .main[data-cols='5'] .quake { padding-top: 6px; padding-bottom: 6px; }
	.root[data-fit] .main[data-cols='5'] .quakeCopy small { display: block; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
}
@container htn (min-width: 960px) {
	@media (max-height: 800px) { @include htnCompact; }
}
// 2026-11-19：列が細い（1280px 以下）と文字の折り返しで背が伸びるので、高さ 960px 以下でも同じように詰める（1180×820 の実機で Today 82px・きろく 189px はみ出していた）
@container htn (min-width: 960px) and (max-width: 1280px) {
	@media (max-height: 960px) { @include htnCompact; }
}

.contents { display: contents; }
.window { width: 100%; }
// 旗鯖fork(2026-12-13 利用者の指摘・前からあったこと): 日付カードの間、窓の点は右上の空きに上がる（HatagoesTodayWindow）。マスコットの丸があるときは、丸の左に置く
.window:has(.ring) { --hgt-slot-dots-right: calc(16px + 62px + 8px); }
.today[data-in-window='true'] { height: 100%; box-sizing: border-box; justify-content: space-between; padding: 18px 16px; }
.today[data-in-window='true'] .todayBg { border-radius: 0; }

// .card（後ろで display: flex）より強くする。実機で縦一列になっていた（2026-11-17）
.card.quick { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 2px; padding: 10px 6px; }
.frequentGrid { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 2px; }
// 旗鯖fork(2026-11-26 利用者の指摘): PC の Frequent はアイコンだけ（名前は「Hata…」と切れていた）。名前は aria-label と title に残す
.root[data-layout='desktop'] .frequentGrid .tileLabel { display: none; }

.quickTile {
	min-width: 0;
	padding: 2px 0;
	border: 0;
	background: transparent;
	color: var(--hl-text);
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: 4px;
	cursor: pointer;
}

.card.timeline { padding: 0; overflow: hidden; }

// 段階②: スマホの Today's Plan（時刻つきの一覧。キャンバス MergedMobile）
.planRow {
	display: flex;
	align-items: center;
	gap: 10px;
	min-height: 44px;
	padding: 0 2px;
	border: 0;
	border-top: 1px solid var(--hl-line);
	background: transparent;
	color: var(--hl-text);
	text-align: left;
	cursor: pointer;

	.num { flex: none; width: 52px; color: var(--hl-muted); font-size: 12px; }
	b { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 14px; }
	&[data-state='past'] { opacity: 0.55; }
}

.planDot { flex: none; width: 8px; height: 8px; border-radius: 999px; background: var(--hl-accent); }

// 段階③: デッキ UI の窓（キャンバス MergedDeck の2列）
.deckGrid {
	display: grid;
	grid-template-columns: repeat(2, minmax(0, 1fr));
	gap: 12px;
	align-items: start;

	@container htn (max-width: 520px) { grid-template-columns: minmax(0, 1fr); }
}

// 狭い PC 窓では2列にして、高さは中身なりにする。
// 旗鯖fork: 格子の2列だと短い列の下に大きな空白が出るので、段組みで上から詰める（実機で確認 2026-11-17）。
@container htn (max-width: 1180px) {
	.main { display: block; columns: 2; column-gap: 14px; height: auto; min-height: 0; }
	.main > .col { break-inside: avoid; margin-bottom: 14px; }
	.grow { flex: none !important; }
	.main .scroll { max-height: 420px; }
}

@container htn (max-width: 720px) {
	.main { grid-template-columns: minmax(0, 1fr); }
}

.stack {
	display: flex;
	flex-direction: column;
	gap: 12px;
}

.col {
	display: flex;
	flex-direction: column;
	gap: 12px;
	min-height: 0;

	// 旗鯖fork(2026-12-13): 季節の結び目（.knot）を窓の角に置くときだけ、列を位置の基準にする（ほかのテーマの並びは変えない）
	&:has(> [data-season-knot]) { position: relative; }
}

// 季節の結び目の置き場。絵と位置は hata-season-look.scss が決めるので、ここでは押せないことと、絵が無いときに場所を取らないことだけ
.knot {
	position: absolute;
	pointer-events: none;
	display: none;
}

.card {
	box-sizing: border-box;
	flex: none;
	display: flex;
	flex-direction: column;
	gap: 8px;
	padding: 12px 14px;
	background: color-mix(in srgb, var(--hl-panel) var(--bambu-card-alpha, 100%), transparent);
	border: 1px solid var(--hl-line);
	border-radius: 20px;
	transition: transform 0.4s $ease, box-shadow 0.4s $ease, border-color 0.3s, background-color 0.3s;

	.root[data-layout='desktop'] &:hover { transform: translateY(-2px); box-shadow: 0 10px 28px rgba(0, 0, 0, 0.18); }
	.root[data-layout='mobile'] & { border-radius: 18px; }
}

.grow { flex: 1; min-height: 0; }
.list { gap: 0; padding: 12px 16px 6px; }

.root[data-layout='mobile'] .list { padding: 12px 14px 4px; }

.head {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 8px;
}

.title {
	margin: 0;
	display: flex;
	align-items: center;
	gap: 8px;
	font-family: 'Righteous', sans-serif;
	font-weight: 400;
	font-size: 17px;
	letter-spacing: 0.02em;
}

.large { font-size: 18px; }
.small { font-size: 16px; }
.fill { flex: 1; }
.muted { color: var(--hl-muted); }
.accent { color: var(--hl-accent); }
.num { font-family: 'Righteous', sans-serif; font-weight: 400; }

.root[data-layout='mobile'] .small { font-size: 15px; }

.circ {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	box-sizing: border-box;
	min-width: 22px;
	height: 22px;
	padding: 0 5px;
	border: 1.5px solid var(--hl-accent);
	border-radius: 999px;
	color: var(--hl-text);
	font-family: 'Righteous', sans-serif;
	font-size: 12px;
	line-height: 1;
}

.circAccent { color: var(--hl-accent); }

.all {
	padding: 0 4px;
	border: 0;
	background: transparent;
	color: var(--hl-accent);
	font-family: 'Righteous', sans-serif !important;
	font-size: 12px;
	letter-spacing: 0.04em;
	cursor: pointer;

	.root[data-layout='mobile'] & { font-size: 13px; }
}

.iconButton {
	flex: none;
	width: 40px;
	height: 40px;
	padding: 0;
	border: 0;
	border-radius: 999px;
	background: transparent;
	color: var(--hl-sub);
	display: flex;
	align-items: center;
	justify-content: center;
	cursor: pointer;
}

.edge { margin-right: -8px; }

.root[data-layout='mobile'] .edge { margin-right: -10px; }

.smallIcon {
	width: 32px;
	height: 32px;
	padding: 0;
	border: 0;
	border-radius: 999px;
	background: transparent;
	color: var(--hl-sub);
	display: flex;
	align-items: center;
	justify-content: center;
	cursor: pointer;
}

.softButton {
	flex: none;
	width: 40px;
	height: 40px;
	padding: 0;
	border: 0;
	border-radius: 999px;
	background: var(--hl-accent-soft);
	color: var(--hl-accent);
	display: flex;
	align-items: center;
	justify-content: center;
	cursor: pointer;
}

.state {
	margin: 0;
	padding: 6px 0;
	color: var(--hl-muted);
	font-size: 13px;
}

.srOnly {
	position: absolute;
	width: 1px;
	height: 1px;
	overflow: hidden;
	clip: rect(0 0 0 0);
	white-space: nowrap;
}

.mincho {
	margin: 0;
	font-family: 'Zen Old Mincho', 'Shippori Mincho B1', serif;
	font-size: 19px;
	font-weight: 500;
}

// 旗鯖fork(2026-11-26 利用者の指摘): 予定が無いときは見出しの右に1行（狭いときは … で切る）。札の下の余白も上とそろえる
.headEmpty {
	flex: 1;
	min-width: 0;
	overflow: hidden;
	white-space: nowrap;
	text-overflow: ellipsis;
	font-size: 16px;
	line-height: 1.4;
}

.list[data-plan-empty],
.root[data-layout='mobile'] .list[data-plan-empty] { padding-bottom: 12px; }

.scroll {
	flex: 1;
	min-height: 0;
	overflow-y: auto;
	scrollbar-width: none;

	&::-webkit-scrollbar { display: none; }
}

.input {
	box-sizing: border-box;
	flex: 1;
	min-width: 0;
	height: 42px;
	padding: 0 14px;
	border: 1px solid var(--hl-line2);
	border-radius: 12px;
	background: var(--hl-bg);
	color: var(--hl-text);
	font-size: 14px;

	&::placeholder { color: var(--hl-muted); }
}

.inputSmall { flex: none; height: 38px; padding: 0 12px; border-radius: 10px; font-size: 13px; }

// 日付カード
.today {
	position: relative;
	isolation: isolate;
	flex: none;
	display: flex;
	flex-direction: column;
	gap: 12px;
	padding: 24px 16px 26px;

	.root[data-layout='mobile'] & { padding: 28px 18px; }
}

.todayBg {
	position: absolute;
	inset: 0;
	z-index: -1;
	overflow: hidden;
	border-radius: 22px;
	mask-image: linear-gradient(to bottom, transparent 0%, #000 20%, #000 74%, transparent 100%);
	-webkit-mask-image: linear-gradient(to bottom, transparent 0%, #000 20%, #000 74%, transparent 100%);
}

// 草原（HataTodayMeadow）か季節の木（MkSeasonalTree）。カードいっぱいに敷く
.todayArt {
	position: absolute;
	inset: 0;
	width: 100%;
	height: 100%;
}

// 文字（テーマの文字色）を読めるようにテーマの地の色を重ねる。草原は明るいテーマ専用で空が明るいので、薄めにして色を残す
.todayVeil {
	position: absolute;
	inset: 0;
	background: var(--hl-bg);
	opacity: 0.5;

	&[data-backdrop='meadow'] { opacity: 0.4; }
}

.todayHead {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 10px;
}

.todayDate {
	display: flex;
	flex-direction: column;
	gap: 2px;

	p { margin: 0; display: flex; align-items: baseline; gap: 8px; }

	.root[data-layout='mobile'] & p { gap: 10px; }
}

.dateNum {
	font-family: 'Righteous', sans-serif;
	font-size: 46px;
	line-height: 1;

	.root[data-layout='mobile'] & { font-size: 48px; letter-spacing: 0.01em; }
}

.dow {
	font-family: 'Righteous', sans-serif;
	font-size: 16px;
	color: var(--hl-accent);
	letter-spacing: 0.06em;

	.root[data-layout='mobile'] & { font-size: 17px; }
}

.clock { font-family: 'Righteous', sans-serif; font-size: 17px; color: var(--hl-sub); }

.ring {
	position: relative;
	flex: none;
	display: block;
	box-sizing: border-box;
	width: 62px;
	height: 62px;
	border: 2px solid var(--hl-line2);
	border-radius: 999px;

	.root[data-layout='mobile'] & { width: 58px; height: 58px; }
}

.mascot {
	position: absolute;
	inset: 3px;
	width: calc(100% - 6px);
	height: calc(100% - 6px);
	border-radius: 999px;
	object-fit: cover;
	object-position: center top;
	background: #F3D9A8;
}

.nextRow {
	box-sizing: border-box;
	width: 100%;
	display: flex;
	align-items: center;
	gap: 10px;
	padding: 10px 12px;
	border: 1px solid var(--hl-line);
	border-radius: 14px;
	background: var(--hl-panel2);
	color: var(--hl-text);
	text-align: left;
	cursor: pointer;

	b { display: block; font-size: 15px; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
}

.nextEmpty { cursor: default; padding: 8px 8px 8px 12px; }

.nextCopy { flex: 1; min-width: 0; }
// 旗鯖fork(2026-11-19): 予定が無いときの走り回る犬（Next Task の下の行の代わり）
.nextCopy > .nextDog { width: auto; max-width: none; height: 20px; margin-top: 0; }
.nextCopy > .nextDog svg { width: auto; height: 100%; } // 文字の1行と同じ高さ（日付のカードからはみ出さない。1180×820 の実機で 13px はみ出していた）
.card > .nextDogCard { margin: 8px auto 4px; }

.kicker {
	display: block;
	font-family: 'Righteous', sans-serif;
	font-size: 12px;
	color: var(--hl-muted);
	letter-spacing: 0.04em;
}

.nextEmpty .mincho { font-size: 17px; }

.until {
	font-family: 'Righteous', sans-serif;
	font-size: 13px;
	color: var(--hl-accent);
	white-space: nowrap;
}

.rule { height: 1px; background: var(--hl-line); }

.mobileNext {
	display: flex;
	align-items: center;
	gap: 10px;

	.title { font-size: 15px; }
}

.nextEvent {
	max-width: 100%;
	padding: 0;
	border: 0;
	background: transparent;
	color: var(--hl-text);
	text-align: left;
	display: flex;
	flex-direction: column;
	cursor: pointer;

	small { font-family: 'Righteous', sans-serif; font-size: 12px; color: var(--hl-muted); }
	span { font-family: 'Zen Old Mincho', 'Shippori Mincho B1', serif; font-size: 19px; font-weight: 500; overflow-wrap: anywhere; }
}

// 参加確認
.collapse {
	display: grid;
	grid-template-rows: 0fr;
	opacity: 0;
	transition: grid-template-rows 0.48s $ease, opacity 0.32s $ease;

	> div { min-height: 0; overflow: hidden; }

	&[data-open='true'] { grid-template-rows: 1fr; opacity: 1; }
}

.thanks {
	min-height: 96px;
	display: flex;
	align-items: center;
	justify-content: center;
	gap: 8px;
	border-top: 1px solid var(--hl-line);
	color: var(--hl-accent);
	font-family: 'Righteous', sans-serif;
	font-size: 18px;
	letter-spacing: 0.04em;
}

.thanksSmall { min-height: 52px; font-size: 17px; }

.rsvp {
	display: flex;
	flex-direction: column;
	gap: 8px;
	padding: 10px 0;
	border-top: 1px solid var(--hl-line);
}

.rsvpHead {
	display: flex;
	align-items: baseline;
	gap: 8px;

	b { flex: 1; min-width: 0; font-size: 14px; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
	.num { font-size: 12px; color: var(--hl-muted); }
}

.rsvpChoices {
	display: grid;
	grid-template-columns: repeat(3, minmax(0, 1fr));
	gap: 6px;
}

.rsvpRow {
	display: flex;
	align-items: center;
	gap: 10px;
	padding: 8px 0;
	border-top: 1px solid var(--hl-line);
}

.rsvpCopy {
	flex: 1;
	min-width: 0;
	display: flex;
	flex-direction: column;

	b { font-size: 13px; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
	small { font-size: 11px; color: var(--hl-muted); }
}

.rsvpChoicesRow { display: flex; gap: 4px; }

.choice {
	height: 40px;
	border: 1px solid var(--hl-line2);
	border-radius: 999px;
	background: transparent;
	color: var(--hl-sub);
	font-size: 13px;
	cursor: pointer;

	&[aria-pressed='true'] { border-color: var(--hl-text); background: var(--hl-panel2); color: var(--hl-text); font-weight: 700; }
	&[aria-pressed='true'][data-kind='going'] { border-color: var(--hl-accent); background: var(--hl-accent); color: var(--hl-on-accent); }
}

.choiceSmall { height: 32px; padding: 0 10px; font-size: 12px; }

// 地震・津波の帯
.quake {
	box-sizing: border-box;
	width: 100%;
	flex: none;
	display: flex;
	align-items: center;
	gap: 10px;
	padding: 9px 12px;
	border: 1px solid var(--hl-line);
	border-radius: 16px;
	background: var(--hl-panel);
	color: var(--hl-text);
	text-align: left;
	cursor: pointer;

	> svg { flex: none; color: var(--hl-muted); }
}

.quakeBadge {
	width: 34px;
	height: 34px;
	flex: none;
	border-radius: 10px;
	color: #FFFFFF;
	display: flex;
	align-items: center;
	justify-content: center;
	font-family: 'Righteous', sans-serif;
	font-size: 17px;
}

.quakeCopy {
	flex: 1;
	min-width: 0;
	display: flex;
	flex-direction: column;

	small { font-size: 11px; color: var(--hl-muted); }
	b { font-size: 13px; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
}

// 今週（スマホ）
.weekStrip {
	display: grid;
	grid-template-columns: repeat(7, minmax(0, 1fr));
	gap: 4px;
	padding: 12px 10px;
	border-radius: 18px;
}

.weekDay {
	height: 64px;
	padding: 0;
	border: 0;
	border-radius: 14px;
	background: transparent;
	color: var(--hl-text);
	display: flex;
	flex-direction: column;
	align-items: center;
	justify-content: center;
	gap: 2px;
	cursor: pointer;

	&[aria-current='date'] { background: var(--hl-accent); color: var(--hl-on-accent); }
}

.weekDow { font-family: 'Righteous', sans-serif; font-size: 11px; letter-spacing: 0.04em; opacity: 0.75; }
.weekNum { font-family: 'Righteous', sans-serif; font-size: 18px; }

.weekDot {
	width: 5px;
	height: 5px;
	border-radius: 999px;

	&[data-on='true'] { background: var(--hl-accent); }
	.weekDay[aria-current='date'] &[data-on='true'] { background: var(--hl-on-accent); }
}

// 月のカレンダー（PC）
.month { gap: 4px; padding: 12px 12px 10px; }

.month .head { padding: 0 4px 2px; }

.monthNav { display: flex; gap: 2px; }

.monthGrid {
	display: grid;
	grid-template-columns: repeat(7, minmax(0, 1fr));
	gap: 2px;
	text-align: center;
}

.monthDow { padding-bottom: 2px; font-family: 'Righteous', sans-serif; font-size: 10.5px; color: var(--hl-muted); }

.monthCell {
	height: 30px;
	padding: 0;
	border: 0;
	border-radius: 9px;
	background: transparent;
	color: var(--hl-text);
	display: flex;
	flex-direction: column;
	align-items: center;
	justify-content: center;
	gap: 1px;
	font-family: 'Righteous', sans-serif !important;
	font-size: 12px;
	cursor: pointer;

	&[data-weekend='true'] { color: var(--hl-sub); }
	&[data-in='false'] { color: var(--hl-line2); }
	&[aria-current='date'] { background: var(--hl-accent); color: var(--hl-on-accent); }
}

.monthDot {
	width: 4px;
	height: 4px;
	border-radius: 999px;

	&[data-on='true'] { background: var(--hl-accent); }
	.monthCell[aria-current='date'] &[data-on='true'] { background: var(--hl-on-accent); }
}

// This Week
.statGrid {
	display: grid;
	grid-template-columns: repeat(2, minmax(0, 1fr));
	gap: 6px;
}

.stat {
	display: flex;
	align-items: baseline;
	gap: 6px;
	padding: 8px 10px;
	border: 1px solid var(--hl-line);
	border-radius: 12px;
	background: var(--hl-panel2);
	color: var(--hl-text);
	cursor: pointer;
}

.statValue { font-family: 'Righteous', sans-serif; font-size: 20px; line-height: 1.1; }
.statUnit { font-family: 'Righteous', sans-serif; font-size: 11px; color: var(--hl-muted); }
.statLabel { margin-left: auto; font-size: 11px; color: var(--hl-muted); }

// アプリ
.apps { gap: 4px; padding: 10px 12px 8px; }

.root[data-layout='mobile'] .apps { gap: 6px; padding: 12px 12px 10px; }
.root[data-layout='mobile'] .apps .head { padding: 0 4px; }

.appHead {
	display: flex;
	align-items: center;
	gap: 6px;
	padding: 0 2px 4px;
}

.segment {
	position: relative;
	flex: 1;
	display: grid;
	grid-template-columns: repeat(2, minmax(0, 1fr));
	padding: 3px;
	border-radius: 999px;
	background: var(--hl-bg);
}

.segmentPill {
	position: absolute;
	top: 3px;
	bottom: 3px;
	left: 3px;
	box-sizing: border-box;
	width: calc(50% - 3px);
	border: 1px solid var(--hl-line2);
	border-radius: 999px;
	background: var(--hl-panel2);
	transition: transform 0.5s $ease;

	&[data-tab='tools'] { transform: translateX(100%); }
}

.segmentButton {
	position: relative;
	z-index: 1;
	height: 28px;
	padding: 0;
	border: 0;
	border-radius: 999px;
	background: transparent;
	color: var(--hl-muted);
	font-family: 'Righteous', sans-serif !important;
	font-size: 12px;
	letter-spacing: 0.02em;
	cursor: pointer;
	transition: color 0.4s;

	&[aria-pressed='true'] { color: var(--hl-text); }
}

.appGrid {
	display: grid;
	grid-template-columns: repeat(5, minmax(0, 1fr));
	gap: 4px 2px;

	.root[data-layout='mobile'] & { grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 6px 2px; }
}

.tile {
	min-width: 0;
	padding: 3px 0;
	border: 0;
	background: transparent;
	color: var(--hl-text);
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: 4px;
	cursor: pointer;
	transition: transform 0.3s $ease;

	.root[data-motion='true'] &:hover { transform: translateY(-3px); }
	.root[data-motion='true'] &:active { transform: scale(0.94); }
	.root[data-layout='mobile'] & { gap: 6px; padding: 4px 0; }
}

.tileIcon {
	position: relative;
	width: 40px;
	height: 40px;
	display: flex;
	align-items: center;
	justify-content: center;

	.root[data-layout='mobile'] & { width: 48px; height: 48px; }
}

.badge {
	position: absolute;
	top: -6px;
	right: -8px;
	box-sizing: border-box;
	min-width: 18px;
	height: 18px;
	padding: 0 4px;
	border: 1.5px solid var(--hl-accent);
	border-radius: 999px;
	background: var(--hl-panel);
	color: var(--hl-accent);
	display: flex;
	align-items: center;
	justify-content: center;
	font-family: 'Righteous', sans-serif;
	font-size: 10px;
	line-height: 1;
}

.newBadge { right: -12px; border: 0; background: var(--hl-accent); color: var(--hl-on-accent); font-size: 9px; }

.tileLabel {
	max-width: 100%;
	font-size: 10.5px;
	line-height: 1.25;
	white-space: nowrap;
	overflow: hidden;
	text-overflow: ellipsis;

	.root[data-layout='mobile'] & { font-size: 11px; line-height: 1.3; text-align: center; }
}

.more { display: flex; justify-content: center; padding-top: 2px; }

.moreButton {
	width: 56px;
	height: 36px;
	padding: 0;
	border: 1px solid var(--hl-line);
	border-radius: 999px;
	background: transparent;
	color: var(--hl-accent);
	display: flex;
	align-items: center;
	justify-content: center;
	cursor: pointer;
}

// 今日の時間割（PC）
.plan { gap: 8px; padding: 14px 16px 10px; }

.allDay { display: flex; flex-wrap: wrap; gap: 6px; }

.allDayItem {
	max-width: 100%;
	display: flex;
	align-items: center;
	gap: 6px;
	padding: 4px 10px;
	border: 1px solid var(--hl-line2);
	border-radius: 999px;
	background: var(--hl-accent-soft);
	color: var(--hl-text);
	font-size: 12px;
	overflow: hidden;
	white-space: nowrap;
	text-overflow: ellipsis;
	cursor: pointer;

	.num { font-size: 10px; color: var(--hl-muted); }
}

.plan .scroll { position: relative; }

.hours { position: relative; }

.hour {
	position: absolute;
	left: 0;
	right: 0;
	display: flex;
	align-items: center;
	gap: 6px;

	span:first-child { flex: none; width: 40px; transform: translateY(-7px); font-family: 'Righteous', sans-serif; font-size: 11px; color: var(--hl-muted); }
	span:last-child { flex: 1; height: 1px; background: var(--hl-line); }
}

.planItem {
	position: absolute;
	left: 46px;
	right: 4px;
	box-sizing: border-box;
	padding: 4px 10px;
	border: 1px solid var(--hl-line2);
	border-radius: 10px;
	background: var(--hl-accent-soft);
	color: var(--hl-text);
	text-align: left;
	display: flex;
	flex-direction: column;
	justify-content: center;
	overflow: hidden;
	cursor: pointer;

	.num { font-size: 11px; opacity: 0.8; }
	b { font-size: 13px; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }

	&[data-state='next'] { border-color: var(--hl-accent); background: var(--hl-accent); color: var(--hl-on-accent); }
	&[data-state='past'] { border-color: var(--hl-line); background: var(--hl-panel2); color: var(--hl-muted); }
}

.nowLine {
	position: absolute;
	left: 40px;
	right: 0;
	z-index: 2;
	display: flex;
	align-items: center;
	pointer-events: none;

	span:first-child { width: 9px; height: 9px; margin-left: -4px; border-radius: 999px; background: var(--hl-accent); }
	span:last-child { flex: 1; height: 2px; background: var(--hl-accent); }
}

// 集中（PC）
.focus {
	flex-direction: row;
	align-items: center;
	gap: 16px;
	padding: 12px 16px;
}

.timerRing {
	position: relative;
	flex: none;
	width: 104px;
	height: 104px;

	span { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; font-family: 'Righteous', sans-serif; font-size: 24px; }
}

.timerArc { transition: stroke-dashoffset 1s linear; }

.focusBody { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 10px; }

.modes {
	display: grid;
	grid-template-columns: repeat(2, minmax(0, 1fr));
	gap: 4px;
	padding: 3px;
	border-radius: 12px;
	background: var(--hl-bg);
}

.mode {
	height: 30px;
	border: 0;
	border-radius: 9px;
	background: transparent;
	color: var(--hl-muted);
	font-size: 12px;
	cursor: pointer;
	transition: background-color 0.3s, color 0.3s;

	&[aria-pressed='true'] { background: var(--hl-panel2); color: var(--hl-text); font-weight: 700; }
}

.primary {
	height: 40px;
	border: 0;
	border-radius: 12px;
	background: var(--hl-accent);
	color: var(--hl-on-accent);
	font-family: 'Righteous', sans-serif !important;
	font-size: 15px;
	letter-spacing: 0.04em;
	cursor: pointer;
}

// 段階⑥：Focus の時間（集中 15・25・45・60分／休憩 5・10・15・20分）と、集中が終わったときの「Hatady に記録しますか？」
.focusSettings { display: flex; flex-direction: column; gap: 4px; }
.focusLengthLabel { font-size: 11px; line-height: 1.2; color: var(--hl-muted); }

.focusLengths {
	display: grid;
	grid-template-columns: repeat(4, minmax(0, 1fr));
	gap: 4px;
	padding: 3px;
	border-radius: 12px;
	background: var(--hl-bg);

	// 旗鯖fork(2026-11-29): PC の5列では1つが 29px ほどしか無く、ボタンの余白で「15／分」と2行に折れていた。余白を無くして1行に収める
	.mode { padding: 0; white-space: nowrap; }
	.mode:disabled { opacity: 0.45; cursor: default; }
}

.focusDone { gap: 8px; border-color: var(--hl-accent); }
.focusDoneTitle { margin: 0; font-size: 14px; font-weight: 700; }
.focusDoneAsk { margin: 0; font-size: 13px; color: var(--hl-sub); }
.focusDoneActions { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
.focusDoneActions .primary { border-radius: 999px; font-family: inherit !important; font-size: 13px; font-weight: 700; letter-spacing: 0; }

.secondary {
	height: 40px;
	border: 1px solid var(--hl-line2);
	border-radius: 999px;
	background: transparent;
	color: var(--hl-text);
	font-size: 13px;
	cursor: pointer;
}

// 旗鯖fork(2026-11-29): Teleport でカードを差し込む入れ物。箱を作らないので、カードはそのまま列の中の1枚として並ぶ
.slotBody { display: contents; }

// 画面で並べ替える（2026-11-29 からカード1枚ずつ）。カードの枠は HataskHomeSlot。列は落とす場所なので、うすく塗る
.main[data-editing] > .col {
	border-radius: 22px;
	background: color-mix(in srgb, var(--hl-accent-soft) 45%, transparent);
}

// 列のいちばん下へ落とすときの線
.main[data-editing] > .col[data-drop-target]::after {
	content: '';
	flex: none;
	height: 4px;
	border-radius: 999px;
	background: var(--hl-accent);
}

.slotPlaceholder { margin: 0; padding: 10px 12px; border-radius: 14px; background: var(--hl-panel); color: var(--hl-muted); font-size: 12px; line-height: 1.5; }

.editBar {
	position: sticky;
	bottom: 22px;
	z-index: 5;
	width: fit-content;
	max-width: calc(100% - 32px);
	margin: 18px auto 0;
	display: flex;
	align-items: center;
	gap: 14px;
	padding: 8px 8px 8px 20px;
	border-radius: 999px;
	background: var(--hl-panel);
	border: 1px solid var(--hl-accent);
	box-shadow: 0 16px 40px rgb(0 0 0 / 35%);
	font-size: 14px;

	.primary { padding: 0 18px; border-radius: 999px; font-family: inherit !important; font-size: 14px; font-weight: 700; letter-spacing: 0; }
	.secondary { flex: none; padding: 0 16px; white-space: nowrap; }
	.secondary:disabled { opacity: 0.45; cursor: default; }
}

// ToDo
.todoCard { gap: 10px; padding: 14px 16px 6px; }

.root[data-layout='mobile'] .todoCard { gap: 0; padding: 12px 16px 4px; }

.todayRing {
	display: flex;
	align-items: center;
	gap: 6px;
	font-family: 'Righteous', sans-serif;
	font-size: 12px;
	color: var(--hl-muted);
}

.addForm { display: flex; gap: 8px; }

.addButton {
	flex: none;
	width: 42px;
	height: 42px;
	padding: 0;
	border: 0;
	border-radius: 12px;
	background: var(--hl-accent);
	color: var(--hl-on-accent);
	display: flex;
	align-items: center;
	justify-content: center;
	cursor: pointer;
}

.folders {
	display: flex;
	flex-wrap: wrap;
	gap: 6px;

	.root[data-layout='mobile'] & { padding: 10px 0 8px; }
}

.folder {
	height: 32px;
	padding: 0 12px;
	border: 1px solid var(--hl-line);
	border-radius: 999px;
	background: transparent;
	color: var(--hl-muted);
	display: flex;
	align-items: center;
	gap: 6px;
	font-size: 12px;
	cursor: pointer;

	.num { opacity: 0.7; }

	&[aria-pressed='true'] { border-color: var(--hl-text); background: var(--hl-panel2); color: var(--hl-text); font-weight: 700; }
}

.sections { display: flex; flex-direction: column; }

.sectionHead {
	width: 100%;
	height: 34px;
	padding: 0;
	border: 0;
	background: transparent;
	color: var(--hl-muted);
	display: flex;
	align-items: center;
	gap: 8px;
	font-family: 'Righteous', sans-serif !important;
	font-size: 12px;
	letter-spacing: 0.08em;
	cursor: pointer;
}

.chev { transition: transform 0.4s $ease; }
.chev[data-open='true'] { transform: rotate(90deg); }
.moreButton .chev[data-open='true'] { transform: rotate(180deg); }

.sectionCount {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	box-sizing: border-box;
	min-width: 18px;
	height: 18px;
	padding: 0 4px;
	border: 1.5px solid var(--hl-line2);
	border-radius: 999px;
	color: var(--hl-sub);
	font-size: 10px;
	letter-spacing: 0;
}

.sectionRule { flex: 1; height: 1px; background: var(--hl-line); }

.todoRow {
	display: flex;
	align-items: center;
	gap: 8px;
	min-height: 50px;
	border-bottom: 1px solid var(--hl-line);

	.root[data-layout='mobile'] & { min-height: 48px; border-top: 1px solid var(--hl-line); border-bottom: 0; }
}

.check {
	flex: none;
	width: 44px;
	height: 44px;
	margin-left: -12px;
	padding: 0;
	border: 0;
	background: transparent;
	display: flex;
	align-items: center;
	justify-content: center;
	cursor: pointer;

	&:disabled { cursor: default; }
}

.box {
	box-sizing: border-box;
	width: 21px;
	height: 21px;
	border: 2px solid var(--hl-line2);
	border-radius: 7px;
	color: transparent;
	display: flex;
	align-items: center;
	justify-content: center;
	transition: background-color 0.3s, border-color 0.3s;

	svg { transform: scale(0.4); transition: transform 0.35s $ease; }

	&[data-done='true'] {
		border-color: var(--hl-accent);
		background: var(--hl-accent);
		color: var(--hl-on-accent);

		svg { transform: scale(1); }
	}

	.root[data-layout='mobile'] & { width: 22px; height: 22px; }
}

.todoCopy { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 1px; }

.todoText {
	min-width: 0;
	font-size: 14px;
	overflow: hidden;
	white-space: nowrap;
	text-overflow: ellipsis;
	transition: color 0.3s, opacity 0.3s;

	&[data-done='true'] { color: var(--hl-muted); opacity: 0.8; text-decoration: line-through; }
	.root[data-layout='mobile'] & { flex: 1; }
}

.todoMeta {
	display: flex;
	align-items: center;
	gap: 6px;
	font-size: 11px;
	color: var(--hl-muted);
}

.folderDot { width: 6px; height: 6px; border-radius: 999px; }

.sub { display: inline-flex; align-items: center; gap: 3px; }

.due {
	flex: none;
	font-size: 12px;
	color: var(--hl-muted);
	white-space: nowrap;

	&[data-overdue='true'] { color: var(--hl-accent); }
}

.skipBtn {
	flex: none;
	width: 32px;
	height: 32px;
	margin-right: -6px;
	padding: 0;
	border: 0;
	border-radius: 999px;
	background: transparent;
	color: var(--hl-muted);
	display: flex;
	align-items: center;
	justify-content: center;
	cursor: pointer;
	transition: background-color 0.2s, color 0.2s;

	&:hover {
		background: var(--hl-line);
		color: var(--hl-accent);
	}

	&:disabled {
		opacity: 0.4;
		cursor: default;
	}
}

.undo {
	display: flex;
	align-items: center;
	gap: 10px;
	margin: 0 -6px 4px;
	padding: 8px 8px 8px 12px;
	border-radius: 14px;
	background: var(--hl-accent);
	color: var(--hl-on-accent);

	span { flex: 1; font-size: 13px; font-weight: 700; }

	.root[data-layout='mobile'] & { margin: 6px -8px 10px; }
}

.restore {
	height: 32px;
	padding: 0 14px;
	border: 0;
	border-radius: 999px;
	background: var(--hl-accent);
	color: var(--hl-on-accent);
	font-size: 12px;
	font-weight: 700;
	cursor: pointer;
}

// Now Feeling
.feeling { gap: 8px; }

.root[data-layout='mobile'] .feeling { gap: 10px; padding: 12px 14px 14px; }

.moods {
	// 旗鯖fork(2026-11-26 利用者の指摘): 左右が狭いと「とてもつらい」などの文字が隣の札にはみ出す。列の幅を見て、狭いときは絵だけにする
	container: hatask-moods / inline-size;
	display: grid;
	grid-template-columns: repeat(5, minmax(0, 1fr));
	gap: 5px;

	.root[data-layout='mobile'] & { gap: 6px; }
}

// 「とてもつらい」（6文字）が札に収まる幅：PC は 10px の字で 1枚 64px → 列 340px、スマホの並びは 10.5px で 1枚 69px → 列 370px
@container hatask-moods (max-width: 339px) {
	.mood span { display: none; }
}

@container hatask-moods (max-width: 369px) {
	.root[data-layout='mobile'] .mood span { display: none; }
}

.mood {
	height: 54px;
	padding: 3px 1px;
	border: 1px solid var(--hl-line);
	border-radius: 11px;
	background: var(--hl-panel2);
	color: var(--hl-sub);
	display: flex;
	flex-direction: column;
	align-items: center;
	justify-content: center;
	gap: 2px;
	cursor: pointer;

	span { font-size: 10px; white-space: nowrap; }

	&[aria-pressed='true'] { border-color: var(--hl-accent); background: var(--hl-accent-soft); color: var(--hl-text); }

	.root[data-layout='mobile'] & { height: 60px; padding: 4px 2px; border-radius: 12px; gap: 3px; }
	.root[data-layout='mobile'] & span { font-size: 10.5px; }
}

.week {
	display: grid;
	grid-template-columns: repeat(7, minmax(0, 1fr));
	gap: 4px;
	padding-top: 2px;
}

.day {
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: 3px;
	font-size: 10px;
	color: var(--hl-muted);
}

.bar {
	display: block;
	box-sizing: border-box;
	width: 100%;
	height: 18px;
	border-radius: 6px;
	transition: background-color 0.5s;

	&[data-empty='true'] { border: 1px dashed var(--hl-line2); }
}

// Flowers
.flowerCard { flex-direction: row; align-items: center; gap: 12px; }

.flowerRing {
	--progress: 0%;
	flex: none;
	box-sizing: border-box;
	width: 86px;
	height: 86px;
	padding: 5px;
	border: 0;
	border-radius: 999px;
	background: conic-gradient(var(--hl-accent) var(--progress), var(--hl-line) 0);
	cursor: pointer;

	> span {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 100%;
		height: 100%;
		overflow: hidden;
		border-radius: 999px;
		background: var(--hl-panel);
	}

	img, svg { width: 72%; height: 72%; object-fit: contain; }
}

.flowerRingLarge { width: 74px; height: 74px; }

.flowerBody { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 6px; }

.flowerHead { display: flex; align-items: baseline; justify-content: space-between; .num { font-size: 12px; } }

.flowerName {
	margin: 0;
	font-size: 15px;
	font-weight: 700;
	overflow: hidden;
	white-space: nowrap;
	text-overflow: ellipsis;

	.root[data-layout='mobile'] & { max-width: 100%; font-size: 14px; .num { font-size: 12px; } }
}

.flowerFacts {
	display: flex;
	gap: 10px;
	font-size: 11px;
	color: var(--hl-muted);

	span { display: flex; align-items: center; gap: 4px; }
	b { color: var(--hl-text); }
}

/* 旗鯖fork: 咲ききった花の「Harvest」。水やりより目立たせる */
.harvest { border-color: var(--hl-accent) !important; background: var(--hl-accent) !important; color: var(--hl-on-accent) !important; }

.water {
	height: 36px;
	border: 1px solid var(--hl-line2);
	border-radius: 10px;
	background: var(--hl-panel2);
	color: var(--hl-text);
	font-family: 'Righteous', sans-serif !important;
	font-size: 13px;
	display: flex;
	align-items: center;
	justify-content: center;
	gap: 6px;
	cursor: pointer;

	.root[data-layout='mobile'] & { height: 40px; border-radius: 12px; font-size: 14px; }
}

.wide { align-self: stretch; }

// Meal
.mealCard { gap: 8px; }

.mealRow {
	box-sizing: border-box;
	width: 100%;
	height: 40px;
	padding: 0 12px;
	border: 1px dashed var(--hl-line2);
	border-radius: 12px;
	background: transparent;
	color: var(--hl-muted);
	display: flex;
	align-items: center;
	gap: 8px;
	cursor: pointer;
	transition: background-color 0.3s, border-color 0.3s;

	> svg { flex: none; }

	&[aria-pressed='true'] { border-style: solid; background: var(--hl-panel2); color: var(--hl-text); }
}

.mealRowMobile { justify-content: space-between; }

.mealEn {
	flex: none;
	width: 58px;
	font-family: 'Righteous', sans-serif;
	font-size: 12px;
	letter-spacing: 0.04em;
	text-align: left;

	.mealRowMobile & { width: auto; font-size: 13px; }
}

.mealNote {
	flex: 1;
	min-width: 0;
	font-size: 12px;
	text-align: left;
	overflow: hidden;
	white-space: nowrap;
	text-overflow: ellipsis;

	.mealRowMobile & { flex: 0 1 auto; text-align: right; opacity: 0.85; }
}

.recipe {
	box-sizing: border-box;
	width: 100%;
	margin-top: auto;
	display: flex;
	align-items: center;
	gap: 10px;
	padding: 10px;
	border: 0;
	border-radius: 14px;
	background: var(--hl-accent-soft);
	color: var(--hl-text);
	text-align: left;
	cursor: pointer;

	.num { font-size: 12px; }
}

.recipeIcon {
	width: 40px;
	height: 40px;
	flex: none;
	border-radius: 12px;
	background: var(--hl-panel);
	color: var(--hl-accent);
	display: flex;
	align-items: center;
	justify-content: center;
}

.recipeCopy {
	flex: 1;
	min-width: 0;
	display: flex;
	flex-direction: column;

	small { font-family: 'Righteous', sans-serif; font-size: 11px; letter-spacing: 0.06em; color: var(--hl-accent); }
	b { font-size: 13px; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
}

// スマホの Flowers / Meal の2枚
.pair {
	display: grid;
	grid-template-columns: repeat(2, minmax(0, 1fr));
	gap: 12px;

	// 段階⑥：片方を非表示にしたときは1枚を幅いっぱいに
	&[data-single] { grid-template-columns: minmax(0, 1fr); }
}

.mini { gap: 8px; padding: 14px; }
.center { align-items: center; }
.start { align-self: flex-start; }

// 押し込み・出てくる動きは、アニメーションの設定と「視差効果を減らす」で止める。
.press {
	transition: transform 0.18s $ease, background-color 0.25s, color 0.25s, border-color 0.25s, opacity 0.25s;

	&:hover { opacity: 0.92; }

	.root[data-motion='true'] &:active { transform: scale(0.95); }
}

button.press:disabled { opacity: 0.5; cursor: default; }

.root[data-motion='true'] {
	.rise { animation: hgRise 0.72s $ease both; }
	.fadeIn { animation: hgFade 0.5s $ease both; }
	.dropIn { animation: hgDrop 0.5s $ease both; }
	.ring { animation: hgRing 0.6s $ease both; }
	.popIcon { animation: hgPop 0.38s $ease; }
	.thanks { animation: hgSettle 0.45s $ease both; }
	.settle { animation: hgSettle 0.45s $ease both; }
	.mood[aria-pressed='true'], .choice[aria-pressed='true'] { animation: hgPop 0.38s $ease; }
}

.root[data-motion='false'] {
	.card, .press, .tile, .collapse, .chev, .bar, .box, .box svg, .segmentPill, .segmentButton, .mode, .mealRow, .todoText, .timerArc { transition: none; }
}

@keyframes hgRise { from { opacity: 0; transform: translateY(16px); } to { opacity: 1; transform: none; } }
@keyframes hgFade { from { opacity: 0; } to { opacity: 1; } }
@keyframes hgDrop { from { opacity: 0; transform: translateY(-12px) scale(0.98); } to { opacity: 1; transform: none; } }
@keyframes hgRing { from { opacity: 0; transform: scale(0.6); } to { opacity: 1; transform: none; } }
@keyframes hgPop { 0% { transform: scale(1); } 40% { transform: scale(1.18); } 100% { transform: scale(1); } }
@keyframes hgSettle { from { opacity: 0; transform: scale(0.96); filter: blur(2px); } to { opacity: 1; transform: none; filter: blur(0); } }

@media (prefers-reduced-motion: reduce) {
	.rise, .fadeIn, .dropIn, .ring, .popIcon, .thanks, .mood, .choice { animation: none !important; }
}
</style>
