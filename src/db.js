import pg from 'pg';
import { config } from './config.js';

export const pool = new pg.Pool({ connectionString: config.databaseUrl });

// pgvector accepts vectors as a string literal like '[0.1,0.2,0.3]'.
// No extra library needed: build the string and cast with ::vector in SQL.
export function toVectorLiteral(numbers) {
  return `[${numbers.join(',')}]`;
}
