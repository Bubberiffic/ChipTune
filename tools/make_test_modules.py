#!/usr/bin/env python3
"""Writes small test modules (MOD, XM, IT, FTM) for tools/module_test.mjs.

    python3 tools/make_test_modules.py /tmp/mods

Each file uses the features ChipTune's importer handles, with known pitches, timing and structure.
"""
import math, os, random, struct, sys

out = sys.argv[1] if len(sys.argv) > 1 else '/tmp/mods'
os.makedirs(out, exist_ok=True)
random.seed(7)

def sine8(period, n):  # signed 8-bit sine bytes
    return bytes((int(round(100 * math.sin(2 * math.pi * i / period))) & 0xff) for i in range(n))

def noise8(n):
    return bytes(random.randrange(256) for _ in range(n))

# ------------------------------------------------------------------ MOD (4 channels, M.K.)
def mod():
    title = b'ModTest'.ljust(20, b'\0')
    smp_data = [sine8(32, 64), noise8(2000)]
    hdr = b''
    for i in range(31):
        if i == 0:   # looped sine, full volume
            hdr += b'sine'.ljust(22, b'\0') + struct.pack('>HBBHH', 32, 0, 64, 0, 32)
        elif i == 1:  # one-shot noise, volume 48
            hdr += b'noise'.ljust(22, b'\0') + struct.pack('>HBBHH', 1000, 0, 48, 0, 1)
        else:
            hdr += b''.ljust(22, b'\0') + struct.pack('>HBBHH', 0, 0, 0, 0, 1)
    PER = {'C-2': 428, 'D-2': 381, 'E-2': 339, 'G-2': 285, 'C-3': 214}
    def cell(note=None, ins=0, fx=0, prm=0):
        p = PER[note] if note else 0
        return bytes([(ins & 0xf0) | (p >> 8), p & 0xff, ((ins & 15) << 4) | fx, prm])
    def pattern(rows):  # rows: {row: {ch: cell}}
        b = b''
        for r in range(64):
            for c in range(4):
                b += rows.get(r, {}).get(c, cell())
        return b
    drums = {r: {1: cell('C-2', 2)} for r in range(0, 64, 8)}
    def with_drums(d):
        x = {r: dict(v) for r, v in drums.items()}
        for r, v in d.items(): x.setdefault(r, {}).update(v)
        return x
    p0 = with_drums({0: {0: cell('C-2', 1)}, 16: {0: cell('E-2', 1)}, 32: {0: cell('G-2', 1)},
                     48: {0: cell('C-3', 1, 3, 0x20)},           # tone porta to C-3: a slide
                     4: {2: cell('D-2', 1, 0xE, 0xC3)}})          # D-2 cut after 3 ticks
    p1 = with_drums({0: {0: cell('E-2', 1, 0xC, 32)}})            # half volume
    p2 = with_drums({0: {0: cell('G-2', 1)}, 8: {3: cell(None, 0, 0xB, 0)}})  # jump back to order 0: song loops
    order = bytes([0, 1, 0, 2]) + bytes(124)
    data = title + hdr + bytes([4, 127]) + order + b'M.K.' + pattern(p0) + pattern(p1) + pattern(p2) + b''.join(smp_data)
    open(os.path.join(out, 'test.mod'), 'wb').write(data)

# ------------------------------------------------------------------ XM
def xm():
    chans, rows0 = 2, 32
    def packed_pattern(rows, n):
        b = b''
        for r in range(n):
            for c in range(chans):
                note, ins, vol, fx, prm = rows.get(r, {}).get(c, (0, 0, 0, 0, 0))
                if not any((note, ins, vol, fx, prm)):
                    b += b'\x80'
                else:
                    b += bytes([0x9f, note, ins, vol, fx, prm])
        return struct.pack('<IBHH', 9, 0, n, len(b)) + b
    C4, E4, G4, C3, C5 = 49, 53, 56, 37, 61
    pat0 = {0: {0: (C4, 1, 0, 0, 0), 1: (C3, 2, 0, 0, 0)},
            8: {0: (E4, 0, 0x30, 0, 0)},                 # volume column 0x30 = 32/64
            12: {0: (97, 0, 0, 0, 0)},                    # key off
            16: {0: (G4, 1, 0, 0xF, 6), 1: (C5, 2, 0, 0, 0)},  # speed 6 from here (rows twice as long)
            20: {0: (C5, 0, 0xF4, 0, 0)},                 # volume-column tone porta: slide to C5
            }
    pat1 = {0: {0: (C4, 1, 0, 0xD, 0x00)}}                # pattern break to row 0 of the next order: ends here
    header = (b'Extended Module: ' + b'XmTest'.ljust(20, b'\0') + b'\x1a' + b'ChipTune test'.ljust(20, b'\0') + struct.pack('<H', 0x104))
    order = bytes([0, 1]) + bytes(254)
    h = struct.pack('<IHHHHHHHH', 276, 2, 0, chans, 2, 2, 1, 3, 150) + order
    data = header + h + packed_pattern(pat0, rows0) + packed_pattern(pat1, 16)
    # instrument 1: one 16-bit sine sample, relative note +12, volume envelope with sustain
    def instrument(name, samples, keymap, env):
        ins = struct.pack('<I', 263) + name.ljust(22, b'\0') + b'\0' + struct.pack('<H', len(samples))
        ins += struct.pack('<I', 40) + bytes(keymap)
        pts = env['points'] + [(0, 0)] * (12 - len(env['points']))
        ins += b''.join(struct.pack('<HH', t, v) for t, v in pts) + bytes(48)
        ins += bytes([len(env['points']), 0, env['sustain'], 0, 0, 0, 0, 0, env['type'], 0, 0, 0, 0, 0]) + struct.pack('<H', env['fade'])
        ins = ins.ljust(263, b'\0')
        hdrs, datas = b'', b''
        for s in samples:
            hdrs += struct.pack('<IIIBbBBbB', len(s['data']), s['ls'], s['ll'], s['vol'], 0, s['type'], 128, s['rel'], 0) + s['name'].ljust(22, b'\0')
            datas += s['data']
        return ins + hdrs + datas
    def delta16(vals):
        prev, b = 0, b''
        for v in vals: b += struct.pack('<h', (v - prev + 32768) % 65536 - 32768); prev = v
        return b
    def delta8(vals):
        prev, b = 0, b''
        for v in vals: b += bytes([(v - prev) & 0xff]); prev = v
        return b
    sine16 = [int(round(20000 * math.sin(2 * math.pi * i / 64))) for i in range(256)]
    s1 = {'name': b'sine16', 'data': delta16(sine16), 'ls': 0, 'll': 512, 'vol': 64, 'type': 16 | 1, 'rel': 12}
    i1 = instrument(b'Lead', [s1], [0] * 96, {'points': [(0, 0), (4, 64), (10, 40), (30, 0)], 'sustain': 2, 'type': 1 | 2, 'fade': 2048})
    sq = [((100 if (i // 16) % 2 else -100) & 0xff) for i in range(128)]
    lo = {'name': b'low', 'data': delta8([x if x < 128 else x - 256 for x in sq]), 'ls': 0, 'll': 128, 'vol': 40, 'type': 1, 'rel': 0}
    hi = {'name': b'high', 'data': delta8([x if x < 128 else x - 256 for x in sq]), 'ls': 0, 'll': 128, 'vol': 40, 'type': 2, 'rel': 0}  # ping-pong
    keymap = [0] * 48 + [1] * 48   # below C-4 -> sample 0, from C-4 up -> sample 1
    i2 = instrument(b'Split', [lo, hi], keymap, {'points': [], 'sustain': 0, 'type': 0, 'fade': 0})
    open(os.path.join(out, 'test.xm'), 'wb').write(data + i1 + i2)

# ------------------------------------------------------------------ IT (instrument mode, one compressed sample)
def it_compress8_modec(vals):
    """IT214 8-bit, using only 9-bit 'mode C' values (no width changes): a valid compressed block."""
    bits, prev = [], 0
    for v in vals:
        d = (v - prev) & 0xff; prev = v
        for k in range(9): bits.append((d >> k) & 1 if k < 8 else 0)
    data = bytearray((len(bits) + 7) // 8)
    for i, b in enumerate(bits):
        if b: data[i >> 3] |= 1 << (i & 7)
    return struct.pack('<H', len(data)) + bytes(data)

def it():
    nOrd, nIns, nSmp, nPat = 5, 1, 2, 2
    orders = bytes([0, 254, 1, 0, 255])  # "+++" separator between 0 and 1; second 0 is jumped over
    hdr = b'IMPM' + b'ItTest'.ljust(26, b'\0') + struct.pack('<H', 0x1004)
    hdr += struct.pack('<HHHHHHHH', nOrd, nIns, nSmp, nPat, 0x0214, 0x0214, 1 | 4, 0)
    hdr += bytes([128, 48, 4, 125, 128, 0]) + struct.pack('<HII', 0, 0, 0)
    hdr += bytes([32] * 64) + bytes([64] * 64)
    assert len(hdr) == 0xC0
    base = 0xC0 + nOrd + 4 * (nIns + nSmp + nPat)
    # instrument: notes below C-5 use sample 2 (square), C-5 and up sample 1 (compressed sine)
    ins = b'IMPI' + b''.ljust(12, b'\0') + b'\0' + bytes([0, 0, 0]) + struct.pack('<H', 256) + bytes([0, 60, 128, 32, 0, 0]) + struct.pack('<H', 0x214) + bytes([2, 0])
    ins += b'Keys'.ljust(26, b'\0') + bytes([0, 0, 0, 0]) + struct.pack('<H', 0)
    km = b''.join(bytes([n, 2 if n < 60 else 1]) for n in range(120))
    ins += km
    env = bytes([1 | 4, 3, 0, 0, 1, 1]) + b''.join(bytes([v]) + struct.pack('<H', t) for v, t in [(64, 0), (32, 6), (0, 20)]) + bytes(3 * 22) + b'\0'
    ins += env
    ins = ins.ljust(554, b'\0')
    sine = [int(round(90 * math.sin(2 * math.pi * i / 32))) for i in range(256)]
    comp = it_compress8_modec(sine)
    square = bytes(((60 if (i // 8) % 2 else -60) & 0xff) for i in range(64))
    def imps(name, flags, vol, length, c5, ptr, cvt=1, lb=0, le=0):
        return (b'IMPS' + b''.ljust(12, b'\0') + b'\0' + bytes([64, flags, vol]) + name.ljust(26, b'\0') + bytes([cvt, 32])
                + struct.pack('<IIIIIII', length, lb, le, c5, 0, 0, ptr) + bytes(4))
    def pack_pattern(rows, n=64):
        b = b''
        for r in range(n):
            for ch, (note, insn, vol, cmd, prm) in sorted(rows.get(r, {}).items()):
                mask = (1 if note is not None else 0) | (2 if insn else 0) | (4 if vol is not None else 0) | (8 if cmd else 0)
                b += bytes([(ch + 1) | 128, mask])
                if note is not None: b += bytes([note])
                if insn: b += bytes([insn])
                if vol is not None: b += bytes([vol])
                if cmd: b += bytes([cmd, prm])
            b += b'\0'
        return struct.pack('<HH', len(b), n) + bytes(4) + b
    A, B, C, G, S, T = 1, 2, 3, 7, 19, 20
    p0 = {0: {0: (60, 1, None, T, 150), 1: (48, 1, None, 0, 0)},   # tempo 150; C-5 compressed sine, C-4 square
          4: {1: (None, 0, None, S, 0xC2)},                       # SC2: cut the C-4 after 2 ticks
          8: {0: (64, 0, 32, 0, 0)},                              # E-5 at volume 32
          12: {0: (67, 0, None, G, 0x10)},                        # tone porta to G-5: slide
          16: {0: (255, 0, None, 0, 0), 1: (50, 1, None, S, 0xD2)},  # note off; D-4 delayed 2 ticks
          24: {0: (60, 1, None, C, 4)}}                           # break to row 4 of the next order
    p1 = {4: {0: (72, 1, None, A, 8)},                            # (starts at row 4) C-6, speed 8
          8: {0: (254, 0, None, B, 0)}}                           # note cut; jump to order 0: the song loops
    pat0, pat1 = pack_pattern(p0), pack_pattern(p1, 32)
    ins_off = base
    smp1_off = ins_off + len(ins)
    smp2_off = smp1_off + 80
    pat0_off = smp2_off + 80
    pat1_off = pat0_off + len(pat0)
    data1_off = pat1_off + len(pat1)
    data2_off = data1_off + len(comp)
    s1 = imps(b'sine (compressed)', 1 | 8 | 16, 64, 256, 8363, data1_off, lb=0, le=256)
    s2 = imps(b'square', 1 | 16, 48, 64, 8363, data2_off, lb=0, le=64)
    offs = struct.pack('<I', ins_off) + struct.pack('<II', smp1_off, smp2_off) + struct.pack('<II', pat0_off, pat1_off)
    data = hdr + orders + offs + ins + s1 + s2 + pat0 + pat1 + comp + square
    open(os.path.join(out, 'test.it'), 'wb').write(data)

# ------------------------------------------------------------------ FamiTracker .ftm (version 0x0440)
def ftm():
    blocks = []
    def block(name, ver, body):
        blocks.append(name.encode().ljust(16, b'\0') + struct.pack('<ii', ver, len(body)) + body)
    I = lambda *v: b''.join(struct.pack('<i', x) for x in v)
    # PARAMS v6: chips, channels, machine, engine speed, vibrato, highlight x2, split
    block('PARAMS', 6, bytes([0]) + I(5, 0, 0, 0, 4, 16, 32))
    block('INFO', 1, b'FtmTest'.ljust(32, b'\0') + b'Tester'.ljust(32, b'\0') + bytes(32))
    # HEADER v3: two songs, titles, per channel: type + effect columns for each song
    h = bytes([1]) + b'First song\0' + b'Second song\0'
    for c in range(5): h += bytes([c, 0, 0])
    block('HEADER', 3, h)
    # INSTRUMENTS v6: 0 = lead (volume seq 0, duty seq 0), 1 = chord (arp seq 0), 2 = drums (DPCM C-3)
    def inst(idx, seqs, dpcm=None, name=b''):
        b = I(idx) + bytes([1]) + I(5)
        for k in range(5):
            on, sidx = seqs.get(k, (0, 0)); b += bytes([on, sidx])
        for n in range(8 * 12):
            if dpcm and n in dpcm: b += bytes([dpcm[n][0] + 1, dpcm[n][1], 0xff])
            else: b += bytes([0, 0, 0xff])
        return b + I(len(name)) + name
    ib = I(3) + inst(0, {0: (1, 0), 4: (1, 0)}, name=b'Lead') + inst(1, {1: (1, 0)}, name=b'Chord') + inst(2, {}, {2 * 12 + 0: (0, 15)}, name=b'Drums')
    block('INSTRUMENTS', 6, ib)
    # SEQUENCES v6: volume 0 (15,12,10,8 loop 3), arpeggio 0 (0,4,7 loop 0), duty 0 (1 = 25%)
    def seq(idx, typ, vals, loop):
        return I(idx, typ) + bytes([len(vals)]) + I(loop) + bytes(v & 0xff for v in vals)
    sq = I(3) + seq(0, 0, [15, 12, 10, 8], 3) + seq(0, 1, [0, 4, 7], 0) + seq(0, 4, [1], -1)
    sq += I(-1, 0) * 3
    block('SEQUENCES', 6, sq)
    # FRAMES v3: song 1 = 3 frames, speed 6, tempo 150, 32 rows; song 2 = 1 frame
    fr = I(3, 6, 150, 32) + bytes([0, 0, 0, 0, 0]) + bytes([1, 1, 1, 1, 1]) + bytes([2, 0, 0, 0, 0])
    fr += I(1, 3, 150, 16) + bytes([0, 0, 0, 0, 0])
    block('FRAMES', 3, fr)
    # PATTERNS v5: row as int, one effect column (effect + param, empty = 2 zero bytes)
    def item(row, note, octv, ins, vol, fx=(0, 0)):
        return I(row) + bytes([note, octv, ins, vol, fx[0], fx[1]])
    def pat(track, ch, idx, items):
        return I(track, ch, idx, len(items)) + b''.join(items)
    NONE_I, NONE_V = 64, 16
    pb = b''
    pb += pat(0, 0, 0, [item(0, 1, 4, 0, 15), item(8, 5, 4, NONE_I, 8), item(12, 0, 0, NONE_I, NONE_V, (6, 4)),
                        item(13, 8, 4, NONE_I, NONE_V), item(20, 0, 0, NONE_I, NONE_V, (6, 0)), item(24, 1, 5, NONE_I, NONE_V),
                        item(28, 14, 0, NONE_I, NONE_V)])    # C-4 lead; E-4 vol 8; 304 on; G-4 slides; 300; C-5; HALT
    pb += pat(0, 2, 0, [item(0, 10, 3, 1, NONE_V), item(16, 13, 0, NONE_I, NONE_V)])   # A-3 chord (arp), RELEASE
    pb += pat(0, 3, 0, [item(0, 4, 1, 0, 10), item(8, 4, 1, 0, 10)])                   # noise "F-#" (15), vol 10
    pb += pat(0, 4, 0, [item(0, 1, 2, 2, NONE_V)])                                      # DPCM C-3
    pb += pat(0, 0, 1, [item(0, 3, 4, 0, 15)])                                          # D-4
    pb += pat(0, 0, 2, [item(0, 1, 4, 0, 15), item(4, 0, 0, NONE_I, NONE_V, (2, 0))])   # C-4, then B00: back to frame 0
    pb += pat(1, 0, 0, [item(0, 8, 3, 0, 15)])                                          # song 2: G-3
    block('PATTERNS', 5, pb)
    # DPCM SAMPLES v1: one 64-byte sample
    dp = bytes([0b10101010] * 32 + [0xff] * 16 + [0x00] * 15) + b'\x55'
    block('DPCM SAMPLES', 1, bytes([1, 0]) + I(4) + b'kick' + I(len(dp)) + dp)
    data = b'FamiTracker Module' + struct.pack('<I', 0x0440) + b''.join(blocks) + b'END'
    open(os.path.join(out, 'test.ftm'), 'wb').write(data)

mod(); xm(); it(); ftm()
print('wrote', ', '.join(sorted(os.listdir(out))), 'to', out)
