import { redisClient } from './redis';
import { logger } from './logger';
import crypto from 'crypto';

/**
 * Distributed RedisLock using SETNX with random token verification.
 *
 * Lock lifecycle:
 *   1. SETNX with random token + TTL → atomic acquire
 *   2. Business logic executes
 *   3. Token-verified DEL → safe release (only the owner can unlock)
 *
 * If the process crashes after acquire but before release,
 * the TTL auto-expires the lock. No manual cleanup needed.
 *
 * Usage:
 *   const token = await RedisLock.acquire(`lock:trip:accept:${tripId}`, 5000);
 *   try {
 *     // ... critical section ...
 *   } finally {
 *     await RedisLock.release(`lock:trip:accept:${tripId}`, token);
 *   }
 */

// Lua script: only DEL if the stored value matches the token (compare-and-delete)
const RELEASE_SCRIPT = `
  if redis.call("get", KEYS[1]) == ARGV[1] then
    return redis.call("del", KEYS[1])
  else
    return 0
  end
`;

export class RedisLock {
  /**
   * Attempt to acquire a distributed lock.
   *
   * @param key - Lock key (e.g. `lock:trip:accept:<tripId>`)
   * @param ttlMs - Auto-expiration TTL in milliseconds (safety net if process crashes)
   * @param retries - Number of retry attempts (default 3)
   * @param retryDelayMs - Delay between retries in milliseconds (default 200ms)
   * @returns Unique lock token (needed for release) or null if acquire failed
   */
  static async acquire(
    key: string,
    ttlMs: number = 5000,
    retries: number = 3,
    retryDelayMs: number = 200,
  ): Promise<string | null> {
    const token = crypto.randomUUID();

    for (let attempt = 0; attempt <= retries; attempt++) {
      const result = await redisClient.set(key, token, 'PX', ttlMs, 'NX');
      if (result === 'OK') {
        logger.debug({ key, token, ttlMs }, 'Redis lock acquired');
        return token;
      }

      if (attempt < retries) {
        await new Promise((resolve) => setTimeout(resolve, retryDelayMs));
      }
    }

    logger.warn({ key, retries }, 'Failed to acquire Redis lock after retries');
    return null;
  }

  /**
   * Acquire a lock or throw if unavailable.
   * Convenience wrapper around acquire() for use in request handlers.
   */
  static async acquireOrThrow(
    key: string,
    ttlMs: number = 5000,
    retries: number = 3,
    retryDelayMs: number = 200,
  ): Promise<string> {
    const token = await this.acquire(key, ttlMs, retries, retryDelayMs);
    if (!token) {
      throw new Error(`Could not acquire lock: ${key}`);
    }
    return token;
  }

  /**
   * Release a lock only if the token matches (compare-and-delete).
   * This ensures only the lock owner can release it.
   *
   * @param key - Lock key
   * @param token - Token returned from acquire()
   * @returns true if lock was released, false if token didn't match (lock expired or stolen)
   */
  static async release(key: string, token: string): Promise<boolean> {
    try {
      const result = await redisClient.eval(RELEASE_SCRIPT, 1, key, token);
      const released = result === 1;

      if (released) {
        logger.debug({ key }, 'Redis lock released');
      } else {
        logger.warn({ key }, 'Redis lock release skipped — token mismatch (lock expired or stolen)');
      }

      return released;
    } catch (err) {
      logger.error({ err, key }, 'Error releasing Redis lock');
      return false;
    }
  }

  /**
   * Extend a lock's TTL (useful for long-running operations).
   *
   * @param key - Lock key
   * @param token - Token returned from acquire()
   * @param newTtlMs - New TTL in milliseconds
   * @returns true if extended, false if token didn't match
   */
  static async extend(key: string, token: string, newTtlMs: number): Promise<boolean> {
    const extendScript = `
      if redis.call("get", KEYS[1]) == ARGV[1] then
        return redis.call("pexpire", KEYS[1], ARGV[2])
      else
        return 0
      end
    `;
    try {
      const result = await redisClient.eval(extendScript, 1, key, token, String(newTtlMs));
      return result === 1;
    } catch (err) {
      logger.error({ err, key }, 'Error extending Redis lock TTL');
      return false;
    }
  }
}
