from __future__ import annotations

import secrets
import hashlib
from datetime import datetime, timedelta, timezone
from typing import Optional, List, Dict, Any

from passlib.hash import argon2  # pip install passlib[argon2]

from .database_functions import AsyncAppDB


Row = Dict[str, Any]


class UserPageError(Exception):
    pass


class PermissionError(UserPageError):
    pass


class ValidationError(UserPageError):
    pass


def _hash_password(raw_password: str) -> str:
    if not raw_password or len(raw_password) < 6:
        raise ValidationError("Password must be at least 6 characters.")
    return argon2.hash(raw_password)


def _hash_reset_token(raw_token: str) -> str:
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


class Async_User_Page:

    def __init__(self, db: AsyncAppDB) -> None:
        self.db = db

    def _ensure_admin(self, actor: Optional[Row]):
        if not actor:
            raise PermissionError("Actor not found.")
        role_id = actor.get("role_id")
        if role_id is None:
            raise PermissionError("Invalid role.")
        if role_id != 1:  # 'admin' seeded as id=1 in migrations
            raise PermissionError("Only admins can perform this action.")

    async def get_user_by_id(self, user_id: str) -> Optional[Row]:
        return await self.db.get_user_by_id(user_id)

    async def list_users(self, limit: int = 100, offset: int = 0) -> List[Row]:
        return await self.db.list_users(limit=limit, offset=offset)

    async def create_user(
        self,
        *,
        actor_id: str,
        first_name: str,
        last_name: str,
        raw_password: str,
        role_id: int = 2,  # default 'user'
        username: Optional[str] = None,
        email: Optional[str] = None,
        is_active: bool = True,
        must_change_password: bool = True,
    ) -> Row:
        actor = await self.db.get_user_by_id(actor_id)
        self._ensure_admin(actor)

        password_hash = _hash_password(raw_password)
        row = await self.db.create_user(
            first_name=first_name,
            last_name=last_name,
            username=username,
            email=email,
            password_hash=password_hash,
            role_id=role_id,
            is_active=is_active,
            must_change_password=must_change_password,
            created_by=actor_id,
        )
        return row

    async def update_user_profile(
        self,
        *,
        actor_id: str,
        user_id: str,
        first_name: Optional[str] = None,
        last_name: Optional[str] = None,
        username: Optional[str] = None,
        email: Optional[str] = None,
        role_id: Optional[int] = None,
        is_active: Optional[bool] = None,
    ) -> Row:
        actor = await self.db.get_user_by_id(actor_id)
        if not actor:
            raise PermissionError("Actor not found.")

        if actor.get("role_id") != 1:
            if actor.get("id") != user_id:
                raise PermissionError("Not allowed to update other users.")
            if role_id is not None or is_active is not None:
                raise PermissionError("Not allowed to change role or activation.")

        row = await self.db.update_user_profile(
            user_id=user_id,
            first_name=first_name,
            last_name=last_name,
            username=username,
            email=email,
            role_id=role_id,
            is_active=is_active,
            actor_id=actor_id,
        )
        return row

    async def change_password(
        self,
        *,
        actor_id: str,
        user_id: str,
        new_password: str,
        must_change_password: bool = False,
    ) -> None:
        actor = await self.db.get_user_by_id(actor_id)
        if not actor:
            raise PermissionError("Actor not found.")

        if actor.get("role_id") != 1 and actor.get("id") != user_id:
            raise PermissionError("Not allowed to change another user's password.")

        new_hash = _hash_password(new_password)
        await self.db.set_user_password(
            user_id=user_id,
            new_password_hash=new_hash,
            must_change_password=must_change_password,
            actor_id=actor_id,
        )

    async def deactivate_user(self, *, actor_id: str, user_id: str) -> Row:
        actor = await self.db.get_user_by_id(actor_id)
        self._ensure_admin(actor)
        return await self.db.update_user_profile(user_id=user_id, is_active=False, actor_id=actor_id)

    async def reactivate_user(self, *, actor_id: str, user_id: str) -> Row:
        actor = await self.db.get_user_by_id(actor_id)
        self._ensure_admin(actor)
        return await self.db.update_user_profile(user_id=user_id, is_active=True, actor_id=actor_id)

    async def delete_user(self, *, actor_id: str, user_id: str) -> None:
        actor = await self.db.get_user_by_id(actor_id)
        self._ensure_admin(actor)
        await self.db.delete_user_hard(user_id=user_id, actor_id=actor_id)

    def verify_password(self, raw_password: str, password_hash: str) -> bool:
        return argon2.verify(raw_password, password_hash)

    async def record_login(
        self,
        *,
        user_id: Optional[str],
        attempted_name: str,
        success: bool,
        ip_address: Optional[str],
        user_agent: Optional[str],
    ) -> None:
        await self.db.record_login_event(
            user_id=user_id,
            attempted_name=attempted_name,
            success=success,
            ip_address=ip_address,
            user_agent=user_agent,
        )

    async def set_last_login(self, *, user_id: str) -> None:
        await self.db.touch_last_login(user_id)

    async def generate_reset_token(self, *, actor_id: str, user_id: str, ttl_minutes: int = 30) -> str:
        actor = await self.db.get_user_by_id(actor_id)
        self._ensure_admin(actor)

        raw_token = secrets.token_urlsafe(24)
        token_hash = _hash_reset_token(raw_token)
        expires_at = datetime.now(timezone.utc) + timedelta(minutes=ttl_minutes)
        await self.db.create_password_reset_token(
            user_id=user_id,
            token_hash=token_hash,
            purpose="reset",
            expires_at_iso=expires_at.isoformat(),
            created_by=actor_id,
        )
        return raw_token

    async def consume_reset_token(self, *, user_id: str, raw_token: str) -> bool:
        token_hash = _hash_reset_token(raw_token)
        return await self.db.consume_password_reset_token(user_id=user_id, token_hash=token_hash)

    async def set_api_key(self, *, actor_id: str, target_user_id: str, provider: str, api_key_plain: str):
        actor = await self.db.get_user_by_id(actor_id)
        if not actor:
            raise PermissionError("Actor not found.")
        if actor.get("role_id") != 1 and str(actor.get("id")) != str(target_user_id):
            raise PermissionError("Not allowed to set another user's API key.")

        provider = provider.lower().strip()
        if provider not in ("openai", "gemini", "xai", "deepseek"):
            raise ValidationError("Unknown provider")

        if not api_key_plain or len(api_key_plain) < 8:
            raise ValidationError("API key looks too short.")

        return await self.db.upsert_user_api_key(
            user_id=target_user_id,
            provider=provider,
            api_key_plain=api_key_plain,
            actor_id=actor_id,
        )

    async def list_api_keys_masked(self, *, actor_id: str, target_user_id: str):
        actor = await self.db.get_user_by_id(actor_id)
        if not actor:
            raise PermissionError("Actor not found.")
        if actor.get("role_id") != 1 and str(actor.get("id")) != str(target_user_id):
            raise PermissionError("Not allowed to view another user's API keys.")

        return await self.db.list_user_api_keys_masked(user_id=target_user_id)

    async def delete_api_key(self, *, actor_id: str, target_user_id: str, provider: str):
        actor = await self.db.get_user_by_id(actor_id)
        if not actor:
            raise PermissionError("Actor not found.")
        if actor.get("role_id") != 1 and str(actor.get("id")) != str(target_user_id):
            raise PermissionError("Not allowed to delete another user's API key.")
        provider = provider.lower().strip()
        await self.db.delete_user_api_key(user_id=target_user_id, provider=provider, actor_id=actor_id)
