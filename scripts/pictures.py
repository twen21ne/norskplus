"""Word pictures for Norsk+ cards (free Pollinations images, 1 per ~45 s).

Resumable: skips words that already have img/<hash>.webp. Order: level 1 first, then 2, 3.
Every 40 new pictures it commits and pushes img/ so the live app gets them.
Usage: python scripts/pictures.py [--max N] [--no-push]
Log: gen/pictures.log
"""
import hashlib, io, json, os, subprocess, sys, time, urllib.parse, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
IMG = os.path.join(ROOT, "img")
LOG = os.path.join(ROOT, "gen", "pictures.log")
STYLE = "flat vector illustration, soft pastel colors, simple shapes, one clear subject, centered, plain light background, no text, no letters, no words"
GAP = 46  # seconds between requests (free limit: 1 image / 45 s per network)


def fnv(s: str) -> str:
    """Same 32-bit FNV-1a as js/pics.js, so the app finds the file without a list."""
    h = 0x811C9DC5
    for b in s.encode("utf-8"):
        h ^= b
        h = (h * 0x01000193) & 0xFFFFFFFF
    return f"{h:08x}"


def log(msg):
    line = time.strftime("%Y-%m-%d %H:%M:%S ") + msg
    print(line, flush=True)
    with open(LOG, "a", encoding="utf-8") as f:
        f.write(line + "\n")


def prompt_for(w):
    idea = (w.get("img") or "").strip()
    if not idea:
        idea = f"the meaning of the English word '{w['en']}'"
        if w.get("exEn"):
            idea += f", in this situation: {w['exEn']}"
    return f"{STYLE}: {idea}"


def fetch(w, seed):
    q = urllib.parse.quote(prompt_for(w), safe="")
    url = f"https://image.pollinations.ai/prompt/{q}?width=320&height=368&nologo=true&seed={seed}&model=flux"
    req = urllib.request.Request(url, headers={"User-Agent": "norskplus-pictures/1.0"})
    with urllib.request.urlopen(req, timeout=180) as r:
        ctype = r.headers.get("content-type", "")
        data = r.read()
    if not ctype.startswith("image/"):
        raise RuntimeError(f"not an image: {ctype} {data[:200]!r}")
    return data


def save(data, path):
    from PIL import Image
    im = Image.open(io.BytesIO(data)).convert("RGB")
    w, h = im.size
    im = im.crop((0, 0, w, min(h, w)))  # drop the bottom strip with the service watermark
    im = im.resize((256, 256), Image.LANCZOS)
    tmp = path + ".tmp"
    im.save(tmp, "WEBP", quality=62, method=6)
    os.replace(tmp, path)


def write_list():
    """data/pics.json: hashes of existing pictures, so the app only asks for those."""
    names = sorted(f[:-5] for f in os.listdir(IMG) if f.endswith(".webp"))
    with open(os.path.join(ROOT, "data", "pics.json"), "w", encoding="utf-8") as f:
        json.dump(names, f)


def push(n):
    write_list()
    try:
        subprocess.run(["git", "add", "img", "data/pics.json"], cwd=ROOT, check=True, capture_output=True)
        r = subprocess.run(["git", "commit", "-m", f"Word pictures (+{n})", "--", "img", "data/pics.json"], cwd=ROOT, capture_output=True, text=True)
        if r.returncode == 0:
            subprocess.run(["git", "push", "-q"], cwd=ROOT, check=True, capture_output=True, timeout=300)
            log(f"pushed {n} new pictures")
    except Exception as e:  # never stop the job because of git
        log(f"push failed: {e}")


def main():
    max_n = int(sys.argv[sys.argv.index("--max") + 1]) if "--max" in sys.argv else 10**9
    do_push = "--no-push" not in sys.argv
    os.makedirs(IMG, exist_ok=True)
    words = json.load(open(os.path.join(ROOT, "data", "vocab.json"), encoding="utf-8"))
    words = [w for w in words if w.get("t") != "mine"]
    pp = os.path.join(ROOT, "gen", "img-prompts.json")
    prompts = json.load(open(pp, encoding="utf-8")) if os.path.exists(pp) else {}
    for w in words:
        w["img"] = prompts.get(w["id"], "")
    words.sort(key=lambda w: (w.get("lvl", 2), w.get("rank", 10**6), w.get("_i", 0)))
    todo = [w for w in words if not os.path.exists(os.path.join(IMG, fnv(w["id"]) + ".webp"))]
    log(f"start: {len(words)} words, {len(todo)} without a picture")
    done = since_push = fails = 0
    for w in todo:
        if done >= max_n:
            break
        path = os.path.join(IMG, fnv(w["id"]) + ".webp")
        for attempt in range(4):
            t0 = time.time()
            try:
                save(fetch(w, seed=int(fnv(w["id"]), 16) % 100000 + attempt), path)
                done += 1
                since_push += 1
                fails = 0
                log(f"ok {done}/{len(todo)} {w['id']}")
                break
            except Exception as e:
                fails += 1
                msg = str(e)[:160]
                wait = 60 if ("429" in msg or "402" in msg or "503" in msg or "limit" in msg.lower()) else 20
                log(f"retry {w['id']} ({attempt + 1}/4): {msg}; waiting {wait}s")
                time.sleep(wait)
            finally:
                time.sleep(max(0, GAP - (time.time() - t0)))
        if fails >= 20:
            log("20 failures in a row: pausing 15 min")
            time.sleep(900)
            fails = 0
        if do_push and since_push >= 40:
            push(since_push)
            since_push = 0
    if do_push and since_push:
        push(since_push)
    write_list()
    log(f"finished: {done} new pictures")


if __name__ == "__main__":
    main()
