from PIL import Image, ImageDraw
import os
def icon(size):
    img = Image.new("RGB", (size, size), (32, 180, 134))
    d = ImageDraw.Draw(img); s = size / 64
    d.pieslice([14*s, 22*s, 50*s, 48*s], 180, 360, fill=(255,255,255))
    d.rounded_rectangle([10*s, 42*s, 54*s, 47*s], radius=2.5*s, fill=(255,255,255))
    d.ellipse([29.5*s, 18*s, 34.5*s, 23*s], fill=(255,255,255))
    for x in (24, 32, 40):
        d.line([x*s, 10*s, x*s, 15*s], fill=(191,243,223), width=max(2, int(3*s)))
    return img
for name, sz in {"mdpi":48,"hdpi":72,"xhdpi":96,"xxhdpi":144,"xxxhdpi":192}.items():
    for kind in ["ic_launcher","ic_launcher_round","ic_launcher_foreground"]:
        p = f"android/app/src/main/res/mipmap-{name}/{kind}.png"
        os.makedirs(os.path.dirname(p), exist_ok=True)
        icon(sz*2 if kind.endswith("foreground") else sz).save(p)
print("icons generated")
