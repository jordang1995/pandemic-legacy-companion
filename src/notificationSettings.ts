// Built-in notification preferences belong to the saved configuration profile.
export const SYSTEM_NOTIFICATIONS = {
  loss: {
    label: "Game loss",
    title: "Game over — loss detected",
    message: "Automatic draws have stopped. Correct an inaccurate observation with Undo, or reset when finished.",
    enabled: true,
  },
  win: {label:"Game victory", title:"Game over — victory detected", message:"The configured objectives have been met. Review the result or use Undo to correct an inaccurate observation.", enabled:true},
  objective: {label:"Objective completed", title:"Objective completed", message:"A configured objective is complete.", enabled:true},
  reconciliation: {
    label: "Cube reconciliation",
    title: "Check the physical board",
    message: "Resolve the outstanding infections, update the cube counts and outbreak marker, and confirm reconciliation before continuing.",
    enabled: true,
  },
  epidemic: {
    label: "Epidemic pending",
    title: "Epidemic to resolve",
    message: "Finish recording both player cards before resolving the pending epidemics.",
    enabled: false,
  },
  hand: {
    label: "Hand limit exceeded",
    title: "Review player hands",
    message: "Resolve cards above the configured hand limit before continuing to infections.",
    enabled: false,
  },
  paused: {
    label: "Guidance paused",
    title: "Align the guided turn",
    message: "Check the current physical turn and adjust the guide to match.",
    enabled: false,
  },
} as const;
export type SystemNotificationKey = keyof typeof SYSTEM_NOTIFICATIONS;
export type NotificationPreference = {enabled: boolean; title: string; message: string};
export type NotificationSettings = Record<SystemNotificationKey, NotificationPreference>;
export const systemKeys = Object.keys(SYSTEM_NOTIFICATIONS) as SystemNotificationKey[];
export function defaultNotifications(): NotificationSettings {
  return Object.fromEntries(systemKeys.map(key => {
    const {enabled,title,message} = SYSTEM_NOTIFICATIONS[key];
    return [key,{enabled,title,message}];
  })) as NotificationSettings;
}
export function notificationSettings(settings?: NotificationSettings): NotificationSettings {
  return {...defaultNotifications(), ...settings};
}
export function validNotificationSettings(settings: NotificationSettings): boolean {
  return !!settings && typeof settings === "object" &&
    Object.entries(settings).every(([key,value]) => Object.hasOwn(SYSTEM_NOTIFICATIONS,key) &&
      !!value && typeof value.enabled === "boolean" &&
      typeof value.title === "string" && !!value.title.trim() &&
      typeof value.message === "string" && !!value.message.trim());
}
