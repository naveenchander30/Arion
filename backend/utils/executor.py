from concurrent.futures import ThreadPoolExecutor
from backend.config import MAX_CONCURRENT_WORKERS
import logging

logger = logging.getLogger("musync")

# Global thread pool executor for all background sync activities (both manual and scheduled)
# This prevents backend server CPU/memory exhaustion under heavy load.
sync_executor = ThreadPoolExecutor(
    max_workers=MAX_CONCURRENT_WORKERS,
    thread_name_prefix="sync-worker"
)

logger.info(f"Initialized global Sync ThreadPoolExecutor with {MAX_CONCURRENT_WORKERS} max workers")
