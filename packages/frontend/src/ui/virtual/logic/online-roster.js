/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 左上のカプセルから伸びる「一緒にいる人」の一覧の分け方。
// 「この火を囲んでいる人」（自分が先頭）と「オンライン」（この火の人と自分を除いて名前順）の 2 つ。
// 2F 書斎にいる間は、最初の節が「この閲覧室にいる人」になる（フロアの設計 5.7：いまいる階の人を出す）。
// そのとき 1F の火を囲んでいる人は、オンラインの節に「1F ラウンジ」（place: 'lounge'。呼ぶ側が付ける）として出る。
// 本物はオンラインの人数しか取れない（get-online-users-count）ので、一覧の取り方は本物を作るときに決める。
// three も DOM も使わない。

/**
 * @typedef {{ id: string, name: string, place?: 'other-fire' | 'hataskey' | 'lounge' }} RosterPerson
 * @typedef {{ person: RosterPerson, place: 'fire' | 'study' | 'other-fire' | 'hataskey' | 'lounge', isMe: boolean }} RosterRow
 */

/** 節の見出し（渡されないときの日本語。本物の画面は言語ファイルから引いた字を渡す） */
const SECTION_TITLES = Object.freeze({ fire: 'この火を囲んでいる人', study: 'この閲覧室にいる人', online: 'オンライン' });

/**
 * @param {{ atFire: RosterPerson[], online: RosterPerson[], me: RosterPerson, floor?: number, titles?: { fire: string, study: string, online: string } }} m
 *   atFire はいまいる階の集まり（1F は火、2F は閲覧室）の人。titles は節の見出しの字（省くと日本語）。
 * @returns {[{ id: 'fire' | 'study', title: string, rows: RosterRow[] }, { id: 'online', title: string, rows: RosterRow[] }]}
 */
export function rosterSections({ atFire, online, me, floor = 1, titles = SECTION_TITLES }) {
	const study = floor === 2;
	const herePlace = study ? 'study' : 'fire';
	const fireRows = [me, ...atFire.filter(p => p.id !== me.id)].map(person => ({ person, place: herePlace, isMe: person.id === me.id }));
	const here = new Set(fireRows.map(r => r.person.id));
	const onlineRows = online
		.filter(p => !here.has(p.id))
		.sort((a, b) => a.name.localeCompare(b.name, 'ja'))
		.map(person => ({ person, place: person.place ?? 'hataskey', isMe: false }));
	return [
		study ? { id: 'study', title: titles.study, rows: fireRows } : { id: 'fire', title: titles.fire, rows: fireRows },
		{ id: 'online', title: titles.online, rows: onlineRows },
	];
}
