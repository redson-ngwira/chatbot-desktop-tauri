# Tauri desktop releases

The Tauri repository’s GitHub Actions workflow builds pushes to the repository’s default
branch. A maintainer can also run it from the Actions tab. The first release starts at the
app version recorded in the Tauri config. Later releases increment the `tauri-v` version
series. Each release version is also embedded in the native installers.

| Platform | Architecture | Installer |
| --- | --- | --- |
| Linux | x64 | Debian package and AppImage |
| Windows | x64 | NSIS setup executable |
| macOS | Apple Silicon | Disk image |
| macOS | Intel | Disk image |

Every platform builds from the same commit with the repository’s npm and Cargo lockfiles.
After GitHub Actions has collected all five installers, it validates the asset set, writes
`SHA256SUMS`, and uploads the files to a draft release for that commit. It publishes the draft
after the upload succeeds. A retry can complete a draft that targets the same commit.

The installers use the system webview. On Linux, mark a downloaded AppImage executable before launching it. Windows and macOS packages currently use the unsigned
distribution path. Windows or macOS may show a trust prompt. Adding code signing and macOS
notarization requires the appropriate publisher credentials.

To check a release on each OS, install and launch it, open Code and a disposable project,
then exercise a terminal session, a loopback browser preview, a staged edit, and task recovery
after restart. Verify the Linux isolated runner separately on a machine with Bubblewrap.
