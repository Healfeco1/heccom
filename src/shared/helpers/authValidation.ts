export const POPULAR_EMAIL_DOMAINS = [
  'gmail.com',
  'hotmail.com',
  'outlook.com',
  'icloud.com',
  'yahoo.com',
  'live.com',
  'hotmail.es',
] as const;

const EMAIL_DOMAIN_TYPOS: Record<string, string> = {
  'gamil.com': 'gmail.com',
  'gmial.com': 'gmail.com',
  'gnail.com': 'gmail.com',
  'gmaill.com': 'gmail.com',
  'gmal.com': 'gmail.com',
  'gmail.co': 'gmail.com',
  'gmail.con': 'gmail.com',
  'gmail.cm': 'gmail.com',
  'hotmal.com': 'hotmail.com',
  'hotmial.com': 'hotmail.com',
  'hotmai.com': 'hotmail.com',
  'hotamil.com': 'hotmail.com',
  'hotmali.com': 'hotmail.com',
  'hotmail.con': 'hotmail.com',
  'hotmail.cm': 'hotmail.com',
  'hotmail.co': 'hotmail.com',
  'outlok.com': 'outlook.com',
  'outllok.com': 'outlook.com',
  'outloo.com': 'outlook.com',
  'outlook.con': 'outlook.com',
  'iclud.com': 'icloud.com',
  'icoud.com': 'icloud.com',
  'icloud.con': 'icloud.com',
  'yaho.com': 'yahoo.com',
  'yahooo.com': 'yahoo.com',
  'yahoo.con': 'yahoo.com',
  'live.con': 'live.com',
};

const DISPOSABLE_EMAIL_DOMAINS = new Set([
  'mailinator.com',
  'guerrillamail.com',
  'guerrillamail.net',
  'tempmail.com',
  'temp-mail.org',
  '10minutemail.com',
  'yopmail.com',
  'trashmail.com',
  'sharklasers.com',
  'throwawaymail.com',
  'fakeinbox.com',
  'maildrop.cc',
  'dispostable.com',
  'getnada.com',
  'example.com',
  'test.com',
]);

const FAKE_PHONE_SEQUENCES = new Set([
  '1234567890',
  '0123456789',
  '9876543210',
  '0987654321',
]);

export interface FieldValidationResult {
  ok: boolean;
  error?: string;
  normalized?: string;
  suggestion?: string;
}

export interface PasswordChecks {
  minLength: boolean;
  hasUppercase: boolean;
  hasLowercase: boolean;
  hasNumber: boolean;
  hasSpecial: boolean;
}

export interface PasswordValidationResult {
  ok: boolean;
  error?: string;
  checks: PasswordChecks;
}

export function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

export function validateEmailAddress(raw: string): FieldValidationResult {
  const email = normalizeEmail(raw);
  if (!email) {
    return { ok: false, error: 'El correo electrónico es obligatorio.' };
  }
  if (/\s/.test(email)) {
    return { ok: false, error: 'El correo electrónico no puede contener espacios.' };
  }
  if (email.includes('..')) {
    return { ok: false, error: 'El correo electrónico no puede contener puntos consecutivos.' };
  }

  const parts = email.split('@');
  if (parts.length !== 2) {
    return { ok: false, error: 'Ingresa un correo electrónico válido (ej. nombre@correo.com).' };
  }

  const [localPart, domain] = parts;
  if (
    !localPart ||
    localPart.length > 64 ||
    localPart.startsWith('.') ||
    localPart.endsWith('.') ||
    !/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+$/i.test(localPart)
  ) {
    return { ok: false, error: 'La parte antes de @ contiene caracteres inválidos.' };
  }

  if (!domain || domain.length > 253 || !domain.includes('.')) {
    return { ok: false, error: 'Ingresa un dominio de correo válido (ej. gmail.com).' };
  }

  const labels = domain.split('.');
  const tld = labels[labels.length - 1] ?? '';
  if (!/^[a-z]{2,24}$/.test(tld)) {
    return { ok: false, error: 'El dominio debe terminar en una extensión válida (ej. .com, .mx).' };
  }

  for (const label of labels) {
    if (!label || label.length > 63 || !/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(label)) {
      return { ok: false, error: 'El dominio del correo electrónico no es válido.' };
    }
  }

  if (DISPOSABLE_EMAIL_DOMAINS.has(domain)) {
    return {
      ok: false,
      error: 'No se permiten correos temporales o de prueba. Usa un correo personal válido.',
    };
  }

  const suggestedDomain = EMAIL_DOMAIN_TYPOS[domain];
  return {
    ok: true,
    normalized: email,
    ...(suggestedDomain ? { suggestion: `${localPart}@${suggestedDomain}` } : {}),
  };
}

export function validateFullName(raw: string): FieldValidationResult {
  const name = raw.trim().replace(/\s+/g, ' ');
  if (!name) {
    return { ok: false, error: 'Ingresa tu nombre completo.' };
  }
  if (name.length < 2) {
    return { ok: false, error: 'El nombre debe tener al menos 2 caracteres.' };
  }
  if (name.length > 100) {
    return { ok: false, error: 'El nombre es demasiado largo (máximo 100 caracteres).' };
  }
  if (!/^[A-Za-zÀ-ÖØ-öø-ÿÑñ\s]+$/.test(name)) {
    return {
      ok: false,
      error: 'El nombre solo debe contener letras y espacios (sin números ni símbolos).',
    };
  }
  return { ok: true, normalized: name };
}

export function sanitizePhoneInput(raw: string): string {
  return raw.replace(/\D/g, '').slice(0, 10);
}

export function validatePhoneNumber(
  raw: string,
  options: { required?: boolean } = {}
): FieldValidationResult {
  const trimmed = raw.trim();
  if (!trimmed) {
    if (options.required) {
      return { ok: false, error: 'Ingresa tu número de teléfono a 10 dígitos.' };
    }
    return { ok: true, normalized: '' };
  }

  if (!/^\d+$/.test(trimmed)) {
    return { ok: false, error: 'El teléfono debe contener únicamente números.' };
  }

  if (trimmed.length !== 10) {
    return { ok: false, error: 'El teléfono debe tener exactamente 10 dígitos numéricos.' };
  }

  if (/^(\d)\1{9}$/.test(trimmed) || FAKE_PHONE_SEQUENCES.has(trimmed)) {
    return { ok: false, error: 'Ingresa un número de teléfono real de 10 dígitos.' };
  }

  return { ok: true, normalized: trimmed };
}

export function evaluatePasswordPolicy(password: string): PasswordValidationResult {
  const value = typeof password === 'string' ? password : '';
  const checks: PasswordChecks = {
    minLength: value.length >= 8,
    hasUppercase: /[A-Z]/.test(value),
    hasLowercase: /[a-z]/.test(value),
    hasNumber: /[0-9]/.test(value),
    hasSpecial: /[^A-Za-z0-9]/.test(value),
  };

  if (!checks.minLength) {
    return { ok: false, error: 'La contraseña debe tener al menos 8 caracteres.', checks };
  }
  if (!checks.hasUppercase) {
    return { ok: false, error: 'Incluye al menos una letra mayúscula.', checks };
  }
  if (!checks.hasLowercase) {
    return { ok: false, error: 'Incluye al menos una letra minúscula.', checks };
  }
  if (!checks.hasNumber) {
    return { ok: false, error: 'Incluye al menos un número.', checks };
  }
  if (!checks.hasSpecial) {
    return { ok: false, error: 'Incluye al menos un carácter especial (ej. !@#$%).', checks };
  }

  return { ok: true, checks };
}
