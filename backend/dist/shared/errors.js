"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.InternalServerError = exports.TooManyRequestsError = exports.PayloadTooLargeError = exports.ConflictError = exports.NotFoundError = exports.ForbiddenError = exports.UnauthorizedError = exports.ValidationError = exports.BadRequestError = exports.AppError = exports.OperationalError = void 0;
const http_1 = __importDefault(require("http"));
/**
 * Framework-agnostic base class for all expected operational errors.
 * Distinguishes expected runtime conditions from unexpected programmer errors.
 */
class OperationalError extends Error {
    constructor(message) {
        super(message);
        Object.setPrototypeOf(this, new.target.prototype);
    }
}
exports.OperationalError = OperationalError;
/**
 * Base Application Error implementing RFC 7807 fields.
 */
class AppError extends OperationalError {
    statusCode;
    code;
    type;
    instance;
    invalidParams;
    title;
    constructor(statusCode, detail, code = 'APP_ERROR', type = 'about:blank', instance, invalidParams) {
        super(detail);
        this.statusCode = statusCode;
        this.code = code;
        this.type = type;
        this.instance = instance;
        this.invalidParams = invalidParams;
        this.title = http_1.default.STATUS_CODES[statusCode] || 'Error';
        Object.setPrototypeOf(this, new.target.prototype);
    }
    get detail() {
        return this.message;
    }
    toRFC7807(instancePath) {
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
exports.AppError = AppError;
class BadRequestError extends AppError {
    constructor(detail, instance) {
        super(400, detail, 'BAD_REQUEST', 'about:blank', instance);
    }
}
exports.BadRequestError = BadRequestError;
class ValidationError extends AppError {
    constructor(detail = 'Validation failed', invalidParams, instance) {
        super(400, detail, 'VALIDATION_ERROR', 'about:blank', instance, invalidParams);
    }
}
exports.ValidationError = ValidationError;
class UnauthorizedError extends AppError {
    constructor(detail = 'Unauthorized', instance) {
        super(401, detail, 'UNAUTHORIZED', 'about:blank', instance);
    }
}
exports.UnauthorizedError = UnauthorizedError;
class ForbiddenError extends AppError {
    constructor(detail = 'Forbidden', instance) {
        super(403, detail, 'FORBIDDEN', 'about:blank', instance);
    }
}
exports.ForbiddenError = ForbiddenError;
class NotFoundError extends AppError {
    constructor(detail = 'Resource not found', instance) {
        super(404, detail, 'NOT_FOUND', 'about:blank', instance);
    }
}
exports.NotFoundError = NotFoundError;
class ConflictError extends AppError {
    constructor(detail = 'Resource conflict', instance) {
        super(409, detail, 'CONFLICT', 'about:blank', instance);
    }
}
exports.ConflictError = ConflictError;
class PayloadTooLargeError extends AppError {
    constructor(detail = 'Payload too large', instance) {
        super(413, detail, 'PAYLOAD_TOO_LARGE', 'about:blank', instance);
    }
}
exports.PayloadTooLargeError = PayloadTooLargeError;
class TooManyRequestsError extends AppError {
    constructor(detail = 'Too many requests', instance) {
        super(429, detail, 'TOO_MANY_REQUESTS', 'about:blank', instance);
    }
}
exports.TooManyRequestsError = TooManyRequestsError;
class InternalServerError extends AppError {
    constructor(detail = 'An unexpected server error occurred', instance) {
        super(500, detail, 'INTERNAL_SERVER_ERROR', 'about:blank', instance);
    }
}
exports.InternalServerError = InternalServerError;
