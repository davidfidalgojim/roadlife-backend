import type { MigrationInterface, QueryRunner } from 'typeorm';
export class ProfileGarage1798540100000 implements MigrationInterface {
  async up(query: QueryRunner) {
    await query.query(`ALTER TABLE users ADD COLUMN display_name varchar(80), ADD COLUMN bio varchar(400), ADD COLUMN avatar_key uuid, ADD COLUMN email_verified_at timestamptz`);
    await query.query(`CREATE TABLE email_verifications (user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, token_hash varchar(64) NOT NULL UNIQUE, expires_at timestamptz NOT NULL, issued_at timestamptz NOT NULL)`);
    await query.query(`CREATE TABLE vehicles (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 brand varchar(80) NOT NULL,
 model varchar(80) NOT NULL,
 version varchar(100),
 generation varchar(80),
 nickname varchar(80),
 year integer,
 engine varchar(100),
 displacement_cc integer,
 power_kw numeric(10,2),
 torque_nm integer,
 fuel_type varchar(32),
 transmission varchar(32),
 drivetrain varchar(32),
 body_type varchar(32),
 color varchar(60),
 mileage_km integer,
 description varchar(2000),
 is_active boolean NOT NULL DEFAULT false,
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now())`);
    await query.query(`CREATE TABLE vehicle_modifications (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), vehicle_id uuid NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE,
 name varchar(100) NOT NULL,
 category varchar(32) NOT NULL,
 manufacturer varchar(100),
 product_model varchar(100),
 description varchar(2000),
 installed_at date,
 mileage_at_installation_km integer,
 cost numeric(10,2),
 currency varchar(3),
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now())`);
    await query.query(`CREATE TABLE vehicle_images (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), vehicle_id uuid NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE, storage_key uuid NOT NULL UNIQUE, mime_type varchar(32) NOT NULL, size integer NOT NULL CHECK(size > 0), sort_order integer NOT NULL, is_primary boolean NOT NULL, created_at timestamptz NOT NULL DEFAULT now())`);
    await query.query(`CREATE INDEX vehicles_user_idx ON vehicles(user_id); CREATE INDEX vehicle_modifications_vehicle_idx ON vehicle_modifications(vehicle_id); CREATE INDEX vehicle_images_vehicle_idx ON vehicle_images(vehicle_id); CREATE UNIQUE INDEX vehicles_one_active ON vehicles(user_id) WHERE is_active; CREATE UNIQUE INDEX vehicle_images_one_primary ON vehicle_images(vehicle_id) WHERE is_primary`);
  }
  async down(query: QueryRunner) {
    await query.query(`DROP TABLE vehicle_images, vehicle_modifications, vehicles, email_verifications; ALTER TABLE users DROP COLUMN display_name, DROP COLUMN bio, DROP COLUMN avatar_key, DROP COLUMN email_verified_at`);
  }
}
