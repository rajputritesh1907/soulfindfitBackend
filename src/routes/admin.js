import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Router } from 'express';
import { StyleCategory } from '../models/StyleCategory.js';
import { Look } from '../models/Look.js';
import { StyleProfile } from '../models/StyleProfile.js';
import { requireAdminAuth, signAdminToken } from '../middleware/auth.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const UPLOADS_DIR = path.resolve(__dirname, '../../uploads');

const ALLOWED_MIME_EXT = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
};

const router = Router();

function safeEqual(a = '', b = '') {
  const hashA = crypto.createHash('sha256').update(String(a)).digest();
  const hashB = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

// POST /api/admin/login — verify admin ID & password
router.post('/login', (req, res) => {
  const expectedId = process.env.ADMIN_ID;
  const expectedPassword = process.env.ADMIN_PASSWORD;
  if (!expectedId || !expectedPassword) {
    return res.status(503).json({ error: 'Admin credentials are not configured on the server.' });
  }

  const { id = '', password = '' } = req.body || {};
  if (!safeEqual(String(id).trim(), expectedId) || !safeEqual(String(password), expectedPassword)) {
    return res.status(401).json({ error: 'Invalid Admin ID or password.' });
  }

  const token = signAdminToken(expectedId);
  return res.json({ token, adminId: expectedId });
});

// Protect all remaining /api/admin/* endpoints
router.use(requireAdminAuth);

// GET /api/admin/session — check admin auth status
router.get('/session', (req, res) => {
  res.json({ authenticated: true, adminId: req.admin.adminId });
});

function toArray(val) {
  if (Array.isArray(val)) return val.map((v) => String(v).trim()).filter(Boolean);
  if (typeof val === 'string') {
    return val
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return [];
}

function toSlug(name = '') {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

const KNOWN_SITES = {
  hm: 'H&M',
  cos: 'COS',
  asos: 'ASOS',
  zara: 'Zara',
  uniqlo: 'Uniqlo',
  myntra: 'Myntra',
  ajio: 'AJIO',
  nykaa: 'Nykaa',
  nykaafashion: 'Nykaa Fashion',
  amazon: 'Amazon',
  amzn: 'Amazon',
  flipkart: 'Flipkart',
  fkrt: 'Flipkart',
  meesho: 'Meesho',
  misho: 'Meesho',
  msho: 'Meesho',
  snapdeal: 'Snapdeal',
  tatacliq: 'Tata CLiQ',
  shoppersstop: 'Shoppers Stop',
  mango: 'Mango',
  massimodutti: 'Massimo Dutti',
  urbanic: 'Urbanic',
  savana: 'Savana',
  shein: 'SHEIN',
  zudio: 'Zudio',
  westside: 'Westside',
  fabindia: 'Fabindia',
};

function extractSourceSite(productUrl = '', explicitSite = '') {
  const cleanExplicit = String(explicitSite || '').trim();
  if (cleanExplicit) return cleanExplicit;
  const rawUrl = String(productUrl || '').trim();
  if (!rawUrl) return '';
  try {
    const parsed = new URL(rawUrl.startsWith('http') ? rawUrl : `https://${rawUrl}`);
    const parts = parsed.hostname
      .toLowerCase()
      .split('.')
      .filter((p) => p && !['www', 'www2', 'm', 'mobile', 'dl', 'shop', 'store', 'app', 'link', 'com', 'in', 'co', 'uk', 'org', 'net', 'io', 'it', 'to', 'en', 'us'].includes(p));

    for (const part of parts) {
      if (KNOWN_SITES[part]) return KNOWN_SITES[part];
    }

    const primary = parts[parts.length - 1] || parts[0] || '';
    return primary ? primary.charAt(0).toUpperCase() + primary.slice(1) : '';
  } catch {
    return '';
  }
}

function decodeHtmlEntities(str = '') {
  return String(str)
    .replace(/&nbsp;|&#160;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&#x20B9;|&#8377;/gi, '₹')
    .replace(/\s+/g, ' ')
    .trim();
}

function formatCurrencyPrice(amount, currency = '') {
  if (amount === undefined || amount === null || amount === '') return '';
  const raw = String(amount).trim();
  if (/^[₹$€£]/.test(raw)) return raw;
  const symbols = { INR: '₹', USD: '$', EUR: '€', GBP: '£' };
  const sym = symbols[String(currency).toUpperCase()] || (currency ? `${currency} ` : '');
  const num = Number(raw.replace(/,/g, ''));
  if (!Number.isNaN(num) && num > 0) {
    const formatted = Number.isInteger(num) ? num.toLocaleString('en-IN') : num.toFixed(2);
    return `${sym}${formatted}`;
  }
  return `${sym}${raw}`;
}

function extractMetaTag(html, keys) {
  for (const key of keys) {
    const patterns = [
      new RegExp(`<meta[^>]+(?:property|name)=["']${key}["'][^>]+content=["']([^"']+)["']`, 'i'),
      new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${key}["']`, 'i'),
    ];
    for (const re of patterns) {
      const m = re.exec(html);
      if (m?.[1]) return decodeHtmlEntities(m[1]);
    }
  }
  return '';
}

function findProductJsonLd(node) {
  if (!node || typeof node !== 'object') return null;
  if (Array.isArray(node)) {
    for (const item of node) {
      const found = findProductJsonLd(item);
      if (found) return found;
    }
    return null;
  }
  const type = node['@type'];
  const isProduct = Array.isArray(type) ? type.includes('Product') : type === 'Product';
  if (isProduct) return node;
  if (node['@graph']) return findProductJsonLd(node['@graph']);
  return null;
}

function inferStyleAndOccasion(text = '') {
  const lower = text.toLowerCase();
  let styleSlug = 'minimalist';
  if (/hoodie|cargo|oversized|street|sneaker|bomber|track/.test(lower)) styleSlug = 'streetwear';
  else if (/cashmere|polo|oxford|loafer|herringbone|tweed|preppy|cable/.test(lower)) styleSlug = 'old-money';
  else if (/silk|trench|merino|alpaca|tailored|double-faced/.test(lower)) styleSlug = 'quiet-luxury';
  else if (/suede|retro|vintage|corduroy|70s|90s|denim/.test(lower)) styleSlug = 'vintage';
  else if (/seoul|korean|cropped|cardigan|pleated|vest/.test(lower)) styleSlug = 'korean-fashion';
  else if (/gown|column|heel|slingback|cocktail|satin|corset|blazer dress/.test(lower)) styleSlug = 'chic';
  else if (/poplin|cotton tee|everyday|relaxed|jeans|casual/.test(lower)) styleSlug = 'casual';

  let occasion = 'Daily Edit';
  if (/evening|party|cocktail|dinner|gallery|satin|heel/.test(lower)) occasion = 'Evening & Gallery';
  else if (/blazer|trouser|office|work|formal|shirt|suit/.test(lower)) occasion = 'Tailored Workwear';
  else if (/weekend|resort|linen|vacation|polo/.test(lower)) occasion = 'Weekend Getaway';

  return { styleSlug, occasion };
}

function titleFromUrlSlug(parsedUrl) {
  const segments = parsedUrl.pathname
    .split('/')
    .map((s) => s.trim())
    .filter((s) => s && !/^(in|en|us|uk|product|products|p|dp|itm)$/i.test(s) && s.length > 3);
  const longest = segments.sort((a, b) => b.length - a.length)[0] || '';
  const cleaned = longest
    .replace(/\.(html?|php|aspx)$/i, '')
    .replace(/[-_]?p?\d{5,}$/i, '')
    .replace(/[-_]+/g, ' ')
    .trim();
  if (!cleaned) return '';
  return cleaned
    .split(' ')
    .filter(Boolean)
    .slice(0, 8)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

// POST /api/admin/fetch-product-meta — fetch and parse product metadata from external URL
router.post('/fetch-product-meta', async (req, res) => {
  const rawInput = String(req.body?.url || '').trim();
  if (!rawInput) {
    return res.status(400).json({ error: 'Product URL is required.' });
  }

  let parsedUrl;
  try {
    parsedUrl = new URL(rawInput.startsWith('http') ? rawInput : `https://${rawInput}`);
    if (!['http:', 'https:'].includes(parsedUrl.protocol)) {
      throw new Error('Invalid protocol');
    }
  } catch {
    return res.status(400).json({ error: 'Please enter a valid http/https product URL.' });
  }

  const fallbackSite = extractSourceSite(parsedUrl.toString());
  const fallbackTitle = titleFromUrlSlug(parsedUrl);

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 4500);

  try {
    const response = await fetch(parsedUrl.toString(), {
      redirect: 'follow',
      signal: controller.signal,
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.9',
      },
    });

    const html = await response.text();
    clearTimeout(timeoutId);
    const isBlocked =
      !response.ok ||
      html.length < 400 ||
      /Access Denied|cf-browser-verification|Attention Required! \| Cloudflare|Robot or human/i.test(html);

    // Parse JSON-LD product blocks
    let productLd = null;
    const ldMatches = html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi);
    for (const match of ldMatches) {
      try {
        const parsed = JSON.parse(match[1].trim());
        const found = findProductJsonLd(parsed);
        if (found) {
          productLd = found;
          break;
        }
      } catch {
        // Ignore malformed JSON-LD blocks
      }
    }

    const titleTagMatch = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html);
    const rawPageTitle = titleTagMatch?.[1] ? decodeHtmlEntities(titleTagMatch[1]) : '';

    const ldImage = Array.isArray(productLd?.image)
      ? productLd.image[0]?.url || productLd.image[0]
      : productLd?.image?.url || productLd?.image || '';

    const ogImage = extractMetaTag(html, ['og:image', 'og:image:secure_url', 'twitter:image']);
    let imageUrl = String(ldImage || ogImage || '').trim();
    if (imageUrl && imageUrl.startsWith('//')) imageUrl = `https:${imageUrl}`;
    else if (imageUrl && imageUrl.startsWith('/')) imageUrl = `${parsedUrl.origin}${imageUrl}`;

    const offer = Array.isArray(productLd?.offers) ? productLd.offers[0] : productLd?.offers;
    const ldPrice = offer?.price ?? offer?.lowPrice ?? '';
    const ldCurrency = offer?.priceCurrency || '';
    const metaPrice = extractMetaTag(html, ['product:price:amount', 'og:price:amount']);
    const metaCurrency = extractMetaTag(html, ['product:price:currency', 'og:price:currency']);

    let price = formatCurrencyPrice(ldPrice || metaPrice, ldCurrency || metaCurrency);
    if (!price) {
      const inlinePrice = /(?:₹|Rs\.?\s?|INR\s?|\$|€|£)\s?[\d,]+(?:\.\d{1,2})?/i.exec(html);
      if (inlinePrice?.[0]) price = inlinePrice[0].replace(/\s+/g, ' ').trim();
    }

    const resolvedWebsite = extractSourceSite(response.url || parsedUrl.toString()) || fallbackSite;
    const sourceSite = resolvedWebsite;
    const rawBrand =
      typeof productLd?.brand === 'string'
        ? productLd.brand
        : productLd?.brand?.name || '';
    const brand = decodeHtmlEntities(rawBrand);

    const rawExtractedTitle = decodeHtmlEntities(
      productLd?.name ||
        extractMetaTag(html, ['og:title', 'twitter:title']) ||
        (!isBlocked ? rawPageTitle.split('|')[0].split(' - ')[0] : '') ||
        fallbackTitle
    );
    const looksInvalidTitle =
      rawExtractedTitle.length < 3 ||
      !/[a-z0-9]/i.test(rawExtractedTitle) ||
      rawExtractedTitle.toLowerCase() === sourceSite.toLowerCase() ||
      /^(?:amazon|flipkart|meesho|myntra|ajio|zara|nykaa)(?:\.[a-z.]+)?$/i.test(rawExtractedTitle) ||
      /access denied|just a moment|attention required|robot or human|403 forbidden|sorry! something went wrong/i.test(
        rawExtractedTitle
      );
    const title = looksInvalidTitle ? fallbackTitle : rawExtractedTitle;

    const description = decodeHtmlEntities(
      productLd?.description ||
        extractMetaTag(html, ['og:description', 'description', 'twitter:description']) ||
        ''
    ).slice(0, 260);

    const colorValue = Array.isArray(productLd?.color) ? productLd.color.join(', ') : productLd?.color || '';
    const { styleSlug, occasion } = inferStyleAndOccasion(`${title} ${description}`);

    return res.json({
      metadata: {
        title: title || fallbackTitle,
        description:
          description ||
          (title ? `Curated ${sourceSite || 'editorial'} piece: ${title}.` : ''),
        imageUrl,
        price,
        brand,
        sourceSite,
        productUrl: parsedUrl.toString(),
        styleSlug,
        occasion,
        colors: colorValue,
      },
      partial: isBlocked || (!imageUrl && !price && !description),
      warning: isBlocked
        ? `${fallbackSite || 'This website'} restricts automated scraping — filled available details from the URL.`
        : '',
    });
  } catch {
    clearTimeout(timeoutId);
    const { styleSlug, occasion } = inferStyleAndOccasion(fallbackTitle);
    return res.json({
      metadata: {
        title: fallbackTitle,
        description: fallbackTitle
          ? `Curated ${fallbackSite || 'editorial'} piece: ${fallbackTitle}.`
          : '',
        imageUrl: '',
        price: '',
        sourceSite: fallbackSite,
        productUrl: parsedUrl.toString(),
        styleSlug,
        occasion,
        colors: '',
      },
      partial: true,
      warning: `Could not reach ${fallbackSite || 'the website'} directly — auto-filled website name and title from the URL.`,
    });
  }
});

// POST /api/admin/upload — save uploaded image to server/uploads and return /uploads/<file>
router.post('/upload', async (req, res, next) => {
  try {
    const { filename = 'look', dataUrl = '' } = req.body || {};
    const match = /^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/.exec(String(dataUrl));
    if (!match) {
      return res.status(400).json({ error: 'Invalid image payload. Please select a valid image file.' });
    }

    const mime = match[1].toLowerCase();
    const ext = ALLOWED_MIME_EXT[mime];
    if (!ext) {
      return res.status(400).json({ error: 'Unsupported image type. Use JPG, PNG, WEBP, or GIF.' });
    }

    const buffer = Buffer.from(match[2], 'base64');
    if (buffer.length > 8 * 1024 * 1024) {
      return res.status(400).json({ error: 'Image is too large (max 8 MB).' });
    }

    await fs.mkdir(UPLOADS_DIR, { recursive: true });
    const baseName = toSlug(path.basename(String(filename), path.extname(String(filename)))) || 'look';
    const safeFilename = `${baseName}-${Date.now()}.${ext}`;
    await fs.writeFile(path.join(UPLOADS_DIR, safeFilename), buffer);

    res.status(201).json({ imageUrl: `/uploads/${safeFilename}` });
  } catch (err) {
    next(err);
  }
});

// GET /api/admin/overview — dashboard stats + all collections
router.get('/overview', async (_req, res, next) => {
  try {
    const [styles, looks, profiles] = await Promise.all([
      StyleCategory.find().sort({ featuredOrder: 1, createdAt: 1 }).lean(),
      Look.find().sort({ featuredOrder: 1, createdAt: -1 }).lean(),
      StyleProfile.find().sort({ updatedAt: -1 }).limit(30).lean(),
    ]);

    const totalSaves = looks.reduce((sum, look) => sum + (look.likesCount || 0), 0);
    const trendingCount = looks.filter((l) => l.trending).length;
    const completedQuizzes = profiles.filter((p) => Boolean(p.primaryAesthetic)).length;

    res.json({
      stats: {
        totalStyles: styles.length,
        totalLooks: looks.length,
        trendingCount,
        totalSaves,
        totalProfiles: profiles.length,
        completedQuizzes,
      },
      styles,
      looks,
      profiles,
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/admin/looks — create a new curated look
router.post('/looks', async (req, res, next) => {
  try {
    const {
      title,
      styleSlug,
      styleCategory,
      description,
      editorialNote = '',
      imageUrl,
      price = '',
      brand = '',
      productUrl = '',
      sourceSite = '',
      occasion = 'Daily Edit',
      colors,
      silhouette = 'Relaxed Tailoring',
      garments,
      trending = true,
    } = req.body || {};

    if (!title || !description || !imageUrl || (!styleSlug && !styleCategory)) {
      return res.status(400).json({
        error: 'Title, style aesthetic, description, and image are required.',
      });
    }

    const matchedCategory = styleSlug
      ? await StyleCategory.findOne({ slug: styleSlug.toLowerCase() }).lean()
      : await StyleCategory.findOne({ name: new RegExp(`^${styleCategory}$`, 'i') }).lean();

    const resolvedSlug = matchedCategory?.slug || toSlug(styleSlug || styleCategory);
    const resolvedCategory = matchedCategory?.name || styleCategory || styleSlug;
    const normalizedUrl = String(productUrl || '').trim();

    const count = await Look.countDocuments();
    const look = await Look.create({
      title: title.trim(),
      styleCategory: resolvedCategory,
      styleSlug: resolvedSlug,
      description: description.trim(),
      editorialNote: editorialNote.trim(),
      imageUrl: imageUrl.trim(),
      price: String(price || '').trim(),
      brand: String(brand || '').trim(),
      productUrl: normalizedUrl,
      sourceSite: extractSourceSite(normalizedUrl, sourceSite),
      occasion: occasion.trim(),
      colors: toArray(colors),
      silhouette: silhouette.trim(),
      garments: toArray(garments),
      trending: Boolean(trending),
      featuredOrder: count + 1,
    });

    res.status(201).json({ look });
  } catch (err) {
    next(err);
  }
});

// PATCH /api/admin/looks/:id — update look fields or toggle trending
router.patch('/looks/:id', async (req, res, next) => {
  try {
    const updates = { ...req.body };

    if (updates.styleSlug) {
      const cat = await StyleCategory.findOne({ slug: updates.styleSlug.toLowerCase() }).lean();
      if (cat) {
        updates.styleSlug = cat.slug;
        updates.styleCategory = cat.name;
      }
    }
    if (updates.colors !== undefined) updates.colors = toArray(updates.colors);
    if (updates.garments !== undefined) updates.garments = toArray(updates.garments);
    if (updates.price !== undefined) updates.price = String(updates.price || '').trim();
    if (updates.brand !== undefined) updates.brand = String(updates.brand || '').trim();
    if (updates.productUrl !== undefined) {
      updates.productUrl = String(updates.productUrl || '').trim();
      updates.sourceSite = extractSourceSite(updates.productUrl, updates.sourceSite);
    } else if (updates.sourceSite !== undefined) {
      updates.sourceSite = String(updates.sourceSite || '').trim();
    }

    const look = await Look.findByIdAndUpdate(req.params.id, updates, {
      new: true,
      runValidators: true,
    }).lean();

    if (!look) {
      return res.status(404).json({ error: 'Look not found' });
    }

    res.json({ look });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/admin/looks/:id — remove a look and clean up profile references
router.delete('/looks/:id', async (req, res, next) => {
  try {
    const look = await Look.findByIdAndDelete(req.params.id).lean();
    if (!look) {
      return res.status(404).json({ error: 'Look not found' });
    }

    await StyleProfile.updateMany(
      {},
      {
        $pull: {
          savedLookIds: look._id,
          recommendedLookIds: look._id,
        },
      }
    );

    res.json({ deletedId: req.params.id });
  } catch (err) {
    next(err);
  }
});

// POST /api/admin/styles — create a new aesthetic category
router.post('/styles', async (req, res, next) => {
  try {
    const {
      name,
      slug,
      tagline,
      description,
      imageUrl,
      palette,
      keywords,
      keyPieces,
      featuredOrder,
    } = req.body || {};

    if (!name || !tagline || !description || !imageUrl) {
      return res.status(400).json({
        error: 'Name, tagline, description, and image URL are required.',
      });
    }

    const resolvedSlug = toSlug(slug || name);
    const existing = await StyleCategory.findOne({ slug: resolvedSlug });
    if (existing) {
      return res.status(409).json({ error: `Aesthetic "${resolvedSlug}" already exists.` });
    }

    const count = await StyleCategory.countDocuments();
    const orderNum = Number(featuredOrder);
    const style = await StyleCategory.create({
      name: name.trim(),
      slug: resolvedSlug,
      tagline: tagline.trim(),
      description: description.trim(),
      imageUrl: imageUrl.trim(),
      palette: toArray(palette),
      keywords: toArray(keywords),
      keyPieces: toArray(keyPieces),
      featuredOrder: Number.isFinite(orderNum) && orderNum > 0 ? orderNum : count + 1,
    });

    res.status(201).json({ style });
  } catch (err) {
    next(err);
  }
});

// PATCH /api/admin/styles/:id — update a style category
router.patch('/styles/:id', async (req, res, next) => {
  try {
    const updates = { ...req.body };
    if (updates.name !== undefined) updates.name = String(updates.name).trim();
    if (updates.tagline !== undefined) updates.tagline = String(updates.tagline).trim();
    if (updates.description !== undefined) updates.description = String(updates.description).trim();
    if (updates.imageUrl !== undefined) updates.imageUrl = String(updates.imageUrl).trim();
    if (updates.palette !== undefined) updates.palette = toArray(updates.palette);
    if (updates.keywords !== undefined) updates.keywords = toArray(updates.keywords);
    if (updates.keyPieces !== undefined) updates.keyPieces = toArray(updates.keyPieces);
    if (updates.featuredOrder !== undefined) {
      const orderNum = Number(updates.featuredOrder);
      if (Number.isFinite(orderNum)) updates.featuredOrder = orderNum;
    }

    const style = await StyleCategory.findByIdAndUpdate(req.params.id, updates, {
      new: true,
      runValidators: true,
    }).lean();

    if (!style) {
      return res.status(404).json({ error: 'Style category not found' });
    }

    // Keep Look.styleCategory synchronized if the aesthetic name changed
    if (updates.name) {
      await Look.updateMany({ styleSlug: style.slug }, { styleCategory: style.name });
    }

    res.json({ style });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/admin/styles/:id — delete a style category
router.delete('/styles/:id', async (req, res, next) => {
  try {
    const style = await StyleCategory.findByIdAndDelete(req.params.id).lean();
    if (!style) {
      return res.status(404).json({ error: 'Style category not found' });
    }
    res.json({ deletedId: req.params.id });
  } catch (err) {
    next(err);
  }
});

export default router;
