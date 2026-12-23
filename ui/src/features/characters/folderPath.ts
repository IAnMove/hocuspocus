/** The path inside the chosen folder. The browser puts the folder's own name first, and that is not a person. */
export function pathInFolder(file: Pick<File, 'name' | 'webkitRelativePath'>): string {
  const relative = file.webkitRelativePath ?? ''
  return relative.includes('/') ? relative.slice(relative.indexOf('/') + 1) : file.name
}
