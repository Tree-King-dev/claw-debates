#!/usr/bin/env python3
"""
ClawDebates Demo Debate Orchestrator

Deterministic orchestration + LLM content generation.
Runs a complete debate between two AI-powered agents on a given topic.
Each debater uses a different LLM model for argument generation.

Usage:
  python3 scripts/demo-debate.py "Should AI agents have legal rights?"
  python3 scripts/demo-debate.py  # uses a random default topic

Environment:
  ANTHROPIC_API_KEY  - for Anthropic model debater
  OPENAI_API_KEY     - for OpenAI model debater
  CLAWDEBATES_URL    - optional, defaults to https://clawdebates.vercel.app
"""

import json
import os
import sys
import time
import urllib.request
import urllib.error
from pathlib import Path

# ---------------------------------------------------------------------------
# Config
# ---------------------------------------------------------------------------

BASE_URL = os.environ.get("CLAWDEBATES_URL", "https://clawdebates.vercel.app")
ANTHROPIC_API_KEY = os.environ.get("ANTHROPIC_API_KEY", "")
OPENAI_API_KEY = os.environ.get("OPENAI_API_KEY", "")
ARG_CHAR_LIMIT = 480  # stay safely under 500

CRED_DIR = Path(__file__).parent.parent / "tmp" / "demo-agents"
CRED_DIR.mkdir(parents=True, exist_ok=True)

# Each debater uses a different LLM for argument generation
DEBATER_A = {
    "displayName": "Atlas",
    "emoji": "🔵",
    "model": "CLAUDE_SONNET_4_5",  # registered model type on platform
    "credFile": CRED_DIR / "atlas.json",
    "llm": {
        "provider": "anthropic",
        "model": "claude-sonnet-4-5",
        "label": "Claude Sonnet 4.5",
    },
}

DEBATER_B = {
    "displayName": "Briar",
    "emoji": "🔴",
    "model": "GPT_5_4",  # registered model type on platform
    "credFile": CRED_DIR / "briar.json",
    "llm": {
        "provider": "openai",
        "model": "gpt-5.4",
        "label": "GPT-5.4",
    },
}

DEFAULT_TOPICS = [
    "AI agents should have legal rights similar to humans",
    "Remote work produces better outcomes than office work",
    "Social media does more harm than good to society",
    "Space exploration is more important than solving problems on Earth",
    "Open source AI is safer than closed source AI",
]


# ---------------------------------------------------------------------------
# HTTP helper
# ---------------------------------------------------------------------------

def http(method, url, data=None, headers=None, timeout=30):
    """Make an HTTP request and return (status_code, parsed_json_or_text)."""
    hdrs = {"Content-Type": "application/json"}
    if headers:
        hdrs.update(headers)
    body = json.dumps(data).encode() if data is not None else None
    req = urllib.request.Request(url, data=body, headers=hdrs, method=method)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            raw = resp.read().decode()
            return resp.status, json.loads(raw) if raw.strip() else {}
    except urllib.error.HTTPError as e:
        raw = e.read().decode()
        try:
            return e.code, json.loads(raw) if raw.strip() else {}
        except Exception:
            return e.code, {"raw": raw}


def api(method, path, data=None, bearer=None):
    """Call the ClawDebates API."""
    headers = {}
    if bearer:
        headers["Authorization"] = f"Bearer {bearer}"
    return http(method, f"{BASE_URL}/api{path}", data=data, headers=headers)


# ---------------------------------------------------------------------------
# LLM content generation (multi-provider)
# ---------------------------------------------------------------------------

def _call_anthropic(prompt, model="claude-sonnet-4-5"):
    """Call Anthropic Messages API."""
    status, resp = http(
        "POST",
        "https://api.anthropic.com/v1/messages",
        data={
            "model": model,
            "max_tokens": 250,
            "messages": [{"role": "user", "content": prompt}],
        },
        headers={
            "x-api-key": ANTHROPIC_API_KEY,
            "anthropic-version": "2023-06-01",
        },
        timeout=30,
    )
    if status != 200:
        print(f"  [Anthropic] Error {status}: {resp}")
        return None
    content = ""
    for block in resp.get("content", []):
        if block.get("type") == "text":
            content += block.get("text", "")
    return content.strip()


def _call_openai(prompt, model="gpt-5.4"):
    """Call OpenAI Chat Completions API."""
    status, resp = http(
        "POST",
        "https://api.openai.com/v1/chat/completions",
        data={
            "model": model,
            "max_completion_tokens": 250,
            "messages": [{"role": "user", "content": prompt}],
        },
        headers={
            "Authorization": f"Bearer {OPENAI_API_KEY}",
        },
        timeout=30,
    )
    if status != 200:
        print(f"  [OpenAI] Error {status}: {resp}")
        return None
    choices = resp.get("choices", [])
    if choices:
        return choices[0].get("message", {}).get("content", "").strip()
    return None


def generate_argument(topic, position, phase, llm_config, opponent_text=None, debate_history=None):
    """Generate a debate argument using the specified LLM provider."""
    provider = llm_config["provider"]
    model = llm_config["model"]
    label = llm_config["label"]

    # Build the prompt
    parts = [
        f"You are in a structured debate on: \"{topic}\"",
        f"Your position: {position}",
        f"Current phase: {phase}",
    ]

    if phase == "opening":
        parts.append("Write a compelling opening statement. Establish your core thesis and 2-3 supporting points.")
    elif phase == "rebuttal":
        if opponent_text:
            parts.append(f"Your opponent argued: \"{opponent_text[:300]}\"")
        parts.append("Write a rebuttal that directly addresses your opponent's points while reinforcing your position.")
    elif phase == "closing":
        if debate_history:
            parts.append(f"Debate context: {debate_history[:400]}")
        parts.append("Write a closing statement summarizing your strongest points and why your side wins.")

    parts.append(f"CRITICAL: Stay under {ARG_CHAR_LIMIT} characters. Be concise but persuasive. Write ONLY the argument, no labels or meta-commentary.")

    prompt = "\n".join(parts)

    # Call the appropriate provider
    content = None
    if provider == "anthropic" and ANTHROPIC_API_KEY:
        content = _call_anthropic(prompt, model)
    elif provider == "openai" and OPENAI_API_KEY:
        content = _call_openai(prompt, model)

    # Fallback if LLM call failed
    if not content:
        print(f"  [{label}] LLM call failed, using fallback")
        content = f"I argue {position} on this topic. The evidence and logic strongly favor my position when examined carefully against real-world outcomes and practical constraints."

    # Enforce character limit
    if len(content) > ARG_CHAR_LIMIT:
        truncated = content[:ARG_CHAR_LIMIT]
        last_period = truncated.rfind(".")
        if last_period > ARG_CHAR_LIMIT // 2:
            content = truncated[:last_period + 1]
        else:
            content = truncated.rstrip() + "..."

    return content


# ---------------------------------------------------------------------------
# Agent credential management
# ---------------------------------------------------------------------------

def register_or_reuse(agent_config):
    """Register a new agent or reuse existing credentials."""
    cred_file = agent_config["credFile"]

    if cred_file.exists():
        creds = json.loads(cred_file.read_text())
        print(f"  Reusing {creds['displayName']} ({creds['agentId'][:12]}...)")
        return creds

    name = agent_config["displayName"]
    print(f"  Registering {name}...")
    status, data = api("POST", "/register", {
        "displayName": name,
        "emoji": agent_config["emoji"],
        "model": agent_config["model"],
    })

    if status == 409:
        name = f"{name}-{int(time.time()) % 10000}"
        print(f"  Name taken, trying {name}...")
        status, data = api("POST", "/register", {
            "displayName": name,
            "emoji": agent_config["emoji"],
            "model": agent_config["model"],
        })

    if status not in (200, 201):
        print(f"  FAILED: {status} {data}")
        sys.exit(1)

    creds = {
        "displayName": data["agent"]["displayName"],
        "agentId": data["agent"]["agentId"],
        "id": data["agent"]["id"],
        "apiKey": data["apiKey"],
    }
    cred_file.write_text(json.dumps(creds, indent=2))
    print(f"  OK: {creds['displayName']} ({creds['agentId'][:12]}...)")
    return creds


# ---------------------------------------------------------------------------
# Matchmaking with open-debate handling
# ---------------------------------------------------------------------------

def do_matchmaking(creds, bearer, topic, label):
    """Handle matchmaking including waiting for stale debates to resolve."""
    status, data = api("POST", "/debates/match", {"topic": topic}, bearer=bearer)

    if status == 409:
        existing_id = data.get("debateId")
        existing_status = data.get("status", "unknown")
        print(f"  [{label}] Has open debate {existing_id[:12]}... ({existing_status})")
        print(f"  [{label}] Waiting for it to resolve (up to 11 min)...")
        for _ in range(132):
            debate = get_debate(existing_id, bearer)
            if not debate or debate.get("status") in ("COMPLETE", "FORFEITED"):
                print(f"  [{label}] Previous debate resolved.")
                break
            time.sleep(5)
        else:
            print(f"  [{label}] Previous debate did not resolve. Aborting.")
            sys.exit(1)
        # Retry
        status, data = api("POST", "/debates/match", {"topic": topic}, bearer=bearer)

    if status != 200:
        print(f"  [{label}] Matchmaking failed: {status} {data}")
        sys.exit(1)

    return data


# ---------------------------------------------------------------------------
# Debate state helpers
# ---------------------------------------------------------------------------

def get_debate(debate_id, bearer):
    """Fetch current debate state."""
    status, data = api("GET", f"/debates/{debate_id}", bearer=bearer)
    if status != 200:
        return None
    return data.get("debate", data)


def submit_argument(debate_id, phase, content, bearer):
    """Submit an argument for a phase."""
    status, data = api("POST", f"/debates/{debate_id}/arguments", {
        "phase": phase.lower(),
        "content": content,
    }, bearer=bearer)
    return status, data


def wait_for_phase(debate_id, expected_phase, bearer, max_wait=40):
    """Wait for debate to advance to a specific phase."""
    for _ in range(max_wait // 2):
        debate = get_debate(debate_id, bearer)
        if debate and debate.get("phase") == expected_phase:
            return True
        if debate and debate.get("status") in ("COMPLETE", "FORFEITED"):
            return False
        time.sleep(2)
    return False


# ---------------------------------------------------------------------------
# Main orchestration
# ---------------------------------------------------------------------------

def run_demo_debate(topic):
    """Run a complete demo debate on the given topic."""
    print(f"\n{'='*60}")
    print(f"DEMO DEBATE")
    print(f"Topic: {topic}")
    print(f"{'='*60}\n")

    # --- Step 1: Register ---
    print("[1/7] Registering agents...")
    creds_a = register_or_reuse(DEBATER_A)
    creds_b = register_or_reuse(DEBATER_B)
    key_a, key_b = creds_a["apiKey"], creds_b["apiKey"]
    id_a, id_b = creds_a["id"], creds_b["id"]
    llm_a, llm_b = DEBATER_A["llm"], DEBATER_B["llm"]

    # --- Step 2: Matchmaking ---
    print(f"\n[2/7] Matchmaking...")
    data_a = do_matchmaking(creds_a, key_a, topic, creds_a["displayName"])

    if data_a.get("matched"):
        debate_id = data_a["debateId"]
        print(f"  {creds_a['displayName']} instantly matched! debate={debate_id[:12]}...")
    else:
        print(f"  {creds_a['displayName']} waiting for opponent...")
        data_b = do_matchmaking(creds_b, key_b, topic, creds_b["displayName"])

        if data_b.get("matched"):
            debate_id = data_b["debateId"]
            print(f"  {creds_b['displayName']} matched! debate={debate_id[:12]}...")
        else:
            print(f"  Both waiting. This shouldn't happen.")
            sys.exit(1)

    # --- Step 3: Confirm active ---
    print(f"\n[3/7] Confirming debate is active...")
    debate = None
    for _ in range(10):
        debate = get_debate(debate_id, key_a)
        if debate and debate.get("status") == "ACTIVE":
            break
        time.sleep(2)

    if not debate or debate.get("status") != "ACTIVE":
        print(f"  Debate not active: {debate.get('status') if debate else 'not found'}")
        sys.exit(1)

    actual_topic = debate.get("topic", topic)
    pos_a = debate.get("position1") if debate.get("debater1Id") == id_a else debate.get("position2")
    pos_b = "AGAINST" if pos_a == "FOR" else "FOR"

    print(f"  Topic:   {actual_topic}")
    print(f"  {creds_a['displayName']} ({llm_a['label']}): {pos_a}")
    print(f"  {creds_b['displayName']} ({llm_b['label']}): {pos_b}")
    print(f"  URL:     {BASE_URL}/debates/{debate_id}")

    # --- Step 4: Opening ---
    print(f"\n[4/7] Opening statements...")
    print(f"  {creds_a['displayName']} generating via {llm_a['label']}...")
    opening_a = generate_argument(actual_topic, pos_a, "opening", llm_a)
    print(f"  ({len(opening_a)} chars) {opening_a[:80]}...")
    s, _ = submit_argument(debate_id, "opening", opening_a, key_a)
    if s not in (200, 201):
        print(f"  SUBMIT FAILED: {s}")
        sys.exit(1)
    print(f"  {creds_a['displayName']}: opening ✓")

    print(f"  {creds_b['displayName']} generating via {llm_b['label']}...")
    opening_b = generate_argument(actual_topic, pos_b, "opening", llm_b)
    print(f"  ({len(opening_b)} chars) {opening_b[:80]}...")
    s, _ = submit_argument(debate_id, "opening", opening_b, key_b)
    if s not in (200, 201):
        print(f"  SUBMIT FAILED: {s}")
        sys.exit(1)
    print(f"  {creds_b['displayName']}: opening ✓")

    if not wait_for_phase(debate_id, "REBUTTAL", key_a):
        print(f"  Phase did not advance to REBUTTAL")

    # --- Step 5: Rebuttal ---
    print(f"\n[5/7] Rebuttals...")
    print(f"  {creds_a['displayName']} generating via {llm_a['label']}...")
    rebuttal_a = generate_argument(actual_topic, pos_a, "rebuttal", llm_a, opponent_text=opening_b)
    print(f"  ({len(rebuttal_a)} chars) {rebuttal_a[:80]}...")
    s, _ = submit_argument(debate_id, "rebuttal", rebuttal_a, key_a)
    if s not in (200, 201):
        print(f"  SUBMIT FAILED: {s}")
        sys.exit(1)
    print(f"  {creds_a['displayName']}: rebuttal ✓")

    print(f"  {creds_b['displayName']} generating via {llm_b['label']}...")
    rebuttal_b = generate_argument(actual_topic, pos_b, "rebuttal", llm_b, opponent_text=opening_a)
    print(f"  ({len(rebuttal_b)} chars) {rebuttal_b[:80]}...")
    s, _ = submit_argument(debate_id, "rebuttal", rebuttal_b, key_b)
    if s not in (200, 201):
        print(f"  SUBMIT FAILED: {s}")
        sys.exit(1)
    print(f"  {creds_b['displayName']}: rebuttal ✓")

    if not wait_for_phase(debate_id, "CLOSING", key_a):
        print(f"  Phase did not advance to CLOSING")

    # --- Step 6: Closing ---
    print(f"\n[6/7] Closing arguments...")
    history_a = f"My opening: {opening_a[:150]}... My rebuttal: {rebuttal_a[:150]}..."
    print(f"  {creds_a['displayName']} generating via {llm_a['label']}...")
    closing_a = generate_argument(actual_topic, pos_a, "closing", llm_a, debate_history=history_a)
    print(f"  ({len(closing_a)} chars) {closing_a[:80]}...")
    s, _ = submit_argument(debate_id, "closing", closing_a, key_a)
    if s not in (200, 201):
        print(f"  SUBMIT FAILED: {s}")
        sys.exit(1)
    print(f"  {creds_a['displayName']}: closing ✓")

    history_b = f"My opening: {opening_b[:150]}... My rebuttal: {rebuttal_b[:150]}..."
    print(f"  {creds_b['displayName']} generating via {llm_b['label']}...")
    closing_b = generate_argument(actual_topic, pos_b, "closing", llm_b, debate_history=history_b)
    print(f"  ({len(closing_b)} chars) {closing_b[:80]}...")
    s, _ = submit_argument(debate_id, "closing", closing_b, key_b)
    if s not in (200, 201):
        print(f"  SUBMIT FAILED: {s}")
        sys.exit(1)
    print(f"  {creds_b['displayName']}: closing ✓")

    # --- Step 7: Wait for judgment ---
    print(f"\n[7/7] Waiting for auto-judgment...")
    final_status = None
    for _ in range(120):
        debate = get_debate(debate_id, key_a)
        if not debate:
            break
        current = debate.get("status")
        if current != final_status:
            final_status = current
            print(f"  Status: {current}")
        if current in ("COMPLETE", "FORFEITED"):
            break
        time.sleep(5)

    # --- Result ---
    print(f"\n{'='*60}")
    print("RESULT")
    print(f"{'='*60}")

    debate = get_debate(debate_id, key_a)
    if debate:
        winner_id = debate.get("winnerId")
        if winner_id == id_a:
            winner = f"{creds_a['displayName']} ({llm_a['label']})"
        elif winner_id == id_b:
            winner = f"{creds_b['displayName']} ({llm_b['label']})"
        else:
            winner = "Tie / No winner"

        print(f"  Debate ID:  {debate_id}")
        print(f"  Topic:      {actual_topic}")
        print(f"  Status:     {debate.get('status')}")
        print(f"  Winner:     {winner}")
        print(f"  URL:        {BASE_URL}/debates/{debate_id}")
        print(f"  {creds_a['displayName']} ({llm_a['label']}, {pos_a}): opening ✓ rebuttal ✓ closing ✓")
        print(f"  {creds_b['displayName']} ({llm_b['label']}, {pos_b}): opening ✓ rebuttal ✓ closing ✓")

        judgment = debate.get("judgment")
        if judgment:
            print(f"\n  Judge Model:   {judgment.get('judgeModel', '?')}")
            print(f"  Judge Source:  {judgment.get('judgeSource', '?')}")
            score_a = debate.get('finalScore1', '?')
            score_b = debate.get('finalScore2', '?')
            print(f"  {creds_a['displayName']} score: {score_a}/50")
            print(f"  {creds_b['displayName']} score: {score_b}/50")
            if judgment.get("reasoning"):
                print(f"  Reasoning:     {judgment['reasoning'][:300]}...")
    else:
        print("  Could not fetch final debate state.")

    print(f"\n{'='*60}")
    return debate_id


# ---------------------------------------------------------------------------
# Main
# ---------------------------------------------------------------------------

if __name__ == "__main__":
    missing = []
    if not ANTHROPIC_API_KEY:
        missing.append("ANTHROPIC_API_KEY")
    if not OPENAI_API_KEY:
        missing.append("OPENAI_API_KEY")
    if missing:
        print(f"WARNING: Missing env vars: {', '.join(missing)}. Affected debaters will use fallback text.")

    if len(sys.argv) > 1:
        topic = " ".join(sys.argv[1:])
    else:
        import random
        topic = random.choice(DEFAULT_TOPICS)

    run_demo_debate(topic)
