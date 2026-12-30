import type { MigrationInterface, QueryRunner } from 'typeorm';

export class GpsDistanceAndEstimates1798540400000 implements MigrationInterface {
  async up(query: QueryRunner) {
    await query.query(`
      ALTER TABLE route_geometries DROP CONSTRAINT route_geometries_kind_check;
      ALTER TABLE route_geometries ADD CONSTRAINT route_geometries_kind_check
        CHECK (kind IN ('raw','validated','matched','estimated'));
      WITH queued AS (
        INSERT INTO route_jobs(route_id)
        SELECT id FROM driving_routes
        WHERE sync_status='synced' AND finished_at IS NOT NULL
          AND processing_status IN ('processed','failed')
        ON CONFLICT DO NOTHING
        RETURNING route_id
      )
      UPDATE driving_routes SET processing_status='pending'
      WHERE id IN (SELECT route_id FROM queued);
    `);
  }

  async down(query: QueryRunner) {
    await query.query(`
      DELETE FROM route_geometries WHERE kind='estimated';
      ALTER TABLE route_geometries DROP CONSTRAINT route_geometries_kind_check;
      ALTER TABLE route_geometries ADD CONSTRAINT route_geometries_kind_check
        CHECK (kind IN ('raw','validated','matched'));
    `);
  }
}
