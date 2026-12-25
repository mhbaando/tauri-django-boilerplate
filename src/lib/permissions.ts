/**
 * Central permission key catalog. Keys match Django's
 * `app_label.codename` permission strings returned by `/api/v1/permissions/me/`.
 * Custom Django permissions can be added here and enforced with
 * `PermissionGate`/`RequirePermission` on the frontend and `HasDjangoPermission`
 * on the backend.
 */
export const PERMISSIONS = {
  users: {
    view: "users.view_user",
    create: "users.add_user",
    edit: "users.change_user",
    delete: "users.delete_user",
  },
  security: {
    viewBlocklist: "security.view_blockentry",
    manageBlocklist: "security.add_blockentry",
    deleteBlocklist: "security.delete_blockentry",
  },
  audit: {
    viewLogs: "audit.view_auditlog",
    viewErrors: "audit.view_errorlog",
  },
  permissions: {
    viewGroup: "auth.view_group",
    createGroup: "auth.add_group",
    editGroup: "auth.change_group",
    deleteGroup: "auth.delete_group",
    viewCatalog: "auth.view_permission",
  },
} as const;
