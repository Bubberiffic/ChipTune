"""Builds small SF2 and DLS files with known contents for testing ChipTune's parser."""
import struct, math, random, sys
out = sys.argv[1]
random.seed(1)
def chunk(cid, data):
    if len(data) % 2: data += b'\0'
    return cid.encode() + struct.pack('<I', len(data) if len(data) % 2 == 0 else len(data)) + data
def ck(cid, data):  # exact size, padded
    pad = b'\0' if len(data) % 2 else b''
    return cid.encode() + struct.pack('<I', len(data)) + data + pad
def lst(typ, data): return ck('LIST', typ.encode() + data)
def zstr(s, n): b = s.encode()[:n-1]; return b + b'\0' * (n - len(b))
sr = 44100
# ---------- samples ----------
saw = [int(12000 * (2 * ((i % 200) / 200) - 1)) for i in range(sr)]          # 220.5 Hz (A3 + 3.9 c)
sine = [int(12000 * math.sin(2 * math.pi * i / 50)) for i in range(sr)]       # 882 Hz  (A5 + 3.9 c)
click = [int(20000 * random.uniform(-1, 1) * math.exp(-i / 1500)) for i in range(int(sr * 0.2))]
data = b''; hdrs = []
for name, s, root, lp in (('SawLow', saw, 57, (200 * 100, 200 * 200)), ('SineHigh', sine, 81, (50 * 400, 50 * 800)), ('Click', click, 60, (0, 0))):
    start = len(data) // 2
    data += struct.pack('<%dh' % len(s), *s) + b'\0' * 92
    end = start + len(s)
    hdrs.append((name, start, end, start + lp[0], start + lp[1], sr, root, -4 if lp[1] else 0))
shdr = b''.join(zstr(n, 20) + struct.pack('<5IBbHH', st, en, ls, le, rate, root, corr, 0, 1) for n, st, en, ls, le, rate, root, corr in hdrs)
shdr += zstr('EOS', 20) + b'\0' * 26
def g(op, amt): return struct.pack('<Hh', op, amt)
def rng(op, lo, hi): return struct.pack('<HBB', op, lo, hi)
tc = lambda s: int(round(1200 * math.log2(s)))
# instruments: list of zones (list of gen bytes)
insts = [
    ('Keys', [[g(34, tc(0.01)), g(38, tc(0.3))],                                   # global zone
              [rng(43, 0, 71), g(54, 1), g(53, 0)],
              [rng(43, 72, 127), g(17, 250), g(54, 1), g(53, 1)]]),
    ('Kit', [[rng(43, 36, 36), g(53, 2)], [rng(43, 38, 38), g(51, 12), g(53, 2)]]),
]
presets = [  # name, program, bank, zones
    ('Test Keys', 0, 0, [[g(48, 60), g(41, 0)]]),
    ('Test Kit', 0, 128, [[g(41, 1)]]),
    ('Test Keys Up', 5, 0, [[g(51, 12), g(41, 0)]]),
]
def build(items, nameLen):
    hdr = b''; bag = b''; gen = b''; gi = 0; bi = 0
    for it in items:
        name, zones = it[0], it[-1]
        hdr += (zstr(name, 20) + struct.pack('<HHH', it[1], it[2], bi) + b'\0' * 12) if nameLen == 38 else (zstr(name, 20) + struct.pack('<H', bi))
        for z in zones:
            bag += struct.pack('<HH', gi, 0); bi += 1
            for x in z: gen += x; gi += 1
    hdr += (zstr('EOP', 20) + struct.pack('<HHH', 0, 0, bi) + b'\0' * 12) if nameLen == 38 else (zstr('EOI', 20) + struct.pack('<H', bi))
    bag += struct.pack('<HH', gi, 0); gen += b'\0' * 4
    return hdr, bag, gen
phdr, pbag, pgen = build(presets, 38)
inst, ibag, igen = build(insts, 22)
mod = b'\0' * 10
pdta = lst('pdta', ck('phdr', phdr) + ck('pbag', pbag) + ck('pmod', mod) + ck('pgen', pgen) + ck('inst', inst) + ck('ibag', ibag) + ck('imod', mod) + ck('igen', igen) + ck('shdr', shdr))
info = lst('INFO', ck('ifil', struct.pack('<HH', 2, 1)) + ck('isng', b'EMU8000\0') + ck('INAM', b'ChipTune Test Font\0\0'))
sf2 = ck('RIFF', b'sfbk' + info + lst('sdta', ck('smpl', data)) + pdta)
open(out + '/ChipTune Test.sf2', 'wb').write(sf2)

# ---------- DLS ----------
sr2 = 22050
saw2 = [int(12000 * (2 * ((i % 100) / 100) - 1)) for i in range(sr2)]        # 220.5 Hz
noise8 = bytes(int(128 + 100 * random.uniform(-1, 1) * math.exp(-i / 800)) & 0xff for i in range(int(sr2 * 0.2)))
def wave(pcm, bits, unity, fine, loop):
    fmt = struct.pack('<HHIIHH', 1, 1, sr2, sr2 * bits // 8, bits // 8, bits)
    loops = struct.pack('<IIII', 16, 0, loop[0], loop[1]) if loop else b''
    ws = struct.pack('<IHhiII', 20, unity, fine, 0, 0, 1 if loop else 0) + loops
    return lst('wave', ck('fmt ', fmt) + ck('wsmp', ws) + ck('data', pcm))
w0 = wave(struct.pack('<%dh' % len(saw2), *saw2), 16, 57, -4, (100 * 50, 100 * 100))
w1 = wave(noise8, 8, 60, 0, None)
wvpl = lst('wvpl', w0 + w1)
ptbl = ck('ptbl', struct.pack('<II', 8, 2) + struct.pack('<II', 0, len(w0)))
def art(conns):
    return lst('lart', ck('art1', struct.pack('<II', 8, len(conns)) + b''.join(struct.pack('<HHHHi', 0, 0, d, 0, v) for d, v in conns)))
def region(lo, hi, table):
    return lst('rgn ', ck('rgnh', struct.pack('<HHHHHH', lo, hi, 0, 127, 0, 0)) + ck('wlnk', struct.pack('<HHII', 0, 0, 1, table)))
def ins(name, bank, prog, regions, conns):
    return lst('ins ', ck('insh', struct.pack('<III', len(regions), bank, prog)) + lst('lrgn', b''.join(regions)) + art(conns) + lst('INFO', ck('INAM', name.encode() + b'\0')))
T = lambda s: int(round(1200 * math.log2(s) * 65536))
lins = lst('lins', ins('DLS Saw', 0, 0, [region(0, 127, 0)], [(0x0206, T(0.005)), (0x0209, T(0.25)), (0x020A, 1000 * 65536)]) +
                   ins('DLS Kit', 0x80000000, 0, [region(36, 36, 1)], [(0x0209, T(0.05))]))
dls = ck('RIFF', b'DLS ' + ck('colh', struct.pack('<I', 2)) + lins + ptbl + wvpl)
open(out + '/ChipTune Test.dls', 'wb').write(dls)
print('wrote', len(sf2), 'byte SF2 and', len(dls), 'byte DLS')
