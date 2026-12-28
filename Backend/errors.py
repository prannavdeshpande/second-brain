class ExtractionError(Exception):
    """The content can't be indexed, and trying again won't change that."""


class TemporaryError(Exception):
    """A dependency failed in a way that may succeed on retry."""


class Superseded(Exception):
    """This attempt was cancelled or replaced by a newer one."""
