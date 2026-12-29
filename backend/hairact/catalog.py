"""Hairstyle and beard presets. A preset is structured text conditioning for the generator."""

# name | category | length | texture | description
_BASE = """
Buzz cut|short|buzz|any|uniform very short clipper buzz cut
Induction cut|short|buzz|any|shortest clipper cut with visible scalp
Burr cut|short|buzz|any|burr cut slightly longer than an induction cut
Butch cut|short|buzz|any|butch cut, even short bristles
Crew cut|short|short|straight|crew cut, short sides, slightly longer brushed-up top
Ivy League|short|short|straight|Ivy League cut with a short neat side part
French crop|short|short|straight|French crop with short blunt fringe and faded sides
Textured crop|short|short|wavy|textured crop with choppy top and short sides
Caesar cut|short|short|straight|Caesar cut with short horizontal fringe
Edgar cut|short|short|straight|Edgar cut with straight blunt fringe and high fade
Spiky hair|short|short|straight|short spiky styled hair
Faux hawk|short|short|straight|faux hawk with raised center strip
Mohawk|short|medium|straight|mohawk with shaved sides
Flat top|short|short|coily|flat top with level upper surface
High and tight|short|short|straight|high and tight military style
Undercut|medium|medium|straight|disconnected undercut with long top and very short sides
Slick back|medium|medium|straight|slicked back hair with a glossy finish
Slick back undercut|medium|medium|straight|slicked back top with disconnected undercut
Pompadour|medium|medium|straight|classic pompadour with tall swept-back front volume
Modern pompadour|medium|medium|wavy|modern textured pompadour
Quiff|medium|medium|straight|quiff with lifted front
Textured quiff|medium|medium|wavy|loose textured quiff
Side part|medium|short|straight|classic side part, combed neatly
Hard part|medium|short|straight|side part with a shaved hard part line
Comb over|medium|short|straight|comb over with tapered sides
Middle part|medium|medium|straight|middle part curtains to the cheekbones
Curtains|medium|medium|wavy|nineties curtain hairstyle
Bro flow|medium|medium|wavy|bro flow, hair swept back to the ears and nape
Mullet|medium|medium|wavy|mullet, short front and sides, long back
Modern mullet|medium|medium|wavy|modern textured mullet with faded sides
Wolf cut|medium|medium|wavy|wolf cut with shaggy layers
Shag cut|medium|medium|wavy|shag cut with many feathered layers and fringe
Curly fringe|medium|medium|curly|curly fringe falling over the forehead with short sides
Curly top|medium|short|curly|curly top with tapered sides
Afro|medium|medium|coily|rounded natural afro
Short afro|short|short|coily|short neat afro
Twist out|medium|medium|coily|twist out with defined coils
High-top fade|medium|medium|coily|high-top with faded sides
Cornrows|braided|medium|coily|straight-back cornrows
Box braids|braided|long|coily|long box braids
Locs|braided|long|coily|shoulder length locs
Two-strand twists|braided|medium|coily|two-strand twists
French braid|braided|long|straight|single French braid
Dutch braids|braided|long|straight|two Dutch braids
Fishtail braid|braided|long|straight|side fishtail braid
Crown braid|braided|long|straight|crown braid around the head
Side braid|braided|long|wavy|loose side braid over one shoulder
Man bun|updo|long|straight|man bun tied at the crown
Top knot|updo|long|straight|top knot with short sides
Half-up bun|updo|long|wavy|half-up half-down bun
Low ponytail|updo|long|straight|sleek low ponytail
High ponytail|updo|long|straight|high ponytail
Side ponytail|updo|long|wavy|side ponytail
Bubble ponytail|updo|long|straight|bubble ponytail
Messy bun|updo|long|wavy|loose messy bun
Sleek bun|updo|long|straight|sleek low chignon bun
Space buns|updo|long|straight|two space buns
French twist|updo|long|straight|French twist updo
Indian low bun with gajra|indian|long|straight|Indian low bun wrapped with a white jasmine gajra
Indian braid with flowers|indian|long|straight|long Indian braid decorated with jasmine flowers
Juda bun|indian|long|straight|traditional juda bun at the nape
Center-part braid|indian|long|straight|center parting with a single long traditional braid
South Indian bridal braid|indian|long|straight|South Indian bridal jadai braid with flowers and ornaments
Rishi top knot|indian|long|wavy|traditional top knot tied high on the head
Bridal updo|bridal|long|wavy|elegant bridal updo with soft face-framing strands
Bridal waves|bridal|long|wavy|soft bridal waves pinned back on one side
Bridal chignon|bridal|long|straight|polished bridal chignon with a small hair accessory
Bridal crown braid|bridal|long|wavy|bridal crown braid with small flowers
Pixie cut|short|short|straight|pixie cut
Long pixie|short|short|wavy|long pixie with side-swept fringe
Curly pixie|short|short|curly|curly pixie cut
Bixie cut|short|short|wavy|bixie cut between a pixie and a bob
Bob cut|medium|medium|straight|chin length bob
French bob|medium|medium|wavy|French bob at cheek length with fringe
Blunt bob|medium|medium|straight|blunt one-length bob
A-line bob|medium|medium|straight|A-line bob longer in front
Inverted bob|medium|medium|straight|inverted stacked bob
Asymmetric bob|medium|medium|straight|asymmetric bob
Curly bob|medium|medium|curly|curly bob
Italian bob|medium|medium|wavy|voluminous Italian bob
Long bob|medium|medium|straight|long bob to the collarbone
Wavy long bob|medium|medium|wavy|wavy long bob
Butterfly cut|long|long|wavy|butterfly cut with airy face-framing layers
Curtain bangs|long|long|wavy|long hair with curtain bangs
Blunt bangs|long|long|straight|long hair with blunt full bangs
Wispy bangs|long|long|straight|long hair with wispy bangs
Side-swept bangs|long|long|straight|long hair with side-swept bangs
Layered hair|long|long|wavy|long layered hair
U-cut|long|long|straight|long hair cut in a U shape
V-cut|long|long|straight|long hair cut in a V shape
Feathered layers|long|long|wavy|feathered seventies layers
Beach waves|long|long|wavy|loose beach waves
Hollywood waves|long|long|wavy|glossy Hollywood waves with a deep side part
Straight long hair|long|long|straight|sleek straight long hair
Waist-length hair|long|long|straight|very long waist length hair
Long curls|long|long|curly|long defined curls
Long coils|long|long|coily|long natural coils
Ringlets|long|long|curly|long ringlet curls
Permed hair|medium|medium|curly|medium permed curls
Loose perm|medium|medium|wavy|loose natural perm
Shoulder-length waves|medium|medium|wavy|shoulder length waves
Shoulder-length curls|medium|medium|curly|shoulder length curls
Shoulder-length straight|medium|medium|straight|shoulder length straight hair
Wet look|medium|medium|wavy|wet look styled hair
Shaved head|bald|bald|any|completely clean shaved bald head
Receded bald crown|bald|buzz|any|thinning crown with very short remaining hair
"""

_FADES = ["Low", "Mid", "High", "Skin", "Taper", "Burst", "Drop"]
_FADE_TOPS = [("textured fringe", "wavy"), ("pompadour", "straight"), ("crop", "straight"),
              ("curly top", "curly"), ("side part", "straight"), ("quiff", "straight")]
_LENGTH_VARIANTS = ["Bob cut", "Layered hair", "Beach waves", "Pixie cut", "Wolf cut", "Shag cut"]


def _presets():
    out = []

    def add(name, category, length, texture, desc):
        out.append({"id": name.lower().replace(" ", "-").replace("'", ""), "name": name, "category": category,
                    "length": length, "texture": texture, "prompt": desc,
                    "maintenance": "high" if category in ("bridal", "braided", "updo") or "fade" in name.lower()
                    else "low" if length in ("buzz", "bald") else "medium"})

    for row in _BASE.strip().splitlines():
        add(*row.split("|"))
    for fade in _FADES:
        label = f"{fade} fade" if fade != "Taper" else "Taper fade"
        add(label, "fade", "short", "any", f"{label.lower()} on the sides with a short natural top")
        for top, tex in _FADE_TOPS:
            add(f"{label} {top}", "fade", "short", tex, f"{label.lower()} haircut with a {top} on top")
    for base in _LENGTH_VARIANTS:
        add(f"Choppy {base.lower()}", "textured", "medium", "wavy", f"choppy textured {base.lower()}")
        add(f"Curly {base.lower()} with fringe", "textured", "medium", "curly", f"curly {base.lower()} with a fringe")
    seen = {}
    for p in out:
        seen.setdefault(p["id"], p)
    return list(seen.values())


PRESETS = _presets()
BY_ID = {p["id"]: p for p in PRESETS}

BEARDS = {
    "clean-shave": "completely clean shaven face with no beard or moustache",
    "light-stubble": "light stubble", "heavy-stubble": "heavy stubble", "short-beard": "short neat beard",
    "full-beard": "full thick beard", "goatee": "goatee with clean shaven cheeks",
    "circle-beard": "circle beard joining moustache and chin", "van-dyke": "Van Dyke beard",
    "ducktail": "ducktail beard", "corporate": "trimmed corporate beard", "beard-fade": "beard faded into the sideburns",
    "handlebar": "handlebar moustache with shaved cheeks", "chevron": "chevron moustache with shaved cheeks",
}

COLORS = {
    "natural black": "#16110f", "dark brown": "#3b2416", "chestnut": "#6b3a22", "ash brown": "#6e5f52",
    "blonde": "#c9a15a", "platinum blonde": "#e8dcc0", "silver": "#c3c7cd", "gray": "#85868a",
    "auburn": "#7a2d18", "copper": "#b05a2a", "burgundy": "#5c1426", "blue": "#2b4f9e",
    "pink": "#d0628f", "purple": "#6a3d9a",
}


def recommend(shape: str, length: str | None = None, texture: str | None = None,
              maintenance: str | None = None, limit: int = 6):
    """Preference filter with a conventional styling note. No attractiveness scoring."""
    notes = {"round": "height on top is a common choice if you want a longer-looking outline",
             "oblong": "side volume or a fringe is a common choice if you want a shorter-looking outline",
             "square": "soft texture is a common choice to soften angles; sharp cuts emphasise them",
             "heart": "volume near the jaw is a common choice to balance a wider forehead",
             "oval": "these proportions place few constraints on the choice"}
    prefer = {"round": ("pompadour", "quiff", "long", "faux"), "oblong": ("fringe", "bangs", "waves", "curl"),
              "square": ("wavy", "textured", "layer", "curl"), "heart": ("bob", "shoulder", "bangs", "wave"),
              "oval": ()}
    pool = [p for p in PRESETS if (not length or p["length"] == length)
            and (not texture or p["texture"] in (texture, "any"))
            and (not maintenance or p["maintenance"] == maintenance)]
    pool.sort(key=lambda p: not any(k in p["id"] for k in prefer.get(shape, ())))
    return [{**p, "why": f"Matches your filters. {notes.get(shape, '')}. Preference, not a rule."}
            for p in pool[:limit]]
