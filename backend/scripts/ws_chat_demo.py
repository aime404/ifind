"""Dev-only demo script for manual WebSocket chat testing.

Connects to the running iFind server, logs in as two test users,
obtains/creates a match and conversation between them, and exchanges
real-time messages and read receipts over WebSockets using the `websockets` library.

Usage:
    python scripts/ws_chat_demo.py [--url http://127.0.0.1:8000]
"""

import argparse
import asyncio
import json
import sys
from urllib.parse import urlparse

import httpx
import websockets


async def get_or_create_user(client: httpx.AsyncClient, email: str, password: str, name: str) -> str:
    """Log in or register user and return access token."""
    login_res = await client.post(
        "/api/auth/login",
        json={"email": email, "password": password},
    )
    if login_res.status_code == 200:
        return login_res.json()["access_token"]

    reg_res = await client.post(
        "/api/auth/register",
        json={"email": email, "password": password, "full_name": name},
    )
    if reg_res.status_code == 201:
        return reg_res.json()["access_token"]

    raise RuntimeError(f"Failed to obtain token for {email}: {reg_res.text}")


async def setup_conversation(base_url: str) -> tuple[str, str, str]:
    """Ensure two users and an active conversation exist. Returns (token1, token2, conversation_id)."""
    async with httpx.AsyncClient(base_url=base_url) as client:
        print("[1/4] Authenticating demo users...")
        token1 = await get_or_create_user(client, "alice.demo@example.com", "DemoPass123", "Alice Student")
        token2 = await get_or_create_user(client, "bob.demo@example.com", "DemoPass123", "Bob Staff")

        # Check existing conversations
        convos_res = await client.get(
            "/api/conversations",
            headers={"Authorization": f"Bearer {token1}"},
        )
        if convos_res.status_code == 200 and convos_res.json()["items"]:
            convo_id = convos_res.json()["items"][0]["id"]
            print(f"[2/4] Found existing conversation: {convo_id}")
            return token1, token2, convo_id

        print("[2/4] Creating matching reports to establish a conversation...")
        # Create lost report by User 1
        await client.post(
            "/api/reports",
            data={
                "type": "lost",
                "name": "Black Samsung Galaxy S24",
                "description": "Black Samsung Galaxy phone with cracked screen lost near library entrance",
                "category": "phone",
                "location": "Campus Library 2nd floor",
                "event_date": "2026-11-01",
            },
            headers={"Authorization": f"Bearer {token1}"},
        )

        # Create matching found report by User 2
        await client.post(
            "/api/reports",
            data={
                "type": "found",
                "name": "Black Samsung Galaxy S24",
                "description": "Found a black Samsung Galaxy phone with cracked screen at library entrance",
                "category": "phone",
                "location": "Campus Library 2nd floor",
                "event_date": "2026-11-01",
            },
            headers={"Authorization": f"Bearer {token2}"},
        )

        # Retrieve conversation from user 1's list
        convos_res = await client.get(
            "/api/conversations",
            headers={"Authorization": f"Bearer {token1}"},
        )
        items = convos_res.json().get("items", [])
        if not items:
            raise RuntimeError("Matching failed to create conversation automatically.")
        convo_id = items[0]["id"]
        print(f"[2/4] Created match and conversation: {convo_id}")
        return token1, token2, convo_id


async def run_chat_demo(base_http_url: str):
    """Connect two WebSockets and simulate live conversation."""
    parsed = urlparse(base_http_url)
    ws_scheme = "wss" if parsed.scheme == "https" else "ws"
    ws_base = f"{ws_scheme}://{parsed.netloc}"

    token1, token2, convo_id = await setup_conversation(base_http_url)

    url1 = f"{ws_base}/api/ws/chat/{convo_id}?token={token1}"
    url2 = f"{ws_base}/api/ws/chat/{convo_id}?token={token2}"

    print(f"[3/4] Connecting Alice and Bob to WebSocket chat {convo_id}...")

    async with websockets.connect(url1) as ws1, websockets.connect(url2) as ws2:
        print("[4/4] Connected! Exchanging messages in real-time...\n")

        # Alice sends message 1
        msg1_text = "Hi Bob! I think you found my Samsung Galaxy phone!"
        print(f"Alice -> Bob: '{msg1_text}'")
        await ws1.send(json.dumps({"type": "message", "body": msg1_text}))

        # Bob receives message 1
        bob_received = json.loads(await ws2.recv())
        print(f"Bob received: {bob_received['message']['body']}")

        # Bob sends read receipt
        print("Bob -> Alice: [READ RECEIPT]")
        await ws2.send(json.dumps({"type": "read"}))

        # Alice receives read receipt
        alice_received_receipt = json.loads(await ws1.recv())
        print(f"Alice received: Read receipt confirmed at {alice_received_receipt.get('read_at')}")

        # Bob replies
        msg2_text = "Yes, it has a cracked screen on the top corner. Where can we meet?"
        print(f"\nBob -> Alice: '{msg2_text}'")
        await ws2.send(json.dumps({"type": "message", "body": msg2_text}))

        # Alice receives reply
        alice_received = json.loads(await ws1.recv())
        print(f"Alice received: {alice_received['message']['body']}")

        print("\n=== WebSocket Chat Demo Succeeded! All messages & receipts delivered ===")


def main():
    parser = argparse.ArgumentParser(description="iFind WebSocket Chat Demo")
    parser.add_argument("--url", default="http://127.0.0.1:8000", help="iFind API server base URL")
    args = parser.parse_args()

    try:
        asyncio.run(run_chat_demo(args.url.rstrip("/")))
    except Exception as e:
        print(f"Error running chat demo: {e}", file=sys.stderr)
        sys.exit(1)


if __name__ == "__main__":
    main()
