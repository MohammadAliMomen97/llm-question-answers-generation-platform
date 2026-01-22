# backend/prompt_page.py
# Thin service layer: delegates all DB work to AsyncAppDB methods.

from __future__ import annotations
from typing import Optional, List, Dict, Any

from .database_functions import AsyncAppDB  # use your wrapper

Row = Dict[str, Any]


class PermissionError(Exception):
    """Raised when an actor doesn't have permission to perform an action."""
    pass


class Async_Prompt_Page:
    """
    Async prompt operations delegating to DB wrapper:
      - get_prompt
      - list_prompts
      - add_prompt
      - update_prompt
      - delete_prompt
    """

    def __init__(self, db: AsyncAppDB) -> None:
        self.db = db

    # ---------- reads ----------
    async def get_prompt(self, prompt_id: str) -> Optional[Row]:
        return await self.db.get_prompt_by_id(prompt_id)

    async def list_prompts(
        self,
        *,
        kind_code: Optional[str] = None,
        viewer_id: Optional[str] = None,
        include_private: bool = False,
        limit: int = 100,
        offset: int = 0,
    ) -> List[Row]:
        return await self.db.list_prompts_db(
            kind_code=kind_code,
            viewer_id=viewer_id,
            include_private=include_private,
            limit=limit,
            offset=offset,
        )

    # ---------- writes ----------
    async def add_prompt(
        self,
        *,
        title: str,
        body: str,
        kind_code: str,
        is_public: bool = False,
        created_by: Optional[str] = None,
        metadata: Optional[dict] = None,
    ) -> Row:
        return await self.db.create_prompt(
            title=title,
            body=body,
            kind_code=kind_code,
            metadata=metadata,
            is_public=is_public,
            created_by=created_by,
            actor_id=created_by,
        )

    async def _check_prompt_permission(self, prompt_id: str, actor_id: str) -> None:
        """Check if actor can edit/delete the prompt (owner or admin)."""
        # Get the prompt
        prompt = await self.db.get_prompt_by_id(prompt_id)
        if not prompt:
            raise ValueError("Prompt not found")
        
        # Get the actor (user making the request)
        actor = await self.db.get_user_by_id(actor_id)
        if not actor:
            raise PermissionError("Actor not found")
        
        # Admin can do anything
        if actor.get("role_id") == 1:
            return
        
        # Non-admin can only edit their own prompts
        if str(prompt.get("created_by")) != str(actor_id):
            raise PermissionError("You can only modify prompts you created")

    async def update_prompt(
        self,
        *,
        prompt_id: str,
        title: Optional[str] = None,
        body: Optional[str] = None,
        kind_code: Optional[str] = None,
        metadata: Optional[dict] = None,
        is_public: Optional[bool] = None,
        actor_id: Optional[str] = None,
    ) -> Row:
        # Check permission first
        if actor_id:
            await self._check_prompt_permission(prompt_id, actor_id)
        
        return await self.db.update_prompt_db(
            prompt_id=prompt_id,
            title=title,
            body=body,
            kind_code=kind_code,
            metadata=metadata,
            is_public=is_public,
            actor_id=actor_id,
        )

    async def delete_prompt(self, *, prompt_id: str, actor_id: Optional[str] = None) -> None:
        # Check permission first
        if actor_id:
            await self._check_prompt_permission(prompt_id, actor_id)
        
        count = await self.db.delete_prompt_db(prompt_id=prompt_id, actor_id=actor_id)
        if count != 1:
            raise ValueError("Prompt not found")
