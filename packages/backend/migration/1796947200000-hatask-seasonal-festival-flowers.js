/* SPDX-License-Identifier: AGPL-3.0-only */
export class HataskSeasonalFestivalFlowers1796947200000 {
	name = 'HataskSeasonalFestivalFlowers1796947200000';

	async up(queryRunner) {
		// Only the currently growing flower changes. JSON merging preserves its
		// identity, festival seed receipt, growth, memories and any extra fields.
		await queryRunner.query(`
			UPDATE "hatask_drop_wallet" AS wallet
			SET flower = wallet.flower || jsonb_build_object(
				'speciesId', reward.species, 'name', reward.name, 'emoji', reward.emoji,
				'hanakotoba', '', 'rare', true
			)
			FROM (VALUES
				('spring', 'limited-dimorphotheca', 'ディモルフォセカ', '🌼'),
				('summer', 'limited-egret-orchid', 'サギソウ', '🌷'),
				('autumn', 'limited-nerine', 'ネリネ', '🌸'),
				('winter', 'limited-cymbidium', 'シンビジウム', '💐')
			) AS reward(season, species, name, emoji)
			WHERE wallet.flower->>'speciesId' = 'limited-evening-primrose'
			AND wallet.flower->>'season' = reward.season
		`);
	}

	async down() {
		// Data-only migration: keep the new flowers. Reversing by species would
		// also alter rewards earned after migration and cannot restore them safely.
	}
}
