import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from '../server';

describe('Fastify E2E Integration Suite', () => {
  let app: any;

  test.before(async () => {
    process.env.ENABLE_RATE_LIMIT = 'false';
    app = await createServer();
    app.get('/test/uncaught-error', async () => {
      throw new TypeError("Cannot read property 'foo' of undefined");
    });
    await app.ready();
  });

  test.after(async () => {
    await app.close();
  });

  test('1. Unauthenticated request to protected route returns 401 with RFC 7807 application/problem+json', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/admin/kyc/pending?status=PENDING&page=1&limit=20',
    });

    assert.equal(res.statusCode, 401);
    assert.equal(res.headers['content-type'].includes('application/problem+json'), true);

    const payload = JSON.parse(res.payload);
    assert.equal(payload.status, 401);
    assert.equal(payload.title, 'Unauthorized');
    assert.equal(payload.type, 'about:blank');
    assert.equal(payload.instance, '/api/admin/kyc/pending?status=PENDING&page=1&limit=20');
  });

  test('2. Health check route returns 200 OK without rate-limiting or auth check', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/health',
    });

    assert.equal(res.statusCode, 200);
    const payload = JSON.parse(res.payload);
    assert.equal(payload.status, 'healthy');
  });

  test('3. Fastify setErrorHandler normalizes uncaught route exceptions into 500 RFC 7807', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/test/uncaught-error',
    });

    assert.equal(res.statusCode, 500);
    assert.equal(res.headers['content-type'].includes('application/problem+json'), true);

    const payload = JSON.parse(res.payload);
    assert.equal(payload.status, 500);
    assert.equal(payload.title, 'Internal Server Error');
    assert.equal(payload.type, 'about:blank');
  });
});
