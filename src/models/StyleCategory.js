import mongoose from 'mongoose';

const styleCategorySchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
    tagline: { type: String, required: true },
    description: { type: String, required: true },
    imageUrl: { type: String, required: true },
    palette: [{ type: String }],
    keywords: [{ type: String }],
    keyPieces: [{ type: String }],
    featuredOrder: { type: Number, default: 0 },
  },
  { timestamps: true }
);

export const StyleCategory = mongoose.model('StyleCategory', styleCategorySchema);
