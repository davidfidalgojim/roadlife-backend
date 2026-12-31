import type {MigrationInterface, QueryRunner} from 'typeorm';

export class Friends1798540600000 implements MigrationInterface {
  async up(query:QueryRunner) {
    await query.query(`
      CREATE TABLE friendships (
        requester uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        recipient uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        requested_at timestamptz NOT NULL DEFAULT now(),
        accepted_at timestamptz,
        CHECK (requester <> recipient)
      );
      CREATE UNIQUE INDEX friendships_pair ON friendships (LEAST(requester,recipient),GREATEST(requester,recipient));
      CREATE INDEX friendships_requester ON friendships(requester);
      CREATE INDEX friendships_recipient ON friendships(recipient);
      ALTER TABLE driving_routes ADD COLUMN share_with_friends boolean NOT NULL DEFAULT false;
      CREATE INDEX driving_routes_shared ON driving_routes(user_id,started_at DESC,id)
        WHERE sync_status='synced' AND share_with_friends;
    `);
  }
  async down(query:QueryRunner) {
    await query.query(`
      DROP TABLE friendships;
      DROP INDEX driving_routes_shared;
      ALTER TABLE driving_routes DROP COLUMN share_with_friends;
    `);
  }
}
