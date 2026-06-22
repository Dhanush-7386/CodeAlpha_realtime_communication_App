import { recordAudit } from '../services/auditService.js';

export function getMe(request, response) {
  response.status(200).json({ user: request.user.toJSON() });
}

export async function updateMe(request, response) {
  const { displayName, avatarUrl } = request.validated.body;
  if (displayName !== undefined) request.user.displayName = displayName;
  if (avatarUrl !== undefined) request.user.avatarUrl = avatarUrl;

  await request.user.save();
  await recordAudit({
    event: 'user.profile_updated',
    userId: request.user.id,
    request,
    metadata: { fields: Object.keys(request.validated.body) },
  });

  response.status(200).json({ user: request.user.toJSON() });
}

