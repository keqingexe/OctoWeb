const { app, dialog, Notification } = require('electron');
const { autoUpdater } = require('electron-updater');

const AUTO_CHECK_INITIAL_DELAY_MS = 10 * 1000;
const AUTO_CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000; // 6 hours

let initialized = false;
let isManualCheck = false;
let periodicCheckTimer = null;
let getParentWindowFn = () => null;
let onBeforeInstallFn = () => {};

function showDialogSafe(options) {
  const win = getParentWindowFn();
  if (win && !win.isDestroyed()) {
    return dialog.showMessageBox(win, options);
  }
  return dialog.showMessageBox(options);
}

function initAutoUpdater({ getParentWindow, onBeforeInstall }) {
  if (initialized) return;
  initialized = true;

  getParentWindowFn = getParentWindow;
  onBeforeInstallFn = onBeforeInstall;

  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = true;

  autoUpdater.on('update-available', async (info) => {
    const manual = isManualCheck;
    isManualCheck = false;

    if (Notification.isSupported()) {
      new Notification({
        title: 'OctoWeb Güncellemesi Mevcut',
        body: `Yeni sürüm (v${info.version}) yayınlandı.`,
      }).show();
    }

    const result = await showDialogSafe({
      type: 'info',
      title: 'Yeni Güncelleme Mevcut',
      message: `OctoWeb v${info.version} sürümü yayınlandı.`,
      detail: 'Güncellemeyi şimdi arka planda indirmek ister misiniz?',
      buttons: ['Şimdi İndir', 'Daha Sonra'],
      defaultId: 0,
      cancelId: 1,
    });

    if (result.response === 0) {
      autoUpdater.downloadUpdate().catch((err) => {
        console.error('[OctoWeb] Güncelleme indirilemedi:', err);
        if (manual) {
          showDialogSafe({
            type: 'error',
            title: 'İndirme Hatası',
            message: 'Güncelleme indirilirken bir hata oluştu.',
            detail: err.message,
          });
        }
      });
    }
  });

  autoUpdater.on('update-not-available', () => {
    if (!isManualCheck) return;
    isManualCheck = false;

    showDialogSafe({
      type: 'info',
      title: 'Uygulama Güncel',
      message: `OctoWeb'in en güncel sürümünü (v${app.getVersion()}) kullanıyorsunuz.`,
    });
  });

  autoUpdater.on('update-downloaded', async (info) => {
    if (Notification.isSupported()) {
      new Notification({
        title: 'Güncelleme İndirildi',
        body: `OctoWeb v${info.version} kuruluma hazır.`,
      }).show();
    }

    const result = await showDialogSafe({
      type: 'info',
      title: 'Güncelleme Kuruluma Hazır',
      message: `OctoWeb v${info.version} indirildi.`,
      detail: 'Güncellemeyi uygulamak için uygulamayı şimdi yeniden başlatmak ister misiniz?',
      buttons: ['Yeniden Başlat ve Güncelle', 'Sonra'],
      defaultId: 0,
      cancelId: 1,
    });

    if (result.response === 0) {
      onBeforeInstallFn();
      autoUpdater.quitAndInstall();
    }
  });

  autoUpdater.on('error', (err) => {
    console.error('[OctoWeb] Auto-updater hatası:', err);
    if (!isManualCheck) return;
    isManualCheck = false;

    showDialogSafe({
      type: 'error',
      title: 'Güncelleme Kontrolü Başarısız',
      message: 'Güncellemeler kontrol edilirken bir hata oluştu.',
      detail: err?.message || String(err),
    });
  });

  if (app.isPackaged) {
    setTimeout(() => {
      checkForUpdates(false);
    }, AUTO_CHECK_INITIAL_DELAY_MS);

    periodicCheckTimer = setInterval(() => {
      checkForUpdates(false);
    }, AUTO_CHECK_INTERVAL_MS);
  }
}

function checkForUpdates(manual = false) {
  if (!app.isPackaged) {
    if (manual) {
      showDialogSafe({
        type: 'info',
        title: 'Geliştirme Modu',
        message: 'Otomatik güncelleme yalnızca paketlenmiş (yayınlanmış) sürümlerde çalışır.',
        detail: `Mevcut sürüm: v${app.getVersion()}`,
      });
    }
    return;
  }

  isManualCheck = manual;
  autoUpdater.checkForUpdates().catch((err) => {
    console.error('[OctoWeb] checkForUpdates hatası:', err);
    if (manual) {
      isManualCheck = false;
      showDialogSafe({
        type: 'error',
        title: 'Güncelleme Kontrolü Başarısız',
        message: 'GitHub Releases sunucusuna ulaşılamadı.',
        detail: err?.message || String(err),
      });
    }
  });
}

function stopAutoUpdater() {
  if (periodicCheckTimer) {
    clearInterval(periodicCheckTimer);
    periodicCheckTimer = null;
  }
}

module.exports = {
  initAutoUpdater,
  checkForUpdates,
  stopAutoUpdater,
};
