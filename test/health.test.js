import assert from 'node:assert/strict';
import { test } from 'node:test';
import 'reflect-metadata';

import { NestFactory } from '@nestjs/core';
import { AppModule } from '../dist/app.module.js';

test('GET /health responds with HTTP 200 and a JSON status', async () => {
  const app = await NestFactory.create(AppModule, { logger: false });
  try {
    await app.listen(0, '127.0.0.1');
    const response = await fetch(`${await app.getUrl()}/health`);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { status: 'ok' });
  } finally {
    await app.close();
  }
});
