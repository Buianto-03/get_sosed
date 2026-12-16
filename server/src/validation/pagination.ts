import AppError = require('../utils/appError');

function invalidPagination() {
  return new AppError(
    400,
    'INVALID_PAGINATION',
    'Invalid pagination parameters',
  );
}

function parsePageValue(value: unknown) {
  if (
    !['string', 'number'].includes(typeof value) ||
    !/^[1-9]\d*$/.test(String(value)) ||
    !Number.isSafeInteger(Number(value))
  ) {
    throw invalidPagination();
  }
  return Number(value);
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

function encodeCursor(listing: { id: number; createdAt: Date }) {
  return Buffer.from(
    JSON.stringify({ c: listing.createdAt.toISOString(), i: listing.id }),
  ).toString('base64url');
}

function decodeCursor(cursor: unknown) {
  if (typeof cursor !== 'string' || !/^[A-Za-z0-9_-]+$/.test(cursor)) {
    throw invalidPagination();
  }
  let payload: unknown;
  try {
    payload = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'));
  } catch {
    throw invalidPagination();
  }
  if (
    typeof payload !== 'object' ||
    payload === null ||
    Array.isArray(payload) ||
    Object.keys(payload).sort().join() !== 'c,i'
  ) {
    throw invalidPagination();
  }
  const { c, i } = payload as { c: unknown; i: unknown };
  if (
    typeof c !== 'string' ||
    !ISO_DATE.test(c) ||
    Number.isNaN(Date.parse(c)) ||
    Date.parse(c) < 0 ||
    new Date(c).toISOString() !== c ||
    typeof i !== 'number' ||
    !Number.isSafeInteger(i) ||
    i < 1
  ) {
    throw invalidPagination();
  }
  return { c, i };
}

export = { invalidPagination, parsePageValue, encodeCursor, decodeCursor };
