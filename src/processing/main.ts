import 'reflect-metadata';
import dataSource from '../database/data-source.js';
import { runWorker } from './route-worker.js';

try {
  await dataSource.initialize();
  await runWorker(dataSource);
} catch {
  console.error('RoadLife route worker could not start.');
  process.exitCode=1;
} finally {
  if(dataSource.isInitialized) await dataSource.destroy();
}
