use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PermissionGroupDto {
    pub id: u64,
    pub name: String,
    #[serde(default)]
    pub permissions: Vec<String>,
    #[serde(default)]
    pub user_count: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PermissionDto {
    pub id: u64,
    pub name: String,
    pub codename: String,
    pub app_label: String,
    pub model: String,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct PaginatedPermissionGroups {
    pub count: u64,
    pub results: Vec<PermissionGroupDto>,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct PaginatedPermissions {
    pub count: u64,
    pub results: Vec<PermissionDto>,
}

#[derive(Debug, Deserialize, Serialize)]
pub struct PermissionGroupsListInput {
    #[serde(default)]
    pub search: Option<String>,
    #[serde(default)]
    pub page: Option<u32>,
    #[serde(default)]
    pub page_size: Option<u32>,
}

#[derive(Debug, Deserialize, Serialize)]
pub struct PermissionGroupCreateInput {
    pub name: String,
}

#[derive(Debug, Deserialize, Serialize)]
pub struct PermissionGroupUpdateInput {
    pub id: u64,
    pub name: String,
}

#[derive(Debug, Deserialize, Serialize)]
pub struct PermissionGroupIdInput {
    pub id: u64,
}

#[derive(Debug, Deserialize, Serialize)]
pub struct PermissionGroupSetPermissionsInput {
    pub id: u64,
    pub permissions: Vec<String>,
}

#[derive(Debug, Deserialize, Serialize)]
pub struct PermissionGroupMembersInput {
    pub id: u64,
    #[serde(default)]
    pub search: Option<String>,
    #[serde(default)]
    pub page: Option<u32>,
    #[serde(default)]
    pub page_size: Option<u32>,
}

#[derive(Debug, Deserialize, Serialize)]
pub struct PermissionGroupUserInput {
    pub id: u64,
    pub user_id: String,
}

#[derive(Debug, Deserialize, Serialize)]
pub struct PermissionCatalogInput {
    #[serde(default)]
    pub page: Option<u32>,
    #[serde(default)]
    pub page_size: Option<u32>,
    #[serde(default)]
    pub app_label: Option<String>,
    #[serde(default)]
    pub search: Option<String>,
}

#[derive(Debug, Serialize)]
pub struct PermissionGroupDeleteResponse {
    pub deleted: bool,
}
