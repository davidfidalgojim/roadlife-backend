import type {MigrationInterface, QueryRunner} from 'typeorm';

export class SavedFriendRoutes1798540900000 implements MigrationInterface {
  async up(query:QueryRunner) {
    await query.query(`CREATE TABLE saved_friend_routes (
      user_id uuid REFERENCES users(id) ON DELETE CASCADE,
      route_id uuid REFERENCES driving_routes(id) ON DELETE CASCADE,
      PRIMARY KEY (user_id,route_id)
    );
    CREATE INDEX saved_friend_routes_route ON saved_friend_routes(route_id)`);
  }

  async down(query:QueryRunner) {
    await query.query('DROP TABLE saved_friend_routes');
  }
}
