import { Router } from 'express';
import { Look } from '../models/Look.js';

const router = Router();

// GET /api/looks — filter by ?style=, ?occasion=, ?trending=, ?q=
router.get('/', async (req, res, next) => {
  try {
    const { style, occasion, trending, q } = req.query;
    const filter = {};

    if (style && style !== 'all') {
      filter.styleSlug = style.toString().toLowerCase();
    }
    if (occasion && occasion !== 'all') {
      filter.occasion = new RegExp(`^${occasion.toString().trim()}$`, 'i');
    }
    if (trending === 'true') {
      filter.trending = true;
    }
    if (q && q.toString().trim().length > 0) {
      const term = q.toString().trim();
      const regex = new RegExp(term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      filter.$or = [
        { title: regex },
        { description: regex },
        { styleCategory: regex },
        { occasion: regex },
        { silhouette: regex },
        { colors: regex },
        { garments: regex },
        { brand: regex },
        { sourceSite: regex },
      ];
    }

    const looks = await Look.find(filter).sort({ featuredOrder: 1, likesCount: -1 }).lean();
    res.json({ looks });
  } catch (err) {
    next(err);
  }
});

// GET /api/looks/:id — single look details
router.get('/:id', async (req, res, next) => {
  try {
    const look = await Look.findById(req.params.id).lean();
    if (!look) {
      return res.status(404).json({ error: 'Look not found' });
    }
    res.json({ look });
  } catch (err) {
    next(err);
  }
});

export default router;
