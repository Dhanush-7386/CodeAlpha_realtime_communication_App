import mongoose from 'mongoose';

const auditLogSchema = new mongoose.Schema(
  {
    event: {
      type: String,
      required: true,
      enum: [
        'auth.signup',
        'auth.login_succeeded',
        'auth.login_failed',
        'auth.account_locked',
        'auth.token_refreshed',
        'auth.token_reuse',
        'auth.logout',
        'auth.logout_all',
        'user.profile_updated',
      ],
      index: true,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
      index: true,
    },
    ipHash: {
      type: String,
      required: true,
    },
    userAgent: {
      type: String,
      default: null,
      maxlength: 512,
    },
    requestId: {
      type: String,
      default: null,
      index: true,
    },
    metadata: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
  },
  { timestamps: true, strict: 'throw' },
);

const immutableError = () => {
  throw new Error('Audit logs are append-only');
};

for (const hook of [
  'updateOne',
  'updateMany',
  'findOneAndUpdate',
  'deleteOne',
  'deleteMany',
  'findOneAndDelete',
]) {
  auditLogSchema.pre(hook, immutableError);
}

export const AuditLog = mongoose.model('AuditLog', auditLogSchema);

