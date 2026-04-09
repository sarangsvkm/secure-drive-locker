# Secure Drive Locker

Secure Drive Locker is an Electron desktop application for Windows that unlocks and locks a VeraCrypt container through a compact desktop UI.

It is designed for a simple client-facing workflow:
- first-time password setup
- PIN registration
- optional fingerprint / Windows Hello registration
- fingerprint-first unlock with PIN fallback
- one-click lock

## Features

- VeraCrypt container mount and unmount
- Compact two-view desktop UI
- PIN-based quick unlock
- Fingerprint / Windows Hello unlock
- Background tray behavior
- Auto-lock after inactivity
- Windows installer build with `electron-builder`

## Tech Stack

- Electron
- React
- Node.js
- VeraCrypt
- Electron Forge
- electron-builder

## Project Structure

```text
locker-app/
├── src/
│   ├── main.js
│   ├── preload.js
│   ├── renderer.js
│   ├── App.jsx
│   ├── index.css
│   ├── veracrypt.js
│   ├── env.js
│   └── auth.js
├── assets/
├── build/
├── package.json
└── README.md
```

## Requirements

- Windows
- Node.js and npm
- VeraCrypt installed
- A valid VeraCrypt container file

## Environment Configuration

Create or update `.env` in the project root.

Example template:

```env
VERACRYPT_CONTAINER="D:\\Path\\To\\YourContainer.hc"
VERACRYPT_DRIVE="S"
AUTO_LOCK_SECONDS="300"
```

Replace `D:\\Path\\To\\YourContainer.hc` with your actual VeraCrypt container path.

Meaning:
- `VERACRYPT_CONTAINER`: path to your `.hc` VeraCrypt container
- `VERACRYPT_DRIVE`: drive letter to mount
- `AUTO_LOCK_SECONDS`: auto-lock timeout in seconds

Example:
- `300` = 5 minutes

## Install Dependencies

```powershell
cd "e:\New PRoject\locker-app"
cmd /c npm install
```

## Run In Development

```powershell
cd "e:\New PRoject\locker-app"
cmd /c npm start
```

## Build Windows Installer

```powershell
cd "e:\New PRoject\locker-app"
cmd /c npm run build
```

Installer output:

- [dist/Locker Setup.exe](/abs/path/e:/New%20PRoject/locker-app/dist/Locker%20Setup.exe)

## How The App Works

### First-Time Use

1. Open the app
2. Sign in with the VeraCrypt password
3. Open `Settings`
4. Register a PIN
5. Optionally register fingerprint / Windows Hello

### Normal Use

1. Open the app
2. Fingerprint is preferred if registered
3. After 3 fingerprint failures, PIN unlock becomes available
4. Lock the drive with the `Lock Drive` button

## Security Notes

- Password is not stored in plain text
- PIN is hashed before storage
- Quick unlock secret is encrypted locally
- Fingerprint registration depends on Windows Hello support
- VeraCrypt must be installed on the target PC

## Main Scripts

- `npm start`: run the app in development
- `npm run package`: package with Electron Forge
- `npm run build`: package and create NSIS installer

## Important Notes

- If the installer build fails because `Locker Setup.exe` is in use, close the old installer and try again.
- If the app does not read `.env` after installation, ensure config is available in the app user-data location or rebuild/reinstall cleanly.
- For packaged Windows Hello support, the app serves the renderer through localhost instead of `file://`.

## Author

- SARANG S

## License

MIT
