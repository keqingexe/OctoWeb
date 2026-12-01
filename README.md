<div align="center">
  <h1>🐙 OctoWeb</h1>
  <p>
    <strong>English</strong> | <a href="#-türkçe">Türkçe</a>
  </p>
</div>

---

## 🇬🇧 English

**OctoWeb** is a lightweight Electron desktop client that transforms the GitHub web interface into a standalone desktop application for **Windows, macOS, and Linux**—preserving the exact design and workflow you are already used to.

It keeps you focused on GitHub without getting lost in dozens of browser tabs, while adding native desktop conveniences.

### ✨ Features

* **🖥️ Isolated Desktop Experience:** Distraction-free window separate from your browser tabs, remembering your last window size and position.
* **👥 Multi-Account Support:** Switch seamlessly between your personal and work GitHub accounts with a single click without logging out.
* **🔔 System Tray & Notification Badge:** Runs quietly in the background when closed and displays an unread badge on your dock/taskbar icon.
* **⚡ Global Quick-Access Shortcut:** Bring the window to the front or hide it from anywhere using `Ctrl+Shift+G` (`Cmd+Shift+G` on macOS).
* **💻 One-Click Clone & Open in Editor:** Clone any repository directly to your machine and open it in your local code editor (e.g., VS Code).
* **🔗 Smart Link Routing:** Internal GitHub links stay inside the app, while external links open in your default web browser.

### ⌨️ Keyboard Shortcuts

| Windows / Linux | macOS | Action |
| :--- | :--- | :--- |
| `Ctrl + Shift + G` | `Cmd + Shift + G` | Show / Hide window (Global) |
| `Alt + Left / Right` | `Cmd + [ / ]` | Navigate Back / Forward |
| `Ctrl + R` | `Cmd + R` | Reload page |
| `Ctrl + +` / `Ctrl + -` | `Cmd + +` / `Cmd + -` | Zoom In / Out |

### 🚀 Installation & Development

1. **Clone the repository:**
   ```bash
   git clone [https://github.com/KULLANICI_ADIN/OctoWeb.git](https://github.com/KULLANICI_ADIN/OctoWeb.git)
   cd OctoWeb
   ```

2. **Install dependencies:**
   ```bash
   npm install
   ```

3. **Start the application:**
   ```bash
   npm start
   ```

### 📦 Packaging (Build)

Build standalone installers for your operating system:

```bash
# Linux (.AppImage / .deb)
npx electron-builder --linux

# Windows (.exe)
npx electron-builder --win

# macOS (.dmg)
npx electron-builder --mac
```

### ⚠️ Disclaimer

This project is an unofficial, open-source desktop wrapper and is not affiliated with or endorsed by GitHub, Inc.

---

## 🇹🇷 Türkçe

**OctoWeb**, GitHub web arayüzünü alışık olduğunuz tasarım ve işlevselliği bozmadan **Windows, macOS ve Linux** için bağımsız bir masaüstü uygulamasına dönüştüren hafif bir Electron istemcisidir.

Tarayıcıdaki onlarca sekme arasında kaybolmadan GitHub'a odaklanmanızı sağlar ve masaüstüne özel pratik kısayollar sunar.

### ✨ Özellikler

* **🖥️ İzole Masaüstü Deneyimi:** Tarayıcı sekmelerinden bağımsız, pencere boyutunu ve konumunu hatırlayan akıcı arayüz.
* **👥 Çoklu Hesap Desteği (Multi-Account):** Kişisel ve iş hesaplarınız arasında çıkış yapmanıza gerek kalmadan tek tıkla geçiş yapın.
* **🔔 Sistem Tepsisi ve Bildirim Rozeti:** Pencereyi kapatsanız bile arka planda sessizce çalışır; okunmamış bildirimleriniz olduğunda görev çubuğu/dock ikonunda rozet gösterir.
* **⚡ Global Hızlı Erişim Kısayolu:** Hangi uygulamada olursanız olun `Ctrl+Shift+G` (macOS'te `Cmd+Shift+G`) kısayolu ile pencereyi anında öne getirin veya gizleyin.
* **💻 Tek Tıkla Klonla ve Editörde Aç:** İncelediğiniz bir repoyu doğrudan bilgisayarınıza klonlayıp yerel kod editörünüzde (VS Code vb.) açın.
* **🔗 Akıllı Link Yönetimi:** GitHub içi bağlantılar uygulama içinde kalırken, harici bağlantılar varsayılan tarayıcınızda açılır.

### ⌨️ Klavye Kısayolları

| Kısayol (Windows / Linux) | Kısayol (macOS) | İşlev |
| :--- | :--- | :--- |
| `Ctrl + Shift + G` | `Cmd + Shift + G` | Uygulamayı öne getir / gizle (Global) |
| `Alt + Sol / Sağ Ok` | `Cmd + [ / ]` | Önceki / Sonraki sayfaya git |
| `Ctrl + R` | `Cmd + R` | Sayfayı yenile |
| `Ctrl + +` / `Ctrl + -` | `Cmd + +` / `Cmd + -` | Yakınlaştır / Uzaklaştır |

### 🚀 Kurulum ve Geliştirme

1. **Depoyu klonlayın:**
   ```bash
   git clone [https://github.com/KULLANICI_ADIN/OctoWeb.git](https://github.com/KULLANICI_ADIN/OctoWeb.git)
   cd OctoWeb
   ```

2. **Bağımlılıkları yükleyin:**
   ```bash
   npm install
   ```

3. **Uygulamayı başlatın:**
   ```bash
   npm start
   ```

### 📦 Paketleme (Build)

Kendi işletim sisteminiz için kurulabilir paket oluşturmak için:

```bash
# Linux (.AppImage / .deb)
npx electron-builder --linux

# Windows (.exe)
npx electron-builder --win

# macOS (.dmg)
npx electron-builder --mac
```

### ⚠️ Yasal Uyarı

Bu proje resmi bir GitHub uygulaması değildir; GitHub web arayüzünü masaüstü ortamında daha verimli kullanmak amacıyla geliştirilmiş açık kaynaklı bir sarmalayıcıdır (wrapper).

---

## 📄 License / Lisans

This project is licensed under the [GNU GPL v3.0](LICENSE). / Bu proje [GNU GPL v3.0](LICENSE) altında lisanslanmıştır.
