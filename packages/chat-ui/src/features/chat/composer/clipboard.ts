export function clipboardFiles(data: DataTransfer): File[] {
  // Some browsers expose file bytes only through items, others through files.
  const files = Array.from(data.files);
  if (files.length) return files;
  return Array.from(data.items)
    .filter((item) => item.kind === 'file')
    .map((item) => item.getAsFile())
    .filter((file): file is File => !!file);
}
