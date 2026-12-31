import os
from pathlib import Path
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
ASSETS = ROOT / "assets"
RAW = ROOT / "raw_art"

TARGETS = {
    "pathways": {
        "size": (512, 512),
        "items": {
            "seer": ((28, 24, 48), (240, 202, 125)),
            "demoness": ((41, 20, 38), (255, 123, 139)),
            "sailor": ((16, 35, 54), (120, 204, 255)),
            "monster": ((16, 41, 34), (92, 224, 173)),
            "midnight": ((21, 18, 44), (196, 181, 253)),
            "sun": ((51, 34, 12), (255, 210, 90)),
            "reader": ((17, 36, 51), (125, 211, 252)),
        },
    },
    "enemies": {
        "size": (512, 512),
        "items": {
            "a1_harbor": ((21, 25, 38), (143, 211, 255)),
            "a1_clock": ((24, 20, 38), (196, 181, 253)),
            "a1_blockade": ((36, 20, 51), (226, 170, 255)),
            "a1_boss": ((41, 16, 26), (255, 123, 139)),
            "a2_slum": ((32, 18, 42), (198, 120, 221)),
            "a2_ball": ((36, 20, 51), (226, 170, 255)),
            "a2_tribunal": ((24, 26, 38), (240, 202, 125)),
            "a2_boss": ((41, 16, 26), (255, 123, 139)),
            "a3_silver": ((20, 28, 40), (120, 204, 255)),
            "a3_dragon": ((36, 20, 51), (240, 202, 125)),
            "a3_ruin": ((28, 22, 34), (196, 181, 253)),
            "a3_boss": ((41, 16, 26), (255, 210, 90)),
        },
    },
    "cards": {
        "size": (440, 192),
        "items": {
            "s_divine": ((37, 32, 56), (240, 202, 125)),
            "s_paper": ((28, 36, 54), (199, 210, 240)),
            "s_thread": ((44, 35, 20), (234, 179, 8)),
            "s_jump": ((37, 32, 56), (240, 202, 125)),
            "s_puppet": ((44, 35, 20), (234, 179, 8)),
            "s_miracle": ((28, 36, 54), (199, 210, 240)),
            "s_wish": ((37, 32, 56), (240, 202, 125)),
            "s_fool": ((28, 36, 54), (255, 210, 90)),
            "d_flame": ((48, 19, 32), (255, 123, 139)),
            "d_mirror": ((38, 25, 51), (226, 170, 255)),
            "d_hex": ((38, 18, 48), (198, 120, 221)),
            "d_blade": ((48, 19, 32), (255, 123, 139)),
            "d_plague": ((38, 18, 48), (198, 120, 221)),
            "d_endmirror": ((38, 25, 51), (226, 170, 255)),
            "d_cataclysm": ((38, 18, 48), (198, 120, 221)),
            "d_apocalypse": ((48, 19, 32), (255, 210, 90)),
            "w_gale": ((15, 36, 56), (120, 204, 255)),
            "w_bolt": ((17, 39, 64), (147, 197, 253)),
            "w_tide": ((17, 43, 38), (92, 224, 173)),
            "w_roar": ((15, 36, 56), (120, 204, 255)),
            "w_thunder": ((17, 39, 64), (147, 197, 253)),
            "w_domain": ((17, 43, 38), (92, 224, 173)),
            "w_tempest": ((17, 39, 64), (147, 197, 253)),
            "w_tyrant": ((17, 39, 64), (255, 210, 90)),
            "m_wheel": ((16, 41, 34), (68, 184, 141)),
            "m_shift": ((27, 41, 38), (167, 243, 208)),
            "m_miracle": ((16, 41, 34), (68, 184, 141)),
            "m_luck": ((16, 41, 34), (68, 184, 141)),
            "m_rewrite": ((27, 41, 38), (167, 243, 208)),
            "m_calamity": ((27, 41, 38), (167, 243, 208)),
            "m_prophet": ((16, 41, 34), (68, 184, 141)),
            "m_coil": ((16, 41, 34), (255, 210, 90)),
            "n_whisper": ((23, 20, 48), (196, 181, 253)),
            "n_shroud": ((30, 25, 54), (221, 214, 254)),
            "n_reap": ((30, 25, 54), (221, 214, 254)),
            "n_lullaby": ((23, 20, 48), (196, 181, 253)),
            "n_requiem": ((30, 25, 54), (221, 214, 254)),
            "n_conceal": ((23, 20, 48), (196, 181, 253)),
            "n_lantern": ((30, 25, 54), (221, 214, 254)),
            "n_eternal": ((23, 20, 48), (255, 210, 90)),
            "u_song": ((54, 36, 12), (255, 210, 90)),
            "u_shield": ((51, 41, 17), (253, 230, 138)),
            "u_lance": ((54, 36, 12), (255, 210, 90)),
            "u_chant": ((54, 36, 12), (255, 210, 90)),
            "u_notary": ((51, 41, 17), (253, 230, 138)),
            "u_unshadow": ((51, 41, 17), (253, 230, 138)),
            "u_pursuer": ((54, 36, 12), (255, 210, 90)),
            "u_solar": ((54, 36, 12), (255, 210, 90)),
            "r_study": ((19, 42, 61), (186, 230, 253)),
            "r_analyze": ((16, 37, 54), (125, 211, 252)),
            "r_deconstruct": ((16, 37, 54), (125, 211, 252)),
            "r_deduce": ((19, 42, 61), (186, 230, 253)),
            "r_ward": ((16, 37, 54), (125, 211, 252)),
            "r_reconstruct": ((16, 37, 54), (125, 211, 252)),
            "r_omniscient": ((19, 42, 61), (186, 230, 253)),
            "r_tower": ((16, 37, 54), (255, 210, 90)),
        },
    },
}

def fit_cover(img: Image.Image, size: tuple[int, int]) -> Image.Image:
    target_w, target_h = size
    img = img.convert("RGB")
    src_w, src_h = img.size
    scale = max(target_w / src_w, target_h / src_h)
    resized = img.resize((int(src_w * scale), int(src_h * scale)), Image.Resampling.LANCZOS)
    left = (resized.width - target_w) // 2
    top = (resized.height - target_h) // 2
    return resized.crop((left, top, left + target_w, top + target_h))

def make_placeholder(size: tuple[int, int], bg: tuple[int, int, int], accent: tuple[int, int, int]) -> Image.Image:
    w, h = size
    img = Image.new("RGB", (w, h), bg)
    draw = ImageDraw.Draw(img)
    cx, cy = w // 2, h // 2
    r = min(w, h) // 3
    draw.ellipse((cx - r, cy - r, cx + r, cy + r), outline=accent, width=3)
    draw.polygon([(cx, cy - r // 2), (cx + r // 2, cy), (cx, cy + r // 2), (cx - r // 2, cy)], outline=accent)
    return img

def main():
    os.makedirs(RAW, exist_ok=True)
    for folder, cfg in TARGETS.items():
        out_dir = ASSETS / folder
        raw_dir = RAW / folder
        out_dir.mkdir(parents=True, exist_ok=True)
        raw_dir.mkdir(parents=True, exist_ok=True)
        w, h = cfg["size"]
        for name, (bg, accent) in cfg["items"].items():
            out_path = out_dir / f"{name}.webp"
            src_match = None
            for ext in (".webp", ".png", ".jpg", ".jpeg"):
                cand = raw_dir / f"{name}{ext}"
                if cand.exists():
                    src_match = cand
                    break
            if src_match:
                im = fit_cover(Image.open(src_match), (w, h))
            else:
                im = make_placeholder((w, h), bg, accent)
            im.save(out_path, "WEBP", quality=82, method=6)
    print("Done generating assets/ WebP files.")

if __name__ == "__main__":
    main()
