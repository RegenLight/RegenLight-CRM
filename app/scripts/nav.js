/**
 * The CRM's navigation, in one place. Everything else reads from this list:
 *   - the bottom tab bar (phones, tablets) shows each tab;
 *   - the desktop side bar shows each tab, plus a drop-down of its sections (unless pageTabs:
 *     the page already shows its sections as tabs, so the side bar doesn't repeat them);
 *   - the router (app.js) turns "#jobs/requests" into tab "jobs", section "requests".
 *
 * To add a section: add { id, label } under its tab. It appears in the side bar and gets a
 * working page ("not designed yet") straight away. When its screen is built, register the
 * renderer in VIEWS in app.js under "tab/section" (e.g. "money/payouts") and it takes over.
 *
 * Section links are "#tab/section". Something inside a section can extend it later
 * ("#jobs/invoices/1042"); the first two parts still pick the tab and section.
 *
 * Sections follow the specs in docs/brain: Jobs by stage (like the job page), Clients 07, Money like the original mockup (Overview, Payments, Materials),
 * Settings 02/04/05/08/09/11.
 */
export const NAV = [
  { id: 'today', label: 'Today', icon: 'home-02' },
  {
    id: 'jobs',
    label: 'Jobs',
    icon: 'file-02',
    pageTabs: true,
    // The stages a job moves through (see JOB_STAGES in data/store.js). Quiet ones stay out
    // of the side bar: they only show on the Jobs tab when something is in them.
    sections: [
      { id: 'coverage', label: 'Coverage', quiet: true },
      { id: 'requests', label: 'Requests' },
      { id: 'waiting', label: 'Waiting' },
      { id: 'scheduled', label: 'Scheduled' },
      { id: 'today', label: 'Today' },
      { id: 'unpaid', label: 'Unpaid' },
      { id: 'paid', label: 'Paid' },
      { id: 'cancelled', label: 'Cancelled', quiet: true },
    ],
  },
  {
    id: 'clients',
    label: 'Clients',
    icon: 'users-02',
    pageTabs: true,
    sections: [
      { id: 'customers', label: 'Customers' },
      { id: 'leads', label: 'Leads' },
      { id: 'vehicles', label: 'Vehicles' },
      { id: 'archived', label: 'Archived' },
    ],
  },
  {
    id: 'money',
    label: 'Money',
    icon: 'bank-note-03',
    sections: [
      // Like the original mockup's Money tab (see pages/money.js).
      { id: 'overview', label: 'Overview' },
      { id: 'payments', label: 'Payments' },
      { id: 'materials', label: 'Materials' },
    ],
  },
  // Owner and admins only (the tab is hidden for everyone else).
  {
    id: 'marketing',
    label: 'Marketing',
    icon: 'mail-01',
    adminOnly: true,
    pageTabs: true,
    sections: [
      { id: 'email', label: 'Email & text' },
      { id: 'gallery', label: 'Gallery' },
    ],
  },
  {
    id: 'app-settings',
    label: 'Settings',
    icon: 'settings-02',
    sections: [
      // Related pages share a section, as tabs on the page (see SETTINGS_PAGES).
      { id: 'business', label: 'Business' },
      { id: 'booking', label: 'Booking' },
      { id: 'payments', label: 'Payments' },
      { id: 'messages', label: 'Messages' },
      { id: 'team', label: 'Team & workers' },
      { id: 'inventory', label: 'Inventory & checklist' },
    ],
  },
];

/** Pages reached from elsewhere (the avatar), not shown as tabs. */
export const HIDDEN = [{ id: 'profile', label: 'Profile' }];

/** Links saved before the Jobs tab went by stage still open the right place. */
const OLD_JOB_SECTIONS = { upcoming: 'scheduled', 'needs-attention': 'requests', past: 'paid' };

/** Where the address bar points: { tab, section } (section is null on a tab's own page). */
export function routeFromHash(hash) {
  const [head = '', sectionId] = hash.replace(/^#/, '').split('/');
  // "#jobs-1002" (a dash) is also accepted: an item inside a tab.
  const hidden = HIDDEN.find((t) => head === t.id);
  if (hidden) return { tab: hidden, section: null };
  const tab = NAV.find((t) => head === t.id || head.startsWith(`${t.id}-`)) ?? NAV[0];
  const id = (tab.id === 'jobs' && OLD_JOB_SECTIONS[sectionId]) || sectionId;
  const section = tab.sections?.find((s) => s.id === id) ?? null;
  return { tab, section };
}
