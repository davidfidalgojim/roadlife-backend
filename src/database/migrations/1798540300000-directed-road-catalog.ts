import type { MigrationInterface, QueryRunner } from 'typeorm';

export class DirectedRoadCatalog1798540300000 implements MigrationInterface {
  async up(query:QueryRunner) {
    await query.query(`
      CREATE TABLE road_graph_edges (
        network_version text NOT NULL,
        directed_id text NOT NULL,
        segment_id bigint NOT NULL REFERENCES road_segments(id) ON DELETE CASCADE,
        direction smallint NOT NULL CHECK(direction IN (-1,1)),
        PRIMARY KEY(network_version,directed_id)
      );
      CREATE INDEX road_graph_edges_segment ON road_graph_edges(segment_id);
    `);
  }
  async down(query:QueryRunner) { await query.query('DROP TABLE road_graph_edges'); }
}
