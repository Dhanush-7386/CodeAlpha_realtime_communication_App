import mongoose from 'mongoose';

const refreshTokenSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    familyId: {
      type: String,
      required: true,
      index: true,
    },
    tokenHash: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    expiresAt: {
      type: Date,
      required: true,
      index: { expires: 0 },
    },
    revokedAt: {
      type: Date,
      default: null,
    },
    replacedByHash: {
      type: String,
      default: null,
    },
    createdByIpHash: {
      type: String,
      required: true,
    },
    userAgent: {
      type: String,
      default: null,
      maxlength: 512,
    },
  },
  { timestamps: true, strict: 'throw' },
);

refreshTokenSchema.index({ userId: 1, familyId: 1 });

export const RefreshToken = mongoose.model('RefreshToken', refreshTokenSchema);

