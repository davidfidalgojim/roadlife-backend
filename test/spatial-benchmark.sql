\set ON_ERROR_STOP on
\timing on
BEGIN;
CREATE TEMP TABLE benchmark_routes (id integer PRIMARY KEY, owner integer NOT NULL, started_at timestamptz NOT NULL, distance double precision NOT NULL);
CREATE INDEX ON benchmark_routes(owner,started_at DESC,id DESC);
INSERT INTO benchmark_routes
SELECT n,1,now()-n*interval '1 hour',1000+n FROM generate_series(1,100) n;
ANALYZE benchmark_routes;
\echo 100 routes: history and aggregate
EXPLAIN (ANALYZE, BUFFERS) SELECT * FROM benchmark_routes WHERE owner=1 ORDER BY started_at DESC,id DESC LIMIT 20;
EXPLAIN (ANALYZE, BUFFERS) SELECT count(*),sum(distance) FROM benchmark_routes WHERE owner=1;
INSERT INTO benchmark_routes
SELECT n,1,now()-n*interval '1 hour',1000+n FROM generate_series(101,1000) n;
ANALYZE benchmark_routes;
\echo 1000 routes: history and aggregate
EXPLAIN (ANALYZE, BUFFERS) SELECT * FROM benchmark_routes WHERE owner=1 ORDER BY started_at DESC,id DESC LIMIT 20;
EXPLAIN (ANALYZE, BUFFERS) SELECT count(*),sum(distance) FROM benchmark_routes WHERE owner=1;

CREATE TEMP TABLE benchmark_points (route_id integer NOT NULL, sequence integer NOT NULL,
  original jsonb NOT NULL, point geometry(Point,4326) NOT NULL, PRIMARY KEY(route_id,sequence));
INSERT INTO benchmark_points
SELECT 1+(n-1)/1000,(n-1)%1000,jsonb_build_object('longitude',-3.8+(n%1000)*0.00005,'latitude',40.4),
  ST_SetSRID(ST_MakePoint(-3.8+(n%1000)*0.00005,40.4),4326) FROM generate_series(1,100000) n;
ANALYZE benchmark_points;
\echo 100000 positions: 500-point page
EXPLAIN (ANALYZE, BUFFERS) SELECT original FROM benchmark_points WHERE route_id=42 AND sequence>=250 ORDER BY sequence LIMIT 500;
INSERT INTO benchmark_points
SELECT 1+(n-1)/1000,(n-1)%1000,jsonb_build_object('longitude',-3.8+(n%1000)*0.00005,'latitude',40.4),
  ST_SetSRID(ST_MakePoint(-3.8+(n%1000)*0.00005,40.4),4326) FROM generate_series(100001,1000000) n;
ANALYZE benchmark_points;
\echo 1000000 positions: 500-point page
EXPLAIN (ANALYZE, BUFFERS) SELECT original FROM benchmark_points WHERE route_id=842 AND sequence>=250 ORDER BY sequence LIMIT 500;

CREATE TEMP TABLE benchmark_segments (id integer PRIMARY KEY, geom geometry(LineString,4326) NOT NULL);
CREATE INDEX ON benchmark_segments USING gist(geom);
INSERT INTO benchmark_segments
SELECT n, ST_SetSRID(ST_MakeLine(ST_MakePoint(-6+(n%500)*0.004,37+(n/500)*0.004),
  ST_MakePoint(-6+(n%500)*0.004+0.001,37+(n/500)*0.004+0.001)),4326) FROM generate_series(1,150000) n;
CREATE TEMP TABLE benchmark_coverage (segment_id integer NOT NULL, owner integer NOT NULL, portion int8range NOT NULL);
CREATE INDEX ON benchmark_coverage(segment_id,owner);
INSERT INTO benchmark_coverage SELECT id,1,int8range(0,600000000) FROM benchmark_segments;
INSERT INTO benchmark_coverage SELECT id,1,int8range(400000000,1000000000) FROM benchmark_segments WHERE id%2=0;
ANALYZE benchmark_segments;
ANALYZE benchmark_coverage;
\echo 150000 segments / 225000 interval records: viewport GeoJSON
EXPLAIN (ANALYZE, BUFFERS) WITH visible AS (
  SELECT b.id,b.geom,range_agg(c.portion) AS parts
  FROM benchmark_segments b JOIN benchmark_coverage c ON c.segment_id=b.id
  WHERE c.owner=1 AND b.geom && ST_MakeEnvelope(-5.4,37.5,-5.37,37.53,4326)
  GROUP BY b.id LIMIT 2000
)
SELECT octet_length(jsonb_agg(ST_AsGeoJSON(ST_LineSubstring(geom,lower(p)/1e9,upper(p)/1e9),6)::jsonb)::text)
FROM visible CROSS JOIN LATERAL unnest(parts) p;
ROLLBACK;

