import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';

const rootEnvPath = path.resolve(__dirname, '../../.env');
const localEnvPath = path.resolve(__dirname, '../.env');

if (fs.existsSync(rootEnvPath)) {
  dotenv.config({ path: rootEnvPath });
} else if (fs.existsSync(localEnvPath)) {
  dotenv.config({ path: localEnvPath });
} else {
  dotenv.config();
}

export const config = {
  nodeEnv: process.env.NODE_ENV || 'development',
  isProd: process.env.NODE_ENV === 'production',
  port: parseInt(process.env.PORT || '3001', 10),
  appUrl: process.env.APP_URL || 'http://localhost:5173',
  jwtSecret: process.env.JWT_SECRET || 'cogniva-dev-secret-change-in-production-32chars',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  authCookieName: 'cogniva_session',
  anonCookieName: 'cogniva_anon_token',
  databasePath: path.resolve(
    __dirname,
    '..',
    process.env.DATABASE_PATH || './data/database.db'
  ),
  asaas: {
    env: (process.env.ASAAS_ENV || 'sandbox') as 'sandbox' | 'production',
    apiKey: process.env.ASAAS_API_KEY || '',
    webhookToken: process.env.ASAAS_WEBHOOK_TOKEN || 'cogniva-webhook-secret-local',
  },
  adminSeed: {
    name: process.env.ADMIN_NAME || 'Administrador Cogniva',
    email: process.env.ADMIN_EMAIL || 'admin@cogniva.com.br',
    password: process.env.ADMIN_PASSWORD || 'Admin@123',
    age: process.env.ADMIN_AGE ? parseInt(process.env.ADMIN_AGE, 10) : 35,
  },
};
