/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

'use strict';

// ブロックの中に入れないと、定義した変数がブラウザのグローバルスコープに登録されてしまい邪魔なので
(async () => {
	function isExpectedRateLimitRejection(event) {
		const code = event && event.reason && event.reason.code;
		return code === 'RATE_LIMIT_EXCEEDED' || code === 'BRIEF_REQUEST_INTERVAL';
	}

	window.onerror = (e) => {
		console.error(e);
		renderError('SOMETHING_HAPPENED', e);
	};
	window.onunhandledrejection = (e) => {
		// APIの利用上限はアプリ側で回復時刻と再試行導線を表示する。
		// ブート失敗へ昇格すると、既に起動済みのUI全体を覆ってしまう。
		if (isExpectedRateLimitRejection(e)) {
			e.preventDefault();
			return;
		}
		console.error(e);
		renderError('SOMETHING_HAPPENED_IN_PROMISE', e.reason || e);
	};

	let forceError = localStorage.getItem('forceError');
	if (forceError != null) {
		renderError('FORCED_ERROR', 'This error is forced by having forceError in local storage.');
		return;
	}

	//#region Detect language
	const supportedLangs = LANGS;
	/** @type { string } */
	let lang = localStorage.getItem('lang');
	if (lang == null || !supportedLangs.includes(lang)) {
		if (supportedLangs.includes(navigator.language)) {
			lang = navigator.language;
		} else {
			lang = supportedLangs.find(x => x.split('-')[0] === navigator.language);

			// Fallback
			if (lang == null) lang = 'en-US';
		}
	}

	// for https://github.com/misskey-dev/misskey/issues/10202
	if (lang == null || lang.toString == null || lang.toString() === 'null') {
		console.error('invalid lang value detected!!!', typeof lang, lang);
		lang = 'en-US';
	}
	//#endregion

	//#region 旗鯖fork: 起動に要るファイルの先読み
	/**
	 * JS は読んでみるまで次に要る JS が分からず、1 段ごとに通信の往復を待つ。配信側が調べておいた一覧をはじめにまとめて頼む。
	 * 取りに行かせるだけで、実行の順番は変えない。UI の決め方は boot/main-boot.ts に合わせるが、外れても余分に読むだけで動きは変わらない。
	 */
	function preloadApp(preload, search, savedUi, signedIn) {
		const hint = (rel, href, as) => {
			const link = document.createElement('link');
			link.rel = rel;
			if (as) link.as = as;
			link.href = href;
			document.head.appendChild(link);
		};
		const ui = new URLSearchParams(search).get('ui') ?? (signedIn ? savedUi ?? 'simple' : 'visitor');
		const root = Object.prototype.hasOwnProperty.call(preload.ui, ui) ? preload.ui[ui] : null;
		for (const file of [...preload.js, ...(root?.js ?? [])]) hint('modulepreload', `/vite/${lang}/${file}`);
		for (const file of root?.css ?? []) hint('preload', `/vite/${file}`, 'style');
	}

	if (CLIENT_ENTRY && typeof CLIENT_PRELOAD !== 'undefined' && CLIENT_PRELOAD) {
		preloadApp(CLIENT_PRELOAD, window.location.search, localStorage.getItem('ui'), !!localStorage.getItem('account'));
	}
	//#endregion

	//#region Script
	async function importAppScript() {
		await import(CLIENT_ENTRY ? `/vite/${CLIENT_ENTRY.replace('scripts', lang)}` : '/vite/src/_boot_.ts')
			.catch(async e => {
				console.error(e);
				renderError('APP_IMPORT', e);
			});
	}

	// タイミングによっては、この時点でDOMの構築が済んでいる場合とそうでない場合とがある
	if (document.readyState !== 'loading') {
		importAppScript();
	} else {
		window.addEventListener('DOMContentLoaded', () => {
			importAppScript();
		});
	}
	//#endregion

	let isSafeMode = (localStorage.getItem('isSafeMode') === 'true');

	if (!isSafeMode) {
		const urlParams = new URLSearchParams(window.location.search);

		if (urlParams.has('safemode') && urlParams.get('safemode') === 'true') {
			localStorage.setItem('isSafeMode', 'true');
			isSafeMode = true;
		}
	}

	//#region 旗鯖fork(UI V): Hataskey UI V の読み込み画面
	/**
	 * 開く UI が Hataskey UI V か。フロントが UI を決めるのと同じ順で見る（boot/main-boot.ts）：
	 * 住所の ?ui= があればそれ、なければ ?zen なら zen、ログインしていなければ visitor、ほかは端末の保存の ui。
	 * ログインしているかは、フロントの $i（i.ts）と同じく端末の保存の account があるか。
	 */
	function opensHataskeyUiV(search, savedUi, signedIn) {
		const params = new URLSearchParams(search);
		if (params.has('ui')) return params.get('ui') === 'virtual';
		if (params.has('zen') || !signedIn) return false;
		return savedUi === 'virtual';
	}

	// UI V を開くときだけ、読み込み画面（#splash）を UI V の暗い地にしてアイコンを出さない（style.css の html[data-boot-ui='virtual']）。
	// head の中で付けるので、body の #splash は初めからその見た目で描かれる
	if (opensHataskeyUiV(window.location.search, localStorage.getItem('ui'), !!localStorage.getItem('account'))) {
		document.documentElement.dataset.bootUi = 'virtual';
	}
	//#endregion

	//#region Theme
	if (!isSafeMode) {
		const theme = localStorage.getItem('theme');
		if (theme) {
			for (const [k, v] of Object.entries(JSON.parse(theme))) {
				document.documentElement.style.setProperty(`--MI_THEME-${k}`, v.toString());

				// HTMLの theme-color 適用
				if (k === 'htmlThemeColor') {
					for (const tag of document.head.children) {
						if (tag.tagName === 'META' && tag.getAttribute('name') === 'theme-color') {
							tag.setAttribute('content', v);
							break;
						}
					}
				}
			}
		}

		// 旗鯖fork(2026-12-19): テーマを引き継いだアカウントの Hataskey の配色（--hl-*）。Hatask などの画面が最初の 1 枚から同じ配色で描けるよう、
		// frontend の applyTheme（theme.ts）がアカウントごとに { users: { [id]: vars } } の形で控えた値を書く（2026-12-19 の形は { userId, vars } で 1 人分）。
		// 引き継ぐ前の人には控えが無い。今のアカウント（account）の控えだけを書く。もっと前の形（vars だけ）と壊れた控えは消す
		const hataLookVars = localStorage.getItem('hataLookVars');
		if (hataLookVars) {
			try {
				const copy = JSON.parse(hataLookVars);
				const users = copy == null ? null
					: copy.users != null && typeof copy.users === 'object' ? copy.users
					: typeof copy.userId === 'string' && copy.vars != null && typeof copy.vars === 'object' ? { [copy.userId]: copy.vars }
					: null;
				if (users == null) {
					localStorage.removeItem('hataLookVars');
				} else {
					const account = localStorage.getItem('account');
					const accountId = account ? JSON.parse(account).id : null;
					const vars = accountId != null && Object.prototype.hasOwnProperty.call(users, accountId) ? users[accountId] : null;
					if (vars != null && typeof vars === 'object') {
						for (const [k, v] of Object.entries(vars)) {
							if (k.startsWith('--hl-')) document.documentElement.style.setProperty(k, String(v));
						}
					}
				}
			} catch {
				localStorage.removeItem('hataLookVars');
			}
		}
	}

	const colorScheme = localStorage.getItem('colorScheme');
	if (colorScheme) {
		document.documentElement.style.setProperty('color-scheme', colorScheme);
	}
	//#endregion

	const fontSize = localStorage.getItem('fontSize');
	if (fontSize) {
		document.documentElement.classList.add('f-' + fontSize);
	}

	const useBoldFont = localStorage.getItem('useBoldFont');
	if (useBoldFont) {
		document.documentElement.classList.add('useBoldFont');
	}

	const useSystemFont = localStorage.getItem('useSystemFont');
	if (useSystemFont) {
		document.documentElement.classList.add('useSystemFont');
	}

	if (!isSafeMode) {
		const customCss = localStorage.getItem('customCss');
		if (customCss && customCss.length > 0) {
			const style = document.createElement('style');
			style.innerHTML = customCss;
			document.head.appendChild(style);
		}
	}

	async function addStyle(styleText) {
		let css = document.createElement('style');
		css.appendChild(document.createTextNode(styleText));
		document.head.appendChild(css);
	}

	async function renderError(code, details) {
		// Cannot set property 'innerHTML' of null を回避
		if (document.readyState === 'loading') {
			await new Promise(resolve => window.addEventListener('DOMContentLoaded', resolve));
		}

		let messages = null;
		const bootloaderLocales = localStorage.getItem('bootloaderLocales');
		if (bootloaderLocales) {
			messages = JSON.parse(bootloaderLocales);
		}
		if (!messages) {
			// older version of cherrypick does not store bootloaderLocales, stores locale as a whole
			const legacyLocale = localStorage.getItem('locale');
			if (legacyLocale) {
				const parsed = JSON.parse(legacyLocale);
				messages = {
					...(parsed._bootErrors ?? {}),
					reload: parsed.reload,
				};
			}
		}
		if (!messages) messages = {};

		messages = Object.assign({
			title: 'Failed to initialize Hataskey',
			solution: 'The following actions may solve the problem.',
			solution1: 'Update your os and browser',
			solution2: 'Disable an adblocker',
			solution3: 'Clear the browser cache',
			solution4: '(Tor Browser) Set dom.webaudio.enabled to true',
			otherOption: 'Other options',
			otherOption1: 'Clear preferences and cache',
			otherOption2: 'Start the simple client',
			otherOption3: 'Start the repair tool',
			otherOption4: 'Start Hataskey in safe mode',
			reload: 'Reload',
		}, messages);

		const safeModeUrl = new URL(window.location.href);
		// 旗鯖fork: コンカレントのアプリから戻った URL には ID Token が付くので、画面に出すリンクには入れない
		if (safeModeUrl.pathname === '/signin/concrnt') {
			safeModeUrl.hash = '';
			safeModeUrl.searchParams.delete('n');
		}
		safeModeUrl.searchParams.set('safemode', 'true');

		let errorsElement = document.getElementById('errors');

		if (!errorsElement) {
			document.body.innerHTML = `
			<svg class="icon-warning" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" stroke-width="2" stroke="currentColor" fill="none" stroke-linecap="round" stroke-linejoin="round">
				<path stroke="none" d="M0 0h24v24H0z" fill="none"></path>
				<path d="M12 9v2m0 4v.01"></path>
				<path d="M5 19h14a2 2 0 0 0 1.84 -2.75l-7.1 -12.25a2 2 0 0 0 -3.5 0l-7.1 12.25a2 2 0 0 0 1.75 2.75"></path>
			</svg>
			<h1>${messages.title}</h1>
			<button class="button-big" onclick="location.reload(true);">
				<span class="button-label-big">${messages?.reload}</span>
			</button>
			<p><b>${messages.solution}</b></p>
			<p>${messages.solution1}</p>
			<p>${messages.solution2}</p>
			<p>${messages.solution3}</p>
			<p>${messages.solution4}</p>
			<details style="color: rgb(255, 188, 220);">
				<summary>${messages.otherOption}</summary>
				<a href="${safeModeUrl}">
					<button class="button-small">
						<span class="button-label-small">${messages.otherOption4}</span>
					</button>
				</a>
				<br>
				<a href="/flush">
					<button class="button-small">
						<span class="button-label-small">${messages.otherOption1}</span>
					</button>
				</a>
				<br>
				<a href="/cli">
					<button class="button-small">
						<span class="button-label-small">${messages.otherOption2}</span>
					</button>
				</a>
				<br>
				<a href="/bios">
					<button class="button-small">
						<span class="button-label-small">${messages.otherOption3}</span>
					</button>
				</a>
			</details>
			<br>
			<div id="errors"></div>
			`;
			errorsElement = document.getElementById('errors');
		}
		const detailsElement = document.createElement('details');
		detailsElement.id = 'errorInfo';
		detailsElement.innerHTML = `
		<br>
		<summary>
			<code>ERROR CODE: ${code}</code>
		</summary>
		<code>${details.toString()} ${JSON.stringify(details)}</code>`;
		errorsElement.appendChild(detailsElement);
		addStyle(`
		* {
			font-family: BIZ UDGothic, Roboto, HelveticaNeue, Arial, sans-serif;
		}

		#cherypick_app,
		#splash {
			display: none !important;
		}

		body,
		html {
			background-color: rgb(28, 28, 37);
			color: #dfddcc;
			justify-content: center;
			margin: auto;
			padding: 10px;
			text-align: center;
		}

		button {
			border-radius: 999px;
			padding: 0px 12px 0px 12px;
			border: none;
			cursor: pointer;
			margin-top: 12px;

			&:not(:first-child) {
				margin-bottom: 12px;
			}
		}

		.button-big {
			background: linear-gradient(90deg, rgb(255, 207, 230), rgb(185, 216, 255));
			line-height: 50px;
		}

		.button-big:hover {
			background: rgb(255, 222, 241);
		}

		.button-small {
			background: rgb(35, 35, 47);
			line-height: 40px;
		}

		.button-small:hover {
			background: rgba(255, 255, 255, 0.1);
		}

		.button-label-big {
			color: rgb(28, 28, 37);
			font-weight: bold;
			font-size: 1.2em;
			padding: 12px;
		}

		.button-label-small {
			color: rgb(185, 216, 255);
			font-size: 16px;
			padding: 12px;
		}

		a {
			color: rgb(134, 179, 0);
			text-decoration: none;
		}

		p,
		li {
			font-size: 16px;
		}

		.icon-warning {
			color: #dec340;
			height: 4rem;
			padding-top: 2rem;
		}

		h1 {
			font-size: 1.5em;
			margin: 1em;
		}

		code {
			font-family: Fira, FiraCode, monospace;
		}

		#errorInfo {
			background: rgb(35, 35, 47);
			margin-bottom: 2rem;
			padding: 0.5rem 1rem;
			width: 40rem;
			border-radius: 10px;
			justify-content: center;
			margin: auto;
		}

		#errorInfo summary {
			cursor: pointer;
		}

		#errorInfo summary > * {
			display: inline;
		}

		@media screen and (max-width: 500px) {
			#errorInfo {
				width: 50%;
			}
		}`);
	}
})();
