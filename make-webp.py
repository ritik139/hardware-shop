#!/usr/bin/env python3
"""
Korraz - WebP image maker
=========================
Run this ONCE from the project folder (the folder that contains index.html):

    pip install pillow
    python make-webp.py

For every JPG / PNG inside  images/  it creates next to the original:
    name.webp        full size   (quality 85)  - only kept if it is really smaller than the original
    name-640.webp    max 640 px  (quality 80)  - product cards / listings
    name-360.webp    max 360 px  (quality 78)  - small thumbnails / marquee / search

Your ORIGINAL images are never changed or deleted, so nothing can break.
The server (backend/middleware/webpImages.js) automatically sends the WebP version to
browsers that support it and the original JPG/PNG to everything else.

Safe to run again any time (e.g. after adding new product photos): it only converts
images that are new or changed. Use  python make-webp.py --force  to redo everything.
"""
import os, sys, io
from concurrent.futures import ProcessPoolExecutor

try:
    from PIL import Image, ImageOps
except ImportError:
    sys.exit("Pillow is missing. Run:  pip install pillow")

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "images")
EXTS = (".jpg", ".jpeg", ".png")
FORCE = "--force" in sys.argv
VARIANTS = [("", None, 85), ("-640", 640, 80), ("-360", 360, 78)]  # suffix, max side, quality


def convert(path):
    """Returns (path, original_bytes, {suffix: bytes_written_or_None})"""
    base = os.path.splitext(path)[0]
    src_size = os.path.getsize(path)
    src_time = os.path.getmtime(path)
    out = {}
    try:
        im = Image.open(path)
        im = ImageOps.exif_transpose(im)
        has_alpha = im.mode in ("RGBA", "LA", "PA") or "transparency" in im.info
        im = im.convert("RGBA" if has_alpha else "RGB")
    except Exception as e:  # unreadable image -> leave it alone
        return path, src_size, {"error": str(e)}
    for suffix, max_side, quality in VARIANTS:
        dest = base + suffix + ".webp"
        if not FORCE and os.path.exists(dest) and os.path.getmtime(dest) >= src_time:
            out[suffix] = "skip"
            continue
        work = im
        if max_side:
            if max(im.size) <= max_side:      # already small: no point making a "thumb"
                if os.path.exists(dest): os.remove(dest)
                out[suffix] = None
                continue
            work = im.copy()
            work.thumbnail((max_side, max_side), Image.LANCZOS)
        buf = io.BytesIO()
        work.save(buf, "WEBP", quality=quality, method=6)
        size = buf.tell()
        if not max_side and size >= src_size:  # WebP not smaller -> keep the original for the full size
            if os.path.exists(dest): os.remove(dest)
            out[suffix] = None
            continue
        with open(dest, "wb") as f:
            f.write(buf.getvalue())
        out[suffix] = size
    return path, src_size, out


def main():
    if not os.path.isdir(ROOT):
        sys.exit("Cannot find the images folder. Run this script from the project folder (next to index.html).")
    files = []
    for r, _, fs in os.walk(ROOT):
        for f in fs:
            if f.lower().endswith(EXTS):
                files.append(os.path.join(r, f))
    print("Found %d images. Converting (this takes a minute or two)..." % len(files))
    before = after_full = after_640 = after_360 = 0
    done = skipped = errors = 0
    with ProcessPoolExecutor() as ex:
        for path, src_size, out in ex.map(convert, files, chunksize=4):
            if "error" in out:
                errors += 1
                print("  ! skipped (unreadable):", os.path.relpath(path, ROOT))
                continue
            before += src_size
            f_ = out.get("")
            after_full += f_ if isinstance(f_, int) else src_size
            if all(v == "skip" for v in out.values()): skipped += 1
            else: done += 1
            after_640 += out["-640"] if isinstance(out.get("-640"), int) else 0
            after_360 += out["-360"] if isinstance(out.get("-360"), int) else 0
    mb = lambda b: "%.1f MB" % (b / 1048576)
    print("\nDone.  converted: %d   already up to date: %d   errors: %d" % (done, skipped, errors))
    print("Original images           : %s" % mb(before))
    print("Full-size WebP (or original if smaller): %s" % mb(after_full))
    print("Extra card thumbnails (640): %s   small thumbnails (360): %s" % (mb(after_640), mb(after_360)))
    print("\nNext: upload/deploy the updated site files. No other change needed.")


if __name__ == "__main__":
    main()