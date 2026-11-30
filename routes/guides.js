const express = require('express');
const spamGuard = require('../middleware/spamGuard');
const { notifySubmission } = require('../services/leadAlerts');
const router = express.Router();
const GuideLead = require('../models/Guide');
const requireAdmin = require('../middleware/requireAdmin');

const COUNTRY_FILE_MAP = {
  Australia: 'australia.docx',
  Canada: 'canada.docx',
  Estonia: 'estonia.docx',
  Germany: 'germany.docx',
  'Hong Kong': 'hongkong.docx',
  Indonesia: 'indonesia.docx',
  Italy: 'italy.docx',
  Netherlands: 'netherlands.docx',
  Philippines: 'philippines.docx',
  Singapore: 'singaporee.docx',
  Switzerland: 'switzerland.docx',
  Thailand: 'thailand.docx',
  'United Arab Emirates': 'uae.docx',
  'United Kingdom': 'uk.docx',
  'United States': 'usa.docx',
  Vietnam: 'vietnam.docx',
};

// GET /api/guides — list all saved guide-download leads (admin only)
router.get('/', requireAdmin, async (req, res) => {
  try {
    const guides = await GuideLead.find().sort({ createdAt: -1 });
    res.json({ guides });
  } catch (err) {
    console.error('Fetch guides error:', err.message);
    res.status(500).json({ error: 'Server error' });
  }
});

// POST /api/guides/download — save the lead and return the file to download
router.post('/download', spamGuard, async (req, res) => {
  try {
    const { fullName, email, company, country, phone, guideCountry } = req.body;
    if (!fullName || !email || !company || !country || !guideCountry) {
      return res.status(400).json({ error: 'Missing required fields' });
    }
    const fileName = COUNTRY_FILE_MAP[guideCountry];
    if (!fileName) {
      return res.status(404).json({ error: 'Guide not found for this country' });
    }
    const guide = await GuideLead.create({ fullName, email, company, country, phone, guideCountry });
    notifySubmission('guide', guide);
    res.json({ downloadUrl: `/static/guides/${fileName}` });
  } catch (err) {
    console.error('Guide download error:', err.message);
    res.status(500).json({ error: 'Server error' });
  }
});

module.exports = router;
