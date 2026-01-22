# backend/database.py
# Style aligned with your Async* classes: create_pool/close_pool/execute/fetch_one/fetch_all
# PostgreSQL + psycopg3 async pool. Keeps functionality we built (users, login, per-user API keys).

from __future__ import annotations
import os
from typing import Any, Dict, List, Optional, Sequence, Tuple, Union
from psycopg.types.json import Json
import psycopg
from psycopg.rows import dict_row
from psycopg_pool import AsyncConnectionPool



Row = Dict[str, Any]
Params = Union[Sequence[Any], Tuple[Any, ...], None]

DB_HOST = os.getenv("DB_HOST", "127.0.0.1")
DB_PORT = int(os.getenv("DB_PORT", "5432"))
DB_NAME = os.getenv("DB_NAME", "appdb")
DB_USER = os.getenv("DB_USER", "app")
DB_PASSWORD = os.getenv("DB_PASSWORD", "app_pwd")

DB_CONNECT_TIMEOUT = int(os.getenv("DB_CONNECT_TIMEOUT", "5"))
DB_POOL_TIMEOUT    = float(os.getenv("DB_POOL_TIMEOUT", "10"))

class AsyncAppDB:
    def __init__(self) -> None:
        self.pool = None
        self._dsn = (
            f"host={DB_HOST} port={DB_PORT} dbname={DB_NAME} "
            f"user={DB_USER} password={DB_PASSWORD} connect_timeout={DB_CONNECT_TIMEOUT}"
        )

        # For pgcrypto PGP encryption/decryption of per-user API keys
        self._secret_key = os.getenv("SECRET_ENCRYPTION_KEY", "")

        self._min = int(os.getenv("DB_POOL_MIN", "1"))
        self._max = int(os.getenv("DB_POOL_MAX", "10"))

    # ---------- Pool lifecycle ----------
    async def create_pool(self) -> None:
        if self.pool:
            return
        self.pool = AsyncConnectionPool(
            conninfo=self._dsn,
            min_size=self._min,
            max_size=self._max,
            kwargs={"row_factory": dict_row},
            timeout=DB_POOL_TIMEOUT,
        )
        await self.pool.open()  # add this

    async def close_pool(self) -> None:
        if self.pool:
            await self.pool.close()
            self.pool = None

    async def _ensure_pool(self) -> None:
        if not self.pool:
            await self.create_pool()

    # ---------- Low-level helpers ----------
    async def execute(self, sql: str, params: Params = None, *, actor_id: Optional[str] = None) -> int:
        """Execute statements that do not return rows (or when you don't need them).
        Returns affected row count.
        """
        await self._ensure_pool()
        assert self.pool
        async with self.pool.connection() as conn:
            async with conn.transaction():
                if actor_id:
                    async with conn.cursor() as c:
                        await c.execute("SELECT set_config('app.current_actor', %s, true);", (str(actor_id),))
                async with conn.cursor() as cur:
                    await cur.execute(sql, params)
                    return cur.rowcount or 0

    async def fetch_one(self, sql: str, params: Params = None, *, actor_id: Optional[str] = None) -> Optional[Row]:
        await self._ensure_pool()
        assert self.pool
        async with self.pool.connection() as conn:
            if actor_id:
                async with conn.cursor() as c:
                    await c.execute("SELECT set_config('app.current_actor', %s, true);", (str(actor_id),))
            async with conn.cursor() as cur:
                await cur.execute(sql, params)
                row = await cur.fetchone()
                return row if row else None

    async def fetch_all(self, sql: str, params: Params = None, *, actor_id: Optional[str] = None) -> List[Row]:
        await self._ensure_pool()
        assert self.pool
        async with self.pool.connection() as conn:
            if actor_id:
                async with conn.cursor() as c:
                    await c.execute("SELECT set_config('app.current_actor', %s, true);", (str(actor_id),))
            async with conn.cursor() as cur:
                await cur.execute(sql, params)
                rows = await cur.fetchall()
                return list(rows or [])

    # ---------- Users ----------
    async def get_user_by_id(self, user_id: str) -> Optional[Row]:
        return await self.fetch_one(
            """
            SELECT id, first_name, last_name, username, email, role_id, is_active,
                   last_login_at, password_updated_at, must_change_password,
                   created_at, created_by, updated_at
            FROM app_user
            WHERE id = %s;
            """,
            (user_id,),
        )

    async def get_user_by_username(self, username: str) -> Optional[Row]:
        return await self.fetch_one(
            """
            SELECT id, first_name, last_name, username, email, role_id, is_active,
                   last_login_at, password_updated_at, must_change_password,
                   created_at, created_by, updated_at
            FROM app_user
            WHERE username = %s;
            """,
            (username,),
        )

    async def get_user_by_name_pair(self, first_name: str, last_name: str) -> Optional[Row]:
        return await self.fetch_one(
            """
            SELECT id, first_name, last_name, username, email, role_id, is_active,
                   last_login_at, password_updated_at, must_change_password,
                   created_at, created_by, updated_at
            FROM app_user
            WHERE first_name = %s AND last_name = %s;
            """,
            (first_name, last_name),
        )

    async def list_users(self, *, limit: int = 100, offset: int = 0) -> List[Row]:
        return await self.fetch_all(
            """
            SELECT id, first_name, last_name, username, email, role_id, is_active,
                   last_login_at, password_updated_at, must_change_password,
                   created_at, created_by, updated_at
            FROM app_user
            ORDER BY created_at DESC
            LIMIT %s OFFSET %s;
            """,
            (limit, offset),
        )

    async def create_user(
        self,
        *,
        first_name: str,
        last_name: str,
        password_hash: str,
        role_id: int,
        username: Optional[str] = None,
        email: Optional[str] = None,
        is_active: bool = True,
        must_change_password: bool = False,
        created_by: Optional[str] = None,
    ) -> Row:
        return await self.fetch_one(
            """
            INSERT INTO app_user(
              first_name, last_name, username, email,
              password_hash, role_id, is_active, must_change_password, created_by
            ) VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s)
            RETURNING id, first_name, last_name, username, email, role_id, is_active,
                      last_login_at, password_updated_at, must_change_password,
                      created_at, created_by, updated_at;
            """,
            (
                first_name,
                last_name,
                username,
                email,
                password_hash,
                role_id,
                is_active,
                must_change_password,
                created_by,
            ),
            actor_id=created_by,
        )

    async def update_user_profile(
        self,
        *,
        user_id: str,
        first_name: Optional[str] = None,
        last_name: Optional[str] = None,
        username: Optional[str] = None,
        email: Optional[str] = None,
        role_id: Optional[int] = None,
        is_active: Optional[bool] = None,
        actor_id: Optional[str] = None,
    ) -> Row:
        fields: List[str] = []
        values: List[Any] = []

        if first_name is not None:
            fields.append("first_name = %s")
            values.append(first_name)
        if last_name is not None:
            fields.append("last_name = %s")
            values.append(last_name)
        if username is not None:
            fields.append("username = %s")
            values.append(username)
        if email is not None:
            fields.append("email = %s")
            values.append(email)
        if role_id is not None:
            fields.append("role_id = %s")
            values.append(role_id)
        if is_active is not None:
            fields.append("is_active = %s")
            values.append(is_active)

        if not fields:
            row = await self.get_user_by_id(user_id)
            if not row:
                raise ValueError("User not found")
            return row

        values.append(user_id)
        sql = f"""
            UPDATE app_user
            SET {', '.join(fields)}
            WHERE id = %s
            RETURNING id, first_name, last_name, username, email, role_id, is_active,
                      last_login_at, password_updated_at, must_change_password,
                      created_at, created_by, updated_at;
        """
        row = await self.fetch_one(sql, tuple(values), actor_id=actor_id)
        if not row:
            raise ValueError("User not found")
        return row

    async def set_user_password(
        self, *, user_id: str, new_password_hash: str, must_change_password: bool = False, actor_id: Optional[str] = None
    ) -> None:
        count = await self.execute(
            """
            UPDATE app_user
            SET password_hash = %s,
                must_change_password = %s
            WHERE id = %s;
            """,
            (new_password_hash, must_change_password, user_id),
            actor_id=actor_id,
        )
        if count != 1:
            raise ValueError("User not found")

    async def delete_user_hard(self, *, user_id: str, actor_id: Optional[str] = None) -> None:
        count = await self.execute("DELETE FROM app_user WHERE id = %s;", (user_id,), actor_id=actor_id)
        if count != 1:
            raise ValueError("User not found")

    async def record_login_event(
        self, *, user_id: Optional[str], attempted_name: str, success: bool, ip_address: Optional[str], user_agent: Optional[str]
    ) -> None:
        await self.execute(
            """
            INSERT INTO login_event(user_id, attempted_name, success, ip_address, user_agent)
            VALUES (%s,%s,%s,%s,%s);
            """,
            (user_id, attempted_name, success, ip_address, user_agent),
        )

    async def touch_last_login(self, user_id: str) -> None:
        await self.execute("UPDATE app_user SET last_login_at = now() WHERE id = %s;", (user_id,))

    # ---------- Password reset tokens ----------
    async def create_password_reset_token(
        self, *, user_id: str, token_hash: str, purpose: str = "reset", expires_at_iso: str, created_by: Optional[str] = None
    ) -> str:
        row = await self.fetch_one(
            """
            INSERT INTO password_reset_token(user_id, token_hash, purpose, expires_at, created_by)
            VALUES (%s,%s,%s,%s,%s)
            RETURNING id;
            """,
            (user_id, token_hash, purpose, expires_at_iso, created_by),
            actor_id=created_by,
        )
        return str(row["id"])  # uuid

    async def consume_password_reset_token(self, *, user_id: str, token_hash: str) -> bool:
        row = await self.fetch_one(
            """
            UPDATE password_reset_token
            SET used_at = now()
            WHERE user_id = %s
              AND token_hash = %s
              AND used_at IS NULL
              AND expires_at > now()
            RETURNING id;
            """,
            (user_id, token_hash),
        )
        return row is not None

    # ---------- Per-user API credentials (OpenAI/Gemini/Grok/Llama) ----------
    async def upsert_user_api_key(self, *, user_id: str, provider: str, api_key_plain: str, actor_id: Optional[str] = None) -> Row:
        if not self._secret_key:
            raise RuntimeError("SECRET_ENCRYPTION_KEY not set in environment.")
        last4 = api_key_plain[-4:] if api_key_plain else "****"
        return await self.fetch_one(
            """
            INSERT INTO user_api_credential (user_id, provider, key_ciphertext, last4)
            VALUES (%s, %s, pgp_sym_encrypt(%s::text, %s::text), %s)
            ON CONFLICT (user_id, provider)
            DO UPDATE SET
              key_ciphertext = EXCLUDED.key_ciphertext,
              last4          = EXCLUDED.last4,
              updated_at     = now()
            RETURNING provider, last4, updated_at;
            """,
            (user_id, provider, api_key_plain, self._secret_key, last4),
            actor_id=actor_id,
        )

    async def get_user_api_key_plain(self, *, user_id: str, provider: str) -> Optional[str]:
        if not self._secret_key:
            raise RuntimeError("SECRET_ENCRYPTION_KEY not set in environment.")
        row = await self.fetch_one(
            """
            SELECT pgp_sym_decrypt(key_ciphertext, %s::text) AS api_key
            FROM user_api_credential
            WHERE user_id = %s AND provider = %s;
            """,
            (self._secret_key, user_id, provider),
        )
        return row["api_key"] if row and row["api_key"] else None

    async def list_user_api_keys_masked(self, *, user_id: str) -> List[Row]:
        return await self.fetch_all(
            """
            SELECT provider, last4, updated_at
            FROM user_api_credential
            WHERE user_id = %s
            ORDER BY provider;
            """,
            (user_id,),
        )

    async def delete_user_api_key(self, *, user_id: str, provider: str, actor_id: Optional[str] = None) -> None:
        await self.execute(
            "DELETE FROM user_api_credential WHERE user_id = %s AND provider = %s;",
            (user_id, provider),
            actor_id=actor_id,
        )

    async def get_prompt_kind_id(self, code: str) -> Optional[int]:
        row = await self.fetch_one(
            "SELECT id FROM prompt_kind WHERE code = %s;",
            (code,),
        )
        return int(row["id"]) if row else None
    
    async def get_prompt_by_title(self, title: str) -> Optional[Row]:
        return await self.fetch_one(
            """
            SELECT p.id, p.title, p.body, k.code AS kind, p.metadata,
                   p.is_public, p.created_by, p.created_at, p.updated_at
            FROM prompt p
            JOIN prompt_kind k ON p.kind_id = k.id
            WHERE p.title = %s
            LIMIT 1;
            """,
            (title,),
        )

    async def get_prompt_by_id(self, prompt_id: str) -> Optional[Row]:
        return await self.fetch_one(
            """
            SELECT p.id, p.title, p.body, k.code AS kind, p.metadata,
                   p.is_public, p.created_by, p.created_at, p.updated_at
            FROM prompt p
            JOIN prompt_kind k ON p.kind_id = k.id
            WHERE p.id = %s;
            """,
            (prompt_id,),
        )

    async def list_prompts_db(
        self,
        *,
        kind_code: Optional[str],
        viewer_id: Optional[str],
        include_private: bool,
        limit: int,
        offset: int,
    ) -> List[Row]:
        base_select = """
            SELECT p.id, p.title, p.body, k.code AS kind, p.metadata,
                   p.is_public, p.created_by, p.created_at, p.updated_at
            FROM prompt p
            JOIN prompt_kind k ON p.kind_id = k.id
        """

        clauses: List[str] = []
        params: List[Any] = []

        if kind_code:
            clauses.append("k.code = %s")
            params.append(kind_code)

        if include_private and viewer_id:
            clauses.append("(p.is_public = TRUE OR p.created_by = %s)")
            params.append(viewer_id)
        else:
            clauses.append("p.is_public = TRUE")

        where = ("WHERE " + " AND ".join(clauses)) if clauses else ""
        order = " ORDER BY p.updated_at DESC LIMIT %s OFFSET %s"
        params.extend([limit, offset])

        sql = base_select + where + order
        return await self.fetch_all(sql, tuple(params))

    async def create_prompt(
        self,
        *,
        title: str,
        body: str,
        kind_code: str,
        metadata: Optional[dict],
        is_public: bool,
        created_by: Optional[str],
        actor_id: Optional[str],
    ) -> Row:
        kind_id = await self.get_prompt_kind_id(kind_code)
        if kind_id is None:
            raise ValueError(f"Unknown prompt kind: {kind_code}")

        meta = metadata or {}

        # Try to insert; if the title already exists, DO NOTHING and RETURNING will yield no row.
        row = await self.fetch_one(
            """
            INSERT INTO prompt (title, body, kind_id, metadata, is_public, created_by)
            VALUES (%s, %s, %s, %s, %s, %s)
            ON CONFLICT (title) DO NOTHING
            RETURNING id, title, body,
                      (SELECT code FROM prompt_kind WHERE id = kind_id) AS kind,
                      metadata, is_public, created_by, created_at, updated_at;
            """,
            (title, body, kind_id, Json(meta), is_public, created_by),
            actor_id=actor_id,
        )

        if row:
            row["duplicate"] = False
            row["note"] = None
            return row

        # Conflict: fetch the existing row and mark it as duplicate
        existing = await self.get_prompt_by_title(title)
        if existing:
            existing["duplicate"] = True
            existing["note"] = "A prompt with this title already exists."
            return existing

        # Shouldn't happen: no insert and nothing found by title
        raise RuntimeError("Prompt insert failed and existing row not found.")

    async def update_prompt_db(
        self,
        *,
        prompt_id: str,
        title: Optional[str],
        body: Optional[str],
        kind_code: Optional[str],
        metadata: Optional[dict],
        is_public: Optional[bool],
        actor_id: Optional[str],
    ) -> Row:
        # If the caller wants to change the title, make sure no other row already has it.
        if title is not None:
            dup = await self.fetch_one(
                "SELECT id FROM prompt WHERE title = %s AND id <> %s LIMIT 1;",
                (title, prompt_id),
            )
            if dup:
                existing = await self.get_prompt_by_title(title)
                if existing:
                    existing["duplicate"] = True
                    existing["note"] = "A prompt with this title already exists."
                    return existing

        sets: List[str] = []
        vals: List[Any] = []

        if title is not None:
            sets.append("title = %s")
            vals.append(title)
        if body is not None:
            sets.append("body = %s")
            vals.append(body)
        if kind_code is not None:
            kind_id = await self.get_prompt_kind_id(kind_code)
            if kind_id is None:
                raise ValueError(f"Unknown prompt kind: {kind_code}")
            sets.append("kind_id = %s")
            vals.append(kind_id)
        if metadata is not None:
            sets.append("metadata = %s")
            vals.append(Json(metadata))
        if is_public is not None:
            sets.append("is_public = %s")
            vals.append(is_public)

        if not sets:
            current = await self.get_prompt_by_id(prompt_id)
            if not current:
                raise ValueError("Prompt not found")
            current["duplicate"] = False
            current["note"] = None
            return current

        vals.append(prompt_id)
        sql = f"""
            UPDATE prompt
            SET {', '.join(sets)}
            WHERE id = %s
            RETURNING id, title, body,
                      (SELECT code FROM prompt_kind WHERE id = kind_id) AS kind,
                      metadata, is_public, created_by, created_at, updated_at;
        """
        row = await self.fetch_one(sql, tuple(vals), actor_id=actor_id)
        if not row:
            raise ValueError("Prompt not found")
        row["duplicate"] = False
        row["note"] = None
        return row

    async def delete_prompt_db(self, *, prompt_id: str, actor_id: Optional[str]) -> int:
        return await self.execute(
            "DELETE FROM prompt WHERE id = %s;",
            (prompt_id,),
            actor_id=actor_id,
        )

    async def get_prompt_for_generation(self, prompt_id: str) -> Optional[Row]:
        return await self.fetch_one(
            """
            SELECT p.id, p.title, p.body, k.code AS kind, p.metadata,
                   p.is_public, p.created_by
            FROM prompt p
            JOIN prompt_kind k ON p.kind_id = k.id
            WHERE p.id = %s;
            """,
            (prompt_id,),
        )

    async def get_example_file_path(self, file_id: str) -> Optional[Row]:
        # returns: filename, rel_path (and optional metadata you might need)
        return await self.fetch_one(
            "SELECT id, filename, rel_path, mime_type, size_bytes FROM example_file WHERE id = %s;",
            (file_id,),
        )

    async def create_generation_job(
        self,
        *,
        created_by: str,
        source_type: str,                  # 'file' | 'text'
        source_file_id: Optional[str],
        source_text: Optional[str],
        prompt_id: Optional[str],
        system_suffix: Optional[str],
        is_harder: bool,
        model_generate: str,
        model_check: str,
        actor_id: Optional[str],
    ) -> str:
        row = await self.fetch_one(
            """
            INSERT INTO generation_job(
              created_by, source_type, source_file_id, source_text,
              prompt_id, system_suffix, is_harder,
              model_generate, model_check, status
            )
            VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,'running')
            RETURNING id;
            """,
            (
                created_by, source_type, source_file_id, source_text,
                prompt_id, system_suffix, is_harder, model_generate, model_check
            ),
            actor_id=actor_id,
        )
        if not row:
            raise RuntimeError("Failed to create generation_job")
        return str(row["id"])

    async def complete_generation_job(
        self,
        *,
        job_id: str,
        output_rel_path: str,
        output_filename: str,
        metrics: Dict[str, Any],
        actor_id: Optional[str],
    ) -> int:
        # metrics may include only JSON-serializable values (cast UUIDs to str before passing)
        return await self.execute(
            """
            UPDATE generation_job
            SET status='completed',
                output_rel_path=%s,
                output_filename=%s,
                metrics=%s
            WHERE id=%s;
            """,
            (output_rel_path, output_filename, Json(metrics), job_id),
            actor_id=actor_id,
        )

    # ---- FILES: upsert (create or update by rel_path + filename) ----
    async def upsert_example_file(
        self,
        *,
        filename: str,
        rel_path: str,
        mime_type: str,
        size_bytes: int,
        checksum_sha1: str,
        is_public: bool,
        created_by: str | None,
        actor_id: str | None,
    ) -> dict:
        """
        Insert or update a file record keyed by (rel_path, filename).
        Returns the full row including id, paths and timestamps.
        """
        row = await self.fetch_one(
            """
            INSERT INTO example_file
            (filename, rel_path, mime_type, size_bytes, checksum_sha1, is_public, created_by)
            VALUES (%s, %s, %s, %s, %s, %s, %s)
            ON CONFLICT (rel_path, filename)
            DO UPDATE SET
            mime_type     = EXCLUDED.mime_type,
            size_bytes    = EXCLUDED.size_bytes,
            checksum_sha1 = EXCLUDED.checksum_sha1,
            is_public     = EXCLUDED.is_public,
            updated_at    = now(),
            discovered_at = now()
            RETURNING id, filename, rel_path, mime_type, size_bytes, checksum_sha1,
                    is_public, created_by, discovered_at, updated_at;
            """,
            (filename, rel_path, mime_type, size_bytes, checksum_sha1, is_public, created_by),
            actor_id=actor_id or created_by,
        )
        return row
    
    # Inside class AsyncAppDB
    async def list_example_files(
        self,
        *,
        rel_dir: Optional[str],
        viewer_id: Optional[str],
        include_private: bool,
        limit: int,
        offset: int,
    ) -> List[Row]:
        """
        List files from example_file with optional directory scoping and privacy rules.
        - If include_private=True and viewer_id is provided: return public OR created_by=viewer_id
        - Otherwise: return only public files
        - If rel_dir is given, it's normalized to a rel_path ('examples/<uid>/<YYYY-MM-DD>' or '.')
        """
        clauses: List[str] = []
        params: List[Any] = []

        # Normalize rel_dir to the stored rel_path format
        if rel_dir is not None and rel_dir.strip() != "":
            rel_path = rel_dir.strip().lstrip("/").rstrip("/") or "."
            clauses.append("rel_path = %s")
            params.append(rel_path)

        if include_private and viewer_id:
            clauses.append("(is_public = TRUE OR created_by = %s)")
            params.append(viewer_id)
        else:
            clauses.append("is_public = TRUE")

        where = "WHERE " + " AND ".join(clauses) if clauses else ""

        sql = f"""
            SELECT id, filename, rel_path, mime_type, size_bytes, checksum_sha1,
                is_public, created_by, discovered_at, updated_at
            FROM example_file
            {where}
            ORDER BY updated_at DESC
            LIMIT %s OFFSET %s;
        """
        params.extend([limit, offset])

        return await self.fetch_all(sql, tuple(params))
    
    # Minimal fetch for disk path resolution (id, filename, rel_path)
    async def get_example_file_minimal(self, file_id: str) -> dict | None:
        return await self.fetch_one(
            "SELECT id, filename, rel_path FROM example_file WHERE id = %s;",
            (file_id,),
        )

    # Hard delete the record (returns affected row count)
    async def delete_example_file(self, *, file_id: str, actor_id: str | None) -> int:
        return await self.execute(
            "DELETE FROM example_file WHERE id = %s;",
            (file_id,),
            actor_id=actor_id,
        )
    
    # --- Checker instruction lookup (per user, with public fallback) ---
    async def get_checker_instruction_for_user(self, user_id: str) -> str | None:
        """
        Returns the checker instruction text for a user.
        Priority:
        1) Most recently updated/created prompt owned by user with kind = 'checker'
        2) Most recent public prompt with kind = 'checker'
        3) None (caller should use hard-coded default)
        """
        kind_id = await self.get_prompt_kind_id("check")
        if kind_id is None:
            # If you haven't added 'checker' to prompt_kind yet, this will be None.
            return None

        # User-specific
        row = await self.fetch_one(
            """
            SELECT body
            FROM prompt
            WHERE kind_id = %s AND created_by = %s
            ORDER BY updated_at DESC NULLS LAST, created_at DESC
            LIMIT 1;
            """,
            (kind_id, user_id),
        )
        if row:
            return row["body"]

        # Public fallback
        row = await self.fetch_one(
            """
            SELECT body
            FROM prompt
            WHERE kind_id = %s AND is_public = TRUE
            ORDER BY updated_at DESC NULLS LAST, created_at DESC
            LIMIT 1;
            """,
            (kind_id,),
        )
        return row["body"] if row else None




