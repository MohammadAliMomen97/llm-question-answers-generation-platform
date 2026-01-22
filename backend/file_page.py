from __future__ import annotations

import os
import io
import asyncio
import hashlib
import mimetypes
from pathlib import Path
from datetime import datetime, timezone
from typing import Optional, List, Dict, Any, Union

import aiofiles
from .database_functions import AsyncAppDB

FILES_ROOT = os.getenv("FILES_MOUNT_PATH", "/data/examples")
INPUT_DIR  = os.getenv("FILES_INPUT_DIR", "examples")       # top-level for user uploads


def _guess_mime(filename: str) -> str:
    mt, _ = mimetypes.guess_type(filename)
    return mt or "application/octet-stream"


def _today_iso() -> str:
    return datetime.now(timezone.utc).date().isoformat()


def _ensure_unique_name(dir_path: Path, filename: str) -> str:
    base, ext = os.path.splitext(filename)
    candidate = filename
    n = 1
    while (dir_path / candidate).exists():
        candidate = f"{base}-{n}{ext}"
        n += 1
    return candidate


class Async_File_Page:
    def __init__(self, db: AsyncAppDB) -> None:
        self.db = db

    async def upload_file(
        self,
        *,
        data: Union[bytes, io.BufferedReader, io.BytesIO],
        filename: str,
        rel_dir: str = "",
        is_public: bool = False,
        created_by: Optional[str] = None,
        actor_id: Optional[str] = None,
    ) -> Dict[str, Any]:
        if not rel_dir:
            if not created_by:
                raise ValueError("created_by is required when rel_dir is not provided.")
            rel_dir = f"{INPUT_DIR}/{created_by}/{_today_iso()}"

        rel_path = rel_dir.strip().lstrip("/").rstrip("/") or "."

        target_dir = Path(FILES_ROOT) / ("" if rel_path == "." else rel_path)
        target_dir.mkdir(parents=True, exist_ok=True)

        if isinstance(data, (io.BufferedReader, io.BytesIO)):
            content: bytes = await asyncio.to_thread(data.read)
        elif isinstance(data, bytes):
            content = data
        else:
            raise ValueError("Unsupported data type. Provide bytes or a file-like object.")

        safe_filename = _ensure_unique_name(target_dir, filename)

        target_path = target_dir / safe_filename
        async with aiofiles.open(target_path, "wb") as f:
            await f.write(content)

        size_bytes = len(content)
        checksum = hashlib.sha1(content).hexdigest()
        mime_type = _guess_mime(safe_filename)

        row = await self.db.upsert_example_file(
            filename=safe_filename,
            rel_path=rel_path,
            mime_type=mime_type,
            size_bytes=size_bytes,
            checksum_sha1=checksum,
            is_public=is_public,
            created_by=created_by,
            actor_id=actor_id or created_by,
        )
        return row

    async def list_files(
        self,
        *,
        rel_dir: Optional[str] = None,
        viewer_id: Optional[str] = None,
        include_private: bool = False,
        limit: int = 200,
        offset: int = 0,
    ) -> List[Dict[str, Any]]:
        return await self.db.list_example_files(
            rel_dir=rel_dir,
            viewer_id=viewer_id,
            include_private=include_private,
            limit=limit,
            offset=offset,
        )

    async def delete_file(self, *, file_id: str, actor_id: Optional[str] = None) -> None:
        file_row = await self.db.get_example_file_minimal(file_id)
        if not file_row:
            raise ValueError("File record not found")

        filename = file_row["filename"]
        rel_path = file_row["rel_path"]
        disk_path = Path(FILES_ROOT) / ("" if rel_path == "." else rel_path) / filename

        count = await self.db.delete_example_file(file_id=file_id, actor_id=actor_id)
        if count != 1:
            raise ValueError("File record not found or already deleted")

        try:
            if disk_path.exists():
                await asyncio.to_thread(disk_path.unlink)
        except Exception:
            pass

    async def get_file_content(self, *, file_id: str, actor_id: Optional[str] = None) -> Optional[str]:
        file_row = await self.db.get_example_file_minimal(file_id)
        if not file_row:
            return None

        filename = file_row["filename"]
        rel_path = file_row["rel_path"]
        disk_path = Path(FILES_ROOT) / ("" if rel_path == "." else rel_path) / filename

        if not disk_path.exists():
            return None

        try:
            async with aiofiles.open(disk_path, "r", encoding="utf-8", errors="ignore") as f:
                content = await f.read()
            return content
        except Exception:
            return None
