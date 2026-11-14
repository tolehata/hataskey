/* SPDX-License-Identifier: AGPL-3.0-only */
import type { EntityManager } from 'typeorm';

type VisibleFlower = { id: string; userId: string; clientFlowerId: string };
type FlowerSpecies = { speciesId: string; speciesName?: string };
type HarvestSpecies = FlowerSpecies & { id: string; userId: string };

/** Call only with authorized flowers. Select the original legacy name, never the full entry or memories. */
export async function getVisibleHataskFlowerSpecies(manager: EntityManager, flowers: readonly VisibleFlower[]): Promise<Map<string, FlowerSpecies>> {
	if (flowers.length === 0) return new Map();
	const conditions = flowers.map((_, index) => `(harvest."userId" = $${index * 2 + 1} AND harvest.id = $${index * 2 + 2})`);
	const harvested: HarvestSpecies[] = await manager.query(`SELECT harvest.id, harvest."userId", harvest."speciesId",
		CASE WHEN harvest."speciesId" = 'legacy' THEN harvest.entry ->> 'name' END AS "speciesName"
		FROM hatask_flower_harvest harvest WHERE ${conditions.join(' OR ')}`, flowers.flatMap(flower => [flower.userId, flower.clientFlowerId]));
	const pairKey = (userId: string, id: string) => JSON.stringify([userId, id]);
	const byOwnerAndId = new Map(harvested.map(flower => [pairKey(flower.userId, flower.id), flower]));
	return new Map(flowers.flatMap(flower => {
		const source = byOwnerAndId.get(pairKey(flower.userId, flower.clientFlowerId));
		if (!source?.speciesId) return [];
		return [[flower.id, {
			speciesId: source.speciesId,
			...(source.speciesId === 'legacy' && typeof source.speciesName === 'string' && source.speciesName.trim() ? { speciesName: source.speciesName.slice(0, 80) } : {}),
		}] as const];
	}));
}
