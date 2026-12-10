"""Bytes <-> PNG (8-bit Graustufen). Format der Nutzlast: b'KPI1' + 4 Byte Länge (big endian) + Daten."""
import struct, zlib, sys, hashlib

W = 1024

def encode(data: bytes) -> bytes:
    payload = b'KPI1' + struct.pack('>I', len(data)) + data
    h = (len(payload) + W - 1) // W
    payload += b'\0' * (h * W - len(payload))
    raw = b''.join(b'\0' + payload[i*W:(i+1)*W] for i in range(h))
    def chunk(t, d):
        c = struct.pack('>I', len(d)) + t + d
        return c + struct.pack('>I', zlib.crc32(t + d) & 0xffffffff)
    ihdr = struct.pack('>IIBBBBB', W, h, 8, 0, 0, 0, 0)
    return b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', ihdr) + chunk(b'IDAT', zlib.compress(raw, 9)) + chunk(b'IEND', b'')

def decode(png: bytes) -> bytes:
    assert png[:8] == b'\x89PNG\r\n\x1a\n', 'kein PNG'
    pos, idat, w, h = 8, b'', None, None
    while pos < len(png):
        n = struct.unpack('>I', png[pos:pos+4])[0]; t = png[pos+4:pos+8]; d = png[pos+8:pos+8+n]
        if t == b'IHDR':
            w, h, bd, ct = struct.unpack('>IIBB', d[:10])
            assert bd == 8 and ct == 0, 'falsches PNG-Format'
        elif t == b'IDAT':
            idat += d
        pos += 12 + n
    raw = zlib.decompress(idat)
    out = bytearray()
    for r in range(h):
        row = raw[r*(w+1):(r+1)*(w+1)]
        assert row[0] == 0, 'unerwarteter PNG-Filter'
        out += row[1:]
    assert out[:4] == b'KPI1', 'keine Bildschirm-Daten'
    n = struct.unpack('>I', bytes(out[4:8]))[0]
    return bytes(out[8:8+n])

if __name__ == '__main__':
    mode, src, dst = sys.argv[1:4]
    b = open(src, 'rb').read()
    out = encode(b) if mode == 'enc' else decode(b)
    open(dst, 'wb').write(out)
    print(mode, len(b), '->', len(out), hashlib.sha256(out).hexdigest()[:16])
