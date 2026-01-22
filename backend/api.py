from __future__ import annotations

import os
import jwt
import asyncio
from datetime import datetime, timedelta, timezone
from typing import Optional, Dict, Any, List

from uuid import UUID
from fastapi import FastAPI, Depends, HTTPException, status, Header
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from .database_functions import AsyncAppDB
from .user_page import Async_User_Page, ValidationError, PermissionError
from .file_page import Async_File_Page                         
from .prompt_page import Async_Prompt_Page
from .generation_page import Async_Generation_Page, DEFAULT_MODELS

from fastapi import UploadFile, File as FFile, Form, Request
from enum import Enum

JWT_SECRET = os.getenv("SECRET_AUTH_KEY", "dev-auth-secret-change-me")
JWT_ALG = os.getenv("JWT_ALG", "HS256")
JWT_TTL_MIN = int(os.getenv("JWT_TTL_MIN", "120"))

def _jsonify_claims(data: dict) -> dict:
    out = {}
    for k, v in data.items():
        if isinstance(v, UUID):
            out[k] = str(v)
        else:
            out[k] = v
    return out

def create_access_token(payload: Dict[str, Any], minutes: int = JWT_TTL_MIN) -> str:
    now = datetime.now(timezone.utc)
    exp = now + timedelta(minutes=minutes)
    data = _jsonify_claims({**payload, "iat": int(now.timestamp()), "exp": int(exp.timestamp())})
    return jwt.encode(data, JWT_SECRET, algorithm=JWT_ALG)


def decode_token(token: str) -> Dict[str, Any]:
    try:
        return jwt.decode(token, JWT_SECRET, algorithms=[JWT_ALG])
    except jwt.ExpiredSignatureError:
        raise HTTPException(status_code=401, detail="Token expired")
    except jwt.InvalidTokenError:
        raise HTTPException(status_code=401, detail="Invalid token")

app = FastAPI(title="Thesis Backend API (users/auth)")
app.add_middleware(
    CORSMiddleware,
    allow_origins=os.getenv("CORS_ALLOW_ORIGINS", "*").split(","),
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

db_pool: Optional[AsyncAppDB] = None
user_svc: Optional[Async_User_Page] = None

@app.on_event("startup")
async def _startup():
    global db_pool, user_svc
    db_pool = AsyncAppDB()
    await db_pool.create_pool()
    user_svc = Async_User_Page(db_pool)

    # attach the other services to app.state so the deps can fetch them
    app.state.file_svc = Async_File_Page(db_pool)
    app.state.prompt_svc = Async_Prompt_Page(db_pool)
    app.state.gen_svc = Async_Generation_Page(db_pool)

@app.on_event("shutdown")
async def _shutdown():
    global db_pool
    if db_pool:
        await db_pool.close_pool()

def require_init():
    if not db_pool or not user_svc:
        raise HTTPException(500, "Service not initialized")

class LoginRequest(BaseModel):
    first_name: str
    last_name: str
    password: str

class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: Dict[str, Any]

class CreateUserReq(BaseModel):
    first_name: str
    last_name: str
    password: str = Field(min_length=6)
    role_id: int = 2  # 1=admin, 2=user (as in your seed)
    username: Optional[str] = None
    email: Optional[str] = None
    is_active: bool = True
    must_change_password: bool = True

class UpdateUserReq(BaseModel):
    first_name: Optional[str] = None
    last_name: Optional[str] = None
    username: Optional[str] = None
    email: Optional[str] = None
    role_id: Optional[int] = None
    is_active: Optional[bool] = None

class ChangePasswordReq(BaseModel):
    new_password: str = Field(min_length=6)
    must_change_password: bool = False

class APIKeySetReq(BaseModel):
    provider: str  # 'openai' | 'gemini' | 'xai' | 'deepseek'
    api_key_plain: str

class SaveTextFileIn(BaseModel):
    text: str = Field(min_length=1)
    filename: str | None = None          # optional override, auto-gens if not provided
    is_public: bool = False

class FileListQuery(BaseModel):
    rel_dir: str | None = None
    include_private: bool = False
    limit: int = Field(200, ge=1, le=500)
    offset: int = Field(0, ge=0)

class PromptCreateIn(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    body: str = Field(min_length=1)
    kind_code: str = Field(min_length=1)        # e.g. "generation"
    is_public: bool = False
    metadata: dict | None = None

class PromptUpdateIn(BaseModel):
    title: str | None = Field(default=None, max_length=200)
    body: str | None = None
    kind_code: str | None = None
    is_public: bool | None = None
    metadata: dict | None = None

class ProviderEnum(str, Enum):
    openai = "openai"
    gemini = "gemini"
    xai = "xai"
    deepseek = "deepseek"

class FormatEnum(str, Enum):
    mcq4 = "mcq-4"
    truefalse = "true-false"
    short = "short-answer"
    none = ""

class GenFromFileIn(BaseModel):
    # REQUIRED prompt selected from Prompt Page
    prompt_id: str

    # Optional per-run text to append to the stored prompt (doesn't change DB)
    prompt_append: Optional[str] = None

    # Source must be a file here
    source_file_id: str

    # Model producers (provider) – not model names
    generate_provider: ProviderEnum
    check_provider: ProviderEnum

    # Options
    is_harder: bool = False
    required_format: Optional[FormatEnum] = None

    # Saving options (kept, even if UI doesn’t expose now)
    output_public: bool = False
    output_rel_dir: Optional[str] = None


class GenFromTextIn(BaseModel):
    prompt_id: str
    prompt_append: Optional[str] = None

    # Source is raw text
    source_text: str

    generate_provider: ProviderEnum
    check_provider: ProviderEnum

    is_harder: bool = False
    required_format: Optional[FormatEnum] = None

    output_public: bool = False
    output_rel_dir: Optional[str] = None


def get_file_service(request: Request) -> Async_File_Page:
    return request.app.state.file_svc

def get_prompt_service(request: Request) -> Async_Prompt_Page:
    return request.app.state.prompt_svc

def get_gen_service(request: Request) -> Async_Generation_Page:
    return request.app.state.gen_svc

async def get_current_user(authorization: Optional[str] = Header(None)):
    require_init()
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(401, "Missing bearer token")
    token = authorization.split(" ", 1)[1]
    payload = decode_token(token)
    user_id = payload.get("sub")
    if not user_id:
        raise HTTPException(401, "Invalid token payload")
    user = await db_pool.get_user_by_id(user_id)  # type: ignore
    if not user or not user.get("is_active"):
        raise HTTPException(401, "User inactive or not found")
    return user

async def require_admin(current=Depends(get_current_user)):
    if current.get("role_id") != 1:
        raise HTTPException(403, "Admin only")
    return current

async def _find_user_by_name(first_name: str, last_name: str) -> Optional[Dict[str, Any]]:
    sql = """
    SELECT id, first_name, last_name, username, email, password_hash,
           role_id, is_active, last_login_at
    FROM app_user
    WHERE lower(first_name)=lower(%s) AND lower(last_name)=lower(%s)
    LIMIT 1;
    """
    return await db_pool.fetch_one(sql, (first_name, last_name))

@app.post("/auth/login", response_model=TokenResponse)
async def login(req: LoginRequest):
    require_init()
    user = await _find_user_by_name(req.first_name.strip(), req.last_name.strip())
    attempted = f"{req.first_name} {req.last_name}"
    if not user or not user.get("password_hash"):
        # record failed
        await user_svc.record_login(user_id=None, attempted_name=attempted,
                                    success=False, ip_address=None, user_agent=None)  # type: ignore
        raise HTTPException(401, "Invalid credentials")

    if not user["is_active"]:
        await user_svc.record_login(user_id=user["id"], attempted_name=attempted,
                                    success=False, ip_address=None, user_agent=None)  # type: ignore
        raise HTTPException(403, "User is deactivated")

    # verify password
    if not user_svc.verify_password(req.password, user["password_hash"]):  # type: ignore
        await user_svc.record_login(user_id=user["id"], attempted_name=attempted,
                                    success=False, ip_address=None, user_agent=None)  # type: ignore
        raise HTTPException(401, "Invalid credentials")

    # success
    await user_svc.record_login(user_id=user["id"], attempted_name=attempted,
                                success=True, ip_address=None, user_agent=None)  # type: ignore
    await user_svc.set_last_login(user_id=user["id"])  # type: ignore

    token = create_access_token({"sub": str(user["id"]), "role_id": int(user["role_id"])})
    safe_user = {
        k: user[k]
        for k in ("id", "first_name", "last_name", "username", "email", "role_id", "is_active", "last_login_at")
        if k in user
    }
    return TokenResponse(access_token=token, user=safe_user)

@app.get("/users/me")
async def whoami(current=Depends(get_current_user)):
    return current

@app.get("/users", dependencies=[Depends(require_admin)])
async def list_users(limit: int = 100, offset: int = 0):
    return await user_svc.list_users(limit=limit, offset=offset)  # type: ignore

@app.get("/users/{user_id}")
async def get_user(user_id: str, current=Depends(get_current_user)):
    if current.get("role_id") != 1 and str(current.get("id")) != user_id:
        raise HTTPException(403, "You can only view your own profile")
    row = await db_pool.get_user_by_id(user_id)
    if not row:
        raise HTTPException(404, "User not found")
    return row

@app.post("/users", dependencies=[Depends(require_admin)])
async def create_user(req: CreateUserReq, current=Depends(require_admin)):
    try:
        row = await user_svc.create_user(  # type: ignore
            actor_id=current["id"],
            first_name=req.first_name,
            last_name=req.last_name,
            raw_password=req.password,
            role_id=req.role_id,
            username=req.username,
            email=req.email,
            is_active=req.is_active,
            must_change_password=req.must_change_password,
        )
        return row
    except ValidationError as ve:
        raise HTTPException(400, str(ve))

@app.patch("/users/{user_id}")
async def update_user(user_id: str, req: UpdateUserReq, current=Depends(get_current_user)):
    try:
        row = await user_svc.update_user_profile(  # type: ignore
            actor_id=current["id"],
            user_id=user_id,
            first_name=req.first_name,
            last_name=req.last_name,
            username=req.username,
            email=req.email,
            role_id=req.role_id,
            is_active=req.is_active,
        )
        return row
    except PermissionError as pe:
        raise HTTPException(403, str(pe))
    except ValidationError as ve:
        raise HTTPException(400, str(ve))

@app.post("/users/{user_id}/password")
async def change_password(user_id: str, req: ChangePasswordReq, current=Depends(get_current_user)):
    try:
        await user_svc.change_password(  # type: ignore
            actor_id=current["id"],
            user_id=user_id,
            new_password=req.new_password,
            must_change_password=req.must_change_password,
        )
        return {"ok": True}
    except PermissionError as pe:
        raise HTTPException(403, str(pe))
    except ValidationError as ve:
        raise HTTPException(400, str(ve))

@app.post("/users/{user_id}/deactivate", dependencies=[Depends(require_admin)])
async def deactivate_user(user_id: str, current=Depends(require_admin)):
    row = await user_svc.deactivate_user(actor_id=current["id"], user_id=user_id)  # type: ignore
    return row

@app.post("/users/{user_id}/reactivate", dependencies=[Depends(require_admin)])
async def reactivate_user(user_id: str, current=Depends(require_admin)):
    row = await user_svc.reactivate_user(actor_id=current["id"], user_id=user_id)  # type: ignore
    return row

@app.delete("/users/{user_id}", dependencies=[Depends(require_admin)])
async def delete_user(user_id: str, current=Depends(require_admin)):
    await user_svc.delete_user(actor_id=current["id"], user_id=user_id)  # type: ignore
    return {"ok": True}

@app.get("/users/{user_id}/keys")
async def list_api_keys(user_id: str, current=Depends(get_current_user)):
    try:
        out = await user_svc.list_api_keys_masked(actor_id=current["id"], target_user_id=user_id)  # type: ignore
        return out
    except PermissionError as pe:
        raise HTTPException(403, str(pe))

@app.post("/users/{user_id}/keys")
async def set_api_key(user_id: str, req: APIKeySetReq, current=Depends(get_current_user)):
    try:
        info = await user_svc.set_api_key(  # type: ignore
            actor_id=current["id"],
            target_user_id=user_id,
            provider=req.provider,
            api_key_plain=req.api_key_plain,
        )
        return info  # {provider, last4, updated_at}
    except PermissionError as pe:
        raise HTTPException(403, str(pe))
    except ValidationError as ve:
        raise HTTPException(400, str(ve))

@app.delete("/users/{user_id}/keys/{provider}")
async def delete_api_key(user_id: str, provider: str, current=Depends(get_current_user)):
    try:
        await user_svc.delete_api_key(  # type: ignore
            actor_id=current["id"],
            target_user_id=user_id,
            provider=provider,
        )
        return {"ok": True}
    except PermissionError as pe:
        raise HTTPException(403, str(pe))
    
@app.post("/files/upload")
async def upload_file(
    request: Request,
    current_user: dict = Depends(get_current_user),   # your existing auth dep
    file: UploadFile = FFile(...),
    is_public: bool = Form(False),
    file_svc: Async_File_Page = Depends(get_file_service),
):
    row = await file_svc.upload_file(
    data=await file.read(),
    filename=file.filename,
    rel_dir="",
    is_public=is_public,
    created_by=current_user["id"],
    actor_id=current_user["id"],
)
    return row



@app.post("/files/text")
async def save_text_file(
    payload: SaveTextFileIn,
    current_user: dict = Depends(get_current_user),
    file_svc: Async_File_Page = Depends(get_file_service),
):
    filename = payload.filename or f"question_{int(datetime.now(timezone.utc).timestamp())}.txt"
    row = await file_svc.upload_file(
        data=payload.text.encode("utf-8"),
        filename=filename,
        rel_dir="",
        is_public=payload.is_public,
        created_by=current_user["id"],
        actor_id=current_user["id"],
    )
    return row


@app.get("/files")
async def list_files(
    rel_dir: str | None = None,
    include_private: bool = False,
    limit: int = 200,
    offset: int = 0,
    current_user: dict = Depends(get_current_user),
    file_svc: Async_File_Page = Depends(get_file_service),
):
    rows = await file_svc.list_files(
        rel_dir=rel_dir,
        viewer_id=current_user["id"],
        include_private=include_private,
        limit=limit,
        offset=offset,
    )
    return {"items": rows, "limit": limit, "offset": offset, "count": len(rows)}


@app.delete("/files/{file_id}")
async def delete_file(
    file_id: str,
    current_user: dict = Depends(get_current_user),
    file_svc: Async_File_Page = Depends(get_file_service),
):
    await file_svc.delete_file(file_id=file_id, actor_id=current_user["id"])
    return {"status": "ok", "deleted": file_id}


@app.get("/files/{file_id}/content")
async def get_file_content(
    file_id: str,
    current_user: dict = Depends(get_current_user),
    file_svc: Async_File_Page = Depends(get_file_service),
):
    from fastapi.responses import PlainTextResponse
    
    content = await file_svc.get_file_content(file_id=file_id, actor_id=current_user["id"])
    if content is None:
        raise HTTPException(status_code=404, detail="File not found or not accessible")
    return PlainTextResponse(content)


@app.post("/prompts", status_code=201)
async def create_prompt(
    payload: PromptCreateIn,
    current_user: dict = Depends(get_current_user),
    prompt_svc: Async_Prompt_Page = Depends(get_prompt_service),
):
    try:
        row = await prompt_svc.add_prompt(
            title=payload.title,
            body=payload.body,
            kind_code=payload.kind_code,
            is_public=payload.is_public,
            metadata=payload.metadata or {},
            created_by=current_user["id"],
        )
        return row
    except ValueError as e:
        msg = str(e).lower()
        if "duplicate" in msg or "already exists" in msg:
            raise HTTPException(status_code=409, detail=str(e))
        raise


@app.get("/prompts")
async def list_prompts(
    limit: int = 100,
    offset: int = 0,
    public_only: bool = False,
    current_user: dict = Depends(get_current_user),
    prompt_svc: Async_Prompt_Page = Depends(get_prompt_service),
):
    rows = await prompt_svc.list_prompts(
        viewer_id=current_user["id"],
        include_private=not public_only,
        limit=limit,
        offset=offset,
    )
    return {"items": rows, "limit": limit, "offset": offset, "count": len(rows)}


@app.get("/prompts/{prompt_id}")
async def get_prompt(
    prompt_id: str,
    current_user: dict = Depends(get_current_user),
    prompt_svc: Async_Prompt_Page = Depends(get_prompt_service),
):
    row = await prompt_svc.get_prompt(prompt_id=prompt_id)
    if not row:
        raise HTTPException(status_code=404, detail="Prompt not found")
    return row


@app.patch("/prompts/{prompt_id}")
async def update_prompt(
    prompt_id: str,
    payload: PromptUpdateIn,
    current_user: dict = Depends(get_current_user),
    prompt_svc: Async_Prompt_Page = Depends(get_prompt_service),
):
    from .prompt_page import PermissionError as PromptPermissionError
    try:
        row = await prompt_svc.update_prompt(
            prompt_id=prompt_id,
            actor_id=current_user["id"],
            title=payload.title,
            body=payload.body,
            kind_code=payload.kind_code,
            is_public=payload.is_public,
            metadata=payload.metadata,
        )
        if not row:
            raise HTTPException(status_code=404, detail="Prompt not found or not permitted")
        return row
    except PromptPermissionError as pe:
        raise HTTPException(status_code=403, detail=str(pe))
    except ValueError as ve:
        raise HTTPException(status_code=404, detail=str(ve))


@app.delete("/prompts/{prompt_id}")
async def delete_prompt(
    prompt_id: str,
    current_user: dict = Depends(get_current_user),
    prompt_svc: Async_Prompt_Page = Depends(get_prompt_service),
):
    from .prompt_page import PermissionError as PromptPermissionError
    try:
        await prompt_svc.delete_prompt(prompt_id=prompt_id, actor_id=current_user["id"])
        return {"status": "ok", "deleted": prompt_id}
    except PromptPermissionError as pe:
        raise HTTPException(status_code=403, detail=str(pe))
    except ValueError as ve:
        raise HTTPException(status_code=404, detail=str(ve))

@app.post("/generate/from-file")
async def generate_from_file(
    payload: GenFromFileIn,
    user: dict = Depends(get_current_user),
    gen_svc: Async_Generation_Page = Depends(get_gen_service),
    prompt_svc = Depends(get_prompt_service),
):
    try:
        gen_key = f"{payload.generate_provider.value}_generate"
        chk_key = f"{payload.check_provider.value}_check"
        model_gen = DEFAULT_MODELS[gen_key]
        model_chk = DEFAULT_MODELS[chk_key]
    except KeyError:
        raise HTTPException(status_code=400, detail="Unsupported provider")

    effective_prompt_body: Optional[str] = None
    use_prompt_id: Optional[str] = payload.prompt_id

    if payload.prompt_append:
        db_prompt = await prompt_svc.get_prompt(prompt_id=payload.prompt_id)
        if not db_prompt or not db_prompt.get("body"):
            raise HTTPException(status_code=404, detail="Prompt not found or empty")
        # enforce visibility/ownership in the API layer
        if (db_prompt.get("created_by") != user["id"]) and (not db_prompt.get("is_public", False)):
            raise HTTPException(status_code=403, detail="You do not have access to this prompt")
        base_body = db_prompt["body"]
        effective_prompt_body = f"{base_body.rstrip()}\n\n# Extra instructions\n{payload.prompt_append.strip()}"
        use_prompt_id = None

    try:
        result = await gen_svc.generate(
            actor_id=user["id"],
            prompt_id=use_prompt_id,
            prompt_body=effective_prompt_body,
            source_file_id=payload.source_file_id,
            source_text=None,
            required_format=(payload.required_format.value if payload.required_format else None),
            is_harder=payload.is_harder,
            output_rel_dir=payload.output_rel_dir,
            output_public=payload.output_public,
            model_generate=model_gen,
            model_check=model_chk,
        )
        return result
    except ValueError as ve:
        raise HTTPException(status_code=400, detail=str(ve))


@app.post("/generate/from-text")
async def generate_from_text(
    payload: GenFromTextIn,
    user: dict = Depends(get_current_user),
    gen_svc: Async_Generation_Page = Depends(get_gen_service),
    prompt_svc = Depends(get_prompt_service),
):
    try:
        gen_key = f"{payload.generate_provider.value}_generate"
        chk_key = f"{payload.check_provider.value}_check"
        model_gen = DEFAULT_MODELS[gen_key]
        model_chk = DEFAULT_MODELS[chk_key]
    except KeyError:
        raise HTTPException(status_code=400, detail="Unsupported provider")

    effective_prompt_body: Optional[str] = None
    use_prompt_id: Optional[str] = payload.prompt_id

    if payload.prompt_append:
        db_prompt = await prompt_svc.get_prompt(prompt_id=payload.prompt_id)
        if not db_prompt or not db_prompt.get("body"):
            raise HTTPException(status_code=404, detail="Prompt not found or empty")
        # enforce visibility/ownership in the API layer
        if (db_prompt.get("created_by") != user["id"]) and (not db_prompt.get("is_public", False)):
            raise HTTPException(status_code=403, detail="You do not have access to this prompt")
        base_body = db_prompt["body"]
        effective_prompt_body = f"{base_body.rstrip()}\n\n# Extra instructions\n{payload.prompt_append.strip()}"
        use_prompt_id = None

    try:
        result = await gen_svc.generate(
            actor_id=user["id"],
            prompt_id=use_prompt_id,
            prompt_body=effective_prompt_body,
            source_file_id=None,
            source_text=payload.source_text,  # service will save this as a file
            required_format=(payload.required_format.value if payload.required_format else None),
            is_harder=payload.is_harder,
            output_rel_dir=payload.output_rel_dir,
            output_public=payload.output_public,
            model_generate=model_gen,
            model_check=model_chk,
        )
        return result
    except ValueError as ve:
        raise HTTPException(status_code=400, detail=str(ve))
