/**
 * Sample data for the Today tab, matching the Figma frame.
 * Replace with the real API response once the backend exists. Money is integer cents.
 */
/** "YYYY-MM-DD" for today + n days, in local time. */
function dayFromToday(n) {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export const sampleToday = {
  user: { firstName: 'Jahari', initials: 'JT' },
  unreadNotifications: 2,
  stats: {
    bookedTodayCents: 72000,
    newRequestsToday: 1,
    weekDeltaCents: 149000,
  },
  jobs: [
    {
      id: '1001',
      start: '09:00',
      clientName: 'Luis Ortega',
      vehicle: '2013 Ford F-150',
      addOns: ['Fog Lights'],
      address: { line1: '284 Casper Pl', city: 'San Ramon', region: 'CA', postalCode: '94583' },
      priceCents: 29900,
      serviceLabel: 'Trucks & Lux',
      durationHours: 3,
      intensity: 4,
    },
    {
      id: '1002',
      start: '12:00',
      clientName: 'Maya Chen',
      vehicle: '2008 Porsche Boxster',
      addOns: [],
      address: { line1: '12 Stone Valley Rd', city: 'Alamo', region: 'CA', postalCode: '94507' },
      priceCents: 26900,
      serviceLabel: 'Trucks & Lux',
      durationHours: 4,
      intensity: 5,
    },
    {
      id: '1003',
      start: '16:00',
      clientName: 'Priya Nair',
      vehicle: '2017 Toyota Prius',
      addOns: [],
      address: { line1: '9 Bollinger Canyon Rd', city: 'San Ramon', region: 'CA', postalCode: '94582' },
      priceCents: 14900,
      serviceLabel: 'Cars & SUVs',
      durationHours: 2,
      intensity: 3,
    },
  ],
  // Booked jobs on the days after today (the API will send the next 7 days).
  upcoming: [
    { id: '1004', date: dayFromToday(2), start: '10:00', clientName: 'Derek Ross', address: { city: 'Danville' } },
    { id: '1005', date: dayFromToday(4), start: '09:00', clientName: 'Ana Silva', address: { city: 'San Ramon' } },
    { id: '1006', date: dayFromToday(4), start: '13:00', clientName: 'Tom Becker', address: { city: 'Dublin' } },
  ],
  lowMaterials: ['220 Grit Discs', 'PlastiX Polish', 'Wool Pad', 'Headlight Magic Ceramic Coat'],
  todo: {
    requests: 2,
    waiting: 1,
    unpaid: 1,
  },
};
