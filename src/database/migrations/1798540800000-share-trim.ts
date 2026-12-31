import type {MigrationInterface, QueryRunner} from 'typeorm';

export class ShareTrim1798540800000 implements MigrationInterface {
  async up(query:QueryRunner) {
    await query.query(`ALTER TABLE driving_routes ADD COLUMN share_trim_meters integer
      NOT NULL DEFAULT 0 CHECK (share_trim_meters BETWEEN 0 AND 10000)`);
  }

  async down(query:QueryRunner) {
    await query.query('ALTER TABLE driving_routes DROP COLUMN share_trim_meters');
  }
}
