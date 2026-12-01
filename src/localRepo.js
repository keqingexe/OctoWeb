const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const { dialog } = require('electron');
const { getValidEditorCommand } = require('./config');
const {
  openInEditor,
  showSystemNotification,
  showSafeMessageBox,
} = require('./clone');

const DEFAULT_PROJECT_SUBDIRS = [
  'Projects',
  'projects',
  'Desktop',
  'Documents',
  'dev',
  'code',
  'workspace',
  'repos',
  'src',
];

function getSearchDirectories(config) {
  const home = os.homedir();
  const candidates = [];

  if (config?.defaultCloneDir) {
    candidates.push(config.defaultCloneDir);
  }

  for (const sub of DEFAULT_PROJECT_SUBDIRS) {
    candidates.push(path.join(home, sub));
  }
  candidates.push(home);

  const unique = new Set();
  const existing = [];
  for (const dir of candidates) {
    const resolved = path.resolve(dir);
    if (unique.has(resolved)) continue;
    unique.add(resolved);
    try {
      if (fs.existsSync(resolved) && fs.statSync(resolved).isDirectory()) {
        existing.push(resolved);
      }
    } catch {
      // Ignore inaccessible directories
    }
  }
  return existing;
}

function hasGitRemoteMatch(repoDir, repoInfo) {
  try {
    const gitConfigPath = path.join(repoDir, '.git', 'config');
    if (!fs.existsSync(gitConfigPath)) return false;
    const content = fs.readFileSync(gitConfigPath, 'utf-8').toLowerCase();
    const fullLower = repoInfo.fullName.toLowerCase();
    return (
      content.includes(`github.com/${fullLower}`) ||
      content.includes(`github.com:${fullLower}`)
    );
  } catch {
    return false;
  }
}

/**
 * Searches common local project folders (and the user's configured clone folder)
 * to see if the given GitHub repository is already cloned locally.
 * Returns the absolute directory path or null.
 */
function findLocalRepoPath(repoInfo, config) {
  if (!repoInfo || !repoInfo.repo) return null;

  const searchDirs = getSearchDirectories(config);
  let fallbackMatch = null;

  for (const baseDir of searchDirs) {
    const candidates = [
      path.join(baseDir, repoInfo.repo),
      path.join(baseDir, repoInfo.owner, repoInfo.repo),
    ];

    for (const candidate of candidates) {
      try {
        if (!fs.existsSync(path.join(candidate, '.git'))) continue;
        if (hasGitRemoteMatch(candidate, repoInfo)) {
          return candidate;
        }
        if (!fallbackMatch) {
          fallbackMatch = candidate;
        }
      } catch {
        // Ignore permission errors
      }
    }
  }

  return fallbackMatch;
}

function spawnDetached(command, args, options) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      ...options,
      detached: true,
      stdio: 'ignore',
    });
    child.once('error', reject);
    child.once('spawn', () => {
      child.unref();
      resolve();
    });
  });
}

async function openInTerminal(targetDir) {
  if (process.platform === 'darwin') {
    await spawnDetached('open', ['-a', 'Terminal', targetDir], {});
    return;
  }

  if (process.platform === 'win32') {
    try {
      await spawnDetached('wt.exe', ['-d', targetDir], {});
      return;
    } catch {
      await spawnDetached('cmd.exe', ['/c', 'start', 'cmd.exe'], { cwd: targetDir });
      return;
    }
  }

  // Linux: try standard terminal emulators in order without shell interpolation
  const linuxTerminals = [
    ['x-terminal-emulator', []],
    ['gnome-terminal', ['--working-directory', targetDir]],
    ['konsole', ['--workdir', targetDir]],
    ['xfce4-terminal', ['--working-directory', targetDir]],
    ['alacritty', ['--working-directory', targetDir]],
    ['kitty', ['--directory', targetDir]],
    ['xterm', []],
  ];

  let lastErr = null;
  for (const [bin, args] of linuxTerminals) {
    try {
      await spawnDetached(bin, args, { cwd: targetDir });
      return;
    } catch (err) {
      lastErr = err;
    }
  }

  throw lastErr || new Error('Sistemde desteklenen bir terminal emülatörü bulunamadı.');
}

async function openLocalRepoInEditor({ parentWindow, repoInfo, localPath, config }) {
  const editorCommand = getValidEditorCommand(config.editorCommand);
  try {
    await openInEditor(editorCommand, localPath);
    showSystemNotification('Editörde Açıldı', `${repoInfo.fullName} (${editorCommand})`);
  } catch (err) {
    await showSafeMessageBox(parentWindow, {
      type: 'error',
      title: 'Editör Başlatılamadı',
      message: `"${editorCommand}" komutu çalıştırılamadı.`,
      detail: `${err.message}\n\nLütfen editör CLI komutunun PATH içinde olduğundan emin olun veya menüden farklı bir editör seçin.`,
    });
  }
}

async function openLocalRepoInTerminal({ parentWindow, repoInfo, localPath }) {
  try {
    await openInTerminal(localPath);
    showSystemNotification('Terminalde Açıldı', `${repoInfo.fullName} (${localPath})`);
  } catch (err) {
    await showSafeMessageBox(parentWindow, {
      type: 'error',
      title: 'Terminal Açılamadı',
      message: `"${localPath}" konumunda terminal başlatılamadı.`,
      detail: err.message,
    });
  }
}

async function pickDefaultProjectsDir({ parentWindow, config, saveConfig }) {
  const parent = parentWindow && !parentWindow.isDestroyed() ? parentWindow : undefined;
  const options = {
    title: 'Varsayılan Proje Klasörünü Seçin',
    defaultPath: config.defaultCloneDir || os.homedir(),
    buttonLabel: 'Klasörü Seç',
    properties: ['openDirectory', 'createDirectory'],
  };

  const result = parent
    ? await dialog.showOpenDialog(parent, options)
    : await dialog.showOpenDialog(options);

  if (result.canceled || !result.filePaths.length) return false;

  config.defaultCloneDir = path.resolve(result.filePaths[0]);
  saveConfig(config);
  showSystemNotification('Proje Klasörü Güncellendi', config.defaultCloneDir);
  return true;
}

module.exports = {
  getSearchDirectories,
  findLocalRepoPath,
  openInTerminal,
  openLocalRepoInEditor,
  openLocalRepoInTerminal,
  pickDefaultProjectsDir,
};
