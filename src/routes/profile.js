import { Router } from 'express';
import { Look } from '../models/Look.js';
import { StyleCategory } from '../models/StyleCategory.js';
import { StyleProfile } from '../models/StyleProfile.js';
import { User } from '../models/User.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();

const IDENTITY_TITLES = {
  'old-money': 'The Sunlit Archivist',
  streetwear: 'The Architectural Nomad',
  minimalist: 'The Quiet Essentialist',
  casual: 'The Effortless Purist',
  vintage: 'The Nostalgic Collector',
  'quiet-luxury': 'The Understated Connoisseur',
  'korean-fashion': 'The Seoul Proportionist',
  chic: 'The Modern Editorialist',
};

async function getOrCreateProfile(req) {
  let profile = await StyleProfile.findOne({ sessionId: req.sessionId });
  if (!profile) {
    profile = await StyleProfile.create({
      sessionId: req.sessionId,
    });
  }
  return profile;
}

// GET /api/profile — returns authenticated user's wishlist + session style quiz profile
router.get('/', async (req, res, next) => {
  try {
    const profile = await getOrCreateProfile(req);

    let user = null;
    let wishlistIds = [];
    let wishlistLooks = [];

    if (req.user?.userId) {
      const userDoc = await User.findById(req.user.userId).select('-passwordHash').lean();
      if (userDoc) {
        user = { id: userDoc._id, name: userDoc.name, email: userDoc.email };
        wishlistIds = (userDoc.wishlistLookIds || []).map(String);
        wishlistLooks = wishlistIds.length
          ? await Look.find({ _id: { $in: wishlistIds } }).lean()
          : [];
      }
    }

    const recommendedLooks = profile.recommendedLookIds?.length
      ? await Look.find({ _id: { $in: profile.recommendedLookIds } }).lean()
      : [];

    res.json({
      user,
      wishlistLookIds: wishlistIds,
      wishlistLooks,
      savedLookIds: wishlistIds,
      savedLooks: wishlistLooks,
      styleProfile: profile.primaryAesthetic
        ? {
            aesthetics: profile.aesthetics,
            colors: profile.colors,
            occasions: profile.occasions,
            silhouette: profile.silhouette,
            primaryAesthetic: profile.primaryAesthetic,
            secondaryAesthetic: profile.secondaryAesthetic,
            identityTitle: profile.identityTitle,
            identitySummary: profile.identitySummary,
            recommendedLooks,
            updatedAt: profile.updatedAt,
          }
        : null,
    });
  } catch (err) {
    next(err);
  }
});

async function handleToggleWishlist(req, res, next) {
  try {
    const { lookId } = req.params;
    const [look, user] = await Promise.all([
      Look.findById(lookId),
      User.findById(req.user.userId),
    ]);

    if (!look) {
      return res.status(404).json({ error: 'Look not found' });
    }
    if (!user) {
      return res.status(401).json({ error: 'Please log in to use your Wishlist.', code: 'AUTH_REQUIRED' });
    }

    const existingSet = new Set((user.wishlistLookIds || []).map(String));
    let wishlisted = false;

    if (existingSet.has(lookId)) {
      user.wishlistLookIds = user.wishlistLookIds.filter((id) => id.toString() !== lookId);
      look.likesCount = Math.max(0, (look.likesCount || 0) - 1);
      wishlisted = false;
    } else {
      user.wishlistLookIds.push(look._id);
      look.likesCount = (look.likesCount || 0) + 1;
      wishlisted = true;
    }

    await Promise.all([user.save(), look.save()]);

    const wishlistLookIds = user.wishlistLookIds.map(String);
    const wishlistLooks = wishlistLookIds.length
      ? await Look.find({ _id: { $in: wishlistLookIds } }).lean()
      : [];

    res.json({
      wishlisted,
      saved: wishlisted,
      likesCount: look.likesCount,
      wishlistLookIds,
      wishlistLooks,
      savedLookIds: wishlistLookIds,
      savedLooks: wishlistLooks,
    });
  } catch (err) {
    next(err);
  }
}

// Protected Wishlist toggle routes (login required)
router.post('/wishlist/:lookId', requireAuth, handleToggleWishlist);
router.post('/favorites/:lookId', requireAuth, handleToggleWishlist);

// POST /api/profile/style-finder — compute personalized style identity & save to MongoDB
router.post('/style-finder', async (req, res, next) => {
  try {
    const { aesthetics = [], colors = [], occasions = [], silhouette = '' } = req.body || {};

    const [allLooks, allCategories] = await Promise.all([
      Look.find().lean(),
      StyleCategory.find().lean(),
    ]);

    const normalizedAesthetics = aesthetics.map((a) => a.toLowerCase());
    const normalizedColors = colors.map((c) => c.toLowerCase());
    const normalizedOccasions = occasions.map((o) => o.toLowerCase());

    const scoredLooks = allLooks
      .map((look) => {
        let score = 0;
        if (normalizedAesthetics.includes(look.styleSlug) || normalizedAesthetics.includes(look.styleCategory.toLowerCase())) {
          score += 5;
        }
        if (look.colors?.some((c) => normalizedColors.includes(c.toLowerCase()))) {
          score += 3;
        }
        if (normalizedOccasions.includes((look.occasion || '').toLowerCase())) {
          score += 3;
        }
        if (silhouette && look.silhouette?.toLowerCase() === silhouette.toLowerCase()) {
          score += 2;
        }
        return { look, score };
      })
      .sort((a, b) => b.score - a.score || b.look.likesCount - a.look.likesCount);

    const recommendedLooks = scoredLooks.slice(0, 4).map((item) => item.look);

    const aestheticCounts = {};
    for (const item of scoredLooks.slice(0, 6)) {
      aestheticCounts[item.look.styleSlug] = (aestheticCounts[item.look.styleSlug] || 0) + item.score + 1;
    }
    const sortedSlugs = Object.entries(aestheticCounts)
      .sort((a, b) => b[1] - a[1])
      .map(([slug]) => slug);

    const primarySlug = sortedSlugs[0] || normalizedAesthetics[0] || 'minimalist';
    const secondarySlug = sortedSlugs[1] || normalizedAesthetics[1] || 'quiet-luxury';

    const primaryCat = allCategories.find((c) => c.slug === primarySlug) || allCategories[0];
    const secondaryCat = allCategories.find((c) => c.slug === secondarySlug) || allCategories[1];

    const identityTitle = IDENTITY_TITLES[primarySlug] || 'The Intentional Dresser';
    const chosenPalette = colors.length ? colors.slice(0, 3).join(', ') : 'Butter Cream, Deep Black, Ivory';
    const chosenOccasion = occasions.length ? occasions[0] : 'everyday editorial living';
    const chosenSilhouette = silhouette || 'Relaxed Tailoring';

    const identitySummary = `Your personal signature blends ${primaryCat?.name || 'Minimalist'} clarity with ${secondaryCat?.name || 'Quiet Luxury'} undertones. Centered around ${chosenPalette.toLowerCase()} tones and ${chosenSilhouette.toLowerCase()}, your wardrobe is naturally tuned for ${chosenOccasion.toLowerCase()}.`;

    const profile = await getOrCreateProfile(req);
    profile.aesthetics = aesthetics;
    profile.colors = colors;
    profile.occasions = occasions;
    profile.silhouette = silhouette;
    profile.primaryAesthetic = primaryCat?.name || 'Minimalist';
    profile.secondaryAesthetic = secondaryCat?.name || 'Quiet Luxury';
    profile.identityTitle = identityTitle;
    profile.identitySummary = identitySummary;
    profile.recommendedLookIds = recommendedLooks.map((l) => l._id);
    await profile.save();

    res.json({
      styleProfile: {
        aesthetics,
        colors,
        occasions,
        silhouette,
        primaryAesthetic: profile.primaryAesthetic,
        secondaryAesthetic: profile.secondaryAesthetic,
        identityTitle,
        identitySummary,
        recommendedLooks,
        primaryCategory: primaryCat,
        secondaryCategory: secondaryCat,
        updatedAt: profile.updatedAt,
      },
    });
  } catch (err) {
    next(err);
  }
});

export default router;
