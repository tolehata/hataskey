/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { test } from 'vitest';
import assert from 'node:assert/strict';
import { fitDialogWidth } from '../dialog-fit.js';

// お知らせの板は幅 1000px で組み、画面では fitDialogWidth の幅に縮めて見せる
const shownHeight = (w, box) => (w * box.h) / box.w;

test('on a portrait phone the dialog is 90% of the width', () => {
	assert.equal(fitDialogWidth({ vw: 375, vh: 812, boxW: 1000, boxH: 865 }), 337.5);
});

test('on a wide screen it stops at 560 px', () => {
	assert.equal(fitDialogWidth({ vw: 1440, vh: 900, boxW: 1000, boxH: 865 }), 560);
});

test('on a landscape phone (812x375) the whole dialog, button included, fits the height', () => {
	const box = { w: 1000, h: 865 };
	const w = fitDialogWidth({ vw: 812, vh: 375, boxW: box.w, boxH: box.h });
	assert.ok(shownHeight(w, box) <= 375 * 0.86 + 0.01, `shown height ${shownHeight(w, box)}`);
});

test('a long announcement shrinks to fit at 800x500 too', () => {
	const box = { w: 1000, h: 1600 };
	const w = fitDialogWidth({ vw: 800, vh: 500, boxW: box.w, boxH: box.h });
	assert.ok(shownHeight(w, box) <= 500 * 0.86 + 0.01);
});
