import mongoose from 'mongoose';

const lookSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true },
    styleCategory: { type: String, required: true, trim: true },
    styleSlug: { type: String, required: true, lowercase: true, index: true },
    description: { type: String, required: true },
    editorialNote: { type: String, default: '' },
    imageUrl: { type: String, required: true },
    price: { type: String, default: '', trim: true },
    brand: { type: String, default: '', trim: true },
    productUrl: { type: String, default: '', trim: true },
    sourceSite: { type: String, default: '', trim: true },
    occasion: { type: String, required: true, index: true },
    colors: [{ type: String }],
    silhouette: { type: String, default: 'Relaxed Tailoring' },
    garments: [{ type: String }],
    likesCount: { type: Number, default: 0 },
    trending: { type: Boolean, default: true },
    featuredOrder: { type: Number, default: 0 },
  },
  { timestamps: true }
);

lookSchema.index({
  title: 'text',
  description: 'text',
  styleCategory: 'text',
  occasion: 'text',
  garments: 'text',
  brand: 'text',
  sourceSite: 'text',
});

export const Look = mongoose.model('Look', lookSchema);
