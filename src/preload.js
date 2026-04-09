import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('api', {
  unlock: (password) => ipcRenderer.invoke('unlock', password),
  unlockWithPin: (pin) => ipcRenderer.invoke('unlock-with-pin', pin),
  unlockWithHello: () => ipcRenderer.invoke('unlock-with-hello'),
  lock: () => ipcRenderer.invoke('lock'),
  getStatus: () => ipcRenderer.invoke('get-status'),
  getAuthState: () => ipcRenderer.invoke('get-auth-state'),
  setupQuickUnlock: (payload) => ipcRenderer.invoke('setup-quick-unlock', payload),
  clearQuickUnlock: () => ipcRenderer.invoke('clear-quick-unlock'),
  saveHelloCredential: (credentialId) => ipcRenderer.invoke('save-hello-credential', credentialId),
  onStatusChange: (callback) => {
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on('locker-status-changed', listener);
    return () => ipcRenderer.removeListener('locker-status-changed', listener);
  },
  showWindow: () => ipcRenderer.invoke('show-window'),
});
