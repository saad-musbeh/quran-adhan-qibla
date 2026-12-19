// The APK omits these two derived indexes. SQLite creates each atomically,
// so reopening an interrupted first run safely completes any missing work.
export const CITY_INDEXES_SQL = `
  CREATE INDEX IF NOT EXISTS cities_country ON cities(countryCode,ordinal);
  CREATE INDEX IF NOT EXISTS cities_coordinates ON cities(latitude,longitude,ordinal);
`;
