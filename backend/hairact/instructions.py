"""Natural language to a structured, cumulative EditSpec."""
import json
import re

from .catalog import BEARDS, BY_ID, COLORS, PRESETS
from .config import LLM_REPO

FIELDS = ["preset", "length", "texture", "volume", "fade", "top", "color", "highlights", "beard", "extra"]
CHOICES = {"length": ["bald", "buzz", "short", "medium", "shoulder-length", "long"],
           "texture": ["straight", "wavy", "curly", "coily"], "volume": ["thinner", "thicker"],
           "fade": ["low", "mid", "high", "skin", "taper", "burst", "drop"]}


def rules(text: str) -> dict:
    t = text.lower()
    out = {}
    named = sorted((p for p in PRESETS if re.search(rf"\b{re.escape(p['name'].lower())}\b", t)),
                   key=lambda p: -len(p["name"]))
    if named:
        out["preset"] = named[0]["id"]
    if re.search(r"\b(bald|completely shaved|shave (my|the) head)", t):
        out["length"] = "bald"
    elif "buzz" in t:
        out["length"] = "buzz"
    elif "shoulder" in t:
        out["length"] = "shoulder-length"
    elif re.search(r"\blong(er)? hair\b|\bgrow\b", t):
        out["length"] = "long"
    for tex in CHOICES["texture"]:
        if re.search(rf"\b{tex}\b", t):
            out["texture"] = tex
    if re.search(r"thick|fuller|more volume", t):
        out["volume"] = "thicker"
    elif re.search(r"thinner|less volume", t):
        out["volume"] = "thinner"
    m = re.search(r"\b(low|mid|high|skin|taper|burst|drop)\b[ -]*(taper )?fade", t)
    if m:
        out["fade"] = m.group(1)
    for c in sorted(COLORS, key=len, reverse=True):
        if re.search(rf"\b{c}\b", t):
            if "highlight" in t:
                out["highlights"] = c
            else:
                out["color"] = c
            break
    m = re.search(r"textured fringe|curly fringe|longer top|preserve (the )?top( length)?", t)
    if m:
        out["top"] = "keep the current length on top" if "preserve" in m.group(0) else m.group(0)
    if re.search(r"sides (shorter|short)|shorter (on the )?sides", t):
        out["extra"] = "make the sides shorter"
    if re.search(r"keep (my |the )?beard", t):
        out["beard"] = None
    else:
        for b in sorted(BEARDS, key=len, reverse=True):
            if b.replace("-", " ") in t:
                out["beard"] = b
                break
    return out


_llm = None


def llm(text: str, state: dict) -> dict:
    """Ask the local Qwen3 model for a JSON delta. Must run on the model thread."""
    global _llm
    from mlx_lm import generate, load

    if _llm is None:
        _llm = load(LLM_REPO)
    model, tok = _llm
    system = ("You turn a hair styling request into JSON containing ONLY the fields that should change. Fields: "
              + json.dumps({f: CHOICES.get(f, "string") for f in FIELDS if f != "preset"})
              + f". color and highlights must be one of {list(COLORS)} or a #hex. beard must be one of {list(BEARDS)}."
              " Put anything else in 'extra' as a short English phrase. Never describe the face. Reply with JSON only.")
    msgs = [{"role": "system", "content": system},
            {"role": "user", "content": f"Current: {json.dumps(state)}\nRequest: {text}"}]
    prompt = tok.apply_chat_template(msgs, add_generation_prompt=True, tokenize=False, enable_thinking=False)
    raw = generate(model, tok, prompt=prompt, max_tokens=200, verbose=False)
    m = re.search(r"\{.*\}", raw, re.S)
    return validate(json.loads(m.group(0))) if m else {}


def validate(d: dict) -> dict:
    out = {}
    for k, v in d.items():
        if k not in FIELDS or not isinstance(v, str) or not v.strip():
            continue
        v = v.strip()[:160]
        if k in CHOICES and v not in CHOICES[k]:
            continue
        if k in ("color", "highlights") and v.lower() not in COLORS and not re.fullmatch(r"#[0-9a-fA-F]{6}", v):
            continue
        if k == "beard" and v not in BEARDS:
            continue
        if k == "preset" and v not in BY_ID:
            continue
        out[k] = v
    return out


def merge(state: dict, delta: dict) -> dict:
    new = dict(state)
    if delta.get("preset") or delta.get("length") in ("bald", "buzz"):
        for k in ("preset", "length", "texture", "fade", "top", "volume", "extra"):
            new.pop(k, None)
    for k, v in delta.items():
        if v is None:
            new.pop(k, None)
        else:
            new[k] = v
    return new


KEEP = ("Keep the same person with identical face, facial features, expression, skin, head pose, clothing, "
        "background, framing and lighting. Photorealistic with individual hair strands and a natural hairline.")


def to_prompt(spec: dict, has_reference: bool = False) -> tuple[str, bool, bool]:
    """Return (prompt, edits_hair, edits_beard)."""
    hair = []
    if spec.get("preset"):
        hair.append(BY_ID[spec["preset"]]["prompt"])
    if spec.get("length"):
        hair.append({"bald": "completely clean shaved bald head, smooth scalp", "buzz": "very short buzz cut",
                     "short": "short hair", "medium": "medium length hair",
                     "shoulder-length": "shoulder length hair", "long": "long hair past the shoulders"}[spec["length"]])
    if spec.get("texture"):
        hair.append(f"{spec['texture']} hair texture")
    if spec.get("volume"):
        hair.append(f"noticeably {spec['volume']} hair density and volume")
    if spec.get("fade"):
        hair.append(f"{spec['fade']} fade on the sides")
    if spec.get("top"):
        hair.append(spec["top"])
    if spec.get("color"):
        hair.append(f"{spec['color']} hair color")
    if spec.get("highlights"):
        hair.append(f"subtle {spec['highlights']} highlights")
    if spec.get("extra"):
        hair.append(spec["extra"])
    beard = BEARDS.get(spec.get("beard") or "")
    parts = []
    if has_reference:
        parts.append("Give the person in the first image the hairstyle, hair length, hair texture and hair color "
                     "from the second image. Take only the hair from the second image, never the face or identity.")
    if hair:
        parts.append("Change the hairstyle to: " + ", ".join(hair) + ".")
    if beard:
        parts.append(f"Change the facial hair to: {beard}.")
    elif hair or has_reference:
        parts.append("Keep the existing facial hair exactly as it is.")
    return " ".join(parts + [KEEP]), bool(hair or has_reference), bool(beard)
