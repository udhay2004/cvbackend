const express = require('express');
const spamGuard = require('../middleware/spamGuard');
const Listing = require('../models/Listing');
const requireAdmin = require('../middleware/requireAdmin');
const { notifySubmission } = require('../services/leadAlerts');
const { requestRebuild } = require('../services/siteRebuild');
const router = express.Router();

function slugify(title) {
  return title.toLowerCase().trim().replace(/[^a-z0-9\s-]/g, '').replace(/\s+/g, '-').replace(/-+/g, '-');
}

// GET /api/marketplace — PUBLIC. Used by marketplace.html.
// Only ever returns approved listings, and never the direct contact
// fields — those should stay behind the CRM until a deal is actually
// pursued, not sit in the public page's rendered HTML/JSON.
router.get('/', async (req, res) => {
  try {
    const listings = await Listing.find({ status: 'approved' })
      .select('-contactName -contactEmail -contactPhone')
      .sort({ createdAt: -1 });
    res.json({ listings });
  } catch (err) {
    console.error('Fetch listings error:', err);
    res.status(500).json({ error: 'Could not fetch listings.' });
  }
});

// GET /api/marketplace/admin — ADMIN ONLY. Used by the CRM.
// Returns every listing regardless of status, with full contact fields.
router.get('/admin', requireAdmin, async (req, res) => {
  try {
    const listings = await Listing.find().sort({ createdAt: -1 });
    res.json({ listings });
  } catch (err) {
    console.error('Fetch listings (admin) error:', err);
    res.status(500).json({ error: 'Could not fetch listings.' });
  }
});

// POST /api/marketplace — submit a new listing (used by marketplace.html)
router.post('/', spamGuard, async (req, res) => {
  try {
    const { title, industry, country, dealType, askingPrice, revenue, yearEstablished, employees, summary, contactName, contactEmail, contactPhone } = req.body;
    if (!title || !industry || !country || !dealType || !summary || !contactName || !contactEmail) {
      return res.status(400).json({ error: 'Missing required fields' });
    }
    let slug = slugify(title);
    if (await Listing.findOne({ slug })) slug = `${slug}-${Date.now().toString(36)}`;

    const listing = await Listing.create({ slug, title, industry, country, dealType, askingPrice, revenue, yearEstablished, employees, summary, contactName, contactEmail, contactPhone });
    notifySubmission('listing', listing);
    res.status(201).json({ success: true, listingId: listing._id, slug: listing.slug });
  } catch (err) {
    console.error('Create listing error:', err);
    res.status(500).json({ error: 'Could not submit listing.' });
  }
});

// PATCH /api/marketplace/:id/status — approve/reject/reset (ADMIN ONLY — used by the CRM)
router.patch('/:id/status', requireAdmin, async (req, res) => {
  try {
    const { status } = req.body;
    if (!['pending', 'approved', 'rejected'].includes(status)) {
      return res.status(400).json({ error: 'Invalid status value' });
    }
    const listing = await Listing.findByIdAndUpdate(
      req.params.id,
      { status },
      { new: true }
    );
    if (!listing) {
      return res.status(404).json({ error: 'Listing not found' });
    }
    requestRebuild();
    res.json({ success: true, listing });
  } catch (err) {
    console.error('Update listing status error:', err);
    res.status(500).json({ error: 'Could not update listing status.' });
  }
});

module.exports = router;
