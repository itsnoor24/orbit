import urls from 'virtual:orbit-assets'

export function assetUrl(path: string) {
  return urls[path] ?? path
}
