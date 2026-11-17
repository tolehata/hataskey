<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork: Hatask リデザインの新しいホーム。PC は4カラムを1画面に収め、スマホは1列。
見た目の正本はキャンバス「HataGoes ホーム リデザイン」（HataskPC / HataskHome）。
記録の保存・画面の移動は親（pages/hatask.vue）が actions で受け持つ。上の見出しとタブの入れ物はシェル（段階6.5）。
-->
<template>
<div ref="rootEl" :class="$style.root" class="hg-new-home" :data-layout="layout" :data-motion="String(motion)" :style="rootStyle">
	<div :class="layout === 'desktop' ? $style.main : $style.stack">
		<!-- PC 1列目・スマホの先頭: 日付カード -->
		<section :class="$style.col" aria-label="Today">
			<div :class="[$style.today, $style.rise]">
				<div :class="$style.todayBg" aria-hidden="true">
					<img v-if="headerUrl" :class="$style.todayImg" :src="headerUrl" alt="" decoding="async">
					<template v-else><span :class="$style.blobA"></span><span :class="$style.blobB"></span></template>
					<span :class="$style.todayVeil"></span>
				</div>
				<div :class="$style.todayHead">
					<div :class="$style.todayDate">
						<p><span :class="$style.dateNum">{{ header.date }}</span><span :class="$style.dow">{{ header.dow }}</span></p>
						<span :class="$style.clock">{{ header.clock }}</span>
					</div>
					<span v-if="mascotUrl" :class="$style.ring"><img :class="$style.mascot" :src="mascotUrl" alt="マスコット" decoding="async"></span>
				</div>
				<template v-if="layout === 'desktop'">
					<button v-if="next" type="button" :class="[$style.nextRow, $style.press]" @click="actions.openEvent(next.id)">
						<span :class="$style.nextCopy"><span :class="$style.kicker">Next Task</span><b>{{ next.time ? `${next.time} ` : '' }}{{ next.title }}</b></span>
						<span :class="$style.until">{{ next.until }}</span>
					</button>
					<div v-else :class="[$style.nextRow, $style.nextEmpty]">
						<span :class="$style.nextCopy"><span :class="$style.kicker">Next Task</span><span :class="$style.mincho">{{ showEvents ? known.planner || loading ? '今日はまっさら。' : '読み込めませんでした。' : '予定は表示しない設定です。' }}</span></span>
						<button v-if="showEvents" type="button" :class="[$style.softButton, $style.press]" aria-label="予定を入れる" title="予定を入れる" :disabled="readOnly" @click="actions.createEvent()"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg></button>
					</div>
				</template>
				<template v-else>
					<div :class="$style.rule"></div>
					<div :class="$style.mobileNext">
						<div :class="$style.nextCopy">
							<h2 :class="[$style.title, $style.muted]">Next Task</h2>
							<button v-if="next" type="button" :class="$style.nextEvent" @click="actions.openEvent(next.id)"><small>{{ next.time ? `${next.time} ・ ${next.until}` : next.until }}</small><span>{{ next.title }}</span></button>
							<p v-else :class="$style.mincho">{{ showEvents ? known.planner || loading ? '今日はまっさら。' : '読み込めませんでした。' : '予定は表示しない設定です。' }}</p>
						</div>
						<button v-if="showEvents" type="button" :class="[$style.softButton, $style.press]" aria-label="予定を入れる" title="予定を入れる" :disabled="readOnly" @click="actions.createEvent()"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg></button>
					</div>
				</template>
			</div>

			<template v-if="layout === 'mobile'">
				<div v-if="rsvpRows.length" :class="[$style.card, $style.rise, $style.list]" :style="delay(1)">
					<h2 :class="$style.title">Invitations<span :class="[$style.circ, $style.circAccent]">{{ rsvpPending }}</span></h2>
					<div v-for="row in rsvpRows" :key="row.eventId" :class="$style.collapse" :data-open="row.phase !== 'leaving'">
						<div>
							<div v-if="row.phase" :class="$style.thanks" role="status"><svg :class="$style.popIcon" width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2.5a9.5 9.5 0 1 0 0 19a9.5 9.5 0 0 0 0-19zm-1.2 13.2l-3.5-3.5 1.4-1.4 2.1 2.1 4.9-4.9 1.4 1.4z"/></svg>Thanks!</div>
							<div v-else :class="$style.rsvp">
								<div :class="$style.rsvpHead"><b>{{ row.title }}</b><span :class="$style.num">{{ row.dateLabel }}</span></div>
								<div role="group" :aria-label="`${row.title}への返事`" :class="$style.rsvpChoices">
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
				<div v-if="showEvents" :class="[$style.card, $style.rise, $style.weekStrip]" :style="delay(3)" role="group" aria-label="今週">
					<button v-for="day in weekStrip" :key="day.key" type="button" :class="[$style.weekDay, $style.press]" :aria-current="day.today ? 'date' : undefined" :aria-label="`${day.num}日を開く`" @click="actions.openDate(day.key)">
						<span :class="$style.weekDow">{{ day.dow }}</span><span :class="$style.weekNum">{{ day.num }}</span><span :class="$style.weekDot" :data-on="day.hasEvent"></span>
					</button>
				</div>
				<div :class="[$style.card, $style.rise, $style.apps]" :style="delay(4)">
					<div :class="$style.head"><h2 :class="$style.title">Hatask App</h2><button type="button" :class="[$style.all, $style.press]" @click="actions.navigate('hataskapps')">ALL</button></div>
					<div :class="$style.appGrid">
						<button v-for="app in hataskApps" :key="app.id" type="button" :class="$style.tile" :title="app.label" @click="actions.openApp(app.id)">
							<span :class="$style.tileIcon"><HataFeatureIcon :feature="app.feature" :size="48" mode="theme"/><span v-if="app.count" :class="$style.badge">{{ app.count }}</span><span v-if="app.isNew" :class="[$style.badge, $style.newBadge]">NEW</span></span>
							<span :class="$style.tileLabel">{{ app.label }}</span>
						</button>
					</div>
				</div>
			</template>

			<template v-else>
				<div :class="[$style.card, $style.rise, $style.month]" :style="delay(1)">
					<div :class="$style.head">
						<h2 :class="[$style.title, $style.small]">{{ month.title }}</h2>
						<span :class="$style.monthNav">
							<button type="button" :class="[$style.smallIcon, $style.press]" aria-label="前の月" @click="moveMonth(-1)"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 6l-6 6 6 6"/></svg></button>
							<button type="button" :class="[$style.smallIcon, $style.press]" aria-label="次の月" @click="moveMonth(1)"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg></button>
						</span>
					</div>
					<div :class="$style.monthGrid">
						<span v-for="dow in month.dows" :key="dow" :class="$style.monthDow">{{ dow }}</span>
						<button v-for="cell in month.cells" :key="cell.key" type="button" :class="[$style.monthCell, $style.press]" :data-in="cell.inMonth" :data-weekend="cell.weekend" :aria-current="cell.today ? 'date' : undefined" :aria-label="`${cell.key}を開く`" @click="actions.openDate(cell.key)"><span>{{ cell.n }}</span><span :class="$style.monthDot" :data-on="cell.hasEvent"></span></button>
					</div>
				</div>
				<div :class="[$style.card, $style.rise, $style.stats]" :style="delay(2)">
					<h2 :class="[$style.title, $style.small]">This Week</h2>
					<div :class="$style.statGrid">
						<button v-for="stat in stats" :key="stat.id" type="button" :class="[$style.stat, $style.press]" @click="actions.navigate(STAT_TABS[stat.id])"><span :class="$style.statValue">{{ stat.value }}</span><span :class="$style.statUnit">{{ stat.unit }}</span><span :class="$style.statLabel">{{ stat.label }}</span></button>
					</div>
				</div>
				<div :class="[$style.card, $style.rise, $style.apps, $style.grow]" :style="delay(3)">
					<div :class="$style.appHead">
						<div role="group" aria-label="アプリの種類" :class="$style.segment">
							<span :class="$style.segmentPill" :data-tab="appTab" aria-hidden="true"></span>
							<button type="button" :class="$style.segmentButton" :aria-pressed="appTab === 'hatask'" @click="appTab = 'hatask'">Hatask App</button>
							<button type="button" :class="$style.segmentButton" :aria-pressed="appTab === 'tools'" @click="appTab = 'tools'">Hataskey App</button>
						</div>
						<button type="button" :class="[$style.all, $style.press]" @click="actions.navigate(appTab === 'hatask' ? 'hataskapps' : 'apps')">ALL</button>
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
		<section v-if="layout === 'desktop'" :class="$style.col" aria-label="今日の時間割">
			<div :class="[$style.card, $style.rise, $style.grow, $style.plan]" :style="delay(1)">
				<div :class="$style.head"><h2 :class="[$style.title, $style.large]">Today's Plan<span :class="$style.circ">{{ known.planner ? plan.count : '—' }}</span></h2><button type="button" :class="[$style.iconButton, $style.edge, $style.press]" aria-label="予定を足す" title="予定を足す" :disabled="readOnly || !showEvents" @click="actions.createEvent()"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg></button></div>
				<p v-if="!showEvents" :class="$style.state">予定は表示しない設定です。</p>
				<p v-else-if="!known.planner && !loading" :class="$style.state" role="alert">読み込めませんでした。</p>
				<div v-if="showEvents && plan.allDay.length" :class="$style.allDay">
					<button v-for="event in plan.allDay" :key="event.id" type="button" :class="[$style.allDayItem, $style.press]" @click="actions.openEvent(event.id)"><span :class="$style.num">ALL DAY</span>{{ event.title }}</button>
				</div>
				<div v-if="showEvents" ref="planScrollEl" :class="$style.scroll">
					<div :class="$style.hours" :style="{ height: `${24 * HTN_HOUR_PX + 16}px` }">
						<div v-for="hour in 24" :key="hour" :class="$style.hour" :style="{ top: `${(hour - 1) * HTN_HOUR_PX + 8}px` }"><span>{{ `${String(hour - 1).padStart(2, '0')}:00` }}</span><span></span></div>
						<button v-for="item in plan.items" :key="item.id" type="button" :class="[$style.planItem, $style.press]" :data-state="item.state" :style="{ top: `${item.top}px`, height: `${item.height}px` }" @click="actions.openEvent(item.id)"><span :class="$style.num">{{ item.time }}</span><b>{{ item.title }}</b></button>
						<div :class="$style.nowLine" :style="{ top: `${plan.nowTop}px` }" role="img" :aria-label="`いま ${header.clock}`"><span></span><span></span></div>
					</div>
				</div>
			</div>

			<div v-if="rsvpRows.length" :class="[$style.card, $style.rise, $style.list]" :style="delay(2)">
				<h2 :class="$style.title">Invitations<span :class="[$style.circ, $style.circAccent]">{{ rsvpPending }}</span></h2>
				<div v-for="row in rsvpRows" :key="row.eventId" :class="$style.collapse" :data-open="row.phase !== 'leaving'">
					<div>
						<div v-if="row.phase" :class="[$style.thanks, $style.thanksSmall]" role="status"><svg :class="$style.popIcon" width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2.5a9.5 9.5 0 1 0 0 19a9.5 9.5 0 0 0 0-19zm-1.2 13.2l-3.5-3.5 1.4-1.4 2.1 2.1 4.9-4.9 1.4 1.4z"/></svg>Thanks!</div>
						<div v-else :class="$style.rsvpRow">
							<div :class="$style.rsvpCopy"><b>{{ row.title }}</b><small><span :class="$style.num">{{ row.dateLabel }}</span><template v-if="row.host"> ・ {{ row.host }}</template></small></div>
							<div role="group" :aria-label="`${row.title}への返事`" :class="$style.rsvpChoicesRow">
								<button v-for="choice in RSVP_CHOICES" :key="choice.id" type="button" :class="[$style.choice, $style.choiceSmall, $style.press]" :data-kind="choice.id" :aria-pressed="row.myStatus === choice.id" :disabled="readOnly || rsvpBusy.includes(row.eventId)" @click="answerRsvp(row, choice.id)">{{ choice.label }}</button>
							</div>
						</div>
					</div>
				</div>
			</div>

			<div :class="[$style.card, $style.rise, $style.focus]" :style="delay(3)">
				<div :class="$style.timerRing">
					<svg width="104" height="104" viewBox="0 0 104 104" fill="none" aria-hidden="true"><circle cx="52" cy="52" r="46" stroke="var(--hl-line)" stroke-width="6"/><circle cx="52" cy="52" r="46" stroke="var(--hl-accent)" stroke-width="6" stroke-linecap="round" stroke-dasharray="289" :stroke-dashoffset="timerOffset" transform="rotate(-90 52 52)" :class="$style.timerArc"/></svg>
					<span role="timer" aria-live="off">{{ timerText }}</span>
				</div>
				<div :class="$style.focusBody">
					<h2 :class="[$style.title, $style.large]">Focus</h2>
					<div role="group" aria-label="モード" :class="$style.modes">
						<button type="button" :class="$style.mode" :aria-pressed="timer.mode === 'focus'" @click="chooseTimerMode('focus')">集中</button>
						<button type="button" :class="$style.mode" :aria-pressed="timer.mode === 'break'" @click="chooseTimerMode('break')">休憩</button>
					</div>
					<button type="button" :class="[$style.primary, $style.press]" @click="toggleTimer">{{ timerAction }}</button>
				</div>
			</div>
		</section>

		<!-- PC 3列目・スマホの中ほど: ToDo -->
		<section :class="$style.col" aria-label="Hatask ToDo">
			<div :class="[$style.card, $style.rise, $style.todoCard, layout === 'desktop' ? $style.grow : undefined]" :style="delay(layout === 'desktop' ? 1 : 5)">
				<div :class="$style.head">
					<h2 :class="[$style.title, layout === 'desktop' ? $style.large : undefined, $style.fill]">Hatask ToDo<span :class="$style.circ">{{ known.planner ? openCount : '—' }}</span></h2>
					<span v-if="layout === 'desktop' && known.planner" :class="$style.todayRing" role="img" :aria-label="`今日のToDo ${progress.total}件のうち${progress.done}件完了`"><svg width="22" height="22" viewBox="0 0 22 22" fill="none" aria-hidden="true"><circle cx="11" cy="11" r="8.5" stroke="var(--hl-line)" stroke-width="3"/><circle cx="11" cy="11" r="8.5" stroke="var(--hl-accent)" stroke-width="3" stroke-linecap="round" stroke-dasharray="53.4" :stroke-dashoffset="Math.round(53.4 * (1 - (progress.total ? progress.done / progress.total : 0)))" transform="rotate(-90 11 11)"/></svg>{{ progress.done }}/{{ progress.total }}</span>
					<button type="button" :class="[$style.all, $style.press]" @click="actions.navigate('todo')">ALL</button>
				</div>
				<form v-if="layout === 'desktop'" :class="$style.addForm" @submit.prevent="submitTodo">
					<label for="htn-new-todo" :class="$style.srOnly">ToDoを足す</label>
					<input id="htn-new-todo" v-model="draft" :class="$style.input" placeholder="ToDoを足す" maxlength="500" :disabled="readOnly || !known.planner" autocomplete="off">
					<button type="submit" :class="[$style.addButton, $style.press]" aria-label="追加" :disabled="readOnly || !known.planner || !draft.trim() || adding"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg></button>
				</form>
				<p v-if="!known.planner && !loading" :class="$style.state" role="alert">読み込めませんでした。</p>
				<div v-if="folderChips.length > 1" role="group" aria-label="フォルダ" :class="$style.folders">
					<button v-for="chip in folderChips" :key="chip.id" type="button" :class="[$style.folder, $style.press]" :aria-pressed="folder === chip.id" @click="folder = chip.id">{{ chip.label }}<span v-if="layout === 'desktop'" :class="$style.num">{{ chip.count }}</span></button>
				</div>
				<div v-if="layout === 'desktop'" :class="[$style.scroll, $style.sections]">
					<div v-for="section in sections" :key="section.id" :class="$style.section">
						<button type="button" :class="[$style.sectionHead, $style.press]" :aria-expanded="openSections[section.id]" @click="openSections[section.id] = !openSections[section.id]">
							<svg :class="$style.chev" :data-open="openSections[section.id]" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>{{ section.title }}<span :class="$style.sectionCount">{{ section.items.length }}</span><span :class="$style.sectionRule"></span>
						</button>
						<div :class="$style.collapse" :data-open="openSections[section.id]">
							<div>
								<div v-for="row in section.items" :key="row.id" :class="[$style.todoRow, $style.fadeIn]">
									<button type="button" role="checkbox" :class="[$style.check, $style.press]" :aria-checked="row.done" :aria-label="row.title" :disabled="readOnly || busyTodos.includes(row.id)" @click="toggleTodo(row)"><span :class="$style.box" :data-done="row.done"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7"/></svg></span></button>
									<span :class="$style.todoCopy"><span :class="$style.todoText" :data-done="row.done">{{ row.title }}</span><span v-if="row.folderLabel || row.sub" :class="$style.todoMeta"><template v-if="row.folderLabel"><span :class="$style.folderDot" :style="{ background: row.folderColor ?? 'var(--hl-line2)' }"></span>{{ row.folderLabel }}</template><span v-if="row.sub" :class="[$style.sub, $style.num]"><svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6 4v10a4 4 0 0 0 4 4h8M14 14l4 4-4 4"/></svg>{{ row.sub }}</span></span></span>
									<svg v-if="row.flag" width="15" height="15" viewBox="0 0 24 24" fill="var(--hl-accent)" role="img" aria-label="大事"><path d="M6 3v18M7 4h11l-2.5 4L18 12H7z"/></svg>
									<span :class="[$style.due, $style.num]" :data-overdue="row.overdue">{{ row.due }}</span>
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
					</div>
				</template>
				<div v-if="undoCount > 0" :class="[$style.undo, $style.dropIn]" role="status">
					<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2.5a9.5 9.5 0 1 0 0 19a9.5 9.5 0 0 0 0-19zm-1.2 13.2l-3.5-3.5 1.4-1.4 2.1 2.1 4.9-4.9 1.4 1.4z"/></svg>
					<span>{{ undoCount }}件完了</span>
					<button type="button" :class="[$style.restore, $style.press]" :disabled="readOnly || undoing" @click="undo">復元</button>
				</div>
			</div>
		</section>

		<!-- PC 4列目・スマホの後半: きろく -->
		<section :class="$style.col" aria-label="きろく">
			<div :class="[$style.card, $style.rise, $style.feeling]" :style="delay(layout === 'desktop' ? 1 : 6)">
				<div :class="$style.head"><h2 :class="[$style.title, layout === 'desktop' ? $style.small : undefined]">Now Feeling</h2><button type="button" :class="[$style.iconButton, $style.edge, $style.press]" aria-label="ふり返る" title="ふり返る" @click="actions.navigate('mood')"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg></button></div>
				<p v-if="!known.moods && !loading" :class="$style.state" role="alert">読み込めませんでした。</p>
				<div :class="$style.moods">
					<button v-for="mood in HATA_MOODS" :key="mood.level" type="button" :class="[$style.mood, $style.press]" :aria-label="`きもちを${mood.label}で記録`" :aria-pressed="todayMood === mood.level" :disabled="readOnly || !known.moods || moodBusy" @click="recordMood(mood.level)">
						<svg :width="layout === 'desktop' ? 22 : 24" :height="layout === 'desktop' ? 22 : 24" viewBox="0 0 28 28" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" aria-hidden="true"><circle cx="14" cy="14" r="11"/><circle cx="10" cy="11.5" r="0.9" fill="currentColor"/><circle cx="18" cy="11.5" r="0.9" fill="currentColor"/><path :d="mood.mouth"/></svg>
						<span>{{ mood.label }}</span>
					</button>
				</div>
				<template v-if="layout === 'desktop'">
					<label for="htn-mood-note" :class="$style.srOnly">きもちのひとこと</label>
					<input id="htn-mood-note" v-model="moodNote" :class="[$style.input, $style.inputSmall]" placeholder="ひとこと" maxlength="200" :disabled="readOnly || !known.moods" autocomplete="off">
					<div :class="$style.week">
						<div v-for="day in moodWeek" :key="day.key" :class="$style.day"><span :class="$style.bar" :data-empty="!day.color" :style="day.color ? { background: day.color } : undefined" :title="day.title"></span><span>{{ day.label }}</span></div>
					</div>
				</template>
			</div>

			<div v-if="layout === 'desktop'" :class="[$style.card, $style.rise, $style.flowerCard]" :style="delay(2)">
				<template v-if="flower">
					<button type="button" :class="$style.flowerRing" :style="{ '--progress': `${flower.progress}%` }" :aria-label="`${flower.name} ${flower.progress}%`" @click="actions.navigate('garden')"><span><HataskFlowerImage :flower="flower"/></span></button>
					<div :class="$style.flowerBody">
						<div :class="$style.flowerHead"><h2 :class="[$style.title, $style.small]">Flowers</h2><span :class="[$style.num, $style.accent]">{{ flower.progress }}%</span></div>
						<p :class="$style.flowerName">{{ flower.name }}</p>
						<div :class="$style.flowerFacts">
							<span v-if="flower.drops != null" title="花しずく"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M12 3.5c3 4 5.5 7 5.5 10a5.5 5.5 0 0 1-11 0c0-3 2.5-6 5.5-10z"/></svg><b :class="$style.num">{{ flower.drops }}</b></span>
							<span v-if="flower.collected != null" title="咲かせた花"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M12 21v-7M12 14a3 3 0 1 1 0-6a3 3 0 1 1 0 6"/></svg><b :class="$style.num">{{ flower.collected }}</b></span>
						</div>
						<!-- 旗鯖fork: 咲ききったら（100%）水やりの代わりに「Harvest」。おはなの画面で収穫する -->
						<button v-if="flower.progress >= 100" type="button" :class="[$style.water, $style.press, $style.harvest]" @click="actions.navigate('garden')"><HataShellIcon name="harvest" :size="14"/>Harvest</button>
						<button v-else type="button" :class="[$style.water, $style.press]" :disabled="readOnly || !flower.canWater || watering" @click="water"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><path d="M12 3.5c3 4 5.5 7 5.5 10a5.5 5.5 0 0 1-11 0c0-3 2.5-6 5.5-10z"/></svg>Water</button>
					</div>
				</template>
				<template v-else>
					<h2 :class="[$style.title, $style.small]">Flowers</h2>
					<p v-if="!known.flower && !loading" :class="$style.state" role="alert">読み込めませんでした。</p>
					<button v-else type="button" :class="[$style.water, $style.press]" @click="actions.navigate('garden')">おはなを開く</button>
				</template>
			</div>

			<button v-if="layout === 'desktop' && quake" type="button" :class="[$style.quake, $style.rise, $style.press]" :style="delay(3)" aria-label="地震・津波の情報をひらく" @click="actions.openEarthquake()">
				<span :class="$style.quakeBadge" :style="{ background: quake.color }" aria-hidden="true">{{ quake.badge }}</span>
				<span :class="$style.quakeCopy"><small>地震・津波 ・ <span :class="$style.num">{{ quake.time }}</span></small><b>{{ quake.title }} <span v-if="quake.magnitude" :class="$style.num">{{ quake.magnitude }}</span></b></span>
				<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>
			</button>

			<div v-if="layout === 'desktop'" :class="[$style.card, $style.rise, $style.grow, $style.mealCard]" :style="delay(4)">
				<div :class="$style.head"><h2 :class="[$style.title, $style.small]">Meal<span :class="$style.circ">{{ known.meals ? mealCount : '—' }}</span></h2><span :class="[$style.num, $style.muted]">/ 3</span></div>
				<p v-if="!known.meals && !loading" :class="$style.state" role="alert">読み込めませんでした。</p>
				<button v-for="meal in mealRows" :key="meal.slot" type="button" :class="[$style.mealRow, $style.press]" :aria-pressed="meal.recorded" :disabled="readOnly || !known.meals" @click="actions.recordMeal(meal.slot)">
					<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path :d="MEAL_ICONS[meal.slot]"/></svg>
					<span :class="$style.mealEn">{{ meal.en }}</span>
					<span :class="$style.mealNote">{{ meal.recorded ? meal.note : 'のこす' }}</span>
				</button>
				<button v-if="recipe" type="button" :class="[$style.recipe, $style.press]" @click="actions.openRecipe(recipe.id)">
					<span :class="$style.recipeIcon" aria-hidden="true"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 13.9A4 4 0 0 1 7.5 6a5 5 0 0 1 9 0A4 4 0 0 1 18 13.9V20H6zM6 17h12"/></svg></span>
					<span :class="$style.recipeCopy"><small>TODAY'S RECIPE</small><b>{{ recipe.title }}</b></span>
					<span v-if="recipe.minutes" :class="[$style.num, $style.muted]">{{ recipe.minutes }}min</span>
				</button>
			</div>

			<template v-if="layout === 'mobile'">
				<div :class="$style.pair">
					<div :class="[$style.card, $style.rise, $style.mini, $style.center]" :style="delay(7)">
						<h2 :class="[$style.title, $style.small, $style.start]">Flowers</h2>
						<template v-if="flower">
							<button type="button" :class="[$style.flowerRing, $style.flowerRingLarge]" :style="{ '--progress': `${flower.progress}%` }" :aria-label="`${flower.name} ${flower.progress}%`" @click="actions.navigate('garden')"><span><HataskFlowerImage :flower="flower"/></span></button>
							<p :class="$style.flowerName">{{ flower.name }} <span :class="[$style.num, $style.muted]">{{ flower.progress }}%</span></p>
							<button v-if="flower.progress >= 100" type="button" :class="[$style.water, $style.press, $style.wide, $style.harvest]" @click="actions.navigate('garden')"><HataShellIcon name="harvest" :size="15"/>Harvest</button>
							<button v-else type="button" :class="[$style.water, $style.press, $style.wide]" :disabled="readOnly || !flower.canWater || watering" @click="water"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><path d="M12 3.5c3 4 5.5 7 5.5 10a5.5 5.5 0 0 1-11 0c0-3 2.5-6 5.5-10z"/></svg>Water</button>
						</template>
						<p v-else-if="!known.flower && !loading" :class="$style.state" role="alert">読み込めませんでした。</p>
						<button v-else type="button" :class="[$style.water, $style.press, $style.wide]" @click="actions.navigate('garden')">おはなを開く</button>
					</div>
					<div :class="[$style.card, $style.rise, $style.mini]" :style="delay(8)">
						<h2 :class="[$style.title, $style.small]">Meal</h2>
						<button v-for="meal in mealRows" :key="meal.slot" type="button" :class="[$style.mealRow, $style.mealRowMobile, $style.press]" :aria-pressed="meal.recorded" :disabled="readOnly || !known.meals" @click="actions.recordMeal(meal.slot)"><span :class="$style.mealEn">{{ meal.en }}</span><span :class="$style.mealNote">{{ meal.recorded ? meal.note : '—' }}</span></button>
					</div>
				</div>
				<div :class="[$style.card, $style.rise, $style.apps]" :style="delay(9)">
					<div :class="$style.head"><h2 :class="$style.title">Hataskey App<span :class="$style.circ">{{ toolApps.length }}</span></h2><button type="button" :class="[$style.all, $style.press]" @click="actions.navigate('apps')">ALL</button></div>
					<div :class="$style.appGrid">
						<button v-for="app in shownTools" :key="app.id" type="button" :class="$style.tile" :title="app.label" @click="actions.openApp(app.id)">
							<span :class="$style.tileIcon"><HataFeatureIcon :feature="app.feature" :size="48" mode="theme"/><span v-if="app.count" :class="$style.badge">{{ app.count }}</span></span>
							<span :class="$style.tileLabel">{{ app.label }}</span>
						</button>
					</div>
					<div v-if="toolApps.length > 12" :class="$style.more"><button type="button" :class="[$style.moreButton, $style.press]" :aria-expanded="toolsOpen" :aria-label="toolsOpen ? 'たたむ' : 'ぜんぶ見る'" :title="toolsOpen ? 'たたむ' : 'ぜんぶ見る'" @click="toolsOpen = !toolsOpen"><svg :class="$style.chev" :data-open="toolsOpen" style="transform-origin: center" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></button></div>
				</div>
			</template>
		</section>
	</div>
</div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, shallowRef, watch } from 'vue';
import type { CSSProperties } from 'vue';
import type { HataFeature } from '@/utility/hata-feature-icon.js';
import type { HataLookTheme, HataTodayWindowLayout } from '@/utility/hata-look.js';
import type { HataMoodLevel } from '@/utility/hata-home-data.js';
import type { HatagoesFocusMode, HatagoesFocusTimerState } from '@/utility/hatagoes-focus-timer.js';
import type { HataskNewHomeActions, HataskNewHomeFlower, HataskNewHomeRsvp, HtnEvent, HtnFolder, HtnMeal, HtnMood, HtnRecipe, HtnTodo, HtnTodoRow, HtnWeekStart } from '@/utility/hatask-new-home.js';
import HataFeatureIcon from '@/components/HataFeatureIcon.vue';
import HataskFlowerImage from '@/components/hatask/HataskFlowerImage.vue';
import HataShellIcon from '@/components/hatagoes/HataShellIcon.vue';
import { $i } from '@/i.js';
import { prefer } from '@/preferences.js';
import { hataLookVars } from '@/utility/hata-look.js';
import { HATA_MOODS } from '@/utility/hata-home-data.js';
import { createHatagoesFocusTimer, normalizeHatagoesFocusTimer, pauseHatagoesFocusTimer, readHatagoesFocusTimer, resetHatagoesFocusTimer, startHatagoesFocusTimer, writeHatagoesFocusTimer } from '@/utility/hatagoes-focus-timer.js';
import { HTN_HATASK_APPS, HTN_HOUR_PX, htnFolderChips, htnMeals, htnMonthGrid, htnMoodWeek, htnNextEvent, htnPlan, htnQuakeBand, htnTodayHeader, htnTodayMood, htnTodayProgress, htnTodoList, htnTodoSections, htnWeekStats, htnWeekStrip, loadHtnRecipe } from '@/utility/hatask-new-home.js';
import { currentExpression, expressionDisplayUrl, loadMascot } from '@/utility/mascot-store.js';

const props = withDefaults(defineProps<{
	theme: HataLookTheme;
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
});

const RSVP_CHOICES = [{ id: 'going', label: '行く' }, { id: 'maybe', label: '検討' }, { id: 'declined', label: '辞退' }] as const;
const STAT_TABS = { events: 'cal', todo: 'todo', mood: 'mood', meal: 'meal' } as const;
const MEAL_ICONS = {
	breakfast: 'M12 4v2M5.6 6.6l1.4 1.4M18.4 6.6L17 8M4 15h16M7 15a5 5 0 0 1 10 0',
	lunch: 'M12 8a4 4 0 1 0 0 8a4 4 0 1 0 0-8M12 3v2M12 19v2M3 12h2M19 12h2',
	dinner: 'M20 14.5A8 8 0 0 1 9.5 4a7 7 0 1 0 10.5 10.5z',
} as const;
// キャンバスの短い名前。アイコンは既存の HataFeatureIcon の形（キャンバスのアイコン集はこれを写したもの）。
const APP_LABELS: Record<string, string> = {
	cal: 'カレンダー', todo: 'ToDo', mood: 'きもち', meal: 'ごはん', recipe: 'レシピ', garden: 'おはな', ranking: 'ランキング', settings: '見た目',
	feed: 'HataFeed', hatady: 'Hatady', analyze: 'HATAlyze', studio: 'HataSideStudio', earthquake: '地震・津波', mascot: 'マスコット', games: 'ゲーム', intro: 'HataIntro', whatsnew: '更新内容', hatasettings: 'Hataskey設定',
};
const APP_FEATURES: Record<string, HataFeature> = {
	cal: 'cal', todo: 'todo', mood: 'mood', meal: 'meal', recipe: 'recipe', garden: 'garden', ranking: 'ranking', settings: 'settings',
	feed: 'hatafeed-home', hatady: 'hatady-home', analyze: 'analyze', studio: 'studio', earthquake: 'earthquake', mascot: 'mascot', games: 'games', intro: 'intro', whatsnew: 'whatsnew', hatasettings: 'hatady-settings',
};

const rootEl = shallowRef<HTMLElement | null>(null);
const planScrollEl = shallowRef<HTMLElement | null>(null);
const systemReduced = ref(false);
let media: MediaQueryList | undefined;

const motion = computed(() => prefer.r.animation.value && !systemReduced.value);
const rootStyle = computed(() => hataLookVars(props.theme));

function delay(index: number): CSSProperties {
	return { animationDelay: `${0.05 * index}s` };
}

// 日付カード。ヘッダー画像（無ければアイコン）を大きくぼかして敷く。
const header = computed(() => htnTodayHeader(props.now));
const headerUrl = computed(() => $i?.bannerUrl || $i?.avatarUrl || null);
const mascotUrl = computed(() => expressionDisplayUrl(currentExpression.value) || null);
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
const toolApps = computed(() => props.tools.filter(id => APP_FEATURES[id]).map(id => ({ id, label: APP_LABELS[id], feature: APP_FEATURES[id], count: appCount(id), isNew: false })));
const shownTools = computed(() => toolsOpen.value ? toolApps.value : toolApps.value.slice(0, 12));

// PC 2列目
const plan = computed(() => htnPlan(props.showEvents ? props.events : [], props.now));

type RsvpStatus = 'going' | 'maybe' | 'declined';
type RsvpView = HataskNewHomeRsvp & { phase?: 'thanks' | 'leaving' };
// 答えると「Thanks!」を一瞬出して消える。親の一覧から消えても、動きが終わるまでは写しを出し続ける。
const rsvpPhases = reactive(new Map<string, { phase: 'thanks' | 'leaving'; row: HataskNewHomeRsvp }>());
const rsvpBusy = ref<string[]>([]);
const rsvpTimers = new Set<number>();
const rsvpRows = computed<RsvpView[]>(() => {
	const rows: RsvpView[] = props.rsvps.map(row => ({ ...row, phase: rsvpPhases.get(row.eventId)?.phase }));
	for (const [id, entry] of rsvpPhases) if (!rows.some(row => row.eventId === id)) rows.push({ ...entry.row, phase: entry.phase });
	return rows;
});
const rsvpPending = computed(() => props.rsvps.filter(row => !row.myStatus && !rsvpPhases.has(row.eventId)).length);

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

function syncTick(): void {
	const running = timerView.value.status === 'running';
	if (running && timerTick === undefined && props.layout === 'desktop') timerTick = window.setInterval(() => { clockNow.value = Date.now(); if (timerView.value.status !== 'running') syncTick(); }, 1000);
	if ((!running || props.layout !== 'desktop') && timerTick !== undefined) { window.clearInterval(timerTick); timerTick = undefined; }
}

// ToDo
const folder = ref('all');
const openSections = reactive({ today: true, upcoming: true, done: false });
const draft = ref('');
const adding = ref(false);
const busyTodos = ref<string[]>([]);
const undoing = ref(false);
// いま完了にしたばかりのものは、復元できるあいだ打ち消し線で残す。
const justDone = ref<string[]>([]);
watch(() => props.undoCount, count => { if (count === 0) justDone.value = []; });
const folderChips = computed(() => htnFolderChips(props.todos, props.folders));
watch(folderChips, chips => { if (!chips.some(chip => chip.id === folder.value)) folder.value = 'all'; });
const openCount = computed(() => props.todos.filter(todo => !todo.done && !todo.archivedAt).length);
const progress = computed(() => htnTodayProgress(props.todos, props.now));
const sections = computed(() => htnTodoSections(props.todos, props.folders, folder.value, props.now, justDone.value));
const mobileTodos = computed(() => htnTodoList(props.todos, props.folders, folder.value, props.now, justDone.value));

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

async function undo(): Promise<void> {
	if (undoing.value) return;
	undoing.value = true;
	try { await props.actions.undo(); } catch { /* 親が知らせる */ } finally { undoing.value = false; }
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
	if (props.layout !== 'desktop' || recipeDay === day) return;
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
	if (($i?.policies as Record<string, unknown> | undefined)?.canUseMascot !== false) void loadMascot().catch(() => { /* マスコットが読めなくてもホームは出す */ });
	// 時間割はいまの1時間前から見せる。
	void nextTick(() => { if (planScrollEl.value) planScrollEl.value.scrollTop = Math.max(0, plan.value.nowTop - HTN_HOUR_PX - 8); });
});

watch(() => props.layout, () => syncTick());

onBeforeUnmount(() => {
	media?.removeEventListener?.('change', onMediaChange);
	if (timerTick !== undefined) window.clearInterval(timerTick);
	for (const id of rsvpTimers) window.clearTimeout(id);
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
	background: var(--hl-bg);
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
}

.card {
	box-sizing: border-box;
	flex: none;
	display: flex;
	flex-direction: column;
	gap: 8px;
	padding: 12px 14px;
	background: var(--hl-panel);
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

.todayImg {
	position: absolute;
	left: -40px;
	top: -40px;
	width: calc(100% + 80px);
	height: calc(100% + 80px);
	object-fit: cover;
	filter: blur(22px) saturate(1.2);
}

.blobA {
	position: absolute;
	left: 50%;
	top: 50%;
	width: 280px;
	height: 280px;
	margin: -140px 0 0 -140px;
	border-radius: 999px;
	background: #3B5A7A;
	filter: blur(34px);
}

.blobB {
	position: absolute;
	left: 12%;
	top: 10%;
	width: 150px;
	height: 150px;
	border-radius: 999px;
	background: #F3D9A8;
	opacity: 0.75;
	filter: blur(36px);
}

.todayVeil { position: absolute; inset: 0; background: var(--hl-bg); opacity: 0.5; }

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
	display: grid;
	grid-template-columns: repeat(5, minmax(0, 1fr));
	gap: 5px;

	.root[data-layout='mobile'] & { gap: 6px; }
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
