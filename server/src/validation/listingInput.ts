import AppError = require('../utils/appError');

const MAX_POSTGRES_INTEGER = 2 ** 31 - 1;

interface ListingValues {
  title: string;
  body: string;
  city: string;
  address: string;
  district: string | null;
  metro: string | null;
  price: number;
  square: number;
  rooms: number;
  floor: number;
  tagIds: number[];
  coordinates: string | null;
}

const invalid = (message: string) =>
  new AppError(400, 'INVALID_LISTING_DATA', message);

function parseText(
  value: unknown,
  field: string,
  maxLength: number,
  required: boolean,
): string {
  const text = value ?? '';
  if (
    typeof text !== 'string' ||
    text.trim().length > maxLength ||
    (required && !text.trim())
  ) {
    throw invalid(`Invalid ${field}`);
  }
  return text.trim();
}

function parsePositiveInteger(value: unknown, field: string): number {
  const number = Number(value);
  if (
    !Number.isSafeInteger(number) ||
    number <= 0 ||
    number > MAX_POSTGRES_INTEGER
  ) {
    throw invalid(`Invalid ${field}`);
  }
  return number;
}

function parseListingInput(body: Record<string, unknown>): ListingValues {
  const title = parseText(body.title, 'title', 100, true);
  const description = parseText(body.body, 'body', 10000, true);
  const city = parseText(body.city, 'city', 100, true);
  const address = parseText(body.address, 'address', 255, true);
  const district = parseText(body.district, 'district', 100, false) || null;
  const metro = parseText(body.metro, 'metro', 100, false) || null;
  const price = parsePositiveInteger(body.price, 'price');
  const square = parsePositiveInteger(body.square, 'square');
  const rooms = parsePositiveInteger(body.rooms, 'rooms');
  const floor = parsePositiveInteger(body.floor, 'floor');

  const rawTagIds = body.tagIds ?? '[]';
  if (typeof rawTagIds !== 'string') {
    throw invalid('Invalid tagIds');
  }
  let tagIds: unknown;

  try {
    tagIds = JSON.parse(rawTagIds);
  } catch {
    throw invalid('Invalid tagIds');
  }

  if (
    !Array.isArray(tagIds) ||
    !tagIds.every(
      (id: unknown): id is number =>
        typeof id === 'number' && Number.isSafeInteger(id) && id > 0,
    )
  ) {
    throw invalid('Invalid tagIds');
  }

  const coordinates = body.coordinates || null;

  if (coordinates !== null && typeof coordinates !== 'string') {
    throw invalid('Invalid coordinates');
  }
  if (coordinates) {
    const parts = coordinates.split(',').map(Number);
    if (
      parts.length !== 2 ||
      parts.some((v) => !Number.isFinite(v)) ||
      Math.abs(parts[0]) > 90 ||
      Math.abs(parts[1]) > 180
    ) {
      throw invalid('Invalid coordinates');
    }
  }

  return {
    title,
    body: description,
    city,
    address,
    district,
    metro,
    price,
    square,
    rooms,
    floor,
    tagIds: [...new Set(tagIds)],
    coordinates,
  };
}

function parseRemovePhotoIds(value: unknown): number[] {
  if (value === undefined || value === null || value === '') {
    return [];
  }
  let ids: unknown = value;
  if (typeof value === 'string') {
    try {
      ids = JSON.parse(value);
    } catch {
      throw invalid('Invalid removePhotoIds');
    }
  }
  if (
    !Array.isArray(ids) ||
    !ids.every(
      (id: unknown): id is number =>
        typeof id === 'number' && Number.isSafeInteger(id) && id > 0,
    )
  ) {
    throw invalid('Invalid removePhotoIds');
  }
  return [...new Set(ids)];
}

export = { invalid, parseListingInput, parseRemovePhotoIds };
