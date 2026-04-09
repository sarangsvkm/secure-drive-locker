import fs from 'node:fs';
import path from 'node:path';
import { app } from 'electron';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function parseEnvFile(contents) {
  const values = {};

  for (const rawLine of contents.split(/\r?\n/)) {
    const line = rawLine.trim();

    if (!line || line.startsWith('#')) {
      continue;
    }

    const separatorIndex = line.indexOf('=');
    if (separatorIndex === -1) {
      continue;
    }

    const key = line.slice(0, separatorIndex).trim();
    let value = line.slice(separatorIndex + 1).trim();

    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }

    value = value
      .replace(/\\\\/g, '\\')
      .replace(/\\n/g, '\n')
      .replace(/\\r/g, '\r')
      .replace(/\\t/g, '\t');

    values[key] = value;
  }

  return values;
}

export function loadAppEnv() {
  const appDataEnvPath = path.join(app.getPath('userData'), '.env');
  const candidates = [
    appDataEnvPath,
    path.resolve(process.cwd(), '.env'),
    path.resolve(path.dirname(process.execPath), '.env'),
    path.resolve(__dirname, '..', '.env'),
  ];

  for (const envPath of candidates) {
    if (!fs.existsSync(envPath)) {
      continue;
    }

    return parseEnvFile(fs.readFileSync(envPath, 'utf8'));
  }

  return {};
}
