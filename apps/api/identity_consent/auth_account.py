"""Delete the student's Supabase Auth account when they delete their data (US-18, "erase everything").

Needs SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (server only, never in the browser). Without them,
nothing is called and the student's rows are still erased. Best effort: the data erase has already
committed; a failure here is logged without any personal data and does not fail the request.
After this, the account's refresh tokens no longer work; an access token that has not expired yet
(at most about an hour) can still sign in once and gets a fresh, empty student.
"""

import logging
import os

import httpx

log = logging.getLogger(__name__)


def delete_auth_user(auth_user_id: str) -> bool:
    url, key = os.environ.get("SUPABASE_URL", "").rstrip("/"), os.environ.get("SUPABASE_SERVICE_ROLE_KEY", "")
    if not url or not key:
        return False
    try:
        r = httpx.delete(f"{url}/auth/v1/admin/users/{auth_user_id}",
                         headers={"apikey": key, "Authorization": f"Bearer {key}"}, timeout=10)
        if r.status_code in (200, 204, 404):  # 404: already gone
            return True
        log.warning("auth account delete failed: HTTP %s", r.status_code)
    except httpx.HTTPError as e:
        log.warning("auth account delete failed: %s", type(e).__name__)
    return False
