import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import http from 'http';
import {
  AppError,
  ValidationError,
  NotFoundError,
  OperationalError,
} from '../errors';
import { normalizeError } from '../error_normalizer';

describe('Error Normalizer Pipeline Suite', () => {
  const instanceUrl = '/api/admin/kyc/pending';

  test('1. AppError & Subclasses normalize cleanly to RFC 7807', () => {
    const error = new NotFoundError('Driver profile missing', instanceUrl);

    assert.equal(error instanceof OperationalError, true);
    assert.equal(error instanceof AppError, true);

    const problem = normalizeError(error, instanceUrl);

    assert.equal(problem.status, 404);
    assert.equal(problem.title, http.STATUS_CODES[404]);
    assert.equal(problem.detail, 'Driver profile missing');
    assert.equal(problem.type, 'about:blank');
    assert.equal(problem.instance, instanceUrl);
  });

  test('2. ValidationError preserves invalidParams field details', () => {
    const invalidParams = [
      { name: 'email', reason: 'Invalid email format' },
      { name: 'phone', reason: 'Phone number required' },
    ];
    const error = new ValidationError('Payload verification failed', invalidParams, instanceUrl);

    const problem = normalizeError(error, instanceUrl);

    assert.equal(problem.status, 400);
    assert.equal(problem.title, http.STATUS_CODES[400]);
    assert.equal(problem.detail, 'Payload verification failed');
    assert.deepEqual(problem.invalidParams, invalidParams);
  });

  test('3. Native Fastify plugin errors with statusCode (e.g. RateLimit 429) preserve status code', () => {
    const rateLimitError: any = new Error('Rate limit exceeded, retry in 1 minute');
    rateLimitError.statusCode = 429;
    rateLimitError.code = 'FST_ERR_RATE_LIMIT';

    const problem = normalizeError(rateLimitError, instanceUrl);

    assert.equal(problem.status, 429);
    assert.equal(problem.title, http.STATUS_CODES[429]);
    assert.equal(problem.detail, 'Rate limit exceeded, retry in 1 minute');
    assert.equal(problem.type, 'about:blank');
  });

  test('4. Fastify schema validation errors convert validation items to invalidParams', () => {
    const fastifyValidationError: any = new Error('body/status must be equal to one of the allowed values');
    fastifyValidationError.statusCode = 400;
    fastifyValidationError.validation = [
      { instancePath: '/status', message: 'must be equal to one of the allowed values' },
      { params: { missingProperty: 'page' }, message: 'must have required property page' },
    ];

    const problem = normalizeError(fastifyValidationError, instanceUrl);

    assert.equal(problem.status, 400);
    assert.equal(problem.title, http.STATUS_CODES[400]);
    assert.equal(problem.invalidParams?.length, 2);
    assert.deepEqual(problem.invalidParams?.[0], { name: 'status', reason: 'must be equal to one of the allowed values' });
    assert.deepEqual(problem.invalidParams?.[1], { name: 'page', reason: 'must have required property page' });
  });

  test('5. ZodError issues map correctly to 400 Bad Request with invalidParams', () => {
    const zodError: any = new Error('Zod validation error');
    zodError.name = 'ZodError';
    zodError.issues = [
      { path: ['user', 'email'], message: 'Invalid email address' },
      { path: ['limit'], message: 'Limit must be a positive integer' },
    ];

    const problem = normalizeError(zodError, instanceUrl);

    assert.equal(problem.status, 400);
    assert.equal(problem.title, http.STATUS_CODES[400]);
    assert.equal(problem.detail, 'Request payload validation failed');
    assert.deepEqual(problem.invalidParams, [
      { name: 'user.email', reason: 'Invalid email address' },
      { name: 'limit', reason: 'Limit must be a positive integer' },
    ]);
  });

  test('6. JWT Errors (JsonWebTokenError & TokenExpiredError) map to 401 Unauthorized', () => {
    const jwtExpired: any = new Error('jwt expired');
    jwtExpired.name = 'TokenExpiredError';

    const problemExpired = normalizeError(jwtExpired, instanceUrl);
    assert.equal(problemExpired.status, 401);
    assert.equal(problemExpired.title, http.STATUS_CODES[401]);
    assert.equal(problemExpired.detail, 'Authentication token has expired');

    const jwtInvalid: any = new Error('invalid signature');
    jwtInvalid.name = 'JsonWebTokenError';

    const problemInvalid = normalizeError(jwtInvalid, instanceUrl);
    assert.equal(problemInvalid.status, 401);
    assert.equal(problemInvalid.title, http.STATUS_CODES[401]);
    assert.equal(problemInvalid.detail, 'Invalid or malformed authentication token');
  });

  test('7. Prisma P2002 (Unique constraint) maps to 409 Conflict', () => {
    const prismaError: any = new Error('Unique constraint failed on the fields: (`email`)');
    prismaError.code = 'P2002';
    prismaError.meta = { target: ['email'] };

    const problem = normalizeError(prismaError, instanceUrl);

    assert.equal(problem.status, 409);
    assert.equal(problem.title, http.STATUS_CODES[409]);
    assert.equal(problem.detail.includes('Unique constraint failed on field: email'), true);
  });

  test('8. Prisma P2025 (Record not found) maps to 404 Not Found', () => {
    const prismaError: any = new Error('Record to update not found.');
    prismaError.code = 'P2025';

    const problem = normalizeError(prismaError, instanceUrl);

    assert.equal(problem.status, 404);
    assert.equal(problem.title, http.STATUS_CODES[404]);
    assert.equal(problem.detail, 'Requested database record was not found');
  });

  test('9. Programmer errors (TypeError, SyntaxError, ReferenceError) map to 500 Internal Server Error', () => {
    const typeError = new TypeError("Cannot read property 'foo' of undefined");
    const syntaxError = new SyntaxError('Unexpected token in JSON');

    const problemTypeError = normalizeError(typeError, instanceUrl);
    assert.equal(problemTypeError.status, 500);
    assert.equal(problemTypeError.title, http.STATUS_CODES[500]);

    const problemSyntaxError = normalizeError(syntaxError, instanceUrl);
    assert.equal(problemSyntaxError.status, 500);
    assert.equal(problemSyntaxError.title, http.STATUS_CODES[500]);
  });
});
