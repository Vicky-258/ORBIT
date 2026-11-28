"""
Dynamic Synthesizer for Novel / Unseen Domains.

Uses Cloudflare Workers AI or Groq LLM (when credentials are present) to dynamically analyze
completely novel system ideas and extract the primary architectural pivot question
along with 3 mutually exclusive options. If LLM is unreachable or disabled,
it gracefully falls back to structured domain decomposition.
"""
import os
import json
import logging
import urllib.request
from typing import Optional, Dict, Any

from orbit.followup.registry import (
    RequirementDefinition,
    RequirementOption,
    RequirementDataType,
)

logger = logging.getLogger("orbit.followup.synthesizer")


SYSTEM_SYNTHESIS_PROMPT = """You are an expert distributed systems software architect.
The user is describing a novel or niche system idea that requires an architectural recommendation.
Your task is to identify the SINGLE most critical technical trade-off or architectural pivot point that determines the backend design (e.g. storage engine, messaging paradigm, consistency model, or scaling bottleneck).

You must respond with valid JSON strictly conforming to this structure:
{
  "domain_id": "<concise_snake_case_domain_name>",
  "requirement_id": "<concise_snake_case_pivot_name>",
  "clarification_prompt": "<Clear, professional question asking user to choose between architectural patterns>",
  "description": "<1 sentence explaining why this trade-off impacts infrastructure>",
  "options": [
    {
      "id": "<snake_case_opt_1>",
      "label": "<Option title with technical characteristic>",
      "description": "<1 sentence explanation of operational model>",
      "architectural_impact": "<Technologies & capacity implications>",
      "is_recommended": true,
      "inferred_values": {
        "qps": 500,
        "p95_sla_ms": 50,
        "read_ratio": 0.85,
        "write_ratio": 0.15,
        "budget_usd": 250
      }
    },
    {
      "id": "<snake_case_opt_2>",
      "label": "<Option title with technical characteristic>",
      "description": "<1 sentence explanation of operational model>",
      "architectural_impact": "<Technologies & capacity implications>",
      "is_recommended": false,
      "inferred_values": {
        "qps": 2000,
        "p95_sla_ms": 100,
        "read_ratio": 0.50,
        "write_ratio": 0.50,
        "budget_usd": 500
      }
    },
    {
      "id": "<snake_case_opt_3>",
      "label": "<Option title with technical characteristic>",
      "description": "<1 sentence explanation of operational model>",
      "architectural_impact": "<Technologies & capacity implications>",
      "is_recommended": false,
      "inferred_values": {
        "qps": 100,
        "p95_sla_ms": 250,
        "read_ratio": 0.90,
        "write_ratio": 0.10,
        "budget_usd": 150
      }
    }
  ]
}
"""


class DynamicDomainSynthesizer:
    """
    Synthesizes brand-new architectural requirement schemas for unseen user prompts.
    """

    def __init__(self):
        self._load_env_credentials()

    def _load_env_credentials(self):
        # Read from environment or local .env
        self.groq_api_key = os.getenv("GROQ_API_KEY")
        self.cf_api_token = os.getenv("CF_API_KEY") or os.getenv("CF_API_TOKEN")
        self.cf_account_id = os.getenv("CF_ACCOUNT_ID")

        if not self.groq_api_key or not self.cf_api_token:
            env_file = os.path.join(os.getcwd(), ".env")
            if os.path.isfile(env_file):
                try:
                    with open(env_file) as f:
                        for line in f:
                            line = line.strip()
                            if line and not line.startswith("#") and "=" in line:
                                k, v = line.split("=", 1)
                                k = k.strip()
                                v = v.strip().strip("'\"")
                                if k == "GROQ_API_KEY" and not self.groq_api_key:
                                    self.groq_api_key = v
                                elif k in ("CF_API_KEY", "CF_API_TOKEN") and not self.cf_api_token:
                                    self.cf_api_token = v
                                elif k == "CF_ACCOUNT_ID" and not self.cf_account_id:
                                    self.cf_account_id = v
                except Exception as e:
                    logger.warning(f"Could not read .env: {e}")

    def synthesize_requirement(self, prompt: str) -> Optional[RequirementDefinition]:
        """
        Attempts to call fast LLM endpoint to generate a tailored RequirementDefinition.
        Returns None if credentials not available or call fails, allowing deterministic fallback.
        """
        data = None

        # 1. Try Groq (ultra-low latency Llama/Qwen)
        if self.groq_api_key:
            data = self._call_groq(prompt)

        # 2. Try Cloudflare Workers AI if Groq wasn't used or failed
        if not data and self.cf_api_token and self.cf_account_id:
            data = self._call_cloudflare(prompt)

        if not data:
            return None

        try:
            options = []
            for opt in data.get("options", []):
                options.append(RequirementOption(
                    id=opt.get("id", "opt"),
                    label=opt.get("label", "Option"),
                    description=opt.get("description"),
                    architectural_impact=opt.get("architectural_impact"),
                    is_recommended=opt.get("is_recommended", False),
                    inferred_values=opt.get("inferred_values", {})
                ))

            return RequirementDefinition(
                id=data.get("requirement_id", f"dynamic_{abs(hash(prompt)) % 10000}"),
                label=data.get("requirement_id", "Architectural Pivot").replace("_", " ").title(),
                description=data.get("description", "Dynamic architectural trade-off."),
                data_type=RequirementDataType.SINGLE_CHOICE,
                domain=data.get("domain_id", "dynamic_domain"),
                is_required=True,
                priority=1,
                clarification_prompt=data.get("clarification_prompt", "Which architectural approach fits your requirements?"),
                options=options
            )
        except Exception as e:
            logger.error(f"Error parsing synthesized requirement: {e}")
            return None

    def _call_groq(self, prompt: str) -> Optional[Dict[str, Any]]:
        try:
            req_data = {
                "model": "qwen/qwen3.8-27b",
                "messages": [
                    {"role": "system", "content": SYSTEM_SYNTHESIS_PROMPT},
                    {"role": "user", "content": f"User system concept:\n{prompt}"}
                ],
                "response_format": {"type": "json_object"},
                "temperature": 0.2,
                "max_tokens": 600
            }

            req = urllib.request.Request(
                "https://api.groq.com/openai/v1/chat/completions",
                headers={
                    "Authorization": f"Bearer {self.groq_api_key}",
                    "Content-Type": "application/json",
                    "User-Agent": "ORBIT/1.0 (ArchEngine)"
                },
                data=json.dumps(req_data).encode("utf-8")
            )

            with urllib.request.urlopen(req, timeout=5) as resp:
                resp_json = json.loads(resp.read().decode("utf-8"))
                content = resp_json["choices"][0]["message"]["content"]
                return json.loads(content)
        except Exception as e:
            logger.warning(f"Groq dynamic synthesis failed: {e}")
            return None

    def _call_cloudflare(self, prompt: str) -> Optional[Dict[str, Any]]:
        try:
            url = f"https://api.cloudflare.com/client/v4/accounts/{self.cf_account_id}/ai/run/@cf/meta/llama-3.1-8b-instruct"
            req_data = {
                "messages": [
                    {"role": "system", "content": SYSTEM_SYNTHESIS_PROMPT},
                    {"role": "user", "content": f"User system concept:\n{prompt}"}
                ]
            }

            req = urllib.request.Request(
                url,
                headers={
                    "Authorization": f"Bearer {self.cf_api_token}",
                    "Content-Type": "application/json"
                },
                data=json.dumps(req_data).encode("utf-8")
            )

            with urllib.request.urlopen(req, timeout=5) as resp:
                resp_json = json.loads(resp.read().decode("utf-8"))
                response_text = resp_json.get("result", {}).get("response", "")
                return json.loads(response_text)
        except Exception as e:
            logger.warning(f"Cloudflare Workers AI dynamic synthesis failed: {e}")
            return None
