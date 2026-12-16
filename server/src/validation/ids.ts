const MAX_POSTGRES_INTEGER = 2 ** 31 - 1;

// Resource id from a path parameter: a plain decimal string that fits a
// PostgreSQL integer column. Anything else is null.
function parseResourceId(value: unknown): number | null {
  const id = Number(value);
  return typeof value === 'string' &&
    /^[1-9]\d*$/.test(value) &&
    Number.isSafeInteger(id) &&
    id <= MAX_POSTGRES_INTEGER
    ? id
    : null;
}

export = { parseResourceId };
