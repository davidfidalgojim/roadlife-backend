import type { MigrationInterface, QueryRunner } from 'typeorm';

export class ElevationProfile1798540500000 implements MigrationInterface {
  async up(query: QueryRunner) {
    await query.query(`
      ALTER TABLE route_gps_points ADD COLUMN filtered_altitude double precision;
      WITH queued AS (
        INSERT INTO route_jobs(route_id)
        SELECT id FROM driving_routes
        WHERE sync_status='synced' AND finished_at IS NOT NULL AND processing_status IN ('processed','failed')
        ON CONFLICT DO NOTHING
        RETURNING route_id
      )
      UPDATE driving_routes SET processing_status='pending'
      WHERE id IN (SELECT route_id FROM queued);
    `);
  }
  async down(query: QueryRunner) {
    await query.query('ALTER TABLE route_gps_points DROP COLUMN filtered_altitude');
  }
}
