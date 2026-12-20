/** Expo reports both the runtime grant and the effective app notification status. */
export function notificationPermissionGranted(permission: { granted: boolean; status: string }): boolean {
  return permission.granted && permission.status === 'granted';
}
