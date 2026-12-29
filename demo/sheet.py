import glob
from PIL import Image, ImageDraw
fs = sorted(glob.glob("demo/assets/color_*.png")) + sorted(glob.glob("demo/assets/style_*.png"))
g = Image.new("RGB", (2100, 1500), "white")
for i, f in enumerate(fs):
    g.paste(Image.open(f).resize((300, 375)), (i % 7 * 300, i // 7 * 375))
    ImageDraw.Draw(g).text((i % 7 * 300 + 6, i // 7 * 375 + 6), f.split("/")[-1][:-4], fill="black")
g.save("demo/assets/sheet.png")
