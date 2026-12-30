/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type * as Misskey from 'misskey-js';
import type { HataTowerShape } from 'misskey-bubble-game';

type Pool = Misskey.entities.HataTowerPool;
type Material = { shape: HataTowerShape; image: Pool['images'][string] };
export type UsedMaterial = Pool['images'][string] & { id: string };

/** 今の回で使う、みんなの素材。駒の名前（m:<素材の id>）で引く。回ごとに入れ替える */
let materials = new Map<string, Material>();

export function setTowerMaterials(pool: Pool | null): void {
	materials = new Map((pool?.shapes ?? []).flatMap(shape => {
		const image = pool?.images[shape.name];
		return image == null ? [] : [[shape.name, { shape, image }]]; // 絵の無い形は、混ぜたハタキュ
	}));
}

export function findMaterial(name: string): Material | undefined {
	return materials.get(name);
}

export function materialNames(): string[] {
	return [...materials.keys()];
}

/** 塔に使った駒のうち、みんなの素材。同じ素材は 1 つにまとめる */
export function usedMaterials(names: Iterable<string>): UsedMaterial[] {
	return [...new Set(names)].flatMap(name => {
		const material = findMaterial(name);
		return material == null ? [] : [{ id: name.slice('m:'.length), ...material.image }];
	});
}
