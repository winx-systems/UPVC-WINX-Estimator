# Windows installation — تثبيت برنامج ويندوز

## Requirements

- Windows 10 or 11, 64-bit. About 400 MB of disk space. No internet connection needed (OCR is bundled).

## Getting the installer

Each push to the repository runs the **Windows build** GitHub Actions workflow. Open the run and download the
`winx-estimator-windows` artifact. It contains:

| File | Use |
|---|---|
| `WINX-Estimator-Pro-Setup-<version>.exe` | Normal installation (recommended). |
| `WINX-Estimator-Pro-Portable-<version>.exe` | Runs without installing, for example from a USB stick. |

To build locally on Windows:

```bash
npm ci
```

```bash
npm run dist:win
```

The files appear in `release\`.

## Installing — التثبيت

1. Run `WINX-Estimator-Pro-Setup-<version>.exe`.
2. The app is not code-signed yet, so Windows SmartScreen may show "Windows protected your PC". Click
   **More info → Run anyway** (المزيد من المعلومات ← التشغيل على أي حال).
3. Choose the install folder (the default is fine). The installer creates **desktop** and **Start-menu** shortcuts named
   *WINX Estimator Pro*, both with the WINX icon.
4. The app opens when installation finishes.

Installation is per-user and needs no administrator rights.

## Where your data is — مكان البيانات

| Version | Data folder |
|---|---|
| Installed | `%APPDATA%\WINX Estimator Pro\data\` |
| Portable | `WINX-Data\` next to the portable `.exe` |

The folder contains `winx.sqlite` (the database), `winx.sqlite.prev` (the previous save) and `backups\`
(automatic and manual backups). The **Settings → Backup → Open data folder** button opens it.

## Updating — التحديث

Run the newer `Setup.exe` over the existing installation. On first start, the new version:

1. copies the current database into `backups\` (labelled "before update"), then
2. upgrades the database schema if needed, after taking another backup ("before migration").

An older version refuses to open a database written by a newer one. Nothing is overwritten.

## Uninstalling — إلغاء التثبيت

Use **Settings → Apps → WINX Estimator Pro → Uninstall** (or *Add or remove programs*). Uninstalling **keeps your data
folder**. To remove all data, delete `%APPDATA%\WINX Estimator Pro` afterwards. Download a backup first.

## Moving data from the HTML beta

1. In the beta (browser), open **Settings → Backup → Download full backup** to save a `.winxbackup` file.
2. In the desktop app, open **Settings → Backup → Restore from file** and choose that file.

The same file also moves data between computers.

## Troubleshooting

| Problem | Fix |
|---|---|
| "Could not open the database" on start | No data was changed. Restart the app. If it persists, restore the latest file from `backups\`. |
| SmartScreen blocks the installer | See step 2 above. |
| The app is already open | Only one window is allowed. The existing window is brought to the front. |
