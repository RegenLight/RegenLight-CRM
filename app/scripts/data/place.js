/**
 * The city and state from a service address, the same way the database's address_place() reads
 * it for the client's results page, so the CRM and that page always agree. Both shapes the
 * booking form saves:
 *   "284 Casper Pl, San Ramon, CA 94583, USA"   (picked from the address suggestions)
 *   "284 Casper Pl San Ramon CA 94583"          (typed by hand, no commas)
 * Returns { city: '', region: '' } when it can't tell.
 */
const STATES = 'al|ak|az|ar|ca|co|ct|de|fl|ga|hi|id|il|in|ia|ks|ky|la|me|md|ma|mi|mn|ms|mo|mt|ne|nv|nh|nj|nm|ny|nc|nd|oh|ok|or|pa|ri|sc|sd|tn|tx|ut|vt|va|wa|wv|wi|wy|dc|california';
const SUFFIX = 'st|street|ave|avenue|rd|road|dr|drive|ct|court|pl|place|ln|lane|blvd|boulevard|way|cir|circle|ter|terrace|pkwy|parkway|hwy|highway|trl|trail|loop|sq|square|plz|plaza|row|path|pt|point|xing|crossing|commons|walk|run|real';
const CITY_STATE_ZIP = new RegExp(`^(.*?)\\s+(${STATES})\\.?(\\s+\\d{5}(-\\d{4})?)?$`, 'i');
const AFTER_STREET = new RegExp(`^.*\\b(${SUFFIX})\\.?\\s+((apt|unit|ste|suite|#)\\s*\\S+\\s+)?(.+)$`, 'i');
const ZIP = /\s+\d{5}(-\d{4})?$/;

const title = (s) => s.toLowerCase().replace(/(^|[\s-])\S/g, (c) => c.toUpperCase());

export function addressPlace(address = '') {
  const addr = String(address ?? '').trim().replace(/,?\s*(usa|u\.s\.a\.|united states( of america)?)\.?\s*$/i, '').trim();
  let city = '';
  let region = '';
  if (addr) {
    const parts = addr.split(',').map((p) => p.trim()).filter(Boolean);
    const n = parts.length;
    if (n >= 3) {
      city = parts[n - 2];
      region = parts[n - 1].split(/\s+/)[0];
    } else if (n === 2) {
      const m = parts[1].match(CITY_STATE_ZIP);
      if (m) [city, region] = [m[1], m[2]];
      else city = parts[1].replace(ZIP, '');
    } else {
      const m = addr.match(CITY_STATE_ZIP);
      const tail = m ? m[1] : addr.replace(ZIP, '');
      if (m) region = m[2];
      const s = tail.match(AFTER_STREET);
      if (s && !/\d/.test(s[4])) city = s[4];
    }
  }
  region = region.toUpperCase();
  if (region === 'CALIFORNIA') region = 'CA';
  if (/\d/.test(city)) city = '';
  city = title(city.trim());
  if (!city) region = '';
  return { city, region };
}
