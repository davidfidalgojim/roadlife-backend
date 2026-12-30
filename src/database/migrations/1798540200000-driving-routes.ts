import type { MigrationInterface, QueryRunner } from 'typeorm';

export class DrivingRoutes1798540200000 implements MigrationInterface {
  async up(query: QueryRunner) {
    await query.query(`
      CREATE EXTENSION IF NOT EXISTS postgis;
      CREATE TABLE driving_routes (
        id uuid PRIMARY KEY,
        user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        vehicle_id uuid REFERENCES vehicles(id) ON DELETE SET NULL,
        vehicle_name text,
        title varchar(120) NOT NULL,
        description varchar(2000),
        started_at timestamptz NOT NULL,
        finished_at timestamptz,
        expected_points integer,
        pauses jsonb NOT NULL DEFAULT '[]',
        sync_status text NOT NULL DEFAULT 'uploading' CHECK (sync_status IN ('uploading','synced','deleted')),
        processing_status text NOT NULL DEFAULT 'pending' CHECK (processing_status IN ('pending','processing','processed','failed')),
        statistics jsonb NOT NULL DEFAULT '{}',
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        deleted_at timestamptz,
        CHECK (finished_at IS NULL OR finished_at >= started_at)
      );
      CREATE INDEX driving_routes_owner_date ON driving_routes(user_id,started_at DESC,id DESC) WHERE sync_status='synced';
      CREATE INDEX driving_routes_vehicle_date ON driving_routes(user_id,vehicle_id,started_at DESC) WHERE sync_status='synced';
      CREATE TABLE route_gps_points (
        route_id uuid NOT NULL REFERENCES driving_routes(id) ON DELETE CASCADE,
        sequence integer NOT NULL CHECK (sequence>=0),
        id uuid NOT NULL,
        recorded_at timestamptz NOT NULL,
        original jsonb NOT NULL,
        point geometry(Point,4326) NOT NULL,
        quality text,
        PRIMARY KEY (route_id,sequence),
        UNIQUE (route_id,id)
      );
      CREATE TABLE route_geometries (
        route_id uuid NOT NULL REFERENCES driving_routes(id) ON DELETE CASCADE,
        kind text NOT NULL CHECK (kind IN ('raw','validated','matched')),
        geometry geometry(MultiLineString,4326) NOT NULL,
        confidence double precision,
        network_version text,
        algorithm_version text NOT NULL,
        processed_at timestamptz NOT NULL DEFAULT now(),
        PRIMARY KEY(route_id,kind)
      );
      CREATE INDEX route_geometries_spatial ON route_geometries USING gist(geometry);
      CREATE TABLE route_jobs (
        route_id uuid PRIMARY KEY REFERENCES driving_routes(id) ON DELETE CASCADE,
        available_at timestamptz NOT NULL DEFAULT now(),
        lease_until timestamptz,
        lease_token uuid,
        attempts integer NOT NULL DEFAULT 0
      );
      CREATE INDEX route_jobs_due ON route_jobs(available_at,lease_until);
      CREATE TABLE road_segments (
        id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        network_version text NOT NULL,
        external_id text NOT NULL,
        geometry geometry(LineString,4326) NOT NULL,
        length_meters double precision NOT NULL CHECK(length_meters>0),
        UNIQUE(network_version,external_id)
      );
      CREATE INDEX road_segments_spatial ON road_segments USING gist(geometry);
      CREATE TABLE route_road_segments (
        route_id uuid NOT NULL REFERENCES driving_routes(id) ON DELETE CASCADE,
        segment_id bigint NOT NULL REFERENCES road_segments(id) ON DELETE RESTRICT,
        sequence integer NOT NULL,
        direction smallint NOT NULL CHECK(direction IN (-1,1)),
        start_offset bigint NOT NULL CHECK(start_offset>=0 AND start_offset<1000000000),
        end_offset bigint NOT NULL CHECK(end_offset>start_offset AND end_offset<=1000000000),
        confidence double precision NOT NULL CHECK(confidence BETWEEN 0 AND 1),
        PRIMARY KEY(route_id,sequence)
      );
      CREATE INDEX route_road_segments_segment ON route_road_segments(segment_id,route_id);
    `);
  }
  async down(query: QueryRunner) {
    await query.query('DROP TABLE route_road_segments, road_segments, route_jobs, route_geometries, route_gps_points, driving_routes');
  }
}
