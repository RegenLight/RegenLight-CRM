/**
 * The CRM's navigation, in one place. Everything else reads from this list:
 *   - the bottom tab bar (phones, tablets) shows each tab;
 *   - the desktop side bar shows each tab, plus a drop-down of its sections;
 *   - the router (app.js) turns "#jobs/quotes" into tab "jobs", section "quotes".
 *
 * To add a section: add { id, label } under its tab. It appears in the side bar and gets a
 * working page ("not designed yet") straight away. When its screen is built, register the
 * renderer in VIEWS in app.js under "tab/section" (e.g. "jobs/quotes") and it takes over.
 *
 * Section links are "#tab/section". Something inside a section can extend it later
 * ("#jobs/invoices/1042"); the first two parts still pick the tab and section.
 *
 * Sections follow the specs in docs/brain: Jobs 03 §3.1, Clients 07, Money 05 §3.5,
 * Settings 02/04/05/08/09/11.
 */
export const NAV = [
  { id: 'today', label: 'Today', icon: 'home-02' },
  {
    id: 'jobs',
    label: 'Jobs',
    icon: 'file-02',
    sections: [
      { id: 'upcoming', label: 'Upcoming' },
      { id: 'needs-attention', label: 'Needs attention' },
      { id: 'recurring', label: 'Recurring' },
      { id: 'quotes', label: 'Quotes' },
      { id: 'invoices', label: 'Invoices' },
      { id: 'past', label: 'Past jobs' },
    ],
  },
  {
    id: 'clients',
    label: 'Clients',
    icon: 'users-02',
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
      { id: 'payments', label: 'Payments' },
      { id: 'worker-summary', label: 'Worker summary' },
      { id: 'payouts', label: 'Payouts' },
      { id: 'subscriptions', label: 'Subscriptions' },
      { id: 'disputes', label: 'Disputes' },
      { id: 'cash-checks', label: 'Cash & checks' },
    ],
  },
  {
    id: 'app-settings',
    label: 'Settings',
    icon: 'settings-02',
    sections: [
      { id: 'business', label: 'Business' },
      { id: 'services', label: 'Services & pricing' },
      { id: 'service-areas', label: 'Service areas' },
      { id: 'scheduling', label: 'Scheduling & hours' },
      { id: 'payments', label: 'Payments' },
      { id: 'communication', label: 'Communication' },
      { id: 'team', label: 'Team & workers' },
      { id: 'booking', label: 'Booking site' },
      { id: 'inventory', label: 'Inventory' },
      { id: 'checklist', label: 'Job checklist' },
      { id: 'messages', label: 'Messages' },
      { id: 'branding', label: 'Branding' },
    ],
  },
];

/** Pages reached from elsewhere (the avatar), not shown as tabs. */
export const HIDDEN = [{ id: 'profile', label: 'Profile' }];

/** Where the address bar points: { tab, section } (section is null on a tab's own page). */
export function routeFromHash(hash) {
  const [head = '', sectionId] = hash.replace(/^#/, '').split('/');
  // "#jobs-1002" (a dash) is also accepted: an item inside a tab.
  const hidden = HIDDEN.find((t) => head === t.id);
  if (hidden) return { tab: hidden, section: null };
  const tab = NAV.find((t) => head === t.id || head.startsWith(`${t.id}-`)) ?? NAV[0];
  const section = tab.sections?.find((s) => s.id === sectionId) ?? null;
  return { tab, section };
}
