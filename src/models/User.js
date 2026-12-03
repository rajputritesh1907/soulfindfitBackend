import mongoose from 'mongoose';

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true },
    wishlistLookIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Look' }],
  },
  { timestamps: true }
);

export const User = mongoose.model('User', userSchema);
