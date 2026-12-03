import mongoose from 'mongoose';

const styleProfileSchema = new mongoose.Schema(
  {
    sessionId: { type: String, required: true, unique: true, index: true },
    aesthetics: [{ type: String }],
    colors: [{ type: String }],
    occasions: [{ type: String }],
    silhouette: { type: String, default: '' },
    primaryAesthetic: { type: String, default: '' },
    secondaryAesthetic: { type: String, default: '' },
    identityTitle: { type: String, default: '' },
    identitySummary: { type: String, default: '' },
    recommendedLookIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Look' }],
    savedLookIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Look' }],
  },
  { timestamps: true }
);

export const StyleProfile = mongoose.model('StyleProfile', styleProfileSchema);
