"""The lock of Video 3D scene and montage writes.

Hold it while writing, never while rendering or exporting.
"""
import threading

SCENE_LOCK = threading.RLock()
