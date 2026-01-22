from __future__ import annotations

import httpx
import os
import json
import time
import asyncio
import requests
from pathlib import Path
from datetime import datetime, timezone
from typing import Optional, Dict, Any, Tuple

import aiofiles

from openai import OpenAI
from google import genai
from google.genai import types as genai_types

from .database_functions import AsyncAppDB
from .file_page import Async_File_Page

FILES_ROOT = os.getenv("FILES_MOUNT_PATH", "/data/examples")
OUTPUT_DIR = os.getenv("FILES_OUTPUT_DIR", "generations")  

DEFAULT_MODELS = {
    "openai_generate": "gpt-5",
    "openai_check":    "gpt-5",
    "gemini_generate": "gemini-2.5-pro",
    "gemini_check":    "gemini-2.5-pro",
    "xai_generate":    "grok-4-latest",
    "xai_check":       "grok-4-latest",
    "deepseek_generate": "deepseek-reasoner",
    "deepseek_check":    "deepseek-reasoner",
}


def _today_iso() -> str:
    return datetime.now(timezone.utc).date().isoformat()


class Async_Generation_Page:
    SYSTEM_DEFAULT = "You are an expert question writer and validator for computer science."
    FORMAT_DEFAULT = """Output strictly in this format:
Q: <single question text>
A: <the correct answer only>"""

    def __init__(self, db: AsyncAppDB) -> None:
        self.db = db
        self.files = Async_File_Page(db)

    async def _load_prompt(self, prompt_id: str) -> Dict[str, Any]:
        row = await self.db.get_prompt_for_generation(prompt_id)
        if not row:
            raise ValueError("Prompt not found")
        return row

    async def _read_example_file_text(self, file_id: str) -> Tuple[str, str]:
        row = await self.db.get_example_file_path(file_id)
        if not row:
            raise ValueError("File not found")
        filename = row["filename"]
        rel_path = row["rel_path"]
        disk_path = Path(FILES_ROOT) / ("" if rel_path == "." else rel_path) / filename
        if not disk_path.exists():
            raise ValueError("File missing on disk")
        async with aiofiles.open(disk_path, "r", encoding="utf-8", errors="ignore") as f:
            text = await f.read()
        return text, filename

    def _compose_system_text(self, system_preamble: Optional[str], required_format: Optional[str]) -> str:
        sys_txt = (system_preamble or self.SYSTEM_DEFAULT).strip()
        fmt     = (required_format or self.FORMAT_DEFAULT).strip()
        return f"{sys_txt}\n\nThe output MUST STRICTLY follow this format:\n{fmt}"

    def _compose_user_text(self, *, prompt_body: str, source_text: str, make_harder: bool) -> str:
        parts = []
        parts.append("Use the prompt template below, then generate ONE new question and its answer.")
        if make_harder:
            parts.append("Increase difficulty moderately (harder), by adding constraints or multi-step reasoning.")
        parts.append("\n--- PROMPT TEMPLATE ---\n")
        parts.append(prompt_body.strip())
        parts.append("\n--- SOURCE CONTENT ---\n")
        parts.append(source_text.strip())
        parts.append("\nProduce ONLY the required format.")
        return "\n".join(parts)

    def _provider_from_model(self, model: str) -> str:
        m = (model or "").lower().strip()
        if m.startswith(("gpt-", "o3")):
            return "openai"
        if m.startswith("gemini"):
            return "gemini"
        if m.startswith("grok"):
            return "xai"
        if m.startswith("deepseek"):
            return "deepseek"
        return "openai"

    async def _fetch_user_api_key(self, *, user_id: str, provider: str) -> str:
        key = await self.db.get_user_api_key_plain(user_id=user_id, provider=provider)
        if not key:
            raise ValueError(f"No API key configured for {provider.upper()}. Please add your API key in the API Keys page.")
        return key

    @staticmethod
    def _gen_openai(api_key: str, model: str, system_text: str, user_text: str, max_tokens: int = 3000) -> str:
        client = OpenAI(api_key=api_key)
        resp = client.chat.completions.create(
            model=model,
            messages=[
                {"role": "system", "content": system_text},
                {"role": "user",   "content": user_text},
            ],
            temperature=1.0,
            max_completion_tokens=max_tokens,
        )
        return resp.choices[0].message.content or ""

    @staticmethod
    def _gen_gemini(api_key: str, model: str, system_text: str, user_text: str, *,
                    temperature: float = 0.7, top_p: float = 0.95, top_k: int = 64, max_tokens: int = 2048) -> str:
        client = genai.Client(api_key=api_key)
        cfg = genai_types.GenerateContentConfig(
            system_instruction=system_text,
            temperature=temperature,
            top_p=top_p,
            top_k=top_k,
            max_output_tokens=max_tokens,
        )
        resp = client.models.generate_content(
            model=model,
            contents=user_text,
            config=cfg,
        )
        return getattr(resp, "text", None) or ""

    @staticmethod
    def _gen_xai_grok(api_key: str, model: str, system_text: str, user_text: str) -> str:
        url = "https://api.x.ai/v1/chat/completions"
        headers = {"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"}
        payload = {
            "model": model,
            "messages": [
                {"role": "system", "content": system_text},
                {"role": "user",   "content": user_text},
            ],
            "temperature": 0.7,
        }
        r = requests.post(url, headers=headers, data=json.dumps(payload), timeout=120)
        r.raise_for_status()
        data = r.json()
        return (data.get("choices", [{}])[0].get("message", {}).get("content")) or ""

    @staticmethod
    def _gen_deepseek(api_key: str, model: str, system_text: str, user_text: str) -> str:
        url = "https://api.deepseek.com/v1/chat/completions"
        headers = {"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"}

        combined_prompt = f"{system_text}\n\n{user_text}"
        
        payload = {
            "model": model,
            "messages": [
                {"role": "user", "content": combined_prompt},
            ],
        }

        r = requests.post(url, headers=headers, data=json.dumps(payload), timeout=300)
        if r.status_code >= 400:
            raise requests.HTTPError(f"{r.status_code} {r.reason}: {r.text}", response=r)
        data = r.json()
        return (data.get("choices", [{}])[0].get("message", {}).get("content")) or ""



    async def _dispatch_generate(self, *, user_id: str, model: str, system_text: str, user_text: str) -> str:
        provider = self._provider_from_model(model)
        api_key = await self._fetch_user_api_key(user_id=user_id, provider=provider)

        if provider == "openai":
            return await asyncio.to_thread(self._gen_openai, api_key, model, system_text, user_text)
        if provider == "gemini":
            return await asyncio.to_thread(self._gen_gemini, api_key, model, system_text, user_text)
        if provider == "xai":
            return await asyncio.to_thread(self._gen_xai_grok, api_key, model, system_text, user_text)
        if provider == "deepseek":
            return await asyncio.to_thread(self._gen_deepseek, api_key, model, system_text, user_text)

        raise ValueError(f"Unknown provider for model '{model}'")

    async def generate(
        self,
        *,
        actor_id: str,
        prompt_id: Optional[str] = None,
        prompt_body: Optional[str] = None,
        model_generate: str,
        model_check: str,
        source_file_id: Optional[str] = None,
        source_text: Optional[str] = None,
        is_harder: bool = False,
        system_preamble: Optional[str] = None,
        required_format: Optional[str] = None,
        output_rel_dir: Optional[str] = None,
        output_public: bool = False,
    ) -> Dict[str, Any]:

        if prompt_body:
            pass
        elif prompt_id:
            pr = await self._load_prompt(prompt_id)
            prompt_body = pr["body"]
        else:
            raise ValueError("Either prompt_id or prompt_body must be provided")

        if source_file_id and source_text:
            raise ValueError("Provide either source_file_id or source_text, not both.")
        if not source_file_id and not source_text:
            raise ValueError("Provide source_file_id or source_text.")

        input_file_row: Optional[Dict[str, Any]] = None
        if source_text and not source_file_id:
            input_filename = f"question_{int(time.time())}.txt"
            input_file_row = await self.files.upload_file(
                data=source_text.encode("utf-8"),
                filename=input_filename,
                rel_dir="",
                is_public=False,
                created_by=actor_id,
                actor_id=actor_id,
            )
            source_file_id = str(input_file_row["id"])

        if source_file_id and not source_text:
            src_text, src_basename = await self._read_example_file_text(source_file_id)
            source_type = "file"
        else:
            src_text = source_text or ""
            src_basename = "free_text"
            source_type = "text"

        system_text = self._compose_system_text(system_preamble, required_format)
        user_text   = self._compose_user_text(prompt_body=prompt_body, source_text=src_text, make_harder=is_harder)

        job_id = await self.db.create_generation_job(
            created_by=actor_id,
            source_type=source_type,
            source_file_id=source_file_id,
            source_text=None if source_file_id and not source_text else src_text,
            prompt_id=prompt_id,
            system_suffix=(system_preamble or self.SYSTEM_DEFAULT),
            is_harder=is_harder,
            model_generate=model_generate,
            model_check=model_check,
            actor_id=actor_id,
        )

        t0 = time.perf_counter()
        gen_text = await self._dispatch_generate(
            user_id=actor_id, model=model_generate, system_text=system_text, user_text=user_text
        )
        t1 = time.perf_counter()
        gen_duration_s = t1 - t0

        checker_from_db = await self.db.get_checker_instruction_for_user(actor_id)
        check_instruction = checker_from_db or (
            "Read the generated Q/A below. If anything is invalid or off-format, "
            "Just send back one word: Valid or Invalid. I do not want you to add anything else to the answer. Just one word as I asked."
        )
        checker_user = f"{check_instruction}\n\n--- GENERATED ---\n{gen_text}\n\n(Do not add explanations.)"
        print("Checker user prompt:", checker_user)

        t2 = time.perf_counter()
        final_text = await self._dispatch_generate(
            user_id=actor_id, model=model_check, system_text=system_text, user_text=checker_user
        )
        t3 = time.perf_counter()
        check_duration_s = t3 - t2
        total_duration_s = (t3 - t0)

        if not output_rel_dir:
            output_rel_dir = f"{OUTPUT_DIR}/{actor_id}/{_today_iso()}"

        base_name = src_basename.rsplit(".", 1)[0]
        out_filename = f"{base_name}_gen_checked_{int(time.time())}.txt"

        out_file_row = await self.files.upload_file(
            data=gen_text.encode("utf-8"),
            filename=out_filename,
            rel_dir=output_rel_dir,
            is_public=output_public,
            created_by=actor_id,
            actor_id=actor_id,
        )

        metrics = {
            "generator": {
                "model": model_generate,
                "provider": self._provider_from_model(model_generate),
                "duration_s": gen_duration_s,
            },
            "checker": {
                "model": model_check,
                "provider": self._provider_from_model(model_check),
                "duration_s": check_duration_s,
            },
            "timing": {
                "generate_s": gen_duration_s,
                "check_s": check_duration_s,
                "total_s": total_duration_s,
            },
            "output_file_id": str(out_file_row["id"]),
        }

        if input_file_row:
            metrics["input_file_id"] = str(input_file_row["id"])

        await self.db.complete_generation_job(
            job_id=job_id,
            output_rel_path=output_rel_dir,
            output_filename=out_file_row["filename"],
            metrics=metrics,
            actor_id=actor_id,
        )

        validation_lower = final_text.strip().lower()
        is_valid = "valid" in validation_lower and "invalid" not in validation_lower

        return {
            "job_id": job_id,
            "status": "completed",
            "output_rel_path": output_rel_dir,
            "output_filename": out_file_row["filename"],
            "file_record": out_file_row,
            "generated_text": gen_text,
            "validation_result": final_text,
            "is_valid": is_valid,
            "final_text": gen_text,
            "models": {
                "generate": {"provider": self._provider_from_model(model_generate), "model": model_generate},
                "check":    {"provider": self._provider_from_model(model_check),    "model": model_check},
            },
            "input_saved_file": input_file_row,
            "timing": {
                "generate_s": gen_duration_s,
                "check_s": check_duration_s,
                "total_s": total_duration_s,
            },
            }
