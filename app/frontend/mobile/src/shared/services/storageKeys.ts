/** AsyncStorage key registry for session, preferences and feature-owned device state. */
export {
  MAP_CONSENT_KEY,
  MAP_CONSENT_VALUE,
} from '../domain/mapConsent';
export { PENDING_CONSENT_KEY } from '../domain/consent';

export const SESSION_TOKEN_KEY = 'chronoflow-token';
export const LEGAL_CONSENT_KEY = 'chronoflow-legal-consent-v1';
export const CHILD_PRIVACY_CONSENT_KEY = 'chronoflow-child-privacy-consent-v1';
export const AGE_GROUP_KEY = 'chronoflow-age-group-v1';

export const TASK_BAR_ENABLED_KEY = 'chronoflow-taskbar-enabled-v1';
export const TASK_BAR_DESKTOP_KEY = 'chronoflow-taskbar-desktop-v1';
export const TASK_BAR_STATUS_KEY = 'chronoflow-taskbar-status-v1';
export const TASK_BAR_FEEDBACK_KEY = 'chronoflow-taskbar-feedback-v1';
export const TASK_BAR_BATTERY_HINT_KEY = 'chronoflow-taskbar-battery-hint-v1';
export const TASK_BAR_BACKGROUND_SETTINGS_KEY = 'chronoflow-taskbar-background-settings-v1';
export const GROUP_PUSH_DEVICE_KEY = 'chronoflow-group-push-device-v1';

export const SYSTEM_CALENDAR_STORAGE_KEY = 'chronoflow.system-calendar';
export const SYSTEM_CALENDAR_LEGACY_ENABLED_KEY = 'chronoflow-system-calendar-enabled-v1';
export const SYSTEM_CALENDAR_LEGACY_STATE_KEY = 'chronoflow-system-calendar-state-v1';
export const SYSTEM_CALENDAR_SELECTION_KEY = 'chronoflow-system-calendar-selection-v1';
export const SYSTEM_CALENDAR_IOS_MAPPING_KEY = 'chronoflow-system-calendar-ios-mapping-v1';

/** Keys that must not survive logout / account switch. */
export const SESSION_SCOPED_KEYS = [
  LEGAL_CONSENT_KEY,
  CHILD_PRIVACY_CONSENT_KEY,
  AGE_GROUP_KEY,
] as const;
