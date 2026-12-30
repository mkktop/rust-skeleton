export function fileSize(bytes: number) {
  if (bytes < 1024) return bytes + ' B'
  if (bytes < 1048576) return (bytes / 1024).toFixed(1) + ' KiB'
  if (bytes < 1073741824) return (bytes / 1048576).toFixed(1) + ' MiB'
  return (bytes / 1073741824).toFixed(2) + ' GiB'
}

// Show the readable end of an address. Malformed escapes keep their original form.
export function addressName(address: string) {
  try {
    const url = new URL(address)
    const last = url.pathname.split('/').filter(Boolean).at(-1)
    return last ? decodeURIComponent(last) : url.host
  } catch { return address }
}
