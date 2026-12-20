/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 道具（tools/make-sounds.mjs）が書いた音の一覧が、決まり（設計書 6.1）を守っているか。
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { LIFE_BYTES, LIFE_CLIPS, LIFE_FILE } from '../life-sounds.js';
import { SOUNDS, SOUND_VERSION, TOTAL_BYTES, SOUND_BASE } from '../sound-manifest.js';

// 配る音のファイルの置き場所（packages/frontend/assets/ui-v/sounds/）
const soundsDir = join(dirname(fileURLToPath(import.meta.url)), '../../../../../assets/ui-v/sounds');
const credits = readFileSync(join(soundsDir, '../../CREDITS.md'), 'utf8');

// マニフェストの全部の音の住所を集める
const allSoundUrls = () => SOUNDS.map(s => SOUND_BASE + s.file);
const LOOP_IDS = ['fire-a', 'fire-b', 'wave', 'rain-light', 'rain-heavy', 'wind', 'dawn', 'morning', 'day-spring', 'day-autumn', 'night', 'night-crickets', 'midnight'];
// 元が 93 秒より短いので、元の長さのまま使うループと、その元の長さ（秒）
const SHORT_SOURCES = { 'fire-a': 76.07, 'fire-b': 79.14, 'rain-light': 31.24, 'night-crickets': 66.5 };

test('all the sound files together stay within 5,000,000 bytes', () => {
	const total = TOTAL_BYTES + LIFE_BYTES;
	assert.ok(total <= 5_000_000, `total ${total}`);
	assert.equal(TOTAL_BYTES, SOUNDS.reduce((sum, s) => sum + s.bytes, 0));
});

test('生活音の配信用ファイルはクレジットに記載した1件だけ', () => {
	const files = readdirSync(soundsDir).filter(file => file.startsWith('life-'));
	assert.deepEqual(files, [LIFE_FILE]);
	assert.deepEqual(credits.match(/ui-v\/sounds\/life-[0-9a-f]{8}\.m4a/g), [`ui-v/sounds/${LIFE_FILE}`]);
});

test('生活音は内容に対応するファイル名を持ち、音の間に無音区間を設ける', () => {
	const file = readFileSync(join(soundsDir, LIFE_FILE));
	assert.equal(file.length, LIFE_BYTES);
	assert.equal(LIFE_FILE, `life-${createHash('sha256').update(file).digest('hex').slice(0, 8)}.m4a`);
	let end = 0;
	for (const { offset, duration, recording } of Object.values(LIFE_CLIPS)) {
		assert.ok(offset - end >= 0.05 && duration > 0);
		assert.ok(credits.includes(`-s${recording}.html`));
		end = offset + duration;
	}
	assert.ok(end < 10.89);
});

test('there are the thirteen loops the director expects', () => {
	const loops = SOUNDS.filter(s => s.kind === 'loop');
	assert.deepEqual(loops.map(s => s.id).sort(), [...LOOP_IDS].sort());
});

test('long loops run 90 seconds plus the 3-second overlap', () => {
	for (const s of SOUNDS.filter(x => x.kind === 'loop' && !(x.id in SHORT_SOURCES))) {
		assert.ok(s.loopSec != null, s.id);
		assert.ok(Math.abs(s.loopSec - 90) <= 0.1, `${s.id} loopSec ${s.loopSec}`);
		assert.ok(Math.abs(s.durationSec - 93) <= 0.2, `${s.id} durationSec ${s.durationSec}`);
	}
});

test('loops from short recordings keep the whole recording and loop 3 seconds early', () => {
	for (const [id, length] of Object.entries(SHORT_SOURCES)) {
		const s = SOUNDS.find(x => x.id === id);
		assert.ok(s && s.loopSec != null, id);
		assert.ok(Math.abs(s.durationSec - length) <= 0.3, `${id} durationSec ${s.durationSec}`);
		assert.ok(Math.abs(s.loopSec - (s.durationSec - 3)) <= 0.01, `${id} loopSec ${s.loopSec}`);
	}
});

test('there are 10 to 16 pops and 5 to 8 gull calls, and short sounds do not loop', () => {
	const pops = SOUNDS.filter(s => s.group === 'pop');
	const gulls = SOUNDS.filter(s => s.group === 'gull');
	assert.ok(pops.length >= 10 && pops.length <= 16, `pops ${pops.length}`);
	assert.ok(gulls.length >= 5 && gulls.length <= 8, `gulls ${gulls.length}`);
	for (const s of SOUNDS.filter(x => x.kind === 'shot')) assert.equal(s.loopSec, null, s.id);
	for (const id of ['horn', 'frog', 'insect-a', 'insect-b']) assert.ok(SOUNDS.some(s => s.id === id), id);
});

test('every listed file is in the mock and has the listed size', () => {
	for (const s of SOUNDS) assert.equal(statSync(join(soundsDir, s.file)).size, s.bytes, s.file);
});

test('every sound is served from client-assets', () => {
	const urls = allSoundUrls();
	assert.equal(urls.length, SOUNDS.length);
	assert.equal(urls.length, 38);
	for (const u of urls) assert.ok(u.startsWith('/client-assets/ui-v/sounds/'), u);
});

test('the version is eight hex digits', () => {
	assert.match(SOUND_VERSION, /^[0-9a-f]{8}$/);
});
