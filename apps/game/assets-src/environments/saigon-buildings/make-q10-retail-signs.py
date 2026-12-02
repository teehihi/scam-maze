"""Build the Q10 atlas: original signs plus generated display reference. Pillow + Open Sans/Noto Serif.
Run: python apps/game/assets-src/environments/saigon-buildings/make-q10-retail-signs.py
"""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont
import math
import random

SOURCE = Path(__file__).resolve()
DEST = SOURCE.parents[3] / "public/assets/saigon/textures/q10-retail-frontages.webp"
FONT_ROOT = Path("/usr/share/fonts/truetype")
FONT = str(FONT_ROOT / "open-sans/OpenSans-Bold.ttf")
COND = str(FONT_ROOT / "open-sans/OpenSans-CondBold.ttf")
SERIF = str(FONT_ROOT / "noto/NotoSerif-Bold.ttf")
LABEL = str(FONT_ROOT / "open-sans/OpenSans-Semibold.ttf")
# Title/subline, ground, ink, mark, face. Paired rows match cityRetailFrontage.ts.
CARD = [
    ("CÀ PHÊ PHIN", "SỮA ĐÁ  ·  BẠC XỈU", "#43382c", "#f7dfae", "coffee", SERIF),
    ("CÀ PHÊ MỘC", "RANG XAY  ·  PHA PHIN", "#44483b", "#f9dfaa", "coffee", SERIF),
    ("CƠM TẤM", "SƯỜN NƯỚNG  ·  BÌ CHẢ", "#7a3328", "#ffe8b7", "food", COND),
    ("QUÁN ĂN", "CƠM NHÀ  ·  MÓN NÓNG", "#54362c", "#f3d38e", "food", COND),
    ("TẠP HÓA", "THỰC PHẨM  ·  HÀNG THIẾT YẾU", "#285354", "#edf6e3", "shop", FONT),
    ("BÁCH HÓA", "NƯỚC UỐNG  ·  ĐỒ GIA DỤNG", "#354953", "#f5eee1", "shop", FONT),
    ("SỬA XE MÁY", "VÁ VỎ  ·  THAY NHỚT", "#343f48", "#f5eaca", "repair", COND),
    ("DỊCH VỤ XE MÁY", "BẢO DƯỠNG  ·  PHỤ TÙNG", "#43525a", "#ffedbf", "repair", COND),
]

def rgb(hexcolor):
    return tuple(int(hexcolor[i:i+2], 16) for i in (1,3,5))

def sign(card, index):
    title, subtitle, ground, ink, mark, face = card
    w, h = 896, 128
    im = Image.new("RGB", (w,h), ground)
    p = im.load()
    red, green, blue = rgb(ground)
    noise = random.Random(index)
    for y in range(h):
        for x in range(w):
            shade = (1-y/h)*8 + math.sin(x/62)*1.0 + noise.randrange(0,5) - 4
            p[x,y] = (max(0,min(255,round(red+shade))), max(0,min(255,round(green+shade))), max(0,min(255,round(blue+shade))))
    d = ImageDraw.Draw(im)
    d.line((8,8,w-8,8), fill=ink, width=1)
    d.line((8,119,w-8,119), fill=ink, width=1)
    if mark=="coffee":
        d.rounded_rectangle((34,27,105,102), radius=8, outline=ink, width=2)
        d.arc((55,47,92,77),0,180,fill=ink,width=3)
        d.arc((78,52,97,72),-80,95,fill=ink,width=2)
        d.line((55,78,91,78),fill=ink,width=2)
        d.line((62,49,84,49),fill=ink,width=3)
        d.line((69,46,80,46),fill=ink,width=2)
    elif mark=="food":
        d.line((30,30,30,98), fill="#d49b4d", width=8)
        d.arc((50,46,103,82),0,180,fill=ink,width=3)
        d.line((51,64,103,64),fill=ink,width=3)
        d.line((64,85,89,85),fill=ink,width=2)
        d.line((65,59,93,37),fill=ink,width=3)
        d.line((74,60,97,41),fill=ink,width=3)
    elif mark=="shop":
        d.rectangle((32,29,105,99),fill="#dedab7")
        d.polygon([(46,51),(51,74),(85,74),(93,52)],outline=ground,width=3)
        d.line((43,45,48,45,51,74),fill=ground,width=3)
        d.ellipse((54,78,65,89),fill=ground);d.ellipse((75,78,86,89),fill=ground)
    else:
        d.rectangle((29,37,105,43), fill="#c3a361")
        d.rectangle((29,89,105,95), fill="#c3a361")
        d.ellipse((50,49,86,83),outline=ink,width=4)
        d.line((66,53,66,79),fill=ink,width=2)
        d.line((54,66,82,66),fill=ink,width=2)
    d.line((140,28,140,100),fill=ink,width=1)
    titleFont = ImageFont.truetype(face, 49)
    while d.textlength(title, font=titleFont)>w-210:
        titleFont = ImageFont.truetype(face,titleFont.size-1)
    d.text((w*.565,64), title, font=titleFont, fill=ink, anchor="ms",
           stroke_width=0)
    d.text((w*.565,94), subtitle, font=ImageFont.truetype(LABEL,21), fill=ink, anchor="ms")
    for x in (18,w-19):
        for y in (15,111):
            d.ellipse((x-1,y-1,x+1,y+1), fill="#5e6255")
    return im.resize((512,128), Image.Resampling.LANCZOS)

atlas = Image.new("RGB", (1024,1024))
for index, card in enumerate(CARD):
    atlas.paste(sign(card,index), ((index%2)*512,(index//2)*128))
# Build the lower display tiles from the generated reference: square tiles are
# resized into their atlas slots without mixing neighbouring types.
reference = Image.open(SOURCE.with_name("q10-display-reference.webp")).convert("RGB")
rw, rh = reference.width // 2, reference.height // 2
for index in range(4):
    x, y = (index % 2) * rw, (index // 2) * rh
    picture = reference.crop((x + 2, y + 2, x + rw - 2, y + rh - 2))
    atlas.paste(picture.resize((512, 256), Image.Resampling.LANCZOS),
                ((index % 2) * 512, 512 + (index // 2) * 256))
atlas.save(DEST, "WEBP", quality=85, method=6)
