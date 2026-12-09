#!/usr/bin/env python3
"""
應用程式圖示產生腳本（build/icon.png）

用途說明：
- 僅使用 Python 標準函式庫（math / struct / zlib）產生 512x512 高解析度 RGBA PNG 圖示，
  作為 Electron 視窗與 electron-builder（Linux / Windows / macOS）打包用應用程式圖示。
"""
import math
import os
import struct
import zlib


def clamp(v: float, lo: float = 0.0, hi: float = 255.0) -> int:
    return int(max(lo, min(hi, round(v))))


def blend(dst, src, alpha: float):
    a = max(0.0, min(1.0, alpha))
    return (
        dst[0] * (1 - a) + src[0] * a,
        dst[1] * (1 - a) + src[1] * a,
        dst[2] * (1 - a) + src[2] * a,
        min(255.0, dst[3] + a * 255.0),
    )


def sdf_round_rect(px: float, py: float, hw: float, hh: float, r: float) -> float:
    qx = abs(px) - hw + r
    qy = abs(py) - hh + r
    return math.hypot(max(qx, 0.0), max(qy, 0.0)) + min(max(qx, qy), 0.0) - r


def write_png(path: str, width: int, height: int, rgba: bytes) -> None:
    def chunk(tag: bytes, data: bytes) -> bytes:
        return (
            struct.pack("!I", len(data))
            + tag
            + data
            + struct.pack("!I", zlib.crc32(tag + data) & 0xFFFFFFFF)
        )

    raw = bytearray()
    stride = width * 4
    for y in range(height):
        raw.append(0)
        raw.extend(rgba[y * stride : (y + 1) * stride])

    ihdr = struct.pack("!IIBBBBB", width, height, 8, 6, 0, 0, 0)
    png = b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", zlib.compress(bytes(raw), 6)) + chunk(b"IEND", b"")
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "wb") as f:
        f.write(png)


def main() -> None:
    size = 512
    buf = bytearray(size * size * 4)
    cx = cy = size / 2.0

    for y in range(size):
        for x in range(size):
            px = x - cx
            py = y - cy

            # 1. 圓角方形深藍石板底板
            d_bg = sdf_round_rect(px, py, 224, 224, 96)
            a_bg = max(0.0, min(1.0, 0.5 - d_bg / 2.0))
            if a_bg <= 0.0:
                continue

            # 微漸層底色（#0F172A -> #1E293B）
            t = (y / size)
            bg_col = (15 + 18 * t, 23 + 22 * t, 42 + 34 * t)
            col = (bg_col[0], bg_col[1], bg_col[2], a_bg * 255.0)

            # 2. 螢幕外框（左上偏中）
            d_scr = sdf_round_rect(px + 22, py + 24, 132, 92, 22)
            a_scr_ring = max(0.0, min(1.0, 1.0 - abs(d_scr) / 8.0))
            if a_scr_ring > 0:
                col = blend(col, (129, 140, 248), a_scr_ring * 0.95)

            # 3. 螢幕內錄影指示點（珊瑚紅 #E11D48）
            d_dot = math.hypot(px + 108, py + 72) - 18
            a_dot = max(0.0, min(1.0, 0.5 - d_dot / 2.0))
            if a_dot > 0:
                col = blend(col, (225, 29, 72), a_dot)

            # 4. 右下角圓形鏡頭泡泡（白框 + 靛藍鏡頭漸層）
            bx, by = 78.0, 74.0
            dist_b = math.hypot(px - bx, py - by)
            a_bubble_outer = max(0.0, min(1.0, 0.5 - (dist_b - 92.0) / 2.0))
            if a_bubble_outer > 0:
                col = blend(col, (255, 255, 255), a_bubble_outer)

            a_bubble_inner = max(0.0, min(1.0, 0.5 - (dist_b - 78.0) / 2.0))
            if a_bubble_inner > 0:
                col = blend(col, (99, 102, 241), a_bubble_inner)

            a_lens = max(0.0, min(1.0, 0.5 - (dist_b - 34.0) / 2.0))
            if a_lens > 0:
                col = blend(col, (15, 23, 42), a_lens * 0.85)

            a_glint = max(0.0, min(1.0, 0.5 - (math.hypot(px - (bx - 12), py - (by - 12)) - 10.0) / 2.0))
            if a_glint > 0:
                col = blend(col, (248, 250, 252), a_glint * 0.9)

            idx = (y * size + x) * 4
            buf[idx] = clamp(col[0])
            buf[idx + 1] = clamp(col[1])
            buf[idx + 2] = clamp(col[2])
            buf[idx + 3] = clamp(col[3])

    out_path = os.path.join(os.path.dirname(__file__), "..", "build", "icon.png")
    write_png(out_path, size, size, bytes(buf))
    print(f"已產生應用程式圖示：{os.path.abspath(out_path)}")


if __name__ == "__main__":
    main()
