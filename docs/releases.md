# Tauri desktop releases

The Tauri repository’s GitHub Actions workflow builds pushes to the repository’s default
branch. A maintainer can also run it from the Actions tab. The first release starts at the
app version recorded in the Tauri config. Later releases increment the `tauri-v` version
series. Each release version is also embedded in the native installers.

| Platform | Architecture | Installer |
| --- | --- | --- |
| Linux | x64 | Debian package and AppImage |
| Linux | ARM64 | Debian package and AppImage |
| Windows | x64 | NSIS setup executable |
| Windows | ARM64 | NSIS setup executable |
| macOS | Apple Silicon | Disk image |
| macOS | Intel | Disk image |

Every platform builds from the same commit with the repository’s npm and Cargo lockfiles.
The Linux ARM64 AppImage is built on an ARM64 runner. The Windows ARM64 installer installs a native ARM64 app, and the NSIS setup executable runs under Windows’ x86 emulation. The workflow uses standard GitHub-hosted runners. [Tauri AppImage guide](https://v2.tauri.app/distribute/appimage/#appimages-for-arm-based-devices) · [Tauri Windows installer guide](https://v2.tauri.app/distribute/windows-installer/#building-for-32-bit-or-arm) · [GitHub runner reference](https://docs.github.com/en/actions/reference/runners/github-hosted-runners#standard-github-hosted-runners-for-private-repositories)

After GitHub Actions has collected all eight installers, it validates the asset set, writes
`SHA256SUMS`, and uploads the files to a draft release for that commit. It publishes the draft
after the upload succeeds. A retry can complete a draft that targets the same commit.

The installers use the system webview. On Linux, mark a downloaded AppImage executable before launching it. Windows and macOS packages currently use the unsigned
distribution path. Windows or macOS may show a trust prompt. Adding code signing and macOS
notarization requires the appropriate publisher credentials.

Code opens local projects and uses native file operations, repository search, and terminals on all three systems. Its Windows terminal uses the Windows shell, and macOS and Linux use the user’s shell. Git operations use an installed Git executable. The project’s language tools must be installed separately. Agent-run project commands in an isolated workspace are available on Linux with Bubblewrap.

To check a release on each OS, install and launch it, open Code and a disposable project,
then exercise a terminal session, a loopback browser preview, a staged edit, and task recovery
after restart. Verify the Linux isolated runner separately on a machine with Bubblewrap.
