from django.contrib.auth.models import AbstractBaseUser, PermissionsMixin
from django.db import models

from apps.users.models.managers import UserManager
from common.models import BaseModel


class User(BaseModel, AbstractBaseUser, PermissionsMixin):
    """Custom user: email is the login identifier; inherits UUID, timestamps,
    audit users and soft delete from BaseModel."""

    email = models.EmailField(unique=True, max_length=254)
    first_name = models.CharField(max_length=150, blank=True)
    last_name = models.CharField(max_length=150, blank=True)
    phone = models.CharField(max_length=32, blank=True, default="")
    photo = models.ImageField(upload_to="users/photos/", blank=True, null=True)
    is_active = models.BooleanField(default=True)
    is_staff = models.BooleanField(default=False)

    objects = UserManager()

    USERNAME_FIELD = "email"
    EMAIL_FIELD = "email"
    REQUIRED_FIELDS: list[str] = []

    class Meta:
        verbose_name = "user"
        verbose_name_plural = "users"
        base_manager_name = "all_objects"
        default_manager_name = "objects"
        permissions = [
            ("block_user", "Can block and unblock user accounts"),
            ("change_user_password", "Can change a user's password"),
            ("reset_user_password", "Can reset a user's password"),
        ]

    def __str__(self) -> str:
        return self.email

    @property
    def full_name(self) -> str:
        return f"{self.first_name} {self.last_name}".strip()

    def get_full_name(self) -> str:
        return self.full_name

    def get_short_name(self) -> str:
        return self.first_name
