const fs = require('fs');
const path = require('path');
const { app } = require('electron');

const GITHUB_HOME_URL = 'https://github.com';

const ACCOUNTS = [
  {
    id: 'personal',
    label: 'Hesap 1 (Kişisel)',
    partition: 'persist:account-personal',
  },
  {
    id: 'work',
    label: 'Hesap 2 (İş)',
    partition: 'persist:account-work',
  },
];

const EDITOR_PRESETS = [
  { id: 'code', label: 'VS Code (code)', command: 'code' },
  { id: 'cursor', label: 'Cursor (cursor)', command: 'cursor' },
  { id: 'windsurf', label: 'Windsurf (windsurf)', command: 'windsurf' },
  { id: 'zed', label: 'Zed (zed)', command: 'zed' },
  { id: 'subl', label: 'Sublime Text (subl)', command: 'subl' },
  { id: 'webstorm', label: 'WebStorm (webstorm)', command: 'webstorm' },
];

const ALLOWED_EDITOR_COMMANDS = new Set(EDITOR_PRESETS.map((e) => e.command));

const DEFAULT_CONFIG = {
  activeAccountId: ACCOUNTS[0].id,
  editorCommand: 'code',
  defaultCloneDir: '',
};

function getConfigPath() {
  return path.join(app.getPath('userData'), 'config.json');
}

function getValidEditorCommand(command) {
  if (typeof command === 'string' && ALLOWED_EDITOR_COMMANDS.has(command.trim())) {
    return command.trim();
  }
  return DEFAULT_CONFIG.editorCommand;
}

function getAccountById(id) {
  return ACCOUNTS.find((acc) => acc.id === id) || ACCOUNTS[0];
}

function loadConfig() {
  try {
    const configPath = getConfigPath();
    if (fs.existsSync(configPath)) {
      const raw = fs.readFileSync(configPath, 'utf-8');
      const parsed = JSON.parse(raw);
      return {
        activeAccountId: getAccountById(parsed.activeAccountId).id,
        editorCommand: getValidEditorCommand(parsed.editorCommand),
        defaultCloneDir:
          typeof parsed.defaultCloneDir === 'string' ? parsed.defaultCloneDir : '',
      };
    }
  } catch (err) {
    console.error('[OctoWeb] Config okunamadı, varsayılanlar kullanılıyor:', err);
  }
  return { ...DEFAULT_CONFIG };
}

function saveConfig(config) {
  try {
    const configPath = getConfigPath();
    fs.mkdirSync(path.dirname(configPath), { recursive: true, mode: 0o700 });
    const sanitized = {
      activeAccountId: getAccountById(config.activeAccountId).id,
      editorCommand: getValidEditorCommand(config.editorCommand),
      defaultCloneDir:
        typeof config.defaultCloneDir === 'string' ? config.defaultCloneDir : '',
    };
    fs.writeFileSync(configPath, JSON.stringify(sanitized, null, 2), {
      encoding: 'utf-8',
      mode: 0o600,
    });
  } catch (err) {
    console.error('[OctoWeb] Config kaydedilemedi:', err);
  }
}

module.exports = {
  GITHUB_HOME_URL,
  ACCOUNTS,
  EDITOR_PRESETS,
  loadConfig,
  saveConfig,
  getAccountById,
  getValidEditorCommand,
};
