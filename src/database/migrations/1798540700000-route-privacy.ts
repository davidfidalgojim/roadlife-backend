import type {MigrationInterface, QueryRunner} from 'typeorm';

export class RoutePrivacy1798540700000 implements MigrationInterface {
  async up(query:QueryRunner) {
    await query.query(`
      ALTER TABLE driving_routes
      ADD COLUMN public_share_id uuid,
      ADD COLUMN hidden_share_fields text[] NOT NULL DEFAULT '{}',
      ADD CONSTRAINT driving_routes_single_audience CHECK (public_share_id IS NULL OR NOT share_with_friends);
      CREATE UNIQUE INDEX driving_routes_public_share ON driving_routes(public_share_id) WHERE public_share_id IS NOT NULL;
    `);
  }
  async down(query:QueryRunner) {
    await query.query(`
      DROP INDEX driving_routes_public_share;
      ALTER TABLE driving_routes DROP CONSTRAINT driving_routes_single_audience,
        DROP COLUMN public_share_id, DROP COLUMN hidden_share_fields;
    `);
  }
}
