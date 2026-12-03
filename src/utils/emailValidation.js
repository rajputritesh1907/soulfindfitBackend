import dns from 'node:dns/promises';

const DISPOSABLE_DOMAINS = new Set([
  '10minutemail.com',
  '10minutemail.net',
  '10minutemail.org',
  '10minmail.com',
  '20minutemail.com',
  '33mail.com',
  'anonbox.net',
  'binkmail.com',
  'bobmail.info',
  'burnermail.io',
  'chammy.info',
  'crazymailing.com',
  'deadaddress.com',
  'despam.it',
  'devnullmail.com',
  'discard.email',
  'discardmail.com',
  'disposableemailaddresses.com',
  'dispostable.com',
  'dodgeit.com',
  'dropmail.me',
  'e4ward.com',
  'emailondeck.com',
  'fakeinbox.com',
  'fakemailgenerator.com',
  'filzmail.com',
  'getairmail.com',
  'getnada.com',
  'grr.la',
  'guerrillamail.biz',
  'guerrillamail.com',
  'guerrillamail.de',
  'guerrillamail.info',
  'guerrillamail.net',
  'guerrillamail.org',
  'harakirimail.com',
  'hidemail.de',
  'inboxbear.com',
  'incognitomail.org',
  'jetable.org',
  'kasmail.com',
  'klzlk.com',
  'koszmail.pl',
  'kurzepost.de',
  'lortemail.dk',
  'mail-temporaire.fr',
  'mailcatch.com',
  'maildrop.cc',
  'mailexpire.com',
  'mailin8r.com',
  'mailinator.com',
  'mailinator.net',
  'mailinator.org',
  'mailinator2.com',
  'mailmetrash.com',
  'mailmoat.com',
  'mailnesia.com',
  'mailnull.com',
  'meltmail.com',
  'messagebeamer.de',
  'mintemail.com',
  'moakt.com',
  'mohmal.com',
  'mytemp.email',
  'nada.email',
  'nobulk.com',
  'noclickemail.com',
  'nogmailspam.info',
  'nomail.xl.cx',
  'nospamfor.us',
  'nowmymail.com',
  'objectmail.com',
  'oneoffemail.com',
  'pookmail.com',
  'proxymail.eu',
  'rcpt.at',
  'recode.me',
  'rtrtr.com',
  'safe-mail.net',
  'saynotospams.com',
  'selfdestructingmail.com',
  'sendspamhere.com',
  'sharklasers.com',
  'shiftmail.com',
  'skeefmail.com',
  'slopsbox.com',
  'smellfear.com',
  'snakemail.com',
  'sneakemail.com',
  'soodonims.com',
  'spam4.me',
  'spamavert.com',
  'spambox.us',
  'spamcero.com',
  'spamex.com',
  'spamfree24.org',
  'spamgourmet.com',
  'spamherelots.com',
  'spamhole.com',
  'spaml.com',
  'spammotel.com',
  'spamobox.com',
  'spamspot.com',
  'spamthis.co.uk',
  'temp-mail.de',
  'temp-mail.io',
  'temp-mail.org',
  'temp-mail.ru',
  'tempail.com',
  'tempemail.net',
  'tempinbox.com',
  'tempmail.com',
  'tempmail.de',
  'tempmail.net',
  'tempmail.org',
  'tempmail.plus',
  'tempmailaddress.com',
  'tempmailo.com',
  'throwawayemailaddress.com',
  'throwawaymail.com',
  'tmpmail.net',
  'tmpmail.org',
  'trash2009.com',
  'trashmail.com',
  'trashmail.de',
  'trashmail.me',
  'trashmail.net',
  'trashmail.org',
  'uggsrock.com',
  'wegwerfmail.de',
  'wegwerfmail.net',
  'wegwerfmail.org',
  'wh4f.org',
  'willselfdestruct.com',
  'wuzup.net',
  'yopmail.com',
  'yopmail.fr',
  'yopmail.net',
  'zippymail.info',
]);

const TEMP_DOMAIN_PATTERNS = [
  /tempmail/i,
  /temp-mail/i,
  /10min(?:ute)?mail/i,
  /guerrillamail/i,
  /mailinator/i,
  /yopmail/i,
  /throwaway/i,
  /trashmail/i,
  /fakeinbox/i,
  /disposable/i,
  /burnermail/i,
  /maildrop/i,
  /getnada/i,
  /sharklasers/i,
];

const EMAIL_FORMAT_REGEX = /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i;

export function isDisposableDomain(domain = '') {
  const clean = String(domain).toLowerCase().trim();
  if (!clean) return true;
  if (DISPOSABLE_DOMAINS.has(clean)) return true;

  // Check parent domains for subdomains like sub.yopmail.com
  const parts = clean.split('.');
  for (let i = 1; i < parts.length - 1; i += 1) {
    const parent = parts.slice(i).join('.');
    if (DISPOSABLE_DOMAINS.has(parent)) return true;
  }

  return TEMP_DOMAIN_PATTERNS.some((pattern) => pattern.test(clean));
}

export async function validateNonTempEmail(rawEmail = '', { checkMx = false } = {}) {
  const email = String(rawEmail || '').toLowerCase().trim();
  if (!EMAIL_FORMAT_REGEX.test(email)) {
    return { valid: false, error: 'Please enter a valid email address.' };
  }

  const domain = email.split('@')[1] || '';
  if (isDisposableDomain(domain)) {
    return {
      valid: false,
      error: 'Temporary or disposable email addresses are not allowed. Please use a permanent email.',
    };
  }

  if (checkMx) {
    try {
      const mxRecords = await dns.resolveMx(domain);
      if (!mxRecords || mxRecords.length === 0) {
        return {
          valid: false,
          error: 'Email domain cannot receive mail. Please use a real email address.',
        };
      }
      const hasDisposableMx = mxRecords.some((rec) => isDisposableDomain(rec.exchange));
      if (hasDisposableMx) {
        return {
          valid: false,
          error: 'Temporary or disposable email addresses are not allowed. Please use a permanent email.',
        };
      }
    } catch (err) {
      if (err?.code === 'ENOTFOUND' || err?.code === 'ENODATA') {
        return {
          valid: false,
          error: 'Email domain does not exist. Please enter a valid permanent email.',
        };
      }
      // On transient DNS timeouts (e.g. ETIMEOUT), rely on static/pattern checks
    }
  }

  return { valid: true, email };
}
