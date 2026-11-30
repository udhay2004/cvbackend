const express = require('express');
const spamGuard = require('../middleware/spamGuard');
const router = express.Router();
const Lead = require('../models/Lead');
const requireAdmin = require('../middleware/requireAdmin');
const { notifyNewLead } = require('../services/leadAlerts');

// POST /api/contact — save a new lead from the website contact form
router.post('/', spamGuard, async (req, res) => {
  try {
    const { name, email, phone, targetMarket, service, description } = req.body;

    if (!name || !email) {
      return res.status(400).json({ error: 'Name and email are required.' });
    }

    const lead = await Lead.create({
      name,
      email,
      phone,
      targetMarket,
      service,
      description,
      source: 'website-contact-form',
    });

    console.log(`[Lead saved] ${lead.name} <${lead.email}> — ${lead.targetMarket} / ${lead.service}`);

    // Not awaited: the visitor never waits on, or sees, an email problem
    notifyNewLead(lead);

    return res.status(201).json({ success: true, leadId: lead._id });
  } catch (err) {
    console.error('[Contact route error]', err);
    return res.status(500).json({ error: 'Failed to save enquiry.' });
  }
});

// GET /api/contact — retrieve all leads (admin only)
router.get('/', requireAdmin, async (req, res) => {
  try {
    const leads = await Lead.find().sort({ createdAt: -1 }).limit(100);
    return res.json({ count: leads.length, leads });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to fetch leads.' });
  }
});

module.exports = router;
