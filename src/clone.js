const fs = require('fs');
const path = require('path');
const { execFile, spawn } = require('child_process');
const { dialog, Notification } = require('electron');
const { getValidEditorCommand } = require('./config');

const activeClones = new Set();

function showSystemNotification(title, body) {
  if (Notification.isSupported()) {
    new Notification({ title, body }).show();
  }
}

function safeParent(win) {
  return win && !win.isDestroyed() ? win : undefined;
}

function showSafeMessageBox(parentWindow, options) {
  const parent = safeParent(parentWindow);
  return parent
    ? dialog.showMessageBox(parent, options)
    : dialog.showMessageBox(options);
}

function openInEditor(editorCommand, targetDir) {
  return new Promise((resolve, reject) => {
    // Strictly allowlisted editor binary name (prevents command injection)
    const bin = getValidEditorCommand(editorCommand);

    const child = spawn(bin, ['.'], {
      cwd: targetDir,
      detached: true,
      stdio: 'ignore',
      shell: process.platform === 'win32',
    });

    child.once('error', (err) => {
      reject(err);
    });

    child.once('spawn', () => {
      child.unref();
      resolve();
    });
  });
}

function runGitClone(cloneUrl, targetDir) {
  return new Promise((resolve, reject) => {
    execFile(
      'git',
      ['clone', '--', cloneUrl, targetDir],
      {
        timeout: 5 * 60 * 1000,
        env: {
          ...process.env,
          GIT_TERMINAL_PROMPT: '0',
        },
      },
      (err, stdout, stderr) => {
        if (err) {
          reject(new Error(stderr?.trim() || err.message));
          return;
        }
        resolve(stdout);
      }
    );
  });
}

async function cloneAndOpenRepo({ parentWindow, repoInfo, config, saveConfig }) {
  if (!repoInfo) {
    await showSafeMessageBox(parentWindow, {
      type: 'info',
      title: 'Repository Bulunamadı',
      message: 'Bu işlem yalnızca bir GitHub repository sayfasındayken kullanılabilir.',
    });
    return;
  }

  const parent = safeParent(parentWindow);
  const openDialogOptions = {
    title: `${repoInfo.fullName} için hedef klasör seçin`,
    defaultPath: config.defaultCloneDir || undefined,
    buttonLabel: 'Buraya Klonla',
    properties: ['openDirectory', 'createDirectory'],
  };

  const pickResult = parent
    ? await dialog.showOpenDialog(parent, openDialogOptions)
    : await dialog.showOpenDialog(openDialogOptions);

  if (pickResult.canceled || !pickResult.filePaths.length) {
    return;
  }

  const baseDir = path.resolve(pickResult.filePaths[0]);
  config.defaultCloneDir = baseDir;
  saveConfig(config);

  const targetDir = path.resolve(baseDir, repoInfo.repo);
  if (!targetDir.startsWith(baseDir + path.sep)) {
    await showSafeMessageBox(parentWindow, {
      type: 'error',
      title: 'Geçersiz Hedef Yol',
      message: 'Güvenlik nedeniyle bu repository adı klonlanamadı.',
    });
    return;
  }

  if (activeClones.has(targetDir)) {
    showSystemNotification('Klonlama Devam Ediyor', `${repoInfo.fullName} zaten indiriliyor...`);
    return;
  }

  const editorCommand = getValidEditorCommand(config.editorCommand);

  if (fs.existsSync(targetDir)) {
    const existingChoice = await showSafeMessageBox(parentWindow, {
      type: 'question',
      title: 'Klasör Zaten Mevcut',
      message: `"${targetDir}" klasörü zaten var.`,
      detail: 'Mevcut klasörü doğrudan editörde açmak ister misiniz?',
      buttons: ['Editörde Aç', 'İptal'],
      defaultId: 0,
      cancelId: 1,
    });

    if (existingChoice.response !== 0) {
      return;
    }

    try {
      await openInEditor(editorCommand, targetDir);
      showSystemNotification('Editörde Açıldı', `${repoInfo.fullName} (${editorCommand})`);
    } catch (err) {
      await showSafeMessageBox(parentWindow, {
        type: 'error',
        title: 'Editör Başlatılamadı',
        message: `"${editorCommand}" komutu çalıştırılamadı.`,
        detail: `${err.message}\n\nLütfen editör CLI komutunun PATH içinde olduğundan emin olun veya menüden farklı bir editör seçin.`,
      });
    }
    return;
  }

  activeClones.add(targetDir);
  showSystemNotification('Klonlanıyor...', `${repoInfo.fullName} indiriliyor...`);

  try {
    await runGitClone(repoInfo.cloneUrl, targetDir);
  } catch (err) {
    await showSafeMessageBox(parentWindow, {
      type: 'error',
      title: 'Git Clone Hatası',
      message: `${repoInfo.fullName} klonlanamadı.`,
      detail: `${err.message}\n\nSistemde "git" kurulu olduğundan ve özel (private) repolar için kimlik doğrulamanın (SSH / Git Credential Manager) yapılandırıldığından emin olun.`,
    });
    return;
  } finally {
    activeClones.delete(targetDir);
  }

  try {
    await openInEditor(editorCommand, targetDir);
    showSystemNotification('Klonlandı ve Açıldı', `${repoInfo.fullName} -> ${editorCommand}`);
  } catch (err) {
    await showSafeMessageBox(parentWindow, {
      type: 'warning',
      title: 'Klonlandı, Ancak Editör Açılamadı',
      message: `Repository "${targetDir}" konumuna klonlandı, ancak "${editorCommand}" başlatılamadı.`,
      detail: err.message,
    });
  }
}

module.exports = {
  cloneAndOpenRepo,
  openInEditor,
  showSystemNotification,
  showSafeMessageBox,
};
