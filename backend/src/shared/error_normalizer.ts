import http from 'http';
import { AppError, InvalidParam } from './errors';

export interface ProblemDetails {
  type: string;
  title: string;
  status: number;
  detail: string;
  instance?: string;
  invalidParams?: InvalidParam[];
}

export function normalizeAppError(err: AppError, instancePath?: string): ProblemDetails {
  return err.toRFC7807(instancePath);
}

export function normalizeFastifyError(err: any, instancePath?: string): ProblemDetails {
  const status = typeof err.statusCode === 'number' ? err.statusCode : (typeof err.status === 'number' ? err.status : 500);
  const title = err.title || http.STATUS_CODES[status] || 'Error';
  const type = err.type || 'about:blank';

  let invalidParams: InvalidParam[] | undefined = err.invalidParams;
  if (!invalidParams && Array.isArray(err.validation) && err.validation.length > 0) {
    invalidParams = err.validation.map((v: any) => ({
      name: v.instancePath ? v.instancePath.replace(/^\//, '') : (v.params?.missingProperty || v.keyword || 'field'),
      reason: v.message || 'Invalid value',
    }));
  }

  return {
    type,
    title,
    status,
    detail: err.detail || err.message || 'A request error occurred',
    instance: err.instance || instancePath,
    ...(invalidParams ? { invalidParams } : {}),
  };
}

export function normalizeZodError(err: any, instancePath?: string): ProblemDetails {
  const status = 400;
  const title = http.STATUS_CODES[status] || 'Bad Request';

  let invalidParams: InvalidParam[] | undefined;
  if (Array.isArray(err.issues) && err.issues.length > 0) {
    invalidParams = err.issues.map((issue: any) => ({
      name: Array.isArray(issue.path) && issue.path.length > 0 ? issue.path.join('.') : 'body',
      reason: issue.message || 'Invalid field value',
    }));
  }

  return {
    type: 'about:blank',
    title,
    status,
    detail: 'Request payload validation failed',
    instance: instancePath,
    ...(invalidParams ? { invalidParams } : {}),
  };
}

export function normalizeJwtError(err: any, instancePath?: string): ProblemDetails {
  const status = 401;
  const title = http.STATUS_CODES[status] || 'Unauthorized';
  const detail = err.name === 'TokenExpiredError'
    ? 'Authentication token has expired'
    : 'Invalid or malformed authentication token';

  return {
    type: 'about:blank',
    title,
    status,
    detail,
    instance: instancePath,
  };
}

export function normalizePrismaError(err: any, instancePath?: string): ProblemDetails {
  const code = err.code;

  if (code === 'P2002') {
    const targets = Array.isArray(err.meta?.target) ? err.meta.target.join(', ') : (err.meta?.target || 'field');
    return {
      type: 'about:blank',
      title: http.STATUS_CODES[409] || 'Conflict',
      status: 409,
      detail: `Unique constraint failed on field: ${targets}`,
      instance: instancePath,
    };
  }

  if (code === 'P2025') {
    return {
      type: 'about:blank',
      title: http.STATUS_CODES[404] || 'Not Found',
      status: 404,
      detail: 'Requested database record was not found',
      instance: instancePath,
    };
  }

  if (code === 'P2003') {
    return {
      type: 'about:blank',
      title: http.STATUS_CODES[400] || 'Bad Request',
      status: 400,
      detail: 'Foreign key constraint failed',
      instance: instancePath,
    };
  }

  if (code === 'P2024') {
    return {
      type: 'about:blank',
      title: http.STATUS_CODES[503] || 'Service Unavailable',
      status: 503,
      detail: 'Database connection pool exhausted, please try again shortly',
      instance: instancePath,
    };
  }

  const isProd = process.env.NODE_ENV === 'production';
  return {
    type: 'about:blank',
    title: http.STATUS_CODES[500] || 'Internal Server Error',
    status: 500,
    detail: isProd ? 'An unexpected database error occurred.' : (err.message || 'Database operation failed'),
    instance: instancePath,
  };
}

export function normalizeUnknownError(err: any, instancePath?: string): ProblemDetails {
  const status = 500;
  const title = http.STATUS_CODES[status] || 'Internal Server Error';
  const isProd = process.env.NODE_ENV === 'production';
  const detail = isProd ? 'An unexpected server error occurred.' : (err?.message || 'An unexpected server error occurred.');

  return {
    type: 'about:blank',
    title,
    status,
    detail,
    instance: instancePath,
  };
}

/**
 * Main error normalization pipeline.
 * Evaluates errors in strict order of specificity:
 * AppError -> statusCode/status exists -> Zod -> Prisma -> JWT -> Unknown
 */
export function normalizeError(err: any, instancePath?: string): ProblemDetails {
  if (!err) {
    return normalizeUnknownError(err, instancePath);
  }

  if (err instanceof AppError) {
    return normalizeAppError(err, instancePath);
  }

  if (typeof err.statusCode === 'number' || typeof err.status === 'number') {
    return normalizeFastifyError(err, instancePath);
  }

  if (err.name === 'ZodError' || Array.isArray(err.issues)) {
    return normalizeZodError(err, instancePath);
  }

  if (typeof err.code === 'string' && err.code.startsWith('P')) {
    return normalizePrismaError(err, instancePath);
  }

  if (
    err.name === 'JsonWebTokenError' ||
    err.name === 'TokenExpiredError' ||
    err.name === 'NotBeforeError'
  ) {
    return normalizeJwtError(err, instancePath);
  }

  return normalizeUnknownError(err, instancePath);
}
