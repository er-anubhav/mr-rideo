import http from 'http';

export interface InvalidParam {
  name: string;
  reason: string;
}

/**
 * Framework-agnostic base class for all expected operational errors.
 * Distinguishes expected runtime conditions from unexpected programmer errors.
 */
export abstract class OperationalError extends Error {
  public abstract readonly statusCode: number;
  public abstract readonly code: string;

  constructor(message: string) {
    super(message);
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

/**
 * Base Application Error implementing RFC 7807 fields.
 */
export class AppError extends OperationalError {
  public readonly title: string;

  constructor(
    public readonly statusCode: number,
    detail: string,
    public readonly code: string = 'APP_ERROR',
    public readonly type: string = 'about:blank',
    public readonly instance?: string,
    public readonly invalidParams?: InvalidParam[]
  ) {
    super(detail);
    this.title = http.STATUS_CODES[statusCode] || 'Error';
    Object.setPrototypeOf(this, new.target.prototype);
  }

  public get detail(): string {
    return this.message;
  }

  public toRFC7807(instancePath?: string) {
    return {
      type: this.type,
      title: this.title,
      status: this.statusCode,
      detail: this.detail,
      instance: this.instance || instancePath,
      ...(this.invalidParams && this.invalidParams.length > 0 ? { invalidParams: this.invalidParams } : {}),
    };
  }
}

export class BadRequestError extends AppError {
  constructor(detail: string, instance?: string) {
    super(400, detail, 'BAD_REQUEST', 'about:blank', instance);
  }
}

export class ValidationError extends AppError {
  constructor(detail: string = 'Validation failed', invalidParams?: InvalidParam[], instance?: string) {
    super(400, detail, 'VALIDATION_ERROR', 'about:blank', instance, invalidParams);
  }
}

export class UnauthorizedError extends AppError {
  constructor(detail: string = 'Unauthorized', instance?: string) {
    super(401, detail, 'UNAUTHORIZED', 'about:blank', instance);
  }
}

export class ForbiddenError extends AppError {
  constructor(detail: string = 'Forbidden', instance?: string) {
    super(403, detail, 'FORBIDDEN', 'about:blank', instance);
  }
}

export class NotFoundError extends AppError {
  constructor(detail: string = 'Resource not found', instance?: string) {
    super(404, detail, 'NOT_FOUND', 'about:blank', instance);
  }
}

export class ConflictError extends AppError {
  constructor(detail: string = 'Resource conflict', instance?: string) {
    super(409, detail, 'CONFLICT', 'about:blank', instance);
  }
}

export class PayloadTooLargeError extends AppError {
  constructor(detail: string = 'Payload too large', instance?: string) {
    super(413, detail, 'PAYLOAD_TOO_LARGE', 'about:blank', instance);
  }
}

export class TooManyRequestsError extends AppError {
  constructor(detail: string = 'Too many requests', instance?: string) {
    super(429, detail, 'TOO_MANY_REQUESTS', 'about:blank', instance);
  }
}

export class InternalServerError extends AppError {
  constructor(detail: string = 'An unexpected server error occurred', instance?: string) {
    super(500, detail, 'INTERNAL_SERVER_ERROR', 'about:blank', instance);
  }
}
