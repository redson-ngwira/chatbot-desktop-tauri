export const platforms = [
  {
    id: 'linux-x64', runner: 'ubuntu-22.04', target: 'x86_64-unknown-linux-gnu',
    bundles: { deb: 'deb', appimage: 'AppImage' },
  },
  {
    id: 'linux-arm64', runner: 'ubuntu-22.04-arm', target: 'aarch64-unknown-linux-gnu',
    bundles: { deb: 'deb', appimage: 'AppImage' },
  },
  {
    id: 'windows-x64', runner: 'windows-2025', target: 'x86_64-pc-windows-msvc',
    bundles: { nsis: 'exe' },
  },
  {
    id: 'windows-arm64', runner: 'windows-11-arm', target: 'aarch64-pc-windows-msvc',
    bundles: { nsis: 'exe' },
  },
  {
    id: 'macos-arm64', runner: 'macos-15', target: 'aarch64-apple-darwin',
    bundles: { dmg: 'dmg' },
  },
  {
    id: 'macos-x64', runner: 'macos-15-intel', target: 'x86_64-apple-darwin',
    bundles: { dmg: 'dmg' },
  },
];

export function assetName(version, platform, extension) {
  return `redchats-${version}-${platform}.${extension}`;
}
