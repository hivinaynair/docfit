/** Object storage used for uploads, filled documents and exports. */
export interface Storage {
  /** "s3" or "local". */
  readonly driver: string;
  put(key: string, body: Uint8Array, contentType: string): Promise<void>;
  get(key: string): Promise<Uint8Array>;
  /** Size in bytes, or null when the object doesn't exist. */
  size(key: string): Promise<number | null>;
  delete(keys: string[]): Promise<void>;
  /** Delete every object whose key starts with `prefix`. */
  deletePrefix(prefix: string): Promise<number>;
  /** URL the browser can PUT the exact bytes to (size and type are signed). */
  presignPut(key: string, opts: { contentType: string; size: number; expiresIn?: number }): Promise<string>;
  /** Short-lived URL to read an object; `download` sets Content-Disposition. */
  presignGet(key: string, opts?: { download?: string; inline?: string; contentType?: string; expiresIn?: number }): Promise<string>;
}

/** Folder for one project's files. Deliberately has no user id in it: signed links to
 *  these keys can end up in the address bar (print opens one in a tab). Ownership is
 *  checked on the project row before any link is handed out. */
export function projectPrefix(projectId: string) {
  return `projects/${projectId}/`;
}

/** Folder used before Dec 2026. Files there keep their stored keys; only deletion needs it. */
export function legacyProjectPrefix(userId: string, projectId: string) {
  return `users/${userId}/projects/${projectId}/`;
}

/** RFC 6266 Content-Disposition with a UTF-8 file name. */
export function contentDisposition(kind: "attachment" | "inline", fileName: string) {
  const ascii = fileName.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_");
  return `${kind}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(fileName)}`;
}
