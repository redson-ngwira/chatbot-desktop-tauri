export function fileSize(bytes = 0) {
  return bytes === 0
    ? '0 KB'
    : bytes >= 1024 * 1024
      ? `${(bytes / 1024 / 1024).toFixed(1)} MB`
      : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}
