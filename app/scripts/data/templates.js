/**
 * The texts the CRM fills in for you, with their defaults. Settings → Messages changes the
 * defaults (saved in business_settings.communication.templates); the job page fills in the
 * {words} and you can still edit the text before sending.
 */
export const TEMPLATES = [
  {
    key: 'offer',
    label: 'Offer 3 times',
    hint: 'A new request whose time doesn’t work.',
    words: ['first_name', 'me', 'when', 'vehicle', 'times'],
    text: `Hi {first_name}, it's {me}. Thanks for booking! {when} doesn't work on our end. Would one of these work for your {vehicle} instead?

{times}

Just reply 1, 2 or 3, or send me a time that works better.`,
  },
  {
    key: 'resched_ours',
    label: 'Reschedule · Something came up',
    hint: 'Moving a booked job when something came up on your end.',
    words: ['first_name', 'me', 'when', 'vehicle', 'times'],
    text: `Hi {first_name}, it's {me}. Something came up on our end, so we need to move your {when} appointment. Here are 3 new times:

{times}

Just reply 1, 2 or 3 and we'll lock it in. Sorry about that!`,
  },
  {
    key: 'resched_weather',
    label: 'Reschedule · Weather',
    hint: 'Moving a booked job because of the weather.',
    words: ['first_name', 'me', 'when', 'vehicle', 'times'],
    text: `Hi {first_name}, it's {me}. The weather isn't looking good for your {when} appointment, so we need to move it. Here are 3 new times:

{times}

Just reply 1, 2 or 3 and we'll lock it in. Sorry about that!`,
  },
  {
    key: 'results',
    label: 'Job done · results link',
    hint: 'Sent from Wrap-up with their before & after photos, payment and review.',
    words: ['first_name', 'me', 'vehicle', 'link'],
    text: `Hi {first_name}, we just finished your {vehicle}! You can pay online, or pay cash since we're right outside and happy to show you the results. If you're happy with them, a quick review would mean a lot. Thank you!
– {me}

Your before & after photos, payment and review are all here:
{link}`,
  },
  {
    key: 'gallery',
    label: 'Before the job · past projects',
    hint: 'Copy-ready on a booked job. The same goes out by email before the appointment.',
    words: ['first_name', 'me', 'vehicle', 'when', 'link'],
    text: `Hey {first_name}, it's {me}. Excited to work on your {vehicle} {when}! Here are some past projects so you can see what to expect:
{link}

See you then!`,
  },
];

/** What each {word} becomes. */
export const WORDS = {
  first_name: 'Their first name',
  me: 'You and the business, e.g. “Jahari with Regen Light”',
  when: 'Their current day and time',
  vehicle: 'Their car, e.g. “Mazda 3”',
  times: 'The 3 numbered times',
  link: 'Their link (results page, or past projects)',
};

const byKey = Object.fromEntries(TEMPLATES.map((t) => [t.key, t]));

/** The saved text for a template, else its default. */
export const templateText = (saved, key) => {
  const own = saved?.[key];
  return typeof own === 'string' && own.trim() ? own : byKey[key].text;
};

/**
 * Fills in the {words}. The times and the link are added at the end if the saved text
 * left them out, so the message always carries them.
 */
export function fillTemplate(saved, key, vars) {
  let text = templateText(saved, key);
  if (vars.times !== undefined && !text.includes('{times}')) text += '\n\n{times}';
  if (vars.link !== undefined && !text.includes('{link}')) text += '\n\n{link}';
  return text.replace(/\{(\w+)\}/g, (all, word) => (vars[word] !== undefined ? vars[word] : all));
}
