# Record every sentence/word with a natural Norwegian neural voice (young female, Bokmål).
# Usage: python scripts/tts.py [concurrency]   (reads audio-src/jobs.json made by build-content.mjs jobs)
import asyncio, json, os, sys, time
import edge_tts
import miniaudio, lameenc

def shrink(src, dst):
    # trim silence, re-encode 40 kbps mono: ~60% smaller, same voice
    d = miniaudio.decode_file(src, output_format=miniaudio.SampleFormat.SIGNED16, nchannels=1, sample_rate=24000)
    s = d.samples
    th = 300
    i = 0
    while i < len(s) and abs(s[i]) < th: i += 1
    j = len(s) - 1
    while j > i and abs(s[j]) < th: j -= 1
    pad = int(0.08 * 24000)
    seg = s[max(0, i - pad):min(len(s), j + pad * 2)]
    e = lameenc.Encoder(); e.set_bit_rate(40); e.set_in_sample_rate(24000); e.set_channels(1); e.set_quality(2)
    open(dst, 'wb').write(e.encode(seg.tobytes()) + e.flush())

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
VOICE = os.environ.get('NP_VOICE', 'nb-NO-PernilleNeural')
RATE = os.environ.get('NP_RATE', '-6%')

async def one(job, sem, stats):
    out = os.path.join(ROOT, job['out'])
    if os.path.exists(out) and os.path.getsize(out) > 500:
        return
    async with sem:
        for attempt in range(4):
            try:
                tmp = out + '.part'
                await edge_tts.Communicate(job['text'], VOICE, rate=RATE).save(tmp)
                if os.path.getsize(tmp) > 500:
                    try:
                        await asyncio.to_thread(shrink, tmp, out)
                        os.remove(tmp)
                    except Exception:
                        os.replace(tmp, out)
                    stats['ok'] += 1
                    return
            except Exception as e:
                stats['last'] = str(e)[:120]
                await asyncio.sleep(1.5 * (attempt + 1))
        stats['fail'] += 1

async def main():
    jobs = json.load(open(os.path.join(ROOT, 'audio-src', 'jobs.json'), encoding='utf-8'))
    n = int(sys.argv[1]) if len(sys.argv) > 1 else 12
    sem = asyncio.Semaphore(n)
    stats = {'ok': 0, 'fail': 0, 'last': ''}
    t0 = time.time()
    tasks = [asyncio.create_task(one(j, sem, stats)) for j in jobs]
    done = 0
    for f in asyncio.as_completed(tasks):
        await f
        done += 1
        if done % 250 == 0:
            print(f"{done}/{len(jobs)} ok={stats['ok']} fail={stats['fail']} {time.time()-t0:.0f}s {stats['last']}", flush=True)
    print(f"DONE {len(jobs)} ok={stats['ok']} fail={stats['fail']} {time.time()-t0:.0f}s {stats['last']}", flush=True)

asyncio.run(main())
