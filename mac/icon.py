"""App icon: the demo model's look, cropped into a rounded macOS tile."""
from PIL import Image, ImageDraw, ImageFont

S = 1024
tile = Image.new("RGBA", (S, S))
body = Image.new("RGB", (824, 824), (14, 12, 18))
d = ImageDraw.Draw(body)
f = ImageFont.truetype("/System/Library/Fonts/HelveticaNeue.ttc", 390, index=1)
d.text((412, 390), "H", font=f, fill=(245, 245, 247), anchor="mm")
for i in range(5):  # strands
    d.arc([150 + i * 26, 420 + i * 30, 700 + i * 26, 860 + i * 30], 200, 330, fill=(224, 179, 106), width=12)
mask = Image.new("L", (824, 824))
ImageDraw.Draw(mask).rounded_rectangle([0, 0, 823, 823], 185, fill=255)
tile.paste(body, (100, 100), mask)
tile.save("icon.png")
