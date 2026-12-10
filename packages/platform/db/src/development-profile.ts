export const LOCAL_DB_PORT = 5444;

export const DB_DEVELOPMENT_PROFILE = {
  DB_HOST: 'localhost',
  DB_PORT: LOCAL_DB_PORT,
  DB_USER: 'postgres',
  DB_NAME: 'testdb',
} as const;
