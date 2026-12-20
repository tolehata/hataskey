/* SPDX-License-Identifier: AGPL-3.0-only */
// Emit a self-checking PostgreSQL script. Run only on a disposable verification DB:
// node test/hatask-seasonal-flower-migration.mjs | psql -v ON_ERROR_STOP=1 <verification DB>
// Temporary fixtures shadow application tables; the transaction is rolled back.
import { HataskSeasonalFestivalFlowers1796947200000 } from '../migration/1796947200000-hatask-seasonal-festival-flowers.js';

const migration = new HataskSeasonalFestivalFlowers1796947200000();
const queryRunner = { query: async sql => console.log(`${sql};`) };
console.log(`
BEGIN;
CREATE TEMP TABLE hatask_drop_wallet ("userId" text PRIMARY KEY, flower jsonb, drops integer, seeds jsonb, "rareSeeds" jsonb);
INSERT INTO hatask_drop_wallet
SELECT season, jsonb_build_object('speciesId','limited-evening-primrose','season',season,
 'name','月見草','emoji','🌼','hanakotoba','','rare',true,'id','flower-'||season,
 'seedKey','festival:2026-'||season,'startedAt',123,'lastGrowthAt',456,
 'totalMinutes',1200,'targetMinutes',4800,'progress',25,'memory',jsonb_build_array('大切な思い出'),
 'extra',jsonb_build_object('keep',true)), 7, '[]', '[]'
FROM unnest(ARRAY['spring','summer','autumn','winter']) season;
INSERT INTO hatask_drop_wallet VALUES
 ('normal','{"speciesId":"sp1","season":"spring","name":"月見草"}',8,'[]','[]'),
 ('empty',NULL,9,'[]','[]'),
 ('new','{"speciesId":"limited-cymbidium","season":"winter"}',10,'[]','[]'),
 ('unknown','{"speciesId":"limited-evening-primrose","season":"unknown"}',11,'[]','[]');
CREATE TEMP TABLE migration_before AS SELECT * FROM hatask_drop_wallet;
`);
await migration.up(queryRunner);
console.log(`
DO $$ BEGIN
 IF (SELECT count(*) FROM hatask_drop_wallet WHERE flower->>'speciesId' IN
 ('limited-dimorphotheca','limited-egret-orchid','limited-nerine','limited-cymbidium')) <> 5
 THEN RAISE EXCEPTION 'not all four seasonal rewards were migrated'; END IF;
 IF EXISTS (
 SELECT 1 FROM hatask_drop_wallet w JOIN migration_before b USING ("userId")
 LEFT JOIN (VALUES
 ('spring','limited-dimorphotheca','ディモルフォセカ','🌼'),
 ('summer','limited-egret-orchid','サギソウ','🌷'),
 ('autumn','limited-nerine','ネリネ','🌸'),
 ('winter','limited-cymbidium','シンビジウム','💐')) r(season,species,name,emoji) ON r.season=w."userId"
 WHERE w.flower IS DISTINCT FROM CASE WHEN r.season IS NULL THEN b.flower ELSE
 b.flower || jsonb_build_object('speciesId',r.species,'name',r.name,'emoji',r.emoji,'hanakotoba','','rare',true) END
 OR (w.drops,w.seeds,w."rareSeeds") IS DISTINCT FROM (b.drops,b.seeds,b."rareSeeds")
 ) THEN RAISE EXCEPTION 'flower progress, metadata or wallet data changed unexpectedly'; END IF;
END $$;
CREATE TEMP TABLE migration_once AS SELECT * FROM hatask_drop_wallet;
`);
await migration.up(queryRunner);
console.log(`
DO $$ BEGIN
 IF EXISTS (SELECT * FROM hatask_drop_wallet EXCEPT SELECT * FROM migration_once)
 THEN RAISE EXCEPTION 'migration is not idempotent'; END IF;
END $$;
ROLLBACK;
SELECT 'PASS four seasons, growth and wallet preservation, unrelated flowers, idempotency' AS result;
`);
