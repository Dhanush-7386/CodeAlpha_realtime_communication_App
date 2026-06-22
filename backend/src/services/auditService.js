import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { AuditLog } from '../models/AuditLog.js';
import { hmacSha256 } from '../utils/security.js';

function cleanUserAgent(value) {
  return typeof value === 'string' ? value.slice(0, 512) : null;
}

export async function recordAudit({
  event,
  userId = null,
  request,
  metadata = {},
}) {
  const ip = request?.ip || request?.socket?.handshake?.address || 'unknown';
  const userAgent =
    request?.get?.('user-agent') || request?.socket?.handshake?.headers?.['user-agent'];

  try {
    await AuditLog.create({
      event,
      userId,
      ipHash: hmacSha256(ip, env.AUDIT_IP_SECRET),
      userAgent: cleanUserAgent(userAgent),
      requestId: request?.id || null,
      metadata,
    });
  } catch (error) {
    logger.error({ err: error, event, userId }, 'Failed to write audit log');
  }
}

export const hashRequestIp = (request) =>
  hmacSha256(request.ip || 'unknown', env.AUDIT_IP_SECRET);

