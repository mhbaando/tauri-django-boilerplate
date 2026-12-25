/**
 * Central permission key catalog. Keys match Django's
 * `app_label.codename` permission strings returned by `/api/v1/permissions/me/`.
 * Includes custom Django permissions declared on User and BlockEntry models.
 * Custom permissions can be added here and enforced with
 * `PermissionGate`/`RequirePermission` on the frontend and `HasDjangoPermission`
 * on the backend.
 */
export const PERMISSIONS = {
  users: {
    view: "users.view_user",
    create: "users.add_user",
    edit: "users.change_user",
    delete: "users.delete_user",
    block: "users.block_user",
    changePassword: "users.change_user_password",
    resetPassword: "users.reset_user_password",
  },
  security: {
    viewBlocklist: "security.view_blockentry",
    deleteBlocklist: "security.delete_blockentry",
    blockUser: "security.block_user",
    blockDevice: "security.block_device",
    blockIp: "security.block_ip",
  },
  devices: {
    view: "app_auth.view_device",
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
