import { Router } from 'express';
import { StyleCategory } from '../models/StyleCategory.js';
import { Look } from '../models/Look.js';

const router = Router();

// GET /api/styles — return all 8 curated fashion aesthetics
router.get('/', async (_req, res, next) => {
  try {
    const styles = await StyleCategory.find().sort({ featuredOrder: 1 }).lean();
    res.json({ styles });
  } catch (err) {
    next(err);
  }
});

// GET /api/styles/:slug — return single aesthetic with its looks
router.get('/:slug', async (req, res, next) => {
  try {
    const style = await StyleCategory.findOne({ slug: req.params.slug.toLowerCase() }).lean();
    if (!style) {
      return res.status(404).json({ error: 'Style aesthetic not found' });
    }
    const looks = await Look.find({ styleSlug: style.slug }).sort({ featuredOrder: 1 }).lean();
    res.json({ style, looks });
  } catch (err) {
    next(err);
  }
});

export default router;
