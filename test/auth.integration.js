import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';

const base = process.env.ROADLIFE_TEST_API_URL ?? 'http://127.0.0.1:3000';

async function request(path, { method = 'POST', body, token } = {}) {
  const headers = {};
  if (body) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  const response = await fetch(new URL(path, base), {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: response.status, body: response.status === 204 ? null : await response.json() };
}

test('Registration, login, profile, rotation and logout against the real API', async () => {
  const tag = randomUUID().slice(0, 8);
  const username = `integration_${tag}`;
  const email = `${username}@example.com`;
  const password = 'Local-integration-test-Only1!';
  const credentials = { email, password };
  const registration = { ...credentials, username, acceptedTerms: true };
  const health = await request('/health', { method: 'GET' });
  assert.equal(health.status, 200);

  assert.equal((await request('/auth/register', { body: { ...registration, acceptedTerms: false } })).status, 400);
  const created = await request('/auth/register', { body: registration });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  assert.equal(created.body.data.email, email);
  assert.deepEqual(Object.keys(created.body.data).sort(), ['avatarUrl', 'createdAt', 'email', 'id', 'updatedAt', 'username']);

  const duplicateEmail = await request('/auth/register', { body: { ...registration, email: email.toUpperCase(), username: `other_${tag}` } });
  assert.equal(duplicateEmail.status, 409);
  assert.equal(duplicateEmail.body.code, 'USER_EMAIL_ALREADY_REGISTERED');
  const duplicateName = await request('/auth/register', { body: { ...registration, email: `other_${email}`, username: username.toUpperCase() } });
  assert.equal(duplicateName.status, 409);
  assert.equal(duplicateName.body.code, 'USER_USERNAME_ALREADY_REGISTERED');

  assert.equal((await request('/auth/login', { body: { ...credentials, password: 'wrong-password' } })).status, 401);
  assert.equal((await request('/auth/login', { body: { ...credentials, email: `missing_${email}` } })).status, 401);
  assert.equal((await request('/users/me', { method: 'GET' })).status, 401);
  const login = await request('/auth/login', { body: credentials });
  assert.equal(login.status, 200, JSON.stringify(login.body));
  const { accessToken, refreshToken } = login.body.data;
  const profile = await request('/users/me', { method: 'GET', token: accessToken });
  assert.equal(profile.status, 200);
  assert.deepEqual(profile.body.data, created.body.data);

  const refresh = () => request('/auth/refresh', { body: { refreshToken } });
  const rotations = await Promise.all([refresh(), refresh()]);
  assert.deepEqual(rotations.map(({ status }) => status).sort(), [200, 401]);
  const rotated = rotations.find(({ status }) => status === 200).body.data;
  assert.notEqual(rotated.refreshToken, refreshToken);

  assert.equal((await request('/auth/logout', { body: { refreshToken: rotated.refreshToken } })).status, 204);
  assert.equal((await request('/users/me', { method: 'GET', token: rotated.accessToken })).status, 401);
  assert.equal((await request('/auth/refresh', { body: { refreshToken: rotated.refreshToken } })).status, 401);
});
