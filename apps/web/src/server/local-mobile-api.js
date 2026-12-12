import "server-only";

export { GET as getRelayDiagnostics } from "../../../mobile/src/app/api/admin/alimtalk/relay/diagnostics/route";
export { GET as getRelayConfig, PUT as updateRelayConfig } from "../../../mobile/src/app/api/admin/alimtalk/relay/route";
export { GET as getRelayTemplates } from "../../../mobile/src/app/api/admin/alimtalk/relay/templates/route";
export { POST as sendAlimtalkTest } from "../../../mobile/src/app/api/admin/alimtalk/test/route";
export { GET as getMongshopBookings } from "../../../mobile/src/app/api/embed/mongshop/bookings/route";
export { GET as getNotificationSchedule, POST as runNotificationSchedule } from "../../../mobile/src/app/api/notifications/schedule/route";
export { OPTIONS as getAndroidCallChoiceOptions, POST as recordAndroidCallChoice } from "../../../mobile/src/app/api/owner/call-events/android/choices/route";
