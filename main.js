const path = require('path');
const {
  app,
  BrowserWindow,
  Menu,
  Tray,
  shell,
  session,
  net,
  globalShortcut,
  clipboard,
} = require('electron');
const windowStateKeeper = require('electron-window-state');

const {
  GITHUB_HOME_URL,
  ACCOUNTS,
  EDITOR_PRESETS,
  loadConfig,
  saveConfig,
  getAccountById,
  getValidEditorCommand,
} = require('./src/config');
const {
  safeParseUrl,
  isSafeExternalProtocol,
  isInternalGithubUrl,
  isOAuthOrAuthUrl,
  parseGithubRepoUrl,
} = require('./src/github');
const { cloneAndOpenRepo } = require('./src/clone');
const {
  findLocalRepoPath,
  openLocalRepoInEditor,
  openLocalRepoInTerminal,
  pickDefaultProjectsDir,
} = require('./src/localRepo');
const {
  initAutoUpdater,
  checkForUpdates,
  stopAutoUpdater,
} = require('./src/updater');
const {
  getAppIconPath,
  getTrayIcon,
  getWindowsBadgeOverlayIcon,
} = require('./src/icons');

const isMac = process.platform === 'darwin';
const isWindows = process.platform === 'win32';
const NOTIFICATION_POLL_INTERVAL_MS = 30 * 1000;
const RECONNECT_POLL_INTERVAL_MS = 3 * 1000;
const OFFLINE_PAGE_PATH = path.join(__dirname, 'src', 'offline.html');
const GLOBAL_TOGGLE_SHORTCUT = 'CommandOrControl+Shift+G';
const ALLOWED_PERMISSIONS = new Set([
  'notifications',
  'clipboard-sanitized-write',
  'fullscreen',
]);

let config = null;
let mainWindow = null;
let currentWindowState = null;
let tray = null;
let isQuitting = false;
let isSwitchingAccount = false;
let isOfflineMode = false;
let lastFailedUrl = GITHUB_HOME_URL;
let hasUnreadNotifications = false;
let notificationPollTimer = null;
let reconnectPollTimer = null;
let isCheckingReconnect = false;
let navMenuDebounceTimer = null;
let navNotifDebounceTimer = null;
const configuredPartitions = new Set();

// Single-instance lock so launching the app twice focuses the existing window
const gotTheLock = app.requestSingleInstanceLock();
if (!gotTheLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!app.isReady() || !config) return;
    showAndFocusWindow();
  });
}

function openExternalSafe(rawUrl) {
  const parsed = safeParseUrl(rawUrl);
  if (!isSafeExternalProtocol(parsed)) return;
  shell.openExternal(rawUrl).catch((err) => {
    console.error('[OctoWeb] Harici bağlantı açılamadı:', err);
  });
}

function getHardenedWebPreferences(partition) {
  return {
    partition,
    preload: path.join(__dirname, 'preload.js'),
    contextIsolation: true,
    nodeIntegration: false,
    sandbox: true,
    webviewTag: false,
    allowRunningInsecureContent: false,
    navigateOnDragDrop: false,
    devTools: !app.isPackaged,
  };
}

function configureSessionSecurity(partition) {
  if (configuredPartitions.has(partition)) return;
  configuredPartitions.add(partition);

  const ses = session.fromPartition(partition);

  ses.setPermissionRequestHandler((webContents, permission, callback, details) => {
    const requestingUrl = details?.requestingUrl || webContents?.getURL() || '';
    const allowed =
      ALLOWED_PERMISSIONS.has(permission) && isInternalGithubUrl(requestingUrl);
    callback(allowed);
  });

  ses.setPermissionCheckHandler((webContents, permission, requestingOrigin) => {
    const originUrl = requestingOrigin || webContents?.getURL() || '';
    return ALLOWED_PERMISSIONS.has(permission) && isInternalGithubUrl(originUrl);
  });
}

function stopReconnectPolling() {
  if (reconnectPollTimer) {
    clearInterval(reconnectPollTimer);
    reconnectPollTimer = null;
  }
  isCheckingReconnect = false;
}

async function checkConnectivityAndReload() {
  if (!isOfflineMode || isCheckingReconnect || !mainWindow || mainWindow.isDestroyed()) {
    return;
  }
  if (!net.isOnline()) return;

  isCheckingReconnect = true;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 4000);

  try {
    const response = await net.fetch('https://github.com/favicon.ico', {
      method: 'HEAD',
      signal: controller.signal,
    });
    if (response.ok || response.status < 500) {
      isOfflineMode = false;
      stopReconnectPolling();
      const targetUrl = isInternalGithubUrl(lastFailedUrl)
        ? lastFailedUrl
        : GITHUB_HOME_URL;
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.loadURL(targetUrl);
      }
    }
  } catch {
    // Still offline; wait for next tick
  } finally {
    clearTimeout(timeout);
    isCheckingReconnect = false;
  }
}

function startReconnectPolling() {
  stopReconnectPolling();
  reconnectPollTimer = setInterval(checkConnectivityAndReload, RECONNECT_POLL_INTERVAL_MS);
}

function getActiveAccount() {
  return getAccountById(config.activeAccountId);
}

function getCurrentRepoContext() {
  if (!mainWindow || mainWindow.isDestroyed()) {
    return { repoInfo: null, localPath: null };
  }
  const currentUrl = mainWindow.webContents.getURL();
  const repoInfo = parseGithubRepoUrl(currentUrl);
  const localPath = repoInfo ? findLocalRepoPath(repoInfo, config) : null;
  return { repoInfo, localPath };
}

function showAndFocusWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) {
    createMainWindow();
    return;
  }
  if (mainWindow.isMinimized()) {
    mainWindow.restore();
  }
  mainWindow.show();
  mainWindow.focus();
}

function toggleWindowVisibility() {
  if (!mainWindow || mainWindow.isDestroyed()) {
    createMainWindow();
    return;
  }
  if (mainWindow.isVisible() && mainWindow.isFocused()) {
    mainWindow.hide();
  } else {
    showAndFocusWindow();
  }
}

function adjustZoom(delta) {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  const wc = mainWindow.webContents;
  const current = wc.getZoomFactor();
  const next = Math.min(3.0, Math.max(0.5, Number((current + delta).toFixed(2))));
  wc.setZoomFactor(next);
}

function resetZoom() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  mainWindow.webContents.setZoomFactor(1.0);
}

function buildAccountSubmenu() {
  const activeAccount = getActiveAccount();
  return ACCOUNTS.map((account) => ({
    label: account.label,
    type: 'radio',
    checked: account.id === activeAccount.id,
    click: () => switchAccount(account.id),
  }));
}

function buildEditorSubmenu() {
  const activeEditor = getValidEditorCommand(config.editorCommand);
  return EDITOR_PRESETS.map((editor) => ({
    label: editor.label,
    type: 'radio',
    checked: activeEditor === editor.command,
    click: () => {
      config.editorCommand = editor.command;
      saveConfig(config);
      updateApplicationMenu();
    },
  }));
}

function triggerCloneAndOpen() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  const { repoInfo, localPath } = getCurrentRepoContext();
  if (repoInfo && localPath) {
    openLocalRepoInEditor({ parentWindow: mainWindow, repoInfo, localPath, config });
    return;
  }
  cloneAndOpenRepo({
    parentWindow: mainWindow,
    repoInfo,
    config,
    saveConfig,
  });
}

function triggerOpenInTerminal() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  const { repoInfo, localPath } = getCurrentRepoContext();
  if (!repoInfo || !localPath) return;
  openLocalRepoInTerminal({ parentWindow: mainWindow, repoInfo, localPath });
}

async function triggerPickProjectsDir() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  const updated = await pickDefaultProjectsDir({
    parentWindow: mainWindow,
    config,
    saveConfig,
  });
  if (updated) {
    updateApplicationMenu();
  }
}

function buildRepoActionMenuItems({ includeDisabledPlaceholder = false } = {}) {
  const { repoInfo, localPath } = getCurrentRepoContext();

  if (repoInfo && localPath) {
    return [
      {
        label: `Editörde Aç (${repoInfo.repo})`,
        accelerator: 'CmdOrCtrl+Alt+C',
        click: () =>
          openLocalRepoInEditor({
            parentWindow: mainWindow,
            repoInfo,
            localPath,
            config,
          }),
      },
      {
        label: `Terminalde Aç (${repoInfo.repo})`,
        accelerator: 'CmdOrCtrl+Alt+T',
        click: () =>
          openLocalRepoInTerminal({
            parentWindow: mainWindow,
            repoInfo,
            localPath,
          }),
      },
    ];
  }

  if (repoInfo) {
    return [
      {
        label: `Bilgisayara Klonla ve Editörde Aç (${repoInfo.fullName})`,
        accelerator: 'CmdOrCtrl+Alt+C',
        click: triggerCloneAndOpen,
      },
    ];
  }

  if (includeDisabledPlaceholder) {
    return [
      {
        label: 'Bilgisayara Klonla ve Editörde Aç',
        enabled: false,
        accelerator: 'CmdOrCtrl+Alt+C',
        click: triggerCloneAndOpen,
      },
    ];
  }

  return [];
}

function updateApplicationMenu() {
  const repoMenuItems = buildRepoActionMenuItems({ includeDisabledPlaceholder: true });

  const template = [
    ...(isMac
      ? [
          {
            label: app.name,
            submenu: [
              { role: 'about', label: 'OctoWeb Hakkında' },
              {
                label: 'Güncellemeleri Kontrol Et',
                click: () => checkForUpdates(true),
              },
              { type: 'separator' },
              { role: 'services', label: 'Servisler' },
              { type: 'separator' },
              { role: 'hide', label: "OctoWeb'i Gizle" },
              { role: 'hideOthers', label: 'Diğerlerini Gizle' },
              { role: 'unhide', label: 'Tümünü Göster' },
              { type: 'separator' },
              {
                label: 'Çıkış',
                accelerator: 'Cmd+Q',
                click: () => {
                  isQuitting = true;
                  app.quit();
                },
              },
            ],
          },
        ]
      : []),
    {
      label: 'Dosya',
      submenu: [
        ...repoMenuItems,
        {
          label: 'Varsayılan Editör',
          submenu: buildEditorSubmenu(),
        },
        {
          label: 'Varsayılan Proje Klasörünü Seç...',
          click: triggerPickProjectsDir,
        },
        { type: 'separator' },
        {
          label: 'Güncellemeleri Kontrol Et',
          click: () => checkForUpdates(true),
        },
        {
          label: 'Tepsiye Küçült',
          click: () => {
            if (mainWindow && !mainWindow.isDestroyed()) {
              mainWindow.hide();
            }
          },
        },
        {
          label: 'Çıkış',
          accelerator: isMac ? 'Cmd+Q' : 'Ctrl+Q',
          click: () => {
            isQuitting = true;
            app.quit();
          },
        },
      ],
    },
    {
      label: 'Düzen',
      submenu: [
        { role: 'undo', label: 'Geri Al' },
        { role: 'redo', label: 'Yinele' },
        { type: 'separator' },
        { role: 'cut', label: 'Kes' },
        { role: 'copy', label: 'Kopyala' },
        { role: 'paste', label: 'Yapıştır' },
        { role: 'selectAll', label: 'Tümünü Seç' },
      ],
    },
    {
      label: 'Gezinme',
      submenu: [
        {
          label: 'Geri',
          // On Win/Linux shortcuts are handled in before-input-event to avoid double firing
          ...(isMac ? { accelerator: 'Cmd+[' } : {}),
          click: () => {
            if (mainWindow?.webContents.canGoBack()) {
              mainWindow.webContents.goBack();
            }
          },
        },
        {
          label: 'İleri',
          ...(isMac ? { accelerator: 'Cmd+]' } : {}),
          click: () => {
            if (mainWindow?.webContents.canGoForward()) {
              mainWindow.webContents.goForward();
            }
          },
        },
        { type: 'separator' },
        {
          label: 'Yenile',
          ...(isMac ? { accelerator: 'Cmd+R' } : {}),
          click: () => mainWindow?.webContents.reload(),
        },
        {
          label: 'GitHub Ana Sayfa',
          accelerator: 'CmdOrCtrl+Shift+H',
          click: () => mainWindow?.loadURL(GITHUB_HOME_URL),
        },
      ],
    },
    {
      label: 'Görünüm',
      submenu: [
        {
          label: 'Yakınlaştır',
          ...(isMac ? { accelerator: 'Cmd+=' } : {}),
          click: () => adjustZoom(0.1),
        },
        {
          label: 'Uzaklaştır',
          ...(isMac ? { accelerator: 'Cmd+-' } : {}),
          click: () => adjustZoom(-0.1),
        },
        {
          label: 'Gerçek Boyut',
          ...(isMac ? { accelerator: 'Cmd+0' } : {}),
          click: resetZoom,
        },
        { type: 'separator' },
        { role: 'togglefullscreen', label: 'Tam Ekran' },
      ],
    },
    {
      label: 'Hesap',
      submenu: buildAccountSubmenu(),
    },
    ...(isMac
      ? [
          {
            label: 'Pencere',
            submenu: [
              { role: 'minimize', label: 'Simge Durumuna Küçült' },
              { role: 'zoom', label: 'Büyüt' },
              { type: 'separator' },
              { role: 'front', label: 'Tümünü Öne Getir' },
            ],
          },
        ]
      : []),
  ];

  const menu = Menu.buildFromTemplate(template);
  Menu.setApplicationMenu(menu);

  // Keep menu bar hidden on Windows and Linux
  if (!isMac && mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.setMenuBarVisibility(false);
  }
}

function updateTrayMenu() {
  if (!tray) return;

  const activeAccount = getActiveAccount();
  const isVisible = Boolean(mainWindow && !mainWindow.isDestroyed() && mainWindow.isVisible());

  const contextMenu = Menu.buildFromTemplate([
    {
      label: `Aktif: ${activeAccount.label}`,
      enabled: false,
    },
    { type: 'separator' },
    {
      label: isVisible ? 'Gizle' : 'Göster',
      click: () => {
        if (isVisible) {
          mainWindow.hide();
        } else {
          showAndFocusWindow();
        }
      },
    },
    {
      label: 'Hesap Değiştir',
      submenu: buildAccountSubmenu(),
    },
    {
      label: 'Güncellemeleri Kontrol Et',
      click: () => checkForUpdates(true),
    },
    { type: 'separator' },
    {
      label: 'Çıkış',
      click: () => {
        isQuitting = true;
        app.quit();
      },
    },
  ]);

  tray.setContextMenu(contextMenu);
  tray.setToolTip(
    hasUnreadNotifications
      ? `OctoWeb (${activeAccount.label}) — Okunmamış bildirimler var`
      : `OctoWeb (${activeAccount.label})`
  );
  tray.setImage(getTrayIcon(hasUnreadNotifications));
}

function setupTray() {
  tray = new Tray(getTrayIcon(false));
  tray.on('click', () => {
    toggleWindowVisibility();
  });
  tray.on('double-click', () => {
    showAndFocusWindow();
  });
  updateTrayMenu();
}

function applyUnreadBadge(unread, force = false) {
  if (!force && unread === hasUnreadNotifications) return;
  hasUnreadNotifications = unread;

  if (isMac && app.dock) {
    app.dock.setBadge(unread ? '•' : '');
  } else if (isWindows && mainWindow && !mainWindow.isDestroyed()) {
    const overlay = unread ? getWindowsBadgeOverlayIcon() : null;
    mainWindow.setOverlayIcon(overlay, unread ? 'Okunmamış GitHub bildirimleri' : '');
  } else if (!isMac && !isWindows) {
    if (typeof app.setBadgeCount === 'function') {
      app.setBadgeCount(unread ? 1 : 0);
    }
  }

  updateTrayMenu();
}

async function checkGithubNotifications() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  const currentUrl = mainWindow.webContents.getURL();
  if (!isInternalGithubUrl(currentUrl)) return;

  try {
    const unread = await mainWindow.webContents.executeJavaScript(`
      (() => {
        const mailStatus = document.querySelector('.mail-status.unread');
        if (mailStatus) {
          const style = window.getComputedStyle(mailStatus);
          if (style.display !== 'none' && style.visibility !== 'hidden' && !mailStatus.hidden) {
            return true;
          }
        }

        const badge = document.querySelector(
          'notification-indicator [data-target="notification-indicator.badge"], [data-testid="unread-notifications-indicator"]'
        );
        if (badge && !badge.hidden) {
          const style = window.getComputedStyle(badge);
          if (style.display !== 'none' && style.visibility !== 'hidden') {
            return true;
          }
        }

        const notifLink = document.querySelector('a[href="/notifications"], a[href="https://github.com/notifications"]');
        if (notifLink) {
          const label = (notifLink.getAttribute('aria-label') || '').toLowerCase();
          if (label.includes('unread') && !label.includes('no unread')) {
            return true;
          }
        }

        return false;
      })();
    `);

    applyUnreadBadge(Boolean(unread));
  } catch {
    // Page might be mid-navigation; ignore until next poll
  }
}

function startNotificationPolling() {
  if (notificationPollTimer) {
    clearInterval(notificationPollTimer);
  }
  notificationPollTimer = setInterval(checkGithubNotifications, NOTIFICATION_POLL_INTERVAL_MS);
}

function attachNavigationSecurity(wc, { isPopup = false } = {}) {
  // Never allow embedded <webview> tags
  wc.on('will-attach-webview', (event) => {
    event.preventDefault();
  });

  const guardUrl = (event, url) => {
    if (isInternalGithubUrl(url) || isOAuthOrAuthUrl(url)) {
      return;
    }
    event.preventDefault();
    openExternalSafe(url);
  };

  wc.on('will-navigate', guardUrl);
  wc.on('will-redirect', guardUrl);

  if (isPopup) {
    // Disallow nested popups from OAuth child windows
    wc.setWindowOpenHandler(({ url }) => {
      if (isInternalGithubUrl(url) || isOAuthOrAuthUrl(url)) {
        wc.loadURL(url);
      } else {
        openExternalSafe(url);
      }
      return { action: 'deny' };
    });
  }
}

function attachWebContentsHandlers(win, partition) {
  const wc = win.webContents;

  attachNavigationSecurity(wc, { isPopup: false });

  // Handle popups: strictly verified OAuth popups stay in-app; external links open in default browser
  wc.setWindowOpenHandler(({ url }) => {
    if (isOAuthOrAuthUrl(url)) {
      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
          width: 540,
          height: 680,
          parent: win,
          autoHideMenuBar: true,
          icon: getAppIconPath(),
          webPreferences: getHardenedWebPreferences(partition),
        },
      };
    }

    if (isInternalGithubUrl(url)) {
      win.loadURL(url);
      return { action: 'deny' };
    }

    openExternalSafe(url);
    return { action: 'deny' };
  });

  // Harden every allowed child OAuth popup window after creation
  wc.on('did-create-window', (childWin) => {
    childWin.setMenuBarVisibility(false);
    attachNavigationSecurity(childWin.webContents, { isPopup: true });
  });

  // Keyboard shortcuts on Windows/Linux (menu bar is hidden, so handle here without double-firing on macOS)
  if (!isMac) {
    wc.on('before-input-event', (event, input) => {
      if (input.type !== 'keyDown') return;

      // Back / Forward: Alt+Left / Alt+Right
      if (input.alt && !input.control && !input.shift) {
        if (input.key === 'ArrowLeft') {
          event.preventDefault();
          if (wc.canGoBack()) wc.goBack();
          return;
        }
        if (input.key === 'ArrowRight') {
          event.preventDefault();
          if (wc.canGoForward()) wc.goForward();
          return;
        }
      }

      // Reload: Ctrl+R / F5
      if ((input.control && !input.alt && input.key.toLowerCase() === 'r') || input.key === 'F5') {
        event.preventDefault();
        if (input.shift) {
          wc.reloadIgnoringCache();
        } else {
          wc.reload();
        }
        return;
      }

      // Zoom: Ctrl + (= / + / - / 0)
      if (input.control && !input.alt) {
        if (input.key === '=' || input.key === '+') {
          event.preventDefault();
          adjustZoom(0.1);
          return;
        }
        if (input.key === '-' || input.key === '_') {
          event.preventDefault();
          adjustZoom(-0.1);
          return;
        }
        if (input.key === '0') {
          event.preventDefault();
          resetZoom();
        }
      }
    });
  }

  // Right-click context menu with Smart Local Repo Detection & Multi-Account switch
  wc.on('context-menu', (_event, params) => {
    const repoMenuItems = buildRepoActionMenuItems({ includeDisabledPlaceholder: false });
    const menuItems = [];

    if (repoMenuItems.length > 0) {
      menuItems.push(
        ...repoMenuItems,
        {
          label: 'Varsayılan Editör',
          submenu: buildEditorSubmenu(),
        },
        {
          label: 'Varsayılan Proje Klasörünü Seç...',
          click: triggerPickProjectsDir,
        },
        { type: 'separator' }
      );
    }

    menuItems.push(
      {
        label: 'Hesap Değiştir',
        submenu: buildAccountSubmenu(),
      },
      { type: 'separator' },
      {
        label: 'Geri',
        enabled: wc.canGoBack(),
        click: () => wc.goBack(),
      },
      {
        label: 'İleri',
        enabled: wc.canGoForward(),
        click: () => wc.goForward(),
      },
      {
        label: 'Yenile',
        click: () => wc.reload(),
      }
    );

    if (params.linkURL) {
      menuItems.push(
        { type: 'separator' },
        {
          label: 'Bağlantıyı Varsayılan Tarayıcıda Aç',
          click: () => openExternalSafe(params.linkURL),
        },
        {
          label: 'Bağlantı Adresini Kopyala',
          click: () => clipboard.writeText(params.linkURL),
        }
      );
    }

    if (params.selectionText) {
      menuItems.push(
        { type: 'separator' },
        { role: 'copy', label: 'Kopyala' }
      );
    }

    if (params.isEditable) {
      menuItems.push(
        { type: 'separator' },
        { role: 'cut', label: 'Kes' },
        { role: 'copy', label: 'Kopyala' },
        { role: 'paste', label: 'Yapıştır' },
        { role: 'selectAll', label: 'Tümünü Seç' }
      );
    }

    const contextMenu = Menu.buildFromTemplate(menuItems);
    contextMenu.popup({ window: win });
  });

  // Debounced menu & notification updates on SPA/page navigation
  const scheduleNavUpdate = () => {
    const currentUrl = wc.getURL();
    if (isInternalGithubUrl(currentUrl)) {
      isOfflineMode = false;
      stopReconnectPolling();
    }

    if (navMenuDebounceTimer) clearTimeout(navMenuDebounceTimer);
    navMenuDebounceTimer = setTimeout(() => {
      updateApplicationMenu();
    }, 200);

    if (navNotifDebounceTimer) clearTimeout(navNotifDebounceTimer);
    navNotifDebounceTimer = setTimeout(() => {
      checkGithubNotifications();
    }, 1500);
  };

  wc.on('did-finish-load', scheduleNavUpdate);
  wc.on('did-navigate', scheduleNavUpdate);
  wc.on('did-navigate-in-page', scheduleNavUpdate);

  // If user clicks "Şimdi Yeniden Dene" on the offline page, return to the last failed GitHub URL
  wc.on('will-navigate', (event, url) => {
    const normalized = url.replace(/\/$/, '');
    if (
      isOfflineMode &&
      normalized === GITHUB_HOME_URL &&
      isInternalGithubUrl(lastFailedUrl) &&
      lastFailedUrl.replace(/\/$/, '') !== GITHUB_HOME_URL
    ) {
      event.preventDefault();
      win.loadURL(lastFailedUrl);
    }
  });

  // Custom Offline Fallback screen with automatic reconnect polling
  wc.on('did-fail-load', (_event, errorCode, _errorDescription, validatedURL, isMainFrame) => {
    if (!isMainFrame || errorCode === -3) return; // Ignore ERR_ABORTED
    if (validatedURL && validatedURL.startsWith('file://')) return;

    if (isInternalGithubUrl(validatedURL)) {
      lastFailedUrl = validatedURL;
    }
    isOfflineMode = true;
    win.loadFile(OFFLINE_PAGE_PATH);
    startReconnectPolling();
  });

  // Keep window title labeled with active account
  win.on('page-title-updated', (event, title) => {
    event.preventDefault();
    const activeAccount = getActiveAccount();
    win.setTitle(`${title} — ${activeAccount.label}`);
  });
}

function createMainWindow(overrideState = null) {
  const activeAccount = getActiveAccount();
  configureSessionSecurity(activeAccount.partition);

  if (currentWindowState) {
    currentWindowState.unmanage();
    currentWindowState = null;
  }

  const mainWindowState = windowStateKeeper({
    defaultWidth: 1280,
    defaultHeight: 800,
    fullScreen: true,
    maximize: true,
  });
  currentWindowState = mainWindowState;

  const bounds = overrideState?.bounds || {
    x: mainWindowState.x,
    y: mainWindowState.y,
    width: mainWindowState.width,
    height: mainWindowState.height,
  };

  const win = new BrowserWindow({
    x: bounds.x,
    y: bounds.y,
    width: bounds.width,
    height: bounds.height,
    minWidth: 640,
    minHeight: 480,
    resizable: true,
    minimizable: true,
    maximizable: true,
    fullscreenable: true,
    autoHideMenuBar: !isMac,
    title: `OctoWeb — ${activeAccount.label}`,
    icon: getAppIconPath(),
    webPreferences: getHardenedWebPreferences(activeAccount.partition),
  });

  if (!isMac) {
    win.setMenuBarVisibility(false);
  }

  mainWindowState.manage(win);

  if (overrideState) {
    if (overrideState.isFullScreen) {
      win.setFullScreen(true);
    } else if (overrideState.isMaximized) {
      win.maximize();
    } else if (win.isMaximized()) {
      win.unmaximize();
    }
  }

  win.on('show', updateTrayMenu);
  win.on('hide', updateTrayMenu);

  win.on('close', (event) => {
    if (!isQuitting && !isSwitchingAccount) {
      event.preventDefault();
      win.hide();
    }
  });

  win.on('closed', () => {
    if (mainWindow === win) {
      mainWindow = null;
    }
  });

  attachWebContentsHandlers(win, activeAccount.partition);

  mainWindow = win;
  win.loadURL(GITHUB_HOME_URL);

  applyUnreadBadge(false, true);
  updateApplicationMenu();
  updateTrayMenu();

  return win;
}

function switchAccount(accountId) {
  const nextAccount = getAccountById(accountId);
  if (config.activeAccountId === nextAccount.id && mainWindow && !mainWindow.isDestroyed()) {
    showAndFocusWindow();
    return;
  }

  config.activeAccountId = nextAccount.id;
  saveConfig(config);

  const previousWindow = mainWindow;
  const overrideState =
    previousWindow && !previousWindow.isDestroyed()
      ? {
          bounds: previousWindow.getNormalBounds(),
          isMaximized: previousWindow.isMaximized(),
          isFullScreen: previousWindow.isFullScreen(),
        }
      : null;

  isSwitchingAccount = true;
  createMainWindow(overrideState);

  if (previousWindow && !previousWindow.isDestroyed()) {
    previousWindow.destroy();
  }
  isSwitchingAccount = false;

  showAndFocusWindow();
}

function registerGlobalShortcuts() {
  const registered = globalShortcut.register(GLOBAL_TOGGLE_SHORTCUT, () => {
    toggleWindowVisibility();
  });

  if (!registered) {
    console.warn(`[OctoWeb] Global kısayol kaydedilemedi: ${GLOBAL_TOGGLE_SHORTCUT}`);
  }
}

app.whenReady().then(() => {
  config = loadConfig();

  createMainWindow();
  setupTray();
  registerGlobalShortcuts();
  startNotificationPolling();
  initAutoUpdater({
    getParentWindow: () => mainWindow,
    onBeforeInstall: () => {
      isQuitting = true;
    },
  });

  app.on('activate', () => {
    showAndFocusWindow();
  });
});

app.on('before-quit', () => {
  isQuitting = true;
});

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
  stopReconnectPolling();
  stopAutoUpdater();
  if (notificationPollTimer) {
    clearInterval(notificationPollTimer);
    notificationPollTimer = null;
  }
  if (navMenuDebounceTimer) {
    clearTimeout(navMenuDebounceTimer);
    navMenuDebounceTimer = null;
  }
  if (navNotifDebounceTimer) {
    clearTimeout(navNotifDebounceTimer);
    navNotifDebounceTimer = null;
  }
});

// Keep running in the System Tray when all windows are hidden/closed
app.on('window-all-closed', (event) => {
  if (!isQuitting) {
    event.preventDefault();
  }
});
