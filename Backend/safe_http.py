"""HTTP client for user-supplied URLs.

The peer address is checked after connecting and before any bytes are sent, so
redirects and DNS rebinding can't be used to reach private services.
"""
import ipaddress

import requests
from requests.adapters import HTTPAdapter
from urllib3.connection import HTTPConnection, HTTPSConnection
from urllib3.connectionpool import HTTPConnectionPool, HTTPSConnectionPool

from errors import ExtractionError, TemporaryError

HEADERS = {"User-Agent": "Mozilla/5.0 (compatible; SecondBrainBot/2.0)"}
NAT64 = ipaddress.ip_network("64:ff9b::/96")


class BlockedAddress(Exception):
    pass


def is_public_address(address: str) -> bool:
    ip = ipaddress.ip_address(address.split("%")[0])
    if ip.version == 6:
        if ip.ipv4_mapped:
            ip = ip.ipv4_mapped
        elif ip.sixtofour:
            ip = ip.sixtofour
        elif ip in NAT64:
            ip = ipaddress.IPv4Address(int(ip) & 0xFFFFFFFF)
    return ip.is_global and not ip.is_multicast


class _PublicOnly:
    def _new_conn(self):
        sock = super()._new_conn()
        address = sock.getpeername()[0]
        if not is_public_address(address):
            sock.close()
            raise BlockedAddress(address)
        return sock


class _SafeHTTPConnection(_PublicOnly, HTTPConnection):
    pass


class _SafeHTTPSConnection(_PublicOnly, HTTPSConnection):
    pass


class _SafeHTTPPool(HTTPConnectionPool):
    ConnectionCls = _SafeHTTPConnection


class _SafeHTTPSPool(HTTPSConnectionPool):
    ConnectionCls = _SafeHTTPSConnection


class _SafeAdapter(HTTPAdapter):
    def init_poolmanager(self, *args, **kwargs):
        super().init_poolmanager(*args, **kwargs)
        self.poolmanager.pool_classes_by_scheme = {
            "http": _SafeHTTPPool,
            "https": _SafeHTTPSPool,
        }


def _session() -> requests.Session:
    session = requests.Session()
    # An environment proxy would connect on our behalf and defeat the check.
    session.trust_env = False
    session.max_redirects = 5
    session.mount("http://", _SafeAdapter())
    session.mount("https://", _SafeAdapter())
    return session


def download(url: str, sink, max_bytes: int, timeout: int = 15) -> requests.Response:
    """Stream `url` into the file-like `sink` and return the response headers."""
    try:
        with _session() as session, session.get(
            url, headers=HEADERS, timeout=timeout, stream=True
        ) as resp:
            if resp.status_code == 429 or resp.status_code >= 500:
                raise TemporaryError(f"The site returned HTTP {resp.status_code}")
            if resp.status_code >= 400:
                raise ExtractionError(f"The site returned HTTP {resp.status_code}")
            total = 0
            for chunk in resp.iter_content(64 * 1024):
                total += len(chunk)
                if total > max_bytes:
                    raise ExtractionError("The page or file is too large")
                sink.write(chunk)
            return resp
    except BlockedAddress:
        raise ExtractionError("This URL points to a private network address")
    except (requests.exceptions.InvalidURL, requests.exceptions.InvalidSchema,
            requests.exceptions.MissingSchema, requests.exceptions.TooManyRedirects) as e:
        raise ExtractionError("The URL is not valid") from e
    except requests.RequestException as e:
        raise TemporaryError("Could not reach the site") from e
