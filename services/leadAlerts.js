// services/leadAlerts.js
//
// Emails the right team when an enquiry is saved by POST /api/contact (the
// contact form, Partner Search Brief and Readiness Scorecard). Runs after
// middleware/spamGuard.js, so bot submissions never send an email.
//
// Addresses come from environment variables, never from code (this repo is
// public). Each may hold several addresses separated by commas:
//   LEADS_PARTNER_SEARCH_EMAIL   partner search, suppliers, partners in India, Partner Search Brief
//   LEADS_MARKET_PRESENCE_EMAIL  representatives, dealers, warehouses and 3PL
//   LEADS_GO_TO_MARKET_EMAIL     market entry, coaching, localisation, Readiness Scorecard
//   LEADS_DEALS_EMAIL            buying, selling or merging a business
//   LEADS_CAPITAL_EMAIL          investors and debt funding (CV Capital)
//   LEADS_COMPLY_GLOBALLY_EMAIL  formation, tax, compliance, payroll, banking, visas
// A team without an address, "Not sure", and any other service go to
// ADMIN_NOTIFY_EMAIL.

const { send, wrap, esc } = require('./notify');

const TEAMS = {
  partnerSearch: { name: 'Partner search', env: 'LEADS_PARTNER_SEARCH_EMAIL' },
  marketPresence: { name: 'Market presence', env: 'LEADS_MARKET_PRESENCE_EMAIL' },
  goToMarket: { name: 'Go-to-market', env: 'LEADS_GO_TO_MARKET_EMAIL' },
  deals: { name: 'Deals', env: 'LEADS_DEALS_EMAIL' },
  capital: { name: 'CV Capital', env: 'LEADS_CAPITAL_EMAIL' },
  complyGlobally: { name: 'Comply Globally', env: 'LEADS_COMPLY_GLOBALLY_EMAIL' },
  triage: { name: 'Triage', env: 'ADMIN_NOTIFY_EMAIL' },
};

// Keys are the option values in the site's forms (contact.html and src/App.tsx)
const ROUTES = {
  'Partner Search Brief': 'partnerSearch',
  'Find distributors or buyers abroad': 'partnerSearch',
  'Find suppliers or manufacturers': 'partnerSearch',
  'Find a partner in India (foreign companies)': 'partnerSearch',
  'Appoint a local representative or dealer': 'marketPresence',
  'Warehouse or 3PL sourcing': 'marketPresence',
  'Readiness Scorecard': 'goToMarket',
  'Market entry strategy or CEO coaching': 'goToMarket',
  'Localisation or website for a new market': 'goToMarket',
  'Buy, sell or merge a business': 'deals',
  'Investors or debt funding (CV Capital)': 'capital',
  'Company formation, tax, compliance, payroll, banking or visas': 'complyGlobally',
};

const addresses = (env) => (process.env[env] || '').split(',').map((a) => a.trim()).filter(Boolean);

function routeFor(service) {
  const team = TEAMS[Object.hasOwn(ROUTES, service) ? ROUTES[service] : 'triage'];
  const own = addresses(team.env);
  return { team: team.name, to: own.length ? own : addresses('ADMIN_NOTIFY_EMAIL') };
}

const oneLine = (s) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, 80);

// Never throws: an email problem must not affect the visitor's submission,
// which is already saved by the time this runs.
async function notifyNewLead(lead) {
  try {
    const { team, to } = routeFor(lead.service);
    if (!to.length) {
      console.error(`[leadAlerts] No address for ${team}: set ADMIN_NOTIFY_EMAIL. Lead ${lead._id} is saved but nobody was emailed.`);
      return;
    }
    const row = (label, value) => `<p style="margin:4px 0"><strong>${label}:</strong> ${esc(value) || 'not given'}</p>`;
    const html = wrap('New enquiry from the website', `
      ${row('Team', team)}
      ${row('Service', lead.service)}
      ${row('Target market', lead.targetMarket)}
      <hr style="border:none;border-top:1px solid #eee;margin:14px 0">
      ${row('Name', lead.name)}
      ${row('Email', lead.email)}
      ${row('WhatsApp / phone', lead.phone)}
      <hr style="border:none;border-top:1px solid #eee;margin:14px 0">
      <div style="white-space:pre-wrap;color:#333">${esc(lead.description) || 'No message.'}</div>
      <p style="color:#777;font-size:13px;margin-top:18px">The website promises a reply within 4 business hours${lead.service === 'Partner Search Brief' ? ', and a written proposal within 48 hours' : ''}. Replying to this email writes to the address the visitor gave.</p>
    `);
    const market = oneLine(lead.targetMarket);
    await send({
      to,
      subject: `New enquiry: ${oneLine(lead.service) || 'General'}${market ? ` (${market})` : ''} from ${oneLine(lead.name)}`,
      html,
      replyTo: /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(lead.email || '') ? lead.email : undefined,
    });
  } catch (err) {
    console.error('[leadAlerts] Could not send alert:', err.message);
  }
}

module.exports = { notifyNewLead, routeFor, ROUTES };
