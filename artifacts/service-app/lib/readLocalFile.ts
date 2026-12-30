/**
 * Reads a picked photo (`file://`, `content://`, or `blob:` on web) as a Blob
 * that Firebase Storage can upload.
 *
 * Expo's own fetch (the default since SDK 56) copies the whole photo through
 * base64 to do this. XMLHttpRequest hands back a native Blob directly.
 */
export function readLocalFile(uri: string): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.responseType = 'blob';
    request.onload = () => resolve(request.response as Blob);
    request.onerror = () => reject(new Error('Could not read the selected photo.'));
    request.open('GET', uri);
    request.send();
  });
}
