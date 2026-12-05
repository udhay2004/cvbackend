// services/leadAlerts.js
//
// Emails the right team when something is submitted on the website: enquiries
// (contact form, Partner Search Brief, Readiness Scorecard), partner signups,
// projects, marketplace listings and guide downloads. Runs after
// middleware/spamGuard.js, so bot submissions never send an email.
//
// Addresses come from environment variables, never from code (this repo is
// public). Each may hold several addresses separated by commas:
//   LEADS_PARTNER_SEARCH_EMAIL   partner search, suppliers, partners in India, Partner Search Brief, partner signups
//   LEADS_MARKET_PRESENCE_EMAIL  representatives, dealers, warehouses and 3PL
//   LEADS_GO_TO_MARKET_EMAIL     market entry, coaching, localisation, Readiness Scorecard, guide downloads
//   LEADS_DEALS_EMAIL            buying, selling or merging a business, new listings and projects
//   LEADS_CAPITAL_EMAIL          investors and debt funding (CV Capital)
//   LEADS_COMPLY_GLOBALLY_EMAIL  formation, tax, compliance, payroll, banking, visas
// A team without an address, "Not sure", and any other service go to
// ADMIN_NOTIFY_EMAIL. Addresses in LEAD_ALERT_EMAILS get a copy of every alert.

const { send, wrap, esc, withAlertCopies } = require('./notify');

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
  'Partner Vetting Checklist': 'partnerSearch',
  'Distributor Agreement Term Sheet': 'partnerSearch',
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

function recipients(team) {
  const own = addresses(team.env);
  return { team: team.name, to: withAlertCopies(own.length ? own : addresses('ADMIN_NOTIFY_EMAIL')) };
}
const routeFor = (service) => recipients(TEAMS[Object.hasOwn(ROUTES, service) ? ROUTES[service] : 'triage']);

const oneLine = (s) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, 80);

const row = (label, value) => `<p style="margin:4px 0"><strong>${label}:</strong> ${esc(value) || 'not given'}</p>`;
const replyTo = (email) => (/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(email || '') ? email : undefined);

// Never throws: an email problem must not affect the visitor's submission,
// which is already saved by the time this runs.
async function notifyNewLead(lead) {
  try {
    const { team, to } = routeFor(lead.service);
    if (!to.length) {
      console.error(`[leadAlerts] No address for ${team}: set ADMIN_NOTIFY_EMAIL. Lead ${lead._id} is saved but nobody was emailed.`);
      return;
    }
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
      replyTo: replyTo(lead.email),
    });
  } catch (err) {
    console.error('[leadAlerts] Could not send alert:', err.message);
  }
}

// Everything that is not a contact enquiry. `rows` are [label, field] pairs.
const SUBMISSIONS = {
  partner: {
    team: 'partnerSearch', heading: 'New partner signup awaiting review', what: (d) => `New partner signup: ${oneLine(d.name)}`, email: 'email', long: ['marketsText', 'expertiseText', 'bio'],
    rows: [['Name', 'name'], ['Email', 'email'], ['Phone', 'phone'], ['Organisation', 'organization'], ['Country', 'country']],
    note: 'Check this person before approving: approved partners receive clients\' contact details.',
  },
  project: {
    team: 'deals', heading: 'New project awaiting review', what: (d) => `New project: ${oneLine(d.title)}`, email: 'contactEmail', long: ['summary', 'details'],
    rows: [['Title', 'title'], ['Company', 'companyName'], ['Industry', 'industry'], ['Country', 'country'], ['Email', 'contactEmail'], ['Phone', 'contactPhone']],
    note: 'Not public until you approve it in the CRM.',
  },
  listing: {
    team: 'deals', heading: 'New marketplace listing awaiting review', what: (d) => `New listing: ${oneLine(d.title)}`, email: 'contactEmail', long: ['summary'],
    rows: [['Title', 'title'], ['Industry', 'industry'], ['Country', 'country'], ['Deal type', 'dealType'], ['Asking price', 'askingPrice'], ['Revenue', 'revenue'], ['Contact', 'contactName'], ['Email', 'contactEmail'], ['Phone', 'contactPhone']],
    note: 'Confidential. Not public until you approve it in the CRM.',
  },
  guide: {
    team: 'goToMarket', heading: 'Guide downloaded', what: (d) => `Guide download: ${oneLine(d.guideCountry)} by ${oneLine(d.fullName)}`, email: 'email', long: [],
    rows: [['Guide', 'guideCountry'], ['Name', 'fullName'], ['Email', 'email'], ['Phone', 'phone'], ['Company', 'company'], ['Country', 'country']],
    note: '',
  },
};

// Never throws, for the same reason as above.
async function notifySubmission(kind, doc) {
  try {
    const k = SUBMISSIONS[kind];
    const { team, to } = recipients(TEAMS[k.team]);
    if (!to.length) {
      console.error(`[leadAlerts] No address for ${team}: set ADMIN_NOTIFY_EMAIL. ${kind} ${doc._id} is saved but nobody was emailed.`);
      return;
    }
    const html = wrap(k.heading, `
      ${row('Team', team)}
      ${k.rows.map(([label, f]) => row(label, doc[f])).join('')}
      ${k.long.filter((f) => doc[f]).map((f) => `<div style="white-space:pre-wrap;color:#333;margin-top:12px">${esc(doc[f])}</div>`).join('')}
      ${k.note ? `<p style="color:#777;font-size:13px;margin-top:18px">${k.note}</p>` : ''}
    `);
    await send({ to, subject: k.what(doc), html, replyTo: replyTo(doc[k.email]) });
  } catch (err) {
    console.error('[leadAlerts] Could not send alert:', err.message);
  }
}

module.exports = { notifyNewLead, notifySubmission, routeFor, ROUTES };
