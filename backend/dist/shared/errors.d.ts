export interface InvalidParam {
    name: string;
    reason: string;
}
/**
 * Framework-agnostic base class for all expected operational errors.
 * Distinguishes expected runtime conditions from unexpected programmer errors.
 */
export declare abstract class OperationalError extends Error {
    abstract readonly statusCode: number;
    abstract readonly code: string;
    constructor(message: string);
}
/**
 * Base Application Error implementing RFC 7807 fields.
 */
export declare class AppError extends OperationalError {
    readonly statusCode: number;
    readonly code: string;
    readonly type: string;
    readonly instance?: string | undefined;
    readonly invalidParams?: InvalidParam[] | undefined;
    readonly title: string;
    constructor(statusCode: number, detail: string, code?: string, type?: string, instance?: string | undefined, invalidParams?: InvalidParam[] | undefined);
    get detail(): string;
    toRFC7807(instancePath?: string): {
        invalidParams?: InvalidParam[] | undefined;
        type: string;
        title: string;
        status: number;
        detail: string;
        instance: string | undefined;
    };
}
export declare class BadRequestError extends AppError {
    constructor(detail: string, instance?: string);
}
export declare class ValidationError extends AppError {
    constructor(detail?: string, invalidParams?: InvalidParam[], instance?: string);
}
export declare class UnauthorizedError extends AppError {
    constructor(detail?: string, instance?: string);
}
export declare class ForbiddenError extends AppError {
    constructor(detail?: string, instance?: string);
}
export declare class NotFoundError extends AppError {
    constructor(detail?: string, instance?: string);
}
export declare class ConflictError extends AppError {
    constructor(detail?: string, instance?: string);
}
export declare class PayloadTooLargeError extends AppError {
    constructor(detail?: string, instance?: string);
}
export declare class TooManyRequestsError extends AppError {
    constructor(detail?: string, instance?: string);
}
export declare class InternalServerError extends AppError {
    constructor(detail?: string, instance?: string);
}
