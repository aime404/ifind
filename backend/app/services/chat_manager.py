"""WebSocket connection manager and rate limiter for real-time chat."""

import asyncio
import logging
import time
from collections import defaultdict, deque
from typing import Any
from uuid import UUID

from fastapi import WebSocket

logger = logging.getLogger("ifind.chat")


class WebSocketRateLimiter:
    """In-memory sliding window rate limiter for WebSocket message sending.

    Default: maximum 5 messages per 3 seconds per user.
    """

    def __init__(self, max_messages: int = 5, window_seconds: float = 3.0):
        self.max_messages = max_messages
        self.window_seconds = window_seconds
        self._user_timestamps: dict[UUID, deque[float]] = defaultdict(deque)

    def is_rate_limited(self, user_id: UUID) -> bool:
        """Return True if user exceeded rate limit, otherwise record event and return False."""
        now = time.monotonic()
        timestamps = self._user_timestamps[user_id]

        # Purge timestamps outside the sliding window
        while timestamps and (now - timestamps[0]) > self.window_seconds:
            timestamps.popleft()

        if len(timestamps) >= self.max_messages:
            return True

        timestamps.append(now)
        return False

    def reset_for_user(self, user_id: UUID) -> None:
        """Reset rate limiter state for a specific user (useful in tests)."""
        self._user_timestamps.pop(user_id, None)

    def reset_all(self) -> None:
        """Reset rate limiter state completely."""
        self._user_timestamps.clear()


class ConnectionManager:
    """Manages active WebSocket connections grouped by conversation."""

    def __init__(self):
        # conversation_id -> {user_id: WebSocket}
        self.active_connections: dict[UUID, dict[UUID, WebSocket]] = defaultdict(dict)
        self._lock = asyncio.Lock()

    async def connect(
        self,
        conversation_id: UUID,
        user_id: UUID,
        websocket: WebSocket,
        *,
        accept: bool = True,
    ) -> None:
        """Register active WebSocket connection (optionally accepting handshake first)."""
        if accept:
            await websocket.accept()
        async with self._lock:
            self.active_connections[conversation_id][user_id] = websocket
        logger.debug("User %s connected to conversation %s", user_id, conversation_id)

    async def disconnect(self, conversation_id: UUID, user_id: UUID) -> None:
        """Remove WebSocket connection on disconnect."""
        async with self._lock:
            if conversation_id in self.active_connections:
                self.active_connections[conversation_id].pop(user_id, None)
                if not self.active_connections[conversation_id]:
                    del self.active_connections[conversation_id]
        logger.debug("User %s disconnected from conversation %s", user_id, conversation_id)

    def is_user_connected_to_conversation(self, user_id: UUID, conversation_id: UUID) -> bool:
        """Check if a specific user currently has an active WebSocket connection to a conversation."""
        convo_conns = self.active_connections.get(conversation_id, {})
        return user_id in convo_conns

    async def send_personal_message(self, data: dict[str, Any], websocket: WebSocket) -> None:
        """Send JSON message to a single WebSocket client."""
        try:
            await websocket.send_json(data)
        except Exception as e:
            logger.warning("Failed to send personal WS message: %s", e)

    async def broadcast_to_conversation(
        self,
        conversation_id: UUID,
        data: dict[str, Any],
        exclude_user_id: UUID | None = None,
    ) -> None:
        """Broadcast JSON message to all active participants in a conversation."""
        async with self._lock:
            conns = list(self.active_connections.get(conversation_id, {}).items())

        for uid, ws in conns:
            if exclude_user_id and uid == exclude_user_id:
                continue
            try:
                await ws.send_json(data)
            except Exception as e:
                logger.warning("Failed to broadcast WS message to user %s: %s", uid, e)


# Global singletons
chat_manager = ConnectionManager()
chat_rate_limiter = WebSocketRateLimiter()
