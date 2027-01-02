"""Joins the frames of record-media.mjs into a looping GIF or WebP.

Usage: python encode-media.py <frames folder> <out.gif|out.webp> <width> <ms per frame>
"""
import sys
from pathlib import Path

from PIL import Image, ImageChops

FADE = 6  # frames that take the end of the clip back to its start
STILL = 8  # the difference, out of 255, below which a pixel has not changed

folder, out, width, ms = Path(sys.argv[1]), sys.argv[2], int(sys.argv[3]), int(float(sys.argv[4]))
frames = []
for path in sorted(folder.glob('*.png')):
    image = Image.open(path).convert('RGB')
    frames.append(image.resize((width, round(image.height * width / image.width)), Image.LANCZOS))
frames += [Image.blend(frames[-1], frames[0], (i + 1) / (FADE + 1)) for i in range(FADE)]

# Pixels that barely change stay as they were: no flicker, and less weight.
shown, still = [frames[0]], []
for frame in frames[1:]:
    r, g, b = ImageChops.difference(frame, shown[-1]).split()
    still.append(ImageChops.lighter(ImageChops.lighter(r, g), b).point(lambda v: 255 if v < STILL else 0))
    shown.append(Image.composite(shown[-1], frame, still[-1]))

if out.endswith('.webp'):
    shown[0].save(out, save_all=True, append_images=shown[1:], duration=ms, loop=0, quality=65, method=4, minimize_size=True)
else:
    # Each frame has a palette for the pixels that change in it: a single one for the whole clip turns green into teal.
    images = [frames[0].quantize(255, kmeans=4, dither=Image.Dither.NONE)]
    for frame, mask in zip(frames[1:], still):
        indexed = Image.composite(Image.new('RGB', frame.size), frame, mask).quantize(160, kmeans=2, dither=Image.Dither.NONE)
        indexed.paste(255, mask=mask)
        images.append(indexed)
    images[0].save(out, save_all=True, append_images=images[1:], duration=ms, loop=0, transparency=255, disposal=1, optimize=False)
print(f'{out}: {len(frames)} frames, {len(frames) * ms / 1000:.1f} s, {Path(out).stat().st_size / 1e6:.2f} MB')
