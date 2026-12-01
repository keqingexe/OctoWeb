const fs = require('fs');
const path = require('path');
const { nativeImage } = require('electron');

const ASSETS_DIR = path.join(__dirname, '..', 'assets');

function getAppIconPath() {
  return path.join(ASSETS_DIR, 'icon.png');
}

function getTrayIcon(hasUnread = false) {
  const filename = hasUnread ? 'tray-unread.png' : 'tray.png';
  const candidate = path.join(ASSETS_DIR, filename);
  const fallback = path.join(ASSETS_DIR, 'icon.png');
  const filePath = fs.existsSync(candidate) ? candidate : fallback;

  if (fs.existsSync(filePath)) {
    const img = nativeImage.createFromPath(filePath);
    if (!img.isEmpty()) {
      const size = process.platform === 'darwin' ? 18 : 24;
      return img.resize({ width: size, height: size });
    }
  }
  return nativeImage.createEmpty();
}

function getWindowsBadgeOverlayIcon() {
  const badgePath = path.join(ASSETS_DIR, 'badge-dot.png');
  if (fs.existsSync(badgePath)) {
    const img = nativeImage.createFromPath(badgePath);
    if (!img.isEmpty()) return img;
  }
  return null;
}

module.exports = {
  getAppIconPath,
  getTrayIcon,
  getWindowsBadgeOverlayIcon,
};
