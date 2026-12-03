import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import mongoose from 'mongoose';
import { connectDatabase } from '../config/db.js';
import { StyleCategory } from '../models/StyleCategory.js';
import { Look } from '../models/Look.js';
import { STYLE_CATEGORIES, TRENDING_LOOKS } from './seedData.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

async function run() {
  const uri = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/soulfindfit';
  await connectDatabase(uri);

  await StyleCategory.deleteMany({});
  await Look.deleteMany({});

  await StyleCategory.insertMany(STYLE_CATEGORIES);
  await Look.insertMany(TRENDING_LOOKS);

  console.log(`[SeedRunner] Reseeded ${STYLE_CATEGORIES.length} categories and ${TRENDING_LOOKS.length} looks.`);
  await mongoose.disconnect();
}

run().catch((err) => {
  console.error('[SeedRunner] Failed:', err);
  process.exit(1);
});
