# Secure Drive Locker Documentation

## 1. Introduction

Secure Drive Locker is a Windows desktop application that manages access to a VeraCrypt container using a simplified client-facing interface. It is built with Electron and React and targets practical secure-drive usage on Windows systems.

## 2. Objective

The project aims to:

- protect external or local secure data containers
- provide a minimal and user-friendly unlock flow
- support password, PIN, and fingerprint-based access
- offer a desktop installer for end users

## 3. Core Modules

### `src/main.js`

Responsible for:

- Electron window creation
- tray management
- background monitoring
- IPC handlers
- auto-lock after inactivity
- local packaged renderer hosting through localhost

### `src/preload.js`

Responsible for:

- secure API bridge between renderer and main process
- exposing unlock, lock, status, and registration methods

### `src/App.jsx`

Responsible for:

- main UI flow
- compact home screen
- separate settings view
- password, PIN, and fingerprint interactions

### `src/veracrypt.js`

Responsible for:

- VeraCrypt command execution
- mount and unmount logic
- drive and container status checks
- error handling for invalid paths, missing VeraCrypt, and mount issues

### `src/auth.js`

Responsible for:

- PIN hashing
- encrypted local quick-access storage
- fingerprint credential state
- clearing saved access

### `src/env.js`

Responsible for:

- `.env` loading
- resolving config from multiple locations
- handling escaped Windows path values correctly

## 4. Authentication Flow

### First-Time Flow

1. User signs in with the VeraCrypt password
2. User opens the Settings page
3. User registers a PIN
4. User optionally registers fingerprint / Windows Hello

### Returning User Flow

1. Fingerprint is attempted first if registered
2. If fingerprint fails 3 times, PIN unlock is shown
3. Password is not shown as the main unlock method after secure access is configured

## 5. UI Flow

The current UI is organized into two views:

### Home View

- unlock with fingerprint
- PIN fallback
- first-time password sign-in
- lock button

### Settings View

- register PIN
- register fingerprint
- clear saved access

This keeps the main user screen small and avoids technical details that are not useful to the client.

## 6. Configuration

The application reads configuration from `.env`.

Example template:

```env
VERACRYPT_CONTAINER="D:\\Path\\To\\YourContainer.hc"
VERACRYPT_DRIVE="S"
AUTO_LOCK_SECONDS="300"
```

Replace the sample container path with the actual `.hc` file path used on the target system.

### Configuration Meaning

- `VERACRYPT_CONTAINER`: target VeraCrypt volume file
- `VERACRYPT_DRIVE`: mount letter
- `AUTO_LOCK_SECONDS`: idle timeout before automatic lock

## 7. Packaging

The application uses:

- Electron Forge for packaging
- electron-builder for NSIS installer creation

Build command:

```powershell
cmd /c npm run build
```

Output:

- [dist/Locker Setup.exe](/abs/path/e:/New%20PRoject/locker-app/dist/Locker%20Setup.exe)

## 8. Windows Hello Note

Public-key credentials normally require a secure origin. To support the packaged desktop build, the application serves the renderer using a local localhost server in production. This avoids the `file://` limitation for WebAuthn-based flows.

## 9. Error Cases

The app handles these common errors:

- VeraCrypt not installed
- container file not found
- target drive already in use
- mount failure
- invalid PIN
- fingerprint registration or unlock failure

## 10. Auto-Lock

The application checks system idle time and automatically locks the mounted drive when idle time exceeds the configured timeout.

Example:

- `AUTO_LOCK_SECONDS="300"` means 5 minutes

## 11. Client Presentation Notes

The visible UI is intentionally simplified:

- container path details are hidden
- drive-letter details are hidden
- technical status panels are removed
- settings are separated from the main unlock screen

This makes the app look more like a production client tool instead of a developer utility.

## 12. Future Improvements

Possible future enhancements:

- custom branded installer pages
- native Windows Hello integration beyond WebAuthn
- activity-aware drive locking
- better local config management in AppData
- audit-friendly event logging without sensitive data
