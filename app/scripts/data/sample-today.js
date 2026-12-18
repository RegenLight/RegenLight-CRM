/**
 * Sample data for trying the CRM before it's connected (config.crmUrl empty). Jobs are dated
 * from today, so the schedule always looks current, and come out in the same shape store.js
 * makes from the real appointments table. Nothing here is saved.
 */

// [days from today, start, minutes, client, vehicle, tier, fog lights?, street, city, zip,
//  price in cents, how it was booked, status (optional: otherwise worked out from the time)]
const JOBS = [
  // Last week: done and paid, except one done but not paid, and one never closed out.
  [-6, '10:00', 120, 'Grace Kim', '2015 Honda Accord', 'standard', false, '41 Oak Hill Rd', 'Danville', '94526', 14900, 'website'],
  [-3, '13:00', 180, 'Marcus Webb', '2019 Chevy Silverado', 'premium', true, '880 Hartz Ave', 'Danville', '94526', 29900, 'crm'],
  [-1, '11:00', 120, 'Elena Ruiz', '2012 Toyota Camry', 'standard', false, '17 Crow Canyon Ct', 'San Ramon', '94583', 14900, 'website', 'confirmed'],
  // Today
  [0, '09:00', 180, 'Luis Ortega', '2013 Ford F-150', 'premium', true, '284 Casper Pl', 'San Ramon', '94583', 29900, 'crm'],
  [0, '12:00', 240, 'Maya Chen', '2008 Porsche Boxster', 'premium', false, '12 Stone Valley Rd', 'Alamo', '94507', 26900, 'website'],
  [0, '16:00', 120, 'Priya Nair', '2017 Toyota Prius', 'standard', false, '9 Bollinger Canyon Rd', 'San Ramon', '94582', 14900, 'website', 'scheduled'],
  // Coming up
  [2, '10:00', 120, 'Derek Ross', '2016 Subaru Outback', 'standard', false, '55 Diablo Rd', 'Danville', '94526', 14900, 'crm'],
  [4, '09:00', 150, 'Ana Silva', '2011 Lexus RX 350', 'premium', false, '300 Old Ranch Rd', 'San Ramon', '94583', 26900, 'website'],
  [4, '13:00', 120, 'Tom Becker', '2014 Mazda 3', 'standard', true, '7420 Village Pkwy', 'Dublin', '94568', 17900, 'website', 'scheduled'],
  [6, '14:00', 120, 'Devin Brooks', '2012 Honda CR-V', 'standard', false, '9 Blackhawk Plaza Cir', 'Danville', '94506', 14900, 'website', 'waiting'],
  [9, '11:00', 120, 'Sam Patel', '2018 Jeep Wrangler', 'premium', false, '2 Danville Blvd', 'Alamo', '94507', 26900, 'website'],
];

const UNPAID = new Set(['Marcus Webb']);

const MATERIALS = [
  { name: '220 Grit Discs', onHand: 6, reorderAt: 10 },
  { name: '800 Grit Discs', onHand: 24, reorderAt: 10 },
  { name: 'PlastiX Polish', onHand: 1, reorderAt: 2 },
  { name: 'Wool Pad', onHand: 2, reorderAt: 4 },
  { name: 'Headlight Magic Ceramic Coat', onHand: 1, reorderAt: 3 },
  { name: 'UV Clear Coat', onHand: 8, reorderAt: 3 },
  { name: 'Masking Tape', onHand: 12, reorderAt: 4 },
];

/** Jobs before now are done (or under way); later ones are booked. */
function statusAt(start, end, now, fixed) {
  if ((fixed === 'scheduled' || fixed === 'waiting') && end > now) return 'scheduled'; // a request nobody has confirmed
  if (fixed && fixed !== 'scheduled' && fixed !== 'waiting') return fixed;
  if (end <= now) return 'completed';
  if (start <= now) return 'in_progress';
  return 'confirmed';
}

export function sampleData(now = new Date()) {
  const jobs = JOBS.map(([days, time, minutes, clientName, vehicle, tier, fog, line1, city, postalCode, priceCents, source, fixed], i) => {
    const [h, m] = time.split(':').map(Number);
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() + days, h, m);
    const end = new Date(start.getTime() + minutes * 60000);
    const status = statusAt(start, end, now, fixed);
    return {
      id: String(1001 + i),
      status,
      source,
      start,
      end,
      durationMinutes: minutes,
      priceCents,
      paid: status === 'completed' && !UNPAID.has(clientName),
      clientName,
      customerId: clientName.toLowerCase().replace(/\W+/g, '-'),
      assignedTo: 'sample',
      // Sent 3 other times, no reply yet.
      timesSent: status === 'scheduled' && fixed === 'waiting',
      needsCoverage: false,
      vehicle,
      tier,
      addOns: fog ? ['Fog Lights'] : [],
      address: { line1, city, region: 'CA', postalCode },
    };
  });
  return {
    user: {
      id: 'sample',
      email: 'owner@example.com',
      name: 'Jahari Tucker',
      firstName: 'Jahari',
      lastName: 'Tucker',
      initials: 'JT',
      role: 'owner',
      isAdmin: true,
      phone: '',
      address: '',
      calendarColor: '#d0fe38',
      avatarPath: null,
      avatarUrl: null,
    },
    unreadNotifications: 2,
    jobs,
    materials: MATERIALS,
  };
}
