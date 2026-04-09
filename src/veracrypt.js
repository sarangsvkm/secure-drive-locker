import { execFile } from 'node:child_process';
import fs from 'node:fs';
import { loadAppEnv } from './env';

const DEFAULT_VC_PATH = 'C:\\Program Files\\VeraCrypt\\VeraCrypt.exe';
const DEFAULT_CONTAINER = 'D:\\SRG_D\\SecureData.hc';
const DEFAULT_DRIVE = 'S';
const APP_ENV = loadAppEnv();

const VC_PATH = process.env.VERACRYPT_PATH || APP_ENV.VERACRYPT_PATH || DEFAULT_VC_PATH;
const CONTAINER =
  process.env.VERACRYPT_CONTAINER || APP_ENV.VERACRYPT_CONTAINER || DEFAULT_CONTAINER;
const DRIVE = process.env.VERACRYPT_DRIVE || APP_ENV.VERACRYPT_DRIVE || DEFAULT_DRIVE;

function getDriveRoot() {
  return `${DRIVE}:\\`;
}

function isDriveMounted() {
  return fs.existsSync(getDriveRoot());
}

function hasContainer() {
  return fs.existsSync(CONTAINER);
}

function createVeraCryptError(message, code) {
  const error = new Error(message);
  error.code = code;
  return error;
}

function getFailureMessage(stderr) {
  const output = stderr.toLowerCase();

  if (output.includes('incorrect password')) {
    return 'Incorrect password.';
  }

  if (output.includes('not a valid volume')) {
    return 'The selected container is not a valid VeraCrypt volume.';
  }

  if (output.includes('already mounted')) {
    return `Drive ${DRIVE}: is already mounted.`;
  }

  if (output.includes('access denied')) {
    return 'Access denied while trying to open the encrypted container.';
  }

  return null;
}

function runVeraCrypt(args, fallbackMessage) {
  return new Promise((resolve, reject) => {
    execFile(VC_PATH, args, { windowsHide: true }, (error, stdout, stderr) => {
      if (error) {
        const message = getFailureMessage(`${stdout || ''}\n${stderr || ''}`) || fallbackMessage;
        reject(createVeraCryptError(message, 'VERACRYPT_COMMAND_FAILED'));
        return;
      }

      resolve();
    });
  });
}

export async function mount(password) {
  if (!fs.existsSync(VC_PATH)) {
    throw createVeraCryptError(`VeraCrypt was not found at ${VC_PATH}.`, 'VERACRYPT_MISSING');
  }

  if (!hasContainer()) {
    throw createVeraCryptError(`Container file not found at ${CONTAINER}.`, 'CONTAINER_MISSING');
  }

  if (isDriveMounted()) {
    throw createVeraCryptError(`Drive ${DRIVE}: is already in use.`, 'DRIVE_IN_USE');
  }

  await runVeraCrypt(
    ['/v', CONTAINER, '/l', DRIVE, '/p', password, '/q', '/s'],
    'Mount failed. Check the password, container path, and drive letter.',
  );

  return 'Mounted';
}

export async function unmount() {
  if (!fs.existsSync(VC_PATH)) {
    throw createVeraCryptError(`VeraCrypt was not found at ${VC_PATH}.`, 'VERACRYPT_MISSING');
  }

  if (!isDriveMounted()) {
    throw createVeraCryptError(`Drive ${DRIVE}: is not mounted.`, 'DRIVE_NOT_MOUNTED');
  }

  await runVeraCrypt(['/d', DRIVE, '/q', '/s'], 'Unmount failed');
  return 'Locked';
}

export function getDrivePath() {
  return `${DRIVE}:`;
}

export function getContainerPath() {
  return CONTAINER;
}

export function getDriveLetter() {
  return DRIVE;
}

export function getLockerStatus() {
  return {
    containerPath: CONTAINER,
    drive: DRIVE,
    containerAvailable: hasContainer(),
    mounted: isDriveMounted(),
  };
}
