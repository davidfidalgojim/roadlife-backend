import assert from 'node:assert/strict';
import { test } from 'node:test';
import 'reflect-metadata';

import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { getDataSourceToken } from '@nestjs/typeorm';
import { HealthController } from '../dist/health.controller.js';

test('Health reports the database check as HTTP 200 or 503', async () => {
  let available = true;
  class HealthTestModule {}
  Module({
    controllers: [HealthController],
    providers: [{
      provide: getDataSourceToken(),
      useValue: {
        async query(sql) {
          assert.equal(sql, 'SELECT 1');
          if (!available) throw new Error('test database unavailable');
        },
      },
    }],
  })(HealthTestModule);
  const app = await NestFactory.create(HealthTestModule, { logger: false });
  try {
    await app.listen(0, '127.0.0.1');
    const endpoint = `${await app.getUrl()}/health`;
    const response = await fetch(endpoint);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { status: 'ok' });
    available = false;
    assert.equal((await fetch(endpoint)).status, 503);
  } finally {
    await app.close();
  }
});
