"""Stores uploaded originals in S3, or on local disk when no bucket is configured."""
import os
import re
import shutil
from pathlib import Path


def safe_name(filename: str) -> str:
    name = re.split(r"[\\/]", filename)[-1]
    stem, dot, extension = name.rpartition(".")
    name = re.sub(r"[^\w.\- ]", "_", stem or name)[:100].strip(". ") or "file"
    return f"{name}.{re.sub(r'[^A-Za-z0-9]', '', extension)[:10]}" if dot and stem else name


def _prefix(user_id: str, content_id: str) -> str:
    return f"originals/{user_id}/{content_id}/"


class LocalStorage:
    def __init__(self, root: str):
        self.root = Path(root)

    def _dir(self, user_id, content_id) -> Path:
        return self.root / _prefix(user_id, content_id)

    def put(self, path, user_id, content_id, filename) -> str:
        target = self._dir(user_id, content_id)
        target.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(path, target / safe_name(filename))
        return f"local://{_prefix(user_id, content_id)}{safe_name(filename)}"

    def open(self, user_id, content_id):
        directory = self._dir(user_id, content_id)
        files = sorted(directory.iterdir()) if directory.is_dir() else []
        return files[0].open("rb") if files else None

    def _cover(self, user_id, content_id) -> Path:
        return self.root / f"covers/{user_id}/{content_id}.webp"

    def put_cover(self, picture: bytes, user_id, content_id) -> None:
        target = self._cover(user_id, content_id)
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(picture)

    def cover(self, user_id, content_id) -> bytes | None:
        target = self._cover(user_id, content_id)
        return target.read_bytes() if target.is_file() else None

    def delete(self, user_id, content_id) -> None:
        self._cover(user_id, content_id).unlink(missing_ok=True)
        directory = self._dir(user_id, content_id)
        if directory.is_dir():
            shutil.rmtree(directory)


class S3Storage:
    def __init__(self, bucket: str, client=None):
        import boto3

        self.bucket = bucket
        self.client = client or boto3.client("s3", region_name=os.getenv("AWS_REGION", "us-east-1"))

    def _keys(self, user_id, content_id) -> list[str]:
        listing = self.client.list_objects_v2(Bucket=self.bucket, Prefix=_prefix(user_id, content_id))
        return [item["Key"] for item in listing.get("Contents", [])]

    def put(self, path, user_id, content_id, filename) -> str:
        key = _prefix(user_id, content_id) + safe_name(filename)
        self.client.upload_file(path, self.bucket, key)
        return f"s3://{self.bucket}/{key}"

    def open(self, user_id, content_id):
        keys = self._keys(user_id, content_id)
        return self.client.get_object(Bucket=self.bucket, Key=keys[0])["Body"] if keys else None

    def put_cover(self, picture: bytes, user_id, content_id) -> None:
        self.client.put_object(Bucket=self.bucket, Key=f"covers/{user_id}/{content_id}.webp", Body=picture,
                               ContentType="image/webp")

    def cover(self, user_id, content_id) -> bytes | None:
        try:
            found = self.client.get_object(Bucket=self.bucket, Key=f"covers/{user_id}/{content_id}.webp")
        except self.client.exceptions.NoSuchKey:
            return None
        return found["Body"].read()

    def delete(self, user_id, content_id) -> None:
        self.client.delete_object(Bucket=self.bucket, Key=f"covers/{user_id}/{content_id}.webp")
        for key in self._keys(user_id, content_id):
            self.client.delete_object(Bucket=self.bucket, Key=key)


def storage_from_env():
    bucket = os.getenv("S3_BUCKET_NAME")
    return S3Storage(bucket) if bucket else LocalStorage(os.getenv("LOCAL_STORAGE_DIR", "./local_storage"))
