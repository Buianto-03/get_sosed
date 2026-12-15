import { SUPPORT_EMAIL } from '@shared/config/env';

// Operator details shared by the legal pages. Bracketed values are placeholders
// the owner must replace before the texts are published.
export const OPERATOR_NAME = '[ФИО оператора]';
export const OPERATOR_ADDRESS = '[почтовый адрес для обращений]';
export const LEGAL_EMAIL = SUPPORT_EMAIL ?? 'support@flatfellow.com';
export const SITE_URL = 'https://flatfellow.com';
export const EFFECTIVE_DATE = '15 декабря 2026 г.';
export const LOG_RETENTION = '[срок хранения журналов]';
export const SUPPORT_RETENTION = '[срок хранения обращений]';
export const BACKUP_RETENTION_DAYS = 14;
