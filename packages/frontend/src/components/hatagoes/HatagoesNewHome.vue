<!--
SPDX-FileCopyrightText: Tolehata and hatasaba-project
SPDX-License-Identifier: AGPL-3.0-only
旗鯖fork: HataGoes リデザインの新しいホーム。PC は3カラムを1画面に収め、スマホは Today / Timeline のタブで切り替える。
見た目の正本はキャンバス「HataGoes ホーム リデザイン」（Main / Mobile）。記録の保存は旧ホームと同じく親（pages/hatagoes.vue）が行う。
-->
<template>
<div ref="rootEl" :class="$style.root" class="hg-new-home" :data-layout="layout" :data-motion="String(motion)" :style="rootStyle">
	<div v-if="layout === 'mobile' && !externalCase" :class="$style.case">
		<div role="group" :aria-label="goesHomeCopy.view" :class="$style.tabs">
			<span :class="$style.tabPill" :data-tab="tab" aria-hidden="true"></span>
			<button type="button" :class="$style.tab" :aria-pressed="tab === 'today'" @click="tab = 'today'">
				<span v-if="tab === 'today'" :class="$style.tabWord"><svg :class="$style.tabIcon" style="opacity: 0" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M5.6 18.4L7 17M17 7l1.4-1.4"/></svg><span :class="$style.wordIn">Today</span></span>
				<span v-else>Today</span>
			</button>
			<button type="button" :class="$style.tab" :aria-pressed="tab === 'timeline'" @click="tab = 'timeline'">
				<span v-if="tab === 'timeline'" :class="[$style.tabWord, $style.tabWordWide]"><svg :class="$style.tabIcon" style="opacity: 0" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 6.5h16M4 12h10M4 17.5h13"/></svg><span :class="$style.wordIn">Timeline</span></span>
				<span v-else>Timeline</span>
			</button>
		</div>
	</div>

	<div :class="$style.pullArea">
		<div v-if="layout === 'mobile'" :class="$style.pullIndicator" :style="{ height: `${pull}px`, opacity: Math.min(1, pull / 56) }" aria-hidden="true">
			<svg :class="$style.pullIcon" :data-spinning="pullRefreshing" :style="pullRefreshing ? undefined : { transform: `rotate(${pull * 4}deg)` }" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3"/><path d="M19.5 4.5v4h-4"/></svg>
		</div>
		<div :class="layout === 'desktop' ? $style.main : $style.stack" :data-dragging="pullDragging" :style="layout === 'mobile' && pull ? { transform: `translateY(${pull}px)` } : undefined">
			<section v-for="(column, columnIndex) in columns" v-show="!column.hidden" :key="column.label" :class="$style.col" :aria-label="column.label">
				<template v-for="(id, index) in column.cards" :key="id">
					<HatagoesTodayWindow
						v-if="id === 'window'"
						:class="[$style.rise, $style.window]"
						:theme="theme"
						:layout="layout"
						:userName="userName"
						:message="message"
						:carousel="data.carousel.data"
						@navigate="href => emit('navigate', href)"
					>
						<template v-if="mascotUrl" #mascot>
							<span :class="$style.ring"><img :class="$style.mascot" :src="mascotUrl" :alt="goesHomeCopy.mascot" decoding="async" @error="onMascotError"></span>
						</template>
					</HatagoesTodayWindow>

					<div v-else-if="id === 'feeling'" data-kyu-card="after" data-kyu-static :class="[$style.card, $style.rise]" :style="delay(index, columnIndex)">
						<h2 :class="$style.title">Now Feeling</h2>
						<p v-if="data.journal.status === 'error'" :class="$style.state" role="alert">{{ goesHomeCopy.couldNotLoad }}<button type="button" @click="data.loaders.journal()">{{ goesHomeCopy.retry }}</button></p>
						<template v-else>
							<div :class="$style.moods">
								<button
									v-for="mood in HATA_MOODS"
									:key="mood.level"
									type="button"
									:class="[$style.mood, $style.press]"
									:aria-label="goesHomeCopyX.recordMoodAs({ label: mood.label })"
									:aria-pressed="currentMood === mood.level"
									:disabled="busyActions.includes('mood') || data.journal.status !== 'ready'"
									@click="emit('recordMood', mood.level)"
								>
									<svg width="24" height="24" viewBox="0 0 28 28" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" aria-hidden="true"><circle cx="14" cy="14" r="11"/><circle cx="10" cy="11.5" r="0.9" fill="currentColor"/><circle cx="18" cy="11.5" r="0.9" fill="currentColor"/><path :d="mood.mouth"/></svg>
									<span>{{ mood.label }}</span>
								</button>
							</div>
							<div :class="$style.meals">
								<h3>{{ goesHomeCopy.meals }}</h3>
								<button
									v-for="meal in meals"
									:key="meal.slot"
									type="button"
									:class="[$style.meal, $style.press]"
									:aria-pressed="meal.recorded"
									:disabled="busyActions.includes('meal') || data.journal.status !== 'ready'"
									@click="emit('recordMeal', meal.slot)"
								>
									<svg v-if="meal.recorded" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7"/></svg>{{ meal.text }}
								</button>
							</div>
						</template>
					</div>

					<div v-else-if="id === 'weekly'" data-kyu-card="after" data-kyu-static :class="[$style.card, $style.rise, $style.compact]" :style="delay(index, columnIndex)">
						<div :class="$style.head"><h2 :class="$style.title">Weekly Feeling</h2><button type="button" :class="[$style.iconButton, $style.edge, $style.press]" :aria-label="goesHomeCopy.review" :title="goesHomeCopy.review" @click="emit('navigate', HATAGOES_HOME_PATHS.mood)"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg></button></div>
						<p v-if="data.journal.status === 'error'" :class="$style.state" role="alert">{{ goesHomeCopy.couldNotLoad }}<button type="button" @click="data.loaders.journal()">{{ goesHomeCopy.retry }}</button></p>
						<div v-else :class="$style.week">
							<div v-for="day in week" :key="day.date" :class="$style.day"><span :class="$style.bar" :data-empty="!day.color" :style="day.color ? { background: day.color } : undefined" :title="day.title"></span><span>{{ day.label }}</span></div>
						</div>
					</div>

					<div v-else-if="id === 'apps'" data-kyu-card="after" data-kyu-static :class="[$style.card, $style.rise, $style.apps, layout === 'desktop' ? $style.grow : undefined]" :style="delay(index, columnIndex)">
						<div :class="$style.head"><h2 :class="$style.title">Hataskey App<span :class="$style.circ">{{ launcherApps.length }}</span></h2><button type="button" :class="[$style.all, $style.press]" @click="emit('allApps')">ALL</button></div>
						<div :class="$style.scroll">
							<div :class="$style.appGrid">
								<button v-for="app in shownApps" :key="app.id" type="button" :class="$style.tile" :title="app.label" @click="emit('openApp', app.id)">
									<span :class="$style.tileIcon"><HataFeatureIcon v-if="hataFeatureForScreen(app.id)" :feature="hataFeatureForScreen(app.id)!" :size="layout === 'desktop' ? 40 : 48" mode="theme"/><i v-else :class="app.icon" aria-hidden="true"></i></span>
									<span :class="$style.tileLabel">{{ app.label }}</span>
								</button>
							</div>
							<div v-if="layout === 'mobile' && launcherApps.length > appLimit" :class="$style.more"><button type="button" :class="[$style.moreButton, $style.press]" :aria-expanded="appsOpen" :aria-label="appsOpen ? goesHomeCopy.collapse : goesHomeCopy.showAll" :title="appsOpen ? goesHomeCopy.collapse : goesHomeCopy.showAll" @click="appsOpen = !appsOpen"><svg :class="$style.chevron" :data-open="appsOpen" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></button></div>
						</div>
					</div>

					<div v-else-if="id === 'next'" data-kyu-card="after" data-kyu-static :class="[$style.card, $style.rise, $style.next]" :style="delay(index, columnIndex)">
						<div :class="$style.nextCopy">
							<h2 :class="$style.title">Next Task</h2>
							<p v-if="data.planner.status === 'error'" :class="$style.state" role="alert">{{ goesHomeCopy.couldNotLoad }}<button type="button" @click="data.loaders.planner()">{{ goesHomeCopy.retry }}</button></p>
							<button v-else-if="nextEvent" type="button" :class="$style.nextEvent" @click="emit('navigate', nextEvent.path)"><small>{{ nextEventLabel }}</small><span>{{ nextEvent.title }}</span></button>
							<p v-else-if="data.planner.status === 'ready'" :class="$style.mincho">{{ goesHomeCopy.dayWideOpen }}</p>
						</div>
						<button type="button" :class="[$style.softButton, $style.press]" :aria-label="goesHomeCopy.addEvent" :title="goesHomeCopy.addEvent" @click="emit('create', 'hatask', 'event')"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg></button>
					</div>

					<div v-else-if="id === 'todo'" data-kyu-card="after" data-kyu-static :class="[$style.card, $style.rise, $style.list, !feedVisible && layout === 'desktop' ? $style.grow : undefined]" :style="delay(index, columnIndex)">
						<div :class="$style.head"><h2 :class="$style.title">Hatask ToDo<span v-if="data.planner.status === 'ready'" :class="$style.circ">{{ todoTotal }}</span></h2><button type="button" :class="[$style.iconButton, $style.edge, $style.press]" :aria-label="goesHomeCopy.addTodo" :title="goesHomeCopy.addTodo" @click="emit('create', 'hatask', 'todo')"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg></button></div>
						<p v-if="data.planner.status === 'error'" :class="$style.state" role="alert">{{ goesHomeCopy.couldNotLoad }}<button type="button" @click="data.loaders.planner()">{{ goesHomeCopy.retry }}</button></p>
						<div v-for="todo in todos" :key="todo.id" :class="$style.todo">
							<button type="button" :class="[$style.check, $style.press]" :aria-label="goesHomeCopyX.complete({ title: todo.title })" :disabled="busyTodoIds.includes(todo.id)" @click="emit('toggleTodo', todo.id)"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="5"/></svg></button>
							<button type="button" :class="$style.todoTitle" @click="emit('navigate', todo.path)">{{ todo.title }}</button>
							<span :class="$style.due" :data-overdue="todo.overdue">{{ todo.due }}</span>
						</div>
					</div>

					<div v-else-if="id === 'feed' && feedVisible" data-kyu-card="after" data-kyu-static :class="[$style.card, $style.rise, $style.list, $style.feed, layout === 'desktop' ? $style.grow : undefined]" :style="delay(index, columnIndex)">
						<div :class="$style.head">
							<h2 :class="[$style.title, $style.fill]">HataFeed<span v-if="data.issues.status === 'ready'" :class="$style.circ">{{ issueViews.length }}</span></h2>
							<button type="button" :class="[$style.all, $style.press]" @click="emit('navigate', HATAGOES_HOME_PATHS.issues)">ALL</button>
							<button type="button" :class="[$style.iconButton, $style.edge, $style.press]" :data-open="feedMenu" :aria-label="goesHomeCopy.postHatafeed" :title="goesHomeCopy.post" :aria-expanded="feedMenu" @click="feedMenu = !feedMenu"><svg :class="$style.plus" :data-open="feedMenu" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg></button>
						</div>
						<div :class="$style.collapse" :data-open="feedMenu">
							<div>
								<div :class="$style.feedMenu">
									<button type="button" :class="[$style.feedAction, $style.press]" :tabindex="feedMenu ? undefined : -1" @click="feedMenu = false; emit('create', 'hatafeed', 'issue')"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M12 8v4.5M12 16v.01"/></svg>{{ goesHomeCopy.issue }}</button>
									<button type="button" :class="[$style.feedAction, $style.press]" :tabindex="feedMenu ? undefined : -1" @click="feedMenu = false; emit('create', 'hatafeed', 'emoji')"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M8.5 14c1.8 2 5.2 2 7 0"/><path d="M9.5 10v.01M14.5 10v.01"/></svg>{{ goesHomeCopy.emojiRequest }}</button>
								</div>
							</div>
						</div>
						<p v-if="data.issues.status === 'error'" :class="$style.state" role="alert">{{ goesHomeCopy.couldNotLoad }}<button type="button" @click="data.loaders.issues()">{{ goesHomeCopy.retry }}</button></p>
						<div :class="$style.scroll">
							<button v-for="issue in issueViews" :key="issue.id" type="button" :class="[$style.issue, $style.press]" @click="emit('navigate', issue.path)">
								<span :class="$style.issueMeta"><span :class="$style.issueNo">{{ issue.no }}</span><span v-if="issue.status" :class="$style.pill">{{ issue.status }}</span><span>{{ issue.kind }}</span></span>
								<span :class="$style.issueTitle">{{ issue.title }}</span>
								<span :class="$style.steps" role="img" :aria-label="issue.stepsLabel"><span v-for="step in 4" :key="step" :data-on="step <= issue.reached"></span></span>
							</button>
						</div>
					</div>

					<div v-else-if="id === 'pair'" :class="$style.pair">
						<div data-kyu-card="after" data-kyu-static :class="[$style.card, $style.rise, $style.mini]" :style="delay(index, columnIndex)">
							<h2 :class="[$style.title, $style.small]">Flowers</h2>
							<p v-if="data.flower.status === 'error'" :class="$style.state" role="alert">{{ goesHomeCopy.couldNotLoad }}<button type="button" @click="data.loaders.daily()">{{ goesHomeCopy.retry }}</button></p>
							<template v-else-if="flower">
								<button type="button" :class="$style.flower" @click="emit('navigate', HATAGOES_HOME_PATHS.flower)">
									<span v-if="layout === 'desktop'" :class="$style.flowerRing" :style="{ '--progress': `${flower.progress}%` }" aria-hidden="true"><span><HataskFlowerImage :flower="flower"/></span></span>
									<span :class="$style.miniCopy"><b>{{ flower.name }}</b><small>{{ flower.progress }}%</small></span>
								</button>
								<!-- 旗鯖fork: 咲ききったら（100%）水やりの代わりに「Harvest」。おはなの画面で収穫する -->
								<button v-if="flower.progress >= 100" type="button" :class="[$style.water, $style.press, $style.harvest]" @click="emit('navigate', HATAGOES_HOME_PATHS.flower)"><HataShellIcon name="harvest" :size="15"/>Harvest</button>
								<button v-else type="button" :class="[$style.water, $style.press]" :aria-label="data.waterDone.value ? goesHomeCopy.watered : goesHomeCopy.water" :disabled="!data.canWater.value || busyActions.includes('water')" @click="requestWater">
									<svg v-if="data.waterDone.value" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7"/></svg>
									<svg v-else width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><path d="M12 3.5c3 4 5.5 7 5.5 10a5.5 5.5 0 0 1-11 0c0-3 2.5-6 5.5-10z"/></svg>
									{{ data.waterDone.value ? 'Watered' : 'Water' }}
								</button>
							</template>
							<button v-else-if="data.flower.status === 'ready'" type="button" :class="[$style.water, $style.press]" @click="emit('navigate', HATAGOES_HOME_PATHS.flower)">{{ goesHomeCopy.openFlowers }}</button>
						</div>
						<div data-kyu-card="after" data-kyu-static :class="[$style.card, $style.rise, $style.mini]" :style="delay(index + 1, columnIndex)">
							<div :class="$style.head"><h2 :class="[$style.title, $style.small]">Hatady</h2><button type="button" :class="[$style.iconButton, $style.corner, $style.press]" :aria-label="goesHomeCopy.recordHatady" :title="goesHomeCopy.record" @click="emit('create', 'hatady', 'activity')"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg></button></div>
							<p v-if="data.reading.status === 'error'" :class="$style.state" role="alert">{{ goesHomeCopy.couldNotLoad }}<button type="button" @click="data.loaders.reading()">{{ goesHomeCopy.retry }}</button></p>
							<template v-else-if="book">
								<button type="button" :class="$style.flower" @click="emit('navigate', book.path)">
									<span v-if="layout === 'desktop'" :class="$style.cover" aria-hidden="true"><HyBookCover :title="book.title" :author="book.author" :colorIndex="book.coverColorIndex" :width="28" :showTitle="false"/></span>
									<span :class="$style.miniCopy"><b>{{ book.title }}</b><small v-if="layout === 'desktop' && pageLabel">{{ pageLabel }}</small></span>
								</button>
								<div v-if="book.progress != null" :class="$style.progress" role="img" :aria-label="goesHomeCopyX.readUp({ progress: book.progress })"><div :style="{ width: `${book.progress}%` }"></div></div>
								<small v-if="layout === 'mobile' && pageLabel" :class="$style.pages">{{ pageLabel }}</small>
							</template>
							<button v-else-if="data.reading.status === 'ready'" type="button" :class="[$style.water, $style.press]" @click="emit('navigate', HATAGOES_HOME_PATHS.reading)">{{ goesHomeCopy.openBookshelf }}</button>
						</div>
					</div>

					<div v-else-if="id === 'notices'" data-kyu-card="after" data-kyu-static :class="[$style.card, $style.rise, $style.list, $style.flush]" :style="delay(index, columnIndex)">
						<div :class="[$style.head, $style.flushHead]">
							<h2 :class="[$style.title, $style.fill]">Notifications<span v-if="data.unread.value != null" :class="[$style.circ, $style.circAccent]">{{ data.unread.value > 99 ? '99+' : data.unread.value }}</span></h2>
							<button v-if="layout === 'desktop'" type="button" :class="[$style.iconButton, $style.press]" :aria-label="goesHomeCopy.refreshNotifications" :title="goesHomeCopy.refresh" :disabled="data.notices.status === 'loading'" @click="data.loaders.notices()"><svg :class="$style.spin" :data-spinning="data.notices.status === 'loading'" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3"/><path d="M19.5 4.5v4h-4"/></svg></button>
							<button type="button" :class="[$style.all, $style.press]" @click="emit('notifications')">ALL</button>
						</div>
						<p v-if="data.notices.status === 'error'" :class="[$style.state, $style.pad]" role="alert">{{ goesHomeCopy.couldNotLoad }}<button type="button" @click="data.loaders.notices()">{{ goesHomeCopy.retry }}</button></p>
						<p v-else-if="data.notices.status === 'ready' && !data.notices.data.length" :class="[$style.state, $style.pad]">{{ goesHomeCopy.noNewNotifications }}</p>
						<button v-for="notice in data.notices.data" :key="notice.id" type="button" :class="[$style.notice, $style.press]" @click="openNotice(notice)">
							<img v-if="notice.avatarUrl" :class="$style.avatar" :src="notice.avatarUrl" alt="" loading="lazy" decoding="async">
							<span v-else :class="$style.avatar" aria-hidden="true">{{ notice.initial }}</span>
							<span :class="$style.noticeCopy"><span><b>{{ notice.name }}</b><span v-if="notice.what" :class="$style.what">{{ notice.what }}</span></span><small v-if="notice.snippet">{{ notice.snippet }}</small></span>
							<span :class="$style.age">{{ hataNoticeAge(notice.createdAt, now) }}</span>
						</button>
					</div>

					<div v-else-if="id === 'timeline'" data-kyu-card="after" data-kyu-static :class="[$style.card, $style.rise, $style.flush, layout === 'desktop' ? $style.grow : undefined]" :style="[delay(index, columnIndex), hk3Style]">
						<HatagoesTimelineCard :ref="setTimelineRef" :layout="layout" @navigate="path => emit('navigate', path)"/>
					</div>
				</template>
			</section>
		</div>
	</div>

	<!-- スマホの投稿は下の＋から。UI S の投稿欄（Hk3Composer）を下からのシートに載せる。 -->
	<!-- 旗鯖fork(2026-11-19 利用者の指摘): シェルが下のナビの真上の置き場（composeTarget）を渡すときは、そこに入れて下のナビとつなげる（＋メニューと同じ形）。
	     渡されないときは今までどおり下からのシート -->
	<Teleport v-if="layout === 'mobile' && composeTarget" :to="composeTarget">
		<Transition :enterActiveClass="$style.composeScrimMoving" :leaveActiveClass="$style.composeScrimMoving" :enterFromClass="$style.composeScrimHidden" :leaveToClass="$style.composeScrimHidden">
			<div v-if="composeOpen" :class="$style.composeScrim" aria-hidden="true" @click="composeOpen = false"></div>
		</Transition>
		<!-- 旗鯖fork(2026-11-20 利用者の指示): 公開範囲の枠色は、ケースの縁（上と左右。下はナビ側が続きを描く）に沿って描く -->
		<div :class="$style.composeDock" :style="[rootStyle, composeRingStyle]" :data-open="composeOpen" :data-ring="composeRingValue ? 'true' : undefined" :inert="!composeOpen" :aria-hidden="!composeOpen">
			<div>
				<form :class="[$style.sheet, $style.sheetDocked]" class="hg-new-home" :style="[rootStyle, hk3Style]" :aria-label="goesHomeCopy.writeNote" @submit.prevent @keydown.esc.stop="composeOpen = false">
					<button type="button" :class="$style.grabber" :aria-label="goesHomeCopy.close" @click="composeOpen = false"><span aria-hidden="true"></span></button>
					<Hk3Composer ref="sheetComposerRef" compact caseRing draftId="hatagoes:composer:mobile" @posted="composeOpen = false"/>
				</form>
			</div>
		</div>
	</Teleport>
	<HatagoesDialog v-else-if="layout === 'mobile'" :open="composeOpen" preferType="drawer" keepRendered @close="composeOpen = false">
		<form :class="$style.sheet" class="hg-new-home" :style="[rootStyle, hk3Style]" :aria-label="goesHomeCopy.writeNote" @submit.prevent>
			<button type="button" :class="$style.grabber" :aria-label="goesHomeCopy.close" @click="composeOpen = false"><span aria-hidden="true"></span></button>
			<Hk3Composer ref="sheetComposerRef" compact draftId="hatagoes:composer:mobile" @posted="composeOpen = false"/>
		</form>
	</HatagoesDialog>
</div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, provide, ref, shallowRef, watch } from 'vue';
import type { CSSProperties } from 'vue';
import type { HatagoesCatalogEntry } from '@/utility/hatagoes-catalog.js';
import type { HataLookInput, HataTodayWindowLayout } from '@/utility/hata-look.js'; // 旗鯖fork(2026-12-19): 組み込みの id のほか、当てているテーマの配色も受け取る
import type { HataHomeNotice } from '@/utility/hata-home-notices.js';
import type { HataMoodLevel } from '@/utility/hata-home-data.js';
import type { PostFormProps } from '@/types/post-form.js';
import HatagoesTodayWindow from '@/components/hatagoes/HatagoesTodayWindow.vue';
import HataFeatureIcon from '@/components/HataFeatureIcon.vue';
import HataskFlowerImage from '@/components/hatask/HataskFlowerImage.vue';
import HataShellIcon from '@/components/hatagoes/HataShellIcon.vue';
import HyBookCover from '@/components/HyBookCover.vue';
import HatagoesTimelineCard from '@/components/hatagoes/HatagoesTimelineCard.vue';
import HatagoesDialog from '@/components/hatagoes/HatagoesDialog.vue';
import Hk3Composer from '@/components/hataskey3/Hk3Composer.vue';
import { HK3_THEME_CONTEXT } from '@/components/hataskey3/hk3-theme.js';
import { hk3CanAdoptPostForm } from '@/components/hataskey3/hk3-state.js';
import * as os from '@/os.js';
import { $i } from '@/i.js';
import { prefer } from '@/preferences.js';
import { hataFeatureForScreen } from '@/utility/hata-feature-icon.js';
import { hataLookVars } from '@/utility/hata-look.js';
import { HATAGOES_HOME_PATHS } from '@/utility/hatagoes-home.js';
import { HATA_MEALS, HATA_MOODS, hataDueLabel, hataIssueView, hataMood, useHataHomeData } from '@/utility/hata-home-data.js';
import { hataNoticeAge } from '@/utility/hata-home-notices.js';
import { currentExpression, expressionDisplayUrl, loadMascot } from '@/utility/mascot-store.js';
import { hataHk3Style } from '@/utility/hata-hk3-bridge.js';
import { useHataPullRefresh } from '@/utility/hata-pull-refresh.js';
import { i18n } from '@/i18n.js';
import '@/components/hatask/hatask-fonts.scss';
const goesHomeCopy = i18n.ts._hata._hatask._goesHome;
const goesHomeCopyX = i18n.tsx._hata._hatask._goesHome;

type CardId = 'window' | 'feeling' | 'weekly' | 'apps' | 'next' | 'todo' | 'feed' | 'pair' | 'notices' | 'timeline';

const props = withDefaults(defineProps<{
	theme: HataLookInput;
	layout?: HataTodayWindowLayout;
	launcherApps?: readonly HatagoesCatalogEntry[];
	revision?: number;
	active?: boolean;
	busyTodoIds?: string[];
	busyActions?: string[];
	userName?: string | null;
	message?: string | null;
	/** スマホの Today / Timeline の入れ物をシェルが出すとき（段階6.5。Welcome・閉じる確認・通知もその入れ物で見せる） */
	externalCase?: boolean;
	/** 旗鯖fork: スマホの投稿欄の置き場（シェルの下のナビの真上）。渡されたときは下のナビとつなげて出す */
	composeTarget?: HTMLElement | null;
}>(), { layout: 'desktop', launcherApps: () => [], revision: 0, active: true, busyTodoIds: () => [], busyActions: () => [], userName: null, message: null, externalCase: false, composeTarget: null });

const emit = defineEmits<{
	navigate: [path: string];
	create: [app: 'hatask' | 'hatady' | 'hatafeed', kind: string];
	toggleTodo: [id: string];
	recordMood: [level: HataMoodLevel];
	water: [day: string];
	recordMeal: [slot: 'breakfast' | 'lunch' | 'dinner'];
	openApp: [screenId: string];
	allApps: [];
	notifications: [];
}>();

const data = useHataHomeData();
// シェルが入れ物を出すときは v-model:tab で受け渡す。渡されないときはこの中だけで持つ。
const tab = defineModel<'today' | 'timeline'>('tab', { default: 'today' });
const feedMenu = ref(false);
const appsOpen = ref(false);
const now = ref(new Date());
const systemReduced = ref(false);
let media: MediaQueryList | undefined;
let clockTimer: number | undefined;

const motion = computed(() => prefer.r.animation.value && !systemReduced.value);
const rootStyle = computed(() => hataLookVars(props.theme));
// UI S のタイムライン・投稿欄に渡す色。body に出るポップアップ（絵文字ピッカーなど）にも届くよう provide もする。
const hk3Style = computed(() => hataHk3Style(props.theme));
provide(HK3_THEME_CONTEXT, hk3Style);

const rootEl = shallowRef<HTMLElement | null>(null);
const timelineRef = ref<InstanceType<typeof HatagoesTimelineCard> | null>(null);
const sheetComposerRef = ref<InstanceType<typeof Hk3Composer> | null>(null);
const composeOpen = ref(false);

// v-for の中の文字列 ref は配列になるので、関数の ref で1つだけ受け取る。
function setTimelineRef(el: unknown): void { timelineRef.value = (el as InstanceType<typeof HatagoesTimelineCard> | null) ?? null; }

// スマホで入れ物をシェルが出すときは、Today は Hatask の小窓が見せる。ここは Timeline と投稿欄だけなので、Today のカードを作らず、データも読まない
const showsToday = computed(() => props.layout === 'desktop' || !props.externalCase);

// スマホの Timeline は初めて開いたときに読み込み、そのあとはタブを戻しても読み直さない。
const timelineVisited = ref(false);
watch(tab, value => { if (value === 'timeline') timelineVisited.value = true; });

// PC は3カラム（左：窓と記録、中：今日のこと、右：通知とタイムライン）。スマホはデザインの並び順で1列。
const columns = computed<{ label: string; cards: CardId[]; hidden?: boolean }[]>(() => {
	if (props.layout === 'desktop') {
		return [
			{ label: 'Today', cards: ['window', 'feeling', 'weekly', 'apps'] },
			{ label: goesHomeCopy.todayThings, cards: ['next', 'todo', 'feed', 'pair'] },
			{ label: goesHomeCopy.notificationsTimeline, cards: ['notices', 'timeline'] },
		];
	}
	return [
		{ label: 'Today', cards: showsToday.value ? ['window', 'weekly', 'next', 'todo', 'pair', 'feed', 'notices', 'apps'] : [], hidden: tab.value !== 'today' },
		...(timelineVisited.value ? [{ label: 'Timeline', cards: ['timeline'] as CardId[], hidden: tab.value !== 'timeline' }] : []),
	];
});

function delay(index: number, column: number): CSSProperties {
	return { animationDelay: `${0.06 * (index + column) + 0.08}s` };
}

const currentMood = computed(() => hataMood(data.journal.data?.mood?.level)?.level ?? null);
const meals = computed(() => HATA_MEALS.map(meal => {
	const entry = data.journal.data?.meals.find(item => item.slot === meal.slot)?.entry;
	const note = entry?.note?.trim();
	return { slot: meal.slot, recorded: !!entry, text: entry && note ? `${meal.label} ・ ${note}` : meal.label };
}));
const week = computed(() => (data.journal.data?.week ?? []).map((day, index, days) => {
	const label = index === days.length - 1 ? goesHomeCopy.today : day.label;
	const mood = hataMood(day.mood?.level);
	return { date: day.date, label, color: mood?.color ?? null, title: goesHomeCopyX.dayMood({ label, mood: mood?.label ?? goesHomeCopy.noRecord }) };
}));

// 旗鯖fork: PC は1画面に収める固定の配置なので2行（6×2）まで。残りは ALL から（途中で切れて見えるのを避ける。利用者の指摘 2026-11-17）。
const appLimit = computed(() => 12);
const shownApps = computed(() => appsOpen.value && props.layout === 'mobile' ? props.launcherApps : props.launcherApps.slice(0, appLimit.value));

const nextEvent = computed(() => data.planner.data?.schedule.currentEvent ?? data.planner.data?.schedule.nextEvent);
const nextEventLabel = computed(() => {
	const event = nextEvent.value;
	if (!event) return '';
	const today = data.today.value;
	const [, month, day] = event.date.split('-').map(Number);
	const date = event.date === today ? '' : `${month}/${day} `;
	const time = event.timeStart ? `${event.timeStart}${event.timeEnd ? `–${event.timeEnd}` : ''}` : goesHomeCopy.allDay;
	return data.planner.data?.schedule.currentEvent?.id === event.id ? goesHomeCopyX.now({ time }) : `${date}${time}`;
});
const todoTotal = computed(() => data.planner.data?.todo.total ?? data.planner.data?.todo.rows.length ?? 0);
const todos = computed(() => (data.planner.data?.todo.rows ?? []).slice(0, 3).map(row => ({
	id: row.id,
	title: row.title,
	path: row.path,
	due: hataDueLabel(row.due, data.today.value),
	overdue: !!row.due && !!data.today.value && row.due < data.today.value,
})));

const feedVisible = computed(() => !(data.issues.status === 'ready' && data.issues.data?.unavailable));
const issueViews = computed(() => (data.issues.data?.rows ?? []).map(hataIssueView).slice(0, props.layout === 'desktop' ? 6 : 2));

const flower = computed(() => data.flower.data?.flower ?? null);
const book = computed(() => data.reading.data?.rows[0] ?? null);
const pageLabel = computed(() => book.value?.currentPage != null ? `P.${book.value.currentPage}${book.value.totalPages ? ` / ${book.value.totalPages}` : ''}` : '');

// マスコットは表情の画像があるときだけ窓の右下に収める（ふだんの浮かぶマスコットは HataGoes では隠れている）。
const mascotSource = computed(() => expressionDisplayUrl(currentExpression.value) || null);
// 旗鯖fork(2026-11-19 利用者の指示): マスコットが無いときは丸い枠ごと出さない。設定はあっても画像が読めない（消したファイルなど）ときも、空の枠を残さない
const mascotFailedUrl = ref<string | null>(null);
const mascotUrl = computed(() => mascotSource.value && mascotSource.value !== mascotFailedUrl.value ? mascotSource.value : null);

function onMascotError(): void { mascotFailedUrl.value = mascotSource.value; }

function requestWater(): void {
	const day = data.daily.data?.today;
	if (day && data.canWater.value && !props.busyActions.includes('water')) emit('water', day);
}

function openNotice(notice: HataHomeNotice): void {
	if (notice.path) emit('navigate', notice.path);
	else emit('notifications');
}

function onMediaChange(): void { systemReduced.value = media?.matches ?? false; }

/** スマホの下の＋と、PC の見出しの「投稿する」から呼ばれる。PC はタイムラインの投稿欄を開く。 */
function openCompose(): void {
	if (props.layout === 'desktop') {
		if (timelineRef.value) timelineRef.value.openCompose();
		else void os.post();
		return;
	}
	composeOpen.value = true;
	void nextTick(() => sheetComposerRef.value?.focus());
}

// ノートの返信・引用（os.post）を、ホームを見ている間はこの画面の投稿欄で受け取る。受け取れないものは通常の投稿フォームへ。
function interceptPostForm(request: PostFormProps): boolean {
	if (!props.active || !hk3CanAdoptPostForm(request)) return false;
	if (props.layout === 'desktop') return timelineRef.value?.adopt(request) ?? false;
	composeOpen.value = true;
	void nextTick(() => {
		const composer = sheetComposerRef.value;
		if (composer?.adopt(request) === true) composer.focus();
		else { composeOpen.value = false; void os.postDirect(request); }
	});
	return true;
}

let releaseInterceptor: (() => void) | undefined;

const { pull, dragging: pullDragging, refreshing: pullRefreshing } = useHataPullRefresh(rootEl, {
	enabled: () => props.layout === 'mobile' && props.active && !composeOpen.value,
	refresh: () => tab.value === 'today' ? data.refresh() : timelineRef.value?.reload() ?? Promise.resolve(),
});

let loadedRevision: number | null = null;
watch([() => props.active, () => props.revision, showsToday], ([active, revision, today]) => {
	if (!active || !today || loadedRevision === revision) return;
	loadedRevision = revision;
	void data.refresh();
}, { immediate: true });

onMounted(() => {
	media = window.matchMedia?.('(prefers-reduced-motion: reduce)');
	onMediaChange();
	media?.addEventListener?.('change', onMediaChange);
	clockTimer = window.setInterval(() => {
		const previousDay = now.value.toDateString();
		now.value = new Date();
		if (props.active && showsToday.value && previousDay !== now.value.toDateString()) void data.refresh();
	}, 30_000);
	if (showsToday.value && ($i?.policies as Record<string, unknown> | undefined)?.canUseMascot !== false) void loadMascot().catch(() => { /* マスコットが読めなくてもホームは出す */ });
	releaseInterceptor = os.registerPostFormInterceptor(interceptPostForm);
});

onBeforeUnmount(() => {
	media?.removeEventListener?.('change', onMediaChange);
	window.clearInterval(clockTimer);
	releaseInterceptor?.();
});

// 旗鯖fork: スマホの投稿シートはホームを離れると閉じる（開いたまま残らない）。入力中なら、離れる前にシェルが確認する。
function composeSheetOpen(): boolean { return props.layout === 'mobile' && composeOpen.value; }

// 旗鯖fork(2026-11-20): ケースの縁に描く公開範囲の枠色（シェルが下のナビの縁にも続けて描く）
const composeRingValue = computed(() => props.layout === 'mobile' && props.composeTarget && composeOpen.value ? sheetComposerRef.value?.ring ?? null : null);
const composeRingStyle = computed(() => composeRingValue.value ? { '--hg-ring-color': composeRingValue.value.color, '--hg-ring-width': `${composeRingValue.value.width}px` } : undefined);

function composeRing(): { color: string; width: number } | null { return composeRingValue.value; }

function composeDirty(): boolean { return composeSheetOpen() && sheetComposerRef.value?.hasContent === true; }

function closeCompose(discard: boolean): void {
	if (discard) sheetComposerRef.value?.discard();
	composeOpen.value = false;
}

watch(() => props.active, active => { if (!active) composeOpen.value = false; });

defineExpose({ markWatered: data.markWatered, refresh: data.refresh, openCompose, composeSheetOpen, composeDirty, closeCompose, composeRing });
</script>

<style lang="scss" module>
// 寸法・色・動きはキャンバス（Main / Mobile と hg-motion.css）に合わせる。色は --hl-*（utility/hata-look.ts）だけを使う。
$ease: cubic-bezier(0.2, 0.75, 0.2, 1);

.root {
	box-sizing: border-box;
	width: 100%;
	min-height: 100%;
	padding: 14px 32px 16px;
	background-color: var(--hl-bg);
	background-image: var(--hl-bg-image, none);
	// 段階⑤: オーロラ系統のにじみは画面に固定する（入れ子の面どうしで継ぎ目が出ない）
	background-attachment: fixed;
	color: var(--hl-text);
	font-family: 'Zen Kaku Gothic New', system-ui, sans-serif;
	font-size: 15px;
	line-height: 1.55;
	word-break: auto-phrase;
	line-break: strict;
	transition: background-color 0.5s, color 0.5s;

	&[data-layout='desktop'] { height: 100%; }
	&[data-layout='mobile'] { padding: 0 0 104px; }

	@media (max-width: 1100px) {
		&[data-layout='desktop'] { height: auto; }
	}

	button { font-family: inherit; }
	button:focus-visible { outline: 2px solid var(--hl-accent); outline-offset: 2px; }
}

// 旗鯖fork: 広い画面でも左右に余白を残さず、幅いっぱいに使う（利用者の指摘 2026-11-17）。
.main {
	margin: 0 auto;
	display: grid;
	grid-template-columns: repeat(3, minmax(0, 1fr));
	gap: 20px;
	// シェルの見出しぶんを引いた高さに収める（デザインは 100vh - 96px、最低 760px）。
	height: 100%;
	min-height: 760px;

	@media (max-width: 1100px) {
		display: flex;
		flex-direction: column;
		height: auto;
	}
}

.pullArea {
	position: relative;

	.root[data-layout='desktop'] & { height: 100%; }

	@media (max-width: 1100px) {
		.root[data-layout='desktop'] & { height: auto; }
	}
}

.stack {
	padding: 0 16px;
	transition: transform 0.45s $ease;

	&[data-dragging='true'] { transition: none; }
	.root[data-motion='false'] & { transition: none; }
}

// 引っ張って更新の目印。中身と一緒には動かず、引いたぶんだけ上に広がる。
.pullIndicator {
	position: absolute;
	top: 0;
	left: 0;
	right: 0;
	display: flex;
	align-items: center;
	justify-content: center;
	overflow: hidden;
	color: var(--hl-sub);
	pointer-events: none;
}

.pullIcon[data-spinning='true'] {
	.root[data-motion='true'] & { animation: hgSpin 0.9s linear infinite; }
}

// スマホの投稿シート（UI S の投稿欄をそのまま載せる）。
.sheet {
	box-sizing: border-box;
	display: flex;
	flex-direction: column;
	gap: 10px;
	margin: 0;
	padding: 10px 18px 24px;
	border-top: 1px solid var(--hl-line);
	border-radius: 26px 26px 0 0;
	background: var(--hl-panel);
	color: var(--hl-text);
	box-shadow: 0 -18px 40px rgba(0, 0, 0, 0.35);
	font-family: 'Zen Kaku Gothic New', system-ui, sans-serif;
}

.sheetDocked { border-top: 0; border-radius: 0; box-shadow: none; padding-bottom: 12px; background: transparent; }

// 下のナビの真上に置く投稿欄（シェルの ＋メニュー HatagoesCreateHost の形にそろえる。下のナビは上の角を落としてつながる）
.composeDock {
	position: relative;
	z-index: 6;
	flex: none;
	display: grid;
	grid-template-rows: 0fr;
	min-height: 0;
	max-height: 70dvh;
	margin: 0 12px;
	overflow: hidden;
	border: 1px solid var(--hl-line);
	border-bottom: 0;
	border-radius: 24px 24px 0 0;
	background: var(--hl-panel);
	box-shadow: 0 -18px 40px -24px rgba(0, 0, 0, 0.45);
	opacity: 0;
	transform: translateY(16px);
	transition: grid-template-rows 360ms cubic-bezier(.22, 1, .36, 1), opacity 260ms ease, transform 360ms cubic-bezier(.22, 1, .36, 1), border-color 0s 360ms;

	> div { min-height: 0; overflow: auto; overscroll-behavior: contain; }

	&[data-open='false'] { border-color: transparent; border-top-width: 0; }
	&[data-open='true'] { grid-template-rows: 1fr; opacity: 1; transform: none; transition-delay: 0s; }
	&[data-open='true'][data-ring='true'] { border-color: var(--hg-ring-color); border-width: var(--hg-ring-width); border-bottom-width: 0; }
}

.composeScrim { position: absolute; inset: 0; z-index: 5; background: #0005; }
.composeScrimMoving { transition: opacity 260ms ease; }
.composeScrimHidden { opacity: 0; }

@media (prefers-reduced-motion: reduce) {
	.composeDock, .composeScrimMoving { transition: none; }
}

.grabber {
	align-self: center;
	display: flex;
	align-items: center;
	justify-content: center;
	width: 64px;
	height: 18px;
	margin: -4px 0 -2px;
	padding: 0;
	border: 0;
	background: transparent;
	cursor: pointer;

	span { width: 40px; height: 4px; border-radius: 999px; background: var(--hl-line2); }
}

.col {
	display: flex;
	flex-direction: column;
	gap: 12px;
	min-height: 0;
}

.case {
	position: relative;
	z-index: 2;
	margin: 4px 16px 0;
	padding: 4px;
	box-sizing: border-box;
	background: var(--hl-panel);
	border: 1px solid var(--hl-line);
	border-radius: 999px;
}

.tabs {
	position: relative;
	display: grid;
	grid-template-columns: repeat(2, minmax(0, 1fr));
}

.tabPill {
	position: absolute;
	inset: 0 auto 0 0;
	width: 50%;
	border-radius: 999px;
	background: var(--hl-accent);
	transition: transform 0.5s $ease;

	&[data-tab='timeline'] { transform: translateX(100%); }
}

.tab {
	position: relative;
	z-index: 1;
	height: 40px;
	border: 0;
	border-radius: 999px;
	background: transparent;
	color: var(--hl-sub);
	font-family: 'Righteous', sans-serif !important;
	font-size: 15px;
	letter-spacing: 0.02em;
	cursor: pointer;
	transition: color 0.45s;

	&[aria-pressed='true'] { color: var(--hl-on-accent); }
}

.tabWord {
	position: relative;
	display: inline-flex;
	align-items: center;
	justify-content: center;
	min-width: 70px;
	height: 24px;
}

.tabWordWide { min-width: 90px; }

// アイコンのふだんの状態は「見えない」。動きが止まる環境でも文字に重ならない。
.tabIcon {
	position: absolute;
	left: 50%;
	top: 2px;
	margin-left: -10px;
}

.stack > .col { padding-top: 16px; }

.window {
	.root[data-layout='mobile'] & { margin: 0 -16px; }
}

.card {
	box-sizing: border-box;
	flex: none;
	display: flex;
	flex-direction: column;
	gap: 10px;
	padding: 14px 16px;
	background: var(--hl-panel);
	border: 1px solid var(--hl-line);
	border-radius: 18px;
	transition: transform 0.4s $ease, box-shadow 0.4s $ease, border-color 0.3s, background-color 0.3s;

	.root[data-layout='desktop'] &:hover { transform: translateY(-2px); box-shadow: 0 10px 28px rgba(0, 0, 0, 0.18); }
}

.compact { gap: 8px; padding: 10px 16px 12px; }
.grow { flex: 1; min-height: 0; }
.list { gap: 0; padding: 12px 18px 6px; }
// 旗鯖fork(2026-11-20): 角の切り取りは clip で（hidden だとスクロールの箱になり、スマホのタイムラインの見出しの sticky が効かない）。clip が無いブラウザは hidden のまま
.flush { gap: 0; padding: 0; overflow: hidden; overflow: clip; }
.mini { gap: 8px; padding: 12px 14px; }

.root[data-layout='mobile'] {
	.list { padding: 10px 16px 4px; }
	.mini { padding: 14px; }
}

.head {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 8px;
}

.flushHead { gap: 4px; padding: 10px 12px 6px 18px; }

.root[data-layout='mobile'] .flushHead { padding: 10px 16px 6px; }

.title {
	margin: 0;
	display: flex;
	align-items: center;
	gap: 8px;
	font-family: 'Righteous', sans-serif;
	font-weight: 400;
	font-size: 17px;
	letter-spacing: 0.02em;

	.root[data-layout='mobile'] & { font-size: 16px; }
}

.small { font-size: 15px !important; }
.fill { flex: 1; }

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
	padding: 0 6px;
	border: 0;
	background: transparent;
	color: var(--hl-accent);
	font-family: 'Righteous', sans-serif !important;
	font-size: 13px;
	letter-spacing: 0.04em;
	cursor: pointer;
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

	&[data-open='true'] { background: var(--hl-panel2); color: var(--hl-text); }

	.root[data-layout='mobile'] & { width: 44px; height: 44px; }
}

.edge {
	margin-right: -10px;

	.root[data-layout='mobile'] & { margin: -10px -12px -10px 0; }
}

.corner {
	margin: -10px -10px -10px 0;

	.root[data-layout='mobile'] & { margin: -12px -12px -12px 0; }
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
	padding: 8px 0;
	color: var(--hl-muted);
	font-size: 13px;

	button {
		margin-left: 6px;
		padding: 0;
		border: 0;
		background: none;
		color: var(--hl-accent);
		text-decoration: underline;
		cursor: pointer;
	}
}

.pad { padding: 10px 18px 12px; border-top: 1px solid var(--hl-line); }

.mincho {
	margin: 2px 0 0;
	font-family: 'Zen Old Mincho', 'Shippori Mincho B1', serif;
	font-size: 20px;
	font-weight: 500;

	.root[data-layout='mobile'] & { margin: 0; font-size: 18px; }
}

// Now Feeling
.moods {
	display: grid;
	grid-template-columns: repeat(5, minmax(0, 1fr));
	gap: 6px;
}

.mood {
	height: 58px;
	padding: 4px 2px;
	border: 1px solid var(--hl-line);
	border-radius: 12px;
	background: var(--hl-panel2);
	color: var(--hl-sub);
	display: flex;
	flex-direction: column;
	align-items: center;
	justify-content: center;
	gap: 3px;
	cursor: pointer;

	span { font-size: 11px; white-space: nowrap; }

	&[aria-pressed='true'] {
		border-color: var(--hl-accent);
		background: var(--hl-accent-soft);
		color: var(--hl-text);
	}
}

.meals {
	display: flex;
	align-items: center;
	gap: 8px;

	h3 { margin: 0 4px 0 0; font-size: 13px; font-weight: 700; }
}

.meal {
	min-width: 0;
	height: 40px;
	padding: 0 16px;
	border: 1px dashed var(--hl-line2);
	border-radius: 999px;
	background: transparent;
	color: var(--hl-sub);
	font-size: 13px;
	display: flex;
	align-items: center;
	gap: 6px;
	overflow: hidden;
	white-space: nowrap;
	text-overflow: ellipsis;
	cursor: pointer;

	&[aria-pressed='true'] {
		padding: 0 14px;
		border-style: solid;
		background: var(--hl-panel2);
		color: var(--hl-text);
	}
}

// Weekly Feeling
.week {
	display: grid;
	grid-template-columns: repeat(7, minmax(0, 1fr));
	gap: 6px;
}

.day {
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: 4px;
	font-size: 11px;
	color: var(--hl-muted);
}

.bar {
	display: block;
	box-sizing: border-box;
	width: 100%;
	height: 26px;
	border-radius: 8px;
	transition: background-color 0.5s;

	&[data-empty='true'] { border: 1px dashed var(--hl-line2); }
}

// Hataskey App
.apps { gap: 6px; padding: 10px 14px; }

.root[data-layout='mobile'] .apps { padding: 12px 12px 10px; }

.scroll {
	flex: 1;
	min-height: 0;
	overflow-y: auto;
	scrollbar-width: none;

	&::-webkit-scrollbar { display: none; }

	.root[data-layout='mobile'] & { overflow: visible; }
}

.appGrid {
	display: grid;
	grid-template-columns: repeat(6, minmax(0, 1fr));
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
	width: 40px;
	height: 40px;
	display: flex;
	align-items: center;
	justify-content: center;
	color: var(--hl-accent);
	font-size: 22px;

	.root[data-layout='mobile'] & { width: 48px; height: 48px; }
}

.tileLabel {
	max-width: 100%;
	font-size: 10.5px;
	line-height: 1.3;
	white-space: nowrap;
	overflow: hidden;
	text-overflow: ellipsis;

	.root[data-layout='mobile'] & { font-size: 11px; white-space: normal; text-align: center; }
}

.more {
	display: flex;
	justify-content: center;
	padding-top: 2px;
}

.moreButton {
	width: 44px;
	height: 30px;
	padding: 0;
	border: 1px solid var(--hl-line);
	border-radius: 999px;
	background: transparent;
	color: var(--hl-accent);
	display: flex;
	align-items: center;
	justify-content: center;
	cursor: pointer;

	.root[data-layout='mobile'] & { width: 56px; height: 36px; }
}

.chevron, .plus {
	transition: transform 0.45s $ease;
}

.chevron[data-open='true'] { transform: rotate(180deg); }
.plus[data-open='true'] { transform: rotate(45deg); }

// Next Task
.next {
	flex-direction: row;
	align-items: center;
	gap: 12px;
	padding: 14px 18px;

	.root[data-layout='mobile'] & { padding: 12px 16px; }
}

.nextCopy { flex: 1; min-width: 0; }

.nextEvent {
	max-width: 100%;
	margin-top: 2px;
	padding: 0;
	border: 0;
	background: transparent;
	color: var(--hl-text);
	text-align: left;
	display: flex;
	flex-direction: column;
	cursor: pointer;

	small { font-family: 'Righteous', sans-serif; font-size: 12px; color: var(--hl-muted); }
	span { font-family: 'Zen Old Mincho', 'Shippori Mincho B1', serif; font-size: 20px; font-weight: 500; overflow-wrap: anywhere; }

	.root[data-layout='mobile'] & span { font-size: 18px; }
}

// ToDo
.todo {
	display: flex;
	align-items: center;
	gap: 10px;
	min-height: 44px;
	border-top: 1px solid var(--hl-line);

	.root[data-layout='mobile'] & { gap: 8px; min-height: 46px; }
}

.check {
	flex: none;
	width: 44px;
	height: 44px;
	margin-left: -12px;
	padding: 0;
	border: 0;
	background: transparent;
	color: var(--hl-muted);
	display: flex;
	align-items: center;
	justify-content: center;
	cursor: pointer;

	&:disabled { opacity: 0.45; cursor: wait; }
}

.todoTitle {
	flex: 1;
	min-width: 0;
	padding: 0;
	border: 0;
	background: transparent;
	color: var(--hl-text);
	font-size: 14px;
	text-align: left;
	overflow-wrap: anywhere;
	cursor: pointer;
}

.due {
	flex: none;
	font-family: 'Righteous', sans-serif;
	font-size: 12px;
	color: var(--hl-muted);

	&[data-overdue='true'] { color: var(--hl-accent); }
}

// HataFeed
.collapse {
	display: grid;
	grid-template-rows: 0fr;
	opacity: 0;
	transition: grid-template-rows 0.48s $ease, opacity 0.32s $ease;

	> div { min-height: 0; overflow: hidden; }

	&[data-open='true'] { grid-template-rows: 1fr; opacity: 1; }
}

.feedMenu {
	display: grid;
	grid-template-columns: repeat(2, minmax(0, 1fr));
	gap: 8px;
	padding: 8px 0 10px;
}

.feedAction {
	height: 44px;
	border: 1px solid var(--hl-line2);
	border-radius: 14px;
	background: var(--hl-panel2);
	color: var(--hl-text);
	font-size: 13px;
	display: flex;
	align-items: center;
	justify-content: center;
	gap: 8px;
	cursor: pointer;

	.root[data-layout='mobile'] & { height: 46px; gap: 6px; }
}

.issue {
	width: 100%;
	padding: 10px 0;
	border: 0;
	border-top: 1px solid var(--hl-line);
	background: transparent;
	color: var(--hl-text);
	text-align: left;
	display: flex;
	flex-direction: column;
	gap: 6px;
	cursor: pointer;
}

.issueMeta {
	display: flex;
	align-items: center;
	gap: 8px;
	font-size: 12px;
	color: var(--hl-muted);
}

.issueNo { font-family: 'Righteous', sans-serif; font-size: 13px; }

.pill {
	padding: 1px 8px;
	border: 1px solid var(--hl-line2);
	border-radius: 999px;
	color: var(--hl-text);
}

.issueTitle { font-size: 14px; font-weight: 500; }

.steps {
	display: grid;
	grid-template-columns: repeat(4, minmax(0, 1fr));
	gap: 4px;

	> span {
		display: block;
		height: 4px;
		border-radius: 999px;
		background: var(--hl-line);

		&[data-on='true'] { background: var(--hl-sub); }
	}
}

// Flowers / Hatady
.pair {
	flex: none;
	display: grid;
	grid-template-columns: repeat(2, minmax(0, 1fr));
	gap: 12px;
}

.flower {
	min-width: 0;
	padding: 0;
	border: 0;
	background: transparent;
	color: var(--hl-text);
	text-align: left;
	display: flex;
	align-items: center;
	gap: 10px;
	cursor: pointer;
}

.flowerRing {
	--progress: 0%;
	flex: none;
	box-sizing: border-box;
	width: 38px;
	height: 38px;
	padding: 3px;
	border-radius: 999px;
	background: conic-gradient(var(--hl-accent) var(--progress), var(--hl-line) 0);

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

	img, svg { width: 80%; height: 80%; object-fit: contain; }
}

.cover { flex: none; display: flex; }

.miniCopy {
	min-width: 0;
	display: flex;
	flex-direction: column;

	b { font-size: 15px; font-weight: 700; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
	small { font-family: 'Righteous', sans-serif; font-size: 12px; color: var(--hl-muted); }

	.root[data-layout='mobile'] & { flex-direction: row; align-items: baseline; gap: 6px; }
}

/* 旗鯖fork: 咲ききった花の「Harvest」。水やりより目立たせる */
.harvest { border-color: var(--hl-accent) !important; background: var(--hl-accent) !important; color: var(--hl-on-accent) !important; }

.water {
	height: 40px;
	border: 1px solid var(--hl-line2);
	border-radius: 12px;
	background: var(--hl-panel2);
	color: var(--hl-text);
	font-family: 'Righteous', sans-serif !important;
	font-size: 14px;
	letter-spacing: 0.03em;
	display: flex;
	align-items: center;
	justify-content: center;
	gap: 6px;
	cursor: pointer;

	&:disabled { opacity: 0.55; cursor: default; }

	.root[data-layout='mobile'] & { height: 44px; }
}

.progress {
	height: 6px;
	border-radius: 999px;
	background: var(--hl-line);
	overflow: hidden;

	> div { height: 100%; background: var(--hl-accent); }
}

.pages { font-family: 'Righteous', sans-serif; font-size: 12px; color: var(--hl-muted); }

// Notifications
.notice {
	width: 100%;
	padding: 8px 18px;
	border: 0;
	border-top: 1px solid var(--hl-line);
	background: transparent;
	color: var(--hl-text);
	text-align: left;
	display: flex;
	align-items: center;
	gap: 12px;
	cursor: pointer;

	.root[data-layout='mobile'] & { gap: 10px; padding: 10px 16px; }
}

.avatar {
	flex: none;
	width: 34px;
	height: 34px;
	border-radius: 999px;
	object-fit: cover;
	background: var(--hl-panel2);
	color: var(--hl-text);
	display: flex;
	align-items: center;
	justify-content: center;
	font-size: 14px;
	font-weight: 700;
}

.noticeCopy {
	flex: 1;
	min-width: 0;
	display: flex;
	flex-direction: column;
	font-size: 13px;

	small { font-size: 12px; color: var(--hl-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
}

// 名前と動作のあいだは全角1字ぶん空ける（デザインでは全角スペース）。
.what { margin-left: 1em; }

.age {
	flex: none;
	font-family: 'Righteous', sans-serif;
	font-size: 12px;
	color: var(--hl-muted);
	white-space: nowrap;
}

// 回転・押し込み・出てくる動きは、アニメーションの設定と「視差効果を減らす」で止める。
.press {
	transition: transform 0.18s $ease, background-color 0.25s, color 0.25s, border-color 0.25s, opacity 0.25s;

	&:hover { opacity: 0.92; }

	.root[data-motion='true'] &:active { transform: scale(0.95); }
}

button.press:disabled { opacity: 0.5; cursor: default; }

.spin {
	.root[data-motion='true'] &[data-spinning='true'] { animation: hgSpin 0.9s linear infinite; }
}

.root[data-motion='true'] {
	.rise { animation: hgRise 0.72s $ease both; }
	.tabIcon { animation: hgIconPop 1.1s $ease both; }
	.wordIn { animation: hgWordIn 1.1s $ease both; }
	.ring { animation: hgRing 0.6s $ease both; }
	.mood[aria-pressed='true'] { animation: hgPop 0.38s $ease; }
}

.root[data-motion='false'] {
	.card, .press, .tile, .tabPill, .tab, .collapse, .chevron, .plus, .bar { transition: none; }
}

.ring {
	position: relative;
	display: block;
	box-sizing: border-box;
	width: 66px;
	height: 66px;
	border: 2px solid rgba(255, 255, 255, 0.75);
	border-radius: 999px;
	box-shadow: 0 8px 24px rgba(0, 0, 0, 0.3);
	overflow: hidden;
	background: rgba(255, 255, 255, 0.12);

	.root[data-layout='mobile'] & { width: 56px; height: 56px; box-shadow: 0 8px 22px rgba(0, 0, 0, 0.3); }
}

.mascot {
	position: absolute;
	inset: 3px;
	width: calc(100% - 6px);
	height: calc(100% - 6px);
	border-radius: 999px;
	object-fit: cover;
	object-position: center top;
}

@keyframes hgRise { from { opacity: 0; transform: translateY(16px); } to { opacity: 1; transform: none; } }
@keyframes hgSpin { to { transform: rotate(360deg); } }
@keyframes hgRing { from { opacity: 0; transform: scale(0.6); } to { opacity: 1; transform: none; } }
@keyframes hgPop { 0% { transform: scale(1); } 40% { transform: scale(1.18); } 100% { transform: scale(1); } }
@keyframes hgIconPop {
	0% { opacity: 0; transform: scale(0.3) rotate(-60deg); }
	30% { opacity: 1; transform: scale(1.15) rotate(0deg); }
	52% { opacity: 1; transform: scale(1); }
	72% { opacity: 0; transform: scale(0.55) translateY(-6px); }
	100% { opacity: 0; transform: scale(0.55) translateY(-6px); }
}
@keyframes hgWordIn {
	0%, 50% { opacity: 0; transform: translateY(8px); letter-spacing: 0.32em; filter: blur(3px); }
	100% { opacity: 1; transform: none; letter-spacing: 0.02em; filter: blur(0); }
}

@media (prefers-reduced-motion: reduce) {
	.rise, .tabIcon, .wordIn, .ring, .mood, .spin { animation: none !important; }
}
</style>
