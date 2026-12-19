(function () {
  'use strict';

  var $ = function (s) { return document.querySelector(s); };
  var $$ = function (s) { return Array.prototype.slice.call(document.querySelectorAll(s)); };

  /* ============================================================
     一、编码表：字符 → 字节
     ============================================================ */
  var ENCS = [
    { key: 'gbk', name: 'GBK（简体中文，含 GB2312）', kind: 'map', label: 'gbk' },
    { key: 'gb18030', name: 'GB18030（简体/繁体，四字节）', kind: 'gb18030' },
    { key: 'gb2312', name: 'GB2312（仅常用简体）', kind: 'map', label: 'gbk',
      filter: function (b) { return b.length === 1 ? b[0] < 0x80 : (b[0] >= 0xA1 && b[0] <= 0xF7 && b[1] >= 0xA1 && b[1] <= 0xFE); } },
    { key: 'big5', name: 'Big5（繁体中文）', kind: 'map', label: 'big5' },
    { key: 'shift_jis', name: 'Shift_JIS（日文）', kind: 'map', label: 'shift_jis' },
    { key: 'euc-kr', name: 'EUC-KR（韩文）', kind: 'map', label: 'euc-kr' },
    { key: 'utf-8', name: 'UTF-8', kind: 'utf8' },
    { key: 'utf-16le', name: 'UTF-16LE', kind: 'utf16le' },
    { key: 'utf-16be', name: 'UTF-16BE', kind: 'utf16be' },
    { key: 'windows-1252', name: 'Windows-1252（西欧）', kind: 'map', label: 'windows-1252', sb: true },
    { key: 'iso-8859-1', name: 'ISO-8859-1（Latin-1）', kind: 'map', label: 'iso-8859-1', sb: true },
    { key: 'koi8-r', name: 'KOI8-R（俄文）', kind: 'map', label: 'koi8-r', sb: true },
    { key: 'ascii', name: 'ASCII（仅 0x00–0x7F）', kind: 'ascii' }
  ];
  var ENC_BY_KEY = {};
  ENCS.forEach(function (e) { ENC_BY_KEY[e.key] = e; });

  var supported = {};
  ENCS.forEach(function (e) {
    if (e.kind === 'utf8' || e.kind === 'utf16le' || e.kind === 'utf16be' || e.kind === 'ascii') { supported[e.key] = true; return; }
    try { new TextDecoder(e.label); supported[e.key] = true; } catch (err) { supported[e.key] = false; }
  });

  var maps = {};
  function getMap(label) {
    if (maps[label]) return maps[label];
    var m = new Map();
    var dec = new TextDecoder(label, { fatal: true });
    var one = new Uint8Array(1), two = new Uint8Array(2);
    var add = function (s, b) {
      var a = m.get(s);
      if (!a) { a = []; m.set(s, a); }
      a.push(b);
    };
    var b, hi, lo, s;
    for (b = 0; b < 256; b++) {
      one[0] = b;
      try { s = dec.decode(one); if (s.length === 1) add(s, [b]); } catch (e1) {}
    }
    for (hi = 0x80; hi < 256; hi++) {
      for (lo = 0; lo < 256; lo++) {
        two[0] = hi; two[1] = lo;
        try { s = dec.decode(two); if (s.length === 1 && s !== '\uFFFD') add(s, [hi, lo]); } catch (e2) {}
      }
    }
    maps[label] = m;
    var kv = document.getElementById('kv-map');
    if (kv) kv.textContent = Object.keys(maps).length + ' 张（' + Object.keys(maps).join(' / ').toUpperCase() + '）';
    return m;
  }

  function pick(list, filter) {
    if (!list) return null;
    if (!filter) return list[0];
    for (var i = 0; i < list.length; i++) if (filter(list[i])) return list[i];
    return null;
  }

  function toUtf16(ch, le) {
    var cp = ch.codePointAt(0), units;
    if (cp > 0xFFFF) { var v = cp - 0x10000; units = [0xD800 + (v >> 10), 0xDC00 + (v & 0x3FF)]; }
    else units = [cp];
    var out = [];
    units.forEach(function (u) { if (le) out.push(u & 0xFF, u >> 8); else out.push(u >> 8, u & 0xFF); });
    return out;
  }

  /* GB18030 四字节：指针空间 126*10*126*10，按码点二分查找 */
  var GBN = 126 * 10 * 126 * 10;
  var gbDec = null, gbBuf = new Uint8Array(4);
  function gbAt(p) {
    var t = p % 10, r = (p - t) / 10;
    var b3 = r % 126; r = (r - b3) / 126;
    var b2 = r % 10, hi = (r - b2) / 10;
    gbBuf[0] = 0x81 + hi; gbBuf[1] = 0x30 + b2; gbBuf[2] = 0x81 + b3; gbBuf[3] = 0x30 + t;
    if (!gbDec) gbDec = new TextDecoder('gb18030');
    return gbDec.decode(gbBuf).codePointAt(0);
  }
  function gb18030Four(cp) {
    var lo = 0, hi = GBN - 1;
    while (lo < hi) { var mid = (lo + hi) >> 1; if (gbAt(mid) < cp) lo = mid + 1; else hi = mid; }
    if (gbAt(lo) !== cp) return null;
    var t = lo % 10, r = (lo - t) / 10;
    var b3 = r % 126; r = (r - b3) / 126;
    var b2 = r % 10, h = (r - b2) / 10;
    return [0x81 + h, 0x30 + b2, 0x81 + b3, 0x30 + t];
  }

  function encodeChar(ch, key) {
    var def = ENC_BY_KEY[key];
    if (!def) return null;
    switch (def.kind) {
      case 'utf8': return Array.prototype.slice.call(new TextEncoder().encode(ch));
      case 'utf16le': return toUtf16(ch, true);
      case 'utf16be': return toUtf16(ch, false);
      case 'ascii': { var cp = ch.codePointAt(0); return cp < 0x80 ? [cp] : null; }
      case 'map': return pick(getMap(def.label).get(ch), def.filter);
      case 'gb18030': {
        var b = pick(getMap('gbk').get(ch), function (x) { return !(x.length === 1 && x[0] === 0x80); });
        return b || gb18030Four(ch.codePointAt(0));
      }
    }
    return null;
  }

  /* 文本 → 字节；badMode: 'q' 用 0x3F 代替 | 'skip' 跳过 | 'stop' 中止 */
  function encodeText(str, key, badMode) {
    badMode = badMode || 'q';
    if (ENC_BY_KEY[key] && ENC_BY_KEY[key].kind === 'utf8') {
      return { bytes: new TextEncoder().encode(str), bad: [], aborted: false };
    }
    var out = [], bad = [], aborted = false;
    Array.from(str).forEach(function (ch) {
      var b = encodeChar(ch, key);
      if (b) { for (var i = 0; i < b.length; i++) out.push(b[i]); return; }
      bad.push(ch);
      if (badMode === 'q') out.push(0x3F);
      else if (badMode === 'stop') aborted = true;
    });
    return { bytes: new Uint8Array(out), bad: bad, aborted: aborted };
  }

  function decodeBytes(bytes, key) {
    var def = ENC_BY_KEY[key];
    if (!def) throw new Error('未知编码：' + key);
    switch (def.kind) {
      case 'utf8': return new TextDecoder('utf-8').decode(bytes);
      case 'utf16le': return new TextDecoder('utf-16le').decode(bytes);
      case 'utf16be': return new TextDecoder('utf-16be').decode(bytes);
      case 'ascii': return Array.prototype.map.call(bytes, function (b) { return b < 0x80 ? String.fromCharCode(b) : '\uFFFD'; }).join('');
      case 'gb18030': return new TextDecoder('gb18030').decode(bytes);
      default: return new TextDecoder(def.label).decode(bytes);
    }
  }

  /* ---------- 字节格式化 / 解析 ---------- */
  function hex2(v) { return ('0' + v.toString(16).toUpperCase()).slice(-2); }
  function fmtBytes(bytes, fmt) {
    var arr = Array.prototype.map.call(bytes, function (v) {
      switch (fmt) {
        case 'xnn': return '\\x' + hex2(v);
        case '0x': return '0x' + hex2(v);
        case 'dec': return String(v);
        case 'bin': return ('00000000' + v.toString(2)).slice(-8);
        default: return hex2(v);
      }
    });
    return arr.join(fmt === 'xnn' ? '' : ' ');
  }

  function parseBytes(str, fmt) {
    var t = String(str).trim();
    if (!t) return new Uint8Array(0);
    var vals = [];
    if (fmt === 'dec') {
      t.split(/[\s,;:，；]+/).filter(Boolean).forEach(function (p) {
        var v = parseInt(p, 10);
        if (isNaN(v) || v < 0 || v > 255) throw new Error('非法字节：' + p);
        vals.push(v);
      });
      return new Uint8Array(vals);
    }
    t = t.replace(/0x/gi, '').replace(/\\x/gi, '').replace(/[\s,;:，；\-]+/g, '');
    if (!/^[0-9a-fA-F]*$/.test(t)) throw new Error('含有非十六进制字符');
    if (t.length % 2) throw new Error('十六进制位数不是偶数');
    for (var i = 0; i < t.length; i += 2) vals.push(parseInt(t.substr(i, 2), 16));
    return new Uint8Array(vals);
  }

  /* ============================================================
     二、哈希：MD5 / SHA-1 / SHA-256（纯 JS，按字节计算）
     ============================================================ */
  function utf8Bytes(str) { return new TextEncoder().encode(str); }
  function toHex(bytes) { return Array.prototype.map.call(bytes, hex2).join('').toLowerCase(); }

  function md5(bytes) {
    var K = [], i;
    for (i = 0; i < 64; i++) K[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 4294967296) | 0;
    var S = [7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
             5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
             4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
             6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21];
    var n = bytes.length, bitLen = n * 8;
    var buf = new Uint8Array(((n + 8) >> 6 << 6) + 64);
    buf.set(bytes); buf[n] = 0x80;
    var dv = new DataView(buf.buffer);
    dv.setUint32(buf.length - 8, bitLen >>> 0, true);
    dv.setUint32(buf.length - 4, Math.floor(bitLen / 4294967296), true);
    var a0 = 0x67452301, b0 = 0xefcdab89, c0 = 0x98badcfe, d0 = 0x10325476;
    var M = new Int32Array(16);
    for (var off = 0; off < buf.length; off += 64) {
      for (var j = 0; j < 16; j++) M[j] = dv.getInt32(off + j * 4, true);
      var A = a0, B = b0, C = c0, D = d0;
      for (i = 0; i < 64; i++) {
        var F, g;
        if (i < 16) { F = (B & C) | (~B & D); g = i; }
        else if (i < 32) { F = (D & B) | (~D & C); g = (5 * i + 1) % 16; }
        else if (i < 48) { F = B ^ C ^ D; g = (3 * i + 5) % 16; }
        else { F = C ^ (B | ~D); g = (7 * i) % 16; }
        F = (F + A + K[i] + M[g]) | 0;
        A = D; D = C; C = B;
        B = (B + ((F << S[i]) | (F >>> (32 - S[i])))) | 0;
      }
      a0 = (a0 + A) | 0; b0 = (b0 + B) | 0; c0 = (c0 + C) | 0; d0 = (d0 + D) | 0;
    }
    var out = new Uint8Array(16), odv = new DataView(out.buffer);
    odv.setInt32(0, a0, true); odv.setInt32(4, b0, true); odv.setInt32(8, c0, true); odv.setInt32(12, d0, true);
    return out;
  }

  function sha1(bytes) {
    var n = bytes.length, bitLen = n * 8;
    var buf = new Uint8Array(((n + 8) >> 6 << 6) + 64);
    buf.set(bytes); buf[n] = 0x80;
    var dv = new DataView(buf.buffer);
    dv.setUint32(buf.length - 8, Math.floor(bitLen / 4294967296));
    dv.setUint32(buf.length - 4, bitLen >>> 0);
    var h0 = 0x67452301, h1 = 0xEFCDAB89, h2 = 0x98BADCFE, h3 = 0x10325476, h4 = 0xC3D2E1F0;
    var W = new Int32Array(80), i;
    for (var off = 0; off < buf.length; off += 64) {
      for (i = 0; i < 16; i++) W[i] = dv.getInt32(off + i * 4);
      for (i = 16; i < 80; i++) { var x = W[i - 3] ^ W[i - 8] ^ W[i - 14] ^ W[i - 16]; W[i] = (x << 1) | (x >>> 31); }
      var a = h0, b = h1, c = h2, d = h3, e = h4;
      for (i = 0; i < 80; i++) {
        var f, k;
        if (i < 20) { f = (b & c) | (~b & d); k = 0x5A827999; }
        else if (i < 40) { f = b ^ c ^ d; k = 0x6ED9EBA1; }
        else if (i < 60) { f = (b & c) | (b & d) | (c & d); k = 0x8F1BBCDC; }
        else { f = b ^ c ^ d; k = 0xCA62C1D6; }
        var t = (((a << 5) | (a >>> 27)) + f + e + k + W[i]) | 0;
        e = d; d = c; c = (b << 30) | (b >>> 2); b = a; a = t;
      }
      h0 = (h0 + a) | 0; h1 = (h1 + b) | 0; h2 = (h2 + c) | 0; h3 = (h3 + d) | 0; h4 = (h4 + e) | 0;
    }
    var out = new Uint8Array(20), odv = new DataView(out.buffer);
    odv.setInt32(0, h0); odv.setInt32(4, h1); odv.setInt32(8, h2); odv.setInt32(12, h3); odv.setInt32(16, h4);
    return out;
  }

  var SHA256_K = new Uint32Array([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
  ]);
  function sha256(bytes) {
    var n = bytes.length, bitLen = n * 8;
    var buf = new Uint8Array(((n + 8) >> 6 << 6) + 64);
    buf.set(bytes); buf[n] = 0x80;
    var dv = new DataView(buf.buffer);
    dv.setUint32(buf.length - 8, Math.floor(bitLen / 4294967296));
    dv.setUint32(buf.length - 4, bitLen >>> 0);
    var H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
    var W = new Uint32Array(64), i;
    for (var off = 0; off < buf.length; off += 64) {
      for (i = 0; i < 16; i++) W[i] = dv.getUint32(off + i * 4);
      for (i = 16; i < 64; i++) {
        var s0 = ((W[i - 15] >>> 7) | (W[i - 15] << 25)) ^ ((W[i - 15] >>> 18) | (W[i - 15] << 14)) ^ (W[i - 15] >>> 3);
        var s1 = ((W[i - 2] >>> 17) | (W[i - 2] << 15)) ^ ((W[i - 2] >>> 19) | (W[i - 2] << 13)) ^ (W[i - 2] >>> 10);
        W[i] = (W[i - 16] + s0 + W[i - 7] + s1) >>> 0;
      }
      var a = H[0], b = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
      for (i = 0; i < 64; i++) {
        var S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
        var ch = (e & f) ^ (~e & g);
        var t1 = (h + S1 + ch + SHA256_K[i] + W[i]) >>> 0;
        var S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
        var maj = (a & b) ^ (a & c) ^ (b & c);
        var t2 = (S0 + maj) >>> 0;
        h = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
      }
      H = [(H[0] + a) >>> 0, (H[1] + b) >>> 0, (H[2] + c) >>> 0, (H[3] + d) >>> 0,
           (H[4] + e) >>> 0, (H[5] + f) >>> 0, (H[6] + g) >>> 0, (H[7] + h) >>> 0];
    }
    var out = new Uint8Array(32), odv = new DataView(out.buffer);
    for (i = 0; i < 8; i++) odv.setUint32(i * 4, H[i]);
    return out;
  }

  /* ============================================================
     三、密码类
     ============================================================ */
  function randomInt(n) {
    if (window.crypto && window.crypto.getRandomValues) {
      var max = Math.floor(0x100000000 / n) * n, buf = new Uint32Array(1), v;
      do { window.crypto.getRandomValues(buf); v = buf[0]; } while (v >= max);
      return v % n;
    }
    return Math.floor(Math.random() * n);
  }

  function genPassword(len, opt) {
    var sets = [];
    if (opt.upper) sets.push('ABCDEFGHIJKLMNOPQRSTUVWXYZ');
    if (opt.lower) sets.push('abcdefghijklmnopqrstuvwxyz');
    if (opt.num) sets.push('0123456789');
    if (opt.sym) sets.push('!@#$%^&*()-_=+[]{}<>?/|~');
    if (opt.noAmbig) sets = sets.map(function (s) { return s.replace(/[0O1lI|]/g, ''); }).filter(Boolean);
    if (!sets.length) return { pass: '', pool: 0 };
    var pool = sets.join(''), chars = [];
    sets.forEach(function (s) { chars.push(s.charAt(randomInt(s.length))); });
    while (chars.length < len) chars.push(pool.charAt(randomInt(pool.length)));
    for (var i = chars.length - 1; i > 0; i--) {
      var j = randomInt(i + 1), t = chars[i]; chars[i] = chars[j]; chars[j] = t;
    }
    return { pass: chars.slice(0, len).join(''), pool: pool.length };
  }

  function caesar(str, shift) {
    return str.replace(/[A-Za-z]/g, function (c) {
      var base = c < 'a' ? 65 : 97;
      return String.fromCharCode((c.charCodeAt(0) - base + shift % 26 + 26) % 26 + base);
    });
  }

  function vigenere(str, key, dec) {
    var k = String(key).replace(/[^A-Za-z]/g, '').toUpperCase();
    if (!k) throw new Error('密钥需要至少一个字母');
    var idx = 0;
    return str.replace(/[A-Za-z]/g, function (c) {
      var base = c < 'a' ? 65 : 97;
      var kk = k.charCodeAt(idx++ % k.length) - 65;
      var d = dec ? 26 - kk : kk;
      return String.fromCharCode((c.charCodeAt(0) - base + d) % 26 + base);
    });
  }

  var MORSE = {
    A: '.-', B: '-...', C: '-.-.', D: '-..', E: '.', F: '..-.', G: '--.', H: '....', I: '..', J: '.---',
    K: '-.-', L: '.-..', M: '--', N: '-.', O: '---', P: '.--.', Q: '--.-', R: '.-.', S: '...', T: '-',
    U: '..-', V: '...-', W: '.--', X: '-..-', Y: '-.--', Z: '--..',
    '0': '-----', '1': '.----', '2': '..---', '3': '...--', '4': '....-',
    '5': '.....', '6': '-....', '7': '--...', '8': '---..', '9': '----.',
    '.': '.-.-.-', ',': '--..--', '?': '..--..', "'": '.----.', '!': '-.-.--', '/': '-..-.',
    '(': '-.--.', ')': '-.--.-', '&': '.-...', ':': '---...', ';': '-.-.-.', '=': '-...-',
    '+': '.-.-.', '-': '-....-', '_': '..--.-', '"': '.-..-.', '$': '...-..-', '@': '.--.-.'
  };
  var MORSE_REV = {};
  Object.keys(MORSE).forEach(function (k) { MORSE_REV[MORSE[k]] = k; });

  function morseEncode(str) {
    var skipped = 0;
    var out = String(str).toUpperCase().split(/\s+/).filter(Boolean).map(function (word) {
      var codes = [];
      Array.from(word).forEach(function (ch) {
        if (MORSE[ch]) codes.push(MORSE[ch]); else skipped++;
      });
      return codes.join(' ');
    }).join(' / ');
    return { text: out, skipped: skipped };
  }

  function morseDecode(str) {
    var bad = 0;
    var out = String(str).trim().split(/\s*\/\s*|\s{3,}/).map(function (word) {
      return word.split(/\s+/).filter(Boolean).map(function (code) {
        if (MORSE_REV[code]) return MORSE_REV[code];
        bad++;
        return '';
      }).join('');
    }).join(' ');
    return { text: out, bad: bad };
  }

  /* ---------- Base64 / URL ---------- */
  function b64Encode(str) {
    var bytes = utf8Bytes(str), s = '';
    for (var i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
    return btoa(s);
  }
  function b64Decode(str) {
    var bin = atob(String(str).replace(/\s+/g, ''));
    var bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder('utf-8').decode(bytes);
  }

  /* ---------- 进制 ---------- */
  function parseBigInt(str, base) {
    var s = String(str).trim();
    if (!s) throw new Error('请输入数字');
    var neg = false;
    if (s[0] === '-' || s[0] === '+') { neg = s[0] === '-'; s = s.slice(1); }
    if (/^0[xX]/.test(s)) { base = 16; s = s.slice(2); }
    else if (/^0[bB]/.test(s)) { base = 2; s = s.slice(2); }
    else if (/^0[oO]/.test(s)) { base = 8; s = s.slice(2); }
    if (!s) throw new Error('数字为空');
    var digits = '0123456789abcdefghijklmnopqrstuvwxyz', v = 0n, big = BigInt(base);
    for (var i = 0; i < s.length; i++) {
      var d = digits.indexOf(s.charAt(i).toLowerCase());
      if (d < 0 || d >= base) throw new Error('非法字符：' + s.charAt(i));
      v = v * big + BigInt(d);
    }
    return neg ? -v : v;
  }

  /* ============================================================
     四、界面
     ============================================================ */
  var stats = { conv: 0, pw: 0 };
  var lastBytes = null;

  function esc(s) {
    return String(s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }
  function status(msg, right) {
    $('#status').textContent = msg;
    if (right !== undefined) $('#status2').textContent = right;
  }
  function pad2(n) { return ('0' + n).slice(-2); }

  /* ---------- 时钟（右上角） ---------- */
  function tick() {
    var d = new Date();
    $('#clock').textContent = d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) +
      ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes()) + ':' + pad2(d.getSeconds());
    $('#tray-date').textContent = pad2(d.getMonth() + 1) + '/' + pad2(d.getDate());
  }
  tick();
  window.setInterval(tick, 1000);

  /* ---------- 编码下拉框 ---------- */
  ['#t2b-enc', '#b2t-enc', '#mj-real', '#mj-wrong'].forEach(function (sel) {
    var el = $(sel);
    ENCS.forEach(function (e) {
      if (!supported[e.key]) return;
      var o = document.createElement('option');
      o.value = e.key; o.textContent = e.name;
      el.appendChild(o);
    });
  });
  $('#t2b-enc').value = 'gbk';
  $('#b2t-enc').value = 'gbk';
  $('#mj-real').value = 'utf-8';
  $('#mj-wrong').value = 'gbk';
  (function () {
    var el = $('#cae-shift');
    for (var i = 1; i <= 25; i++) {
      var o = document.createElement('option');
      o.value = i; o.textContent = i + (i === 13 ? '（ROT13）' : '');
      el.appendChild(o);
    }
    el.value = '13';
  })();

  /* ---------- 标签页 / 窗口 ---------- */
  function showTab(key) {
    $$('.tab').forEach(function (t) { t.classList.toggle('is-on', t.dataset.tab === key); });
    $$('.pane').forEach(function (p) { p.classList.toggle('is-on', p.dataset.pane === key); });
    $$('.icon[data-tab]').forEach(function (i) { i.classList.toggle('is-sel', i.dataset.tab === key); });
    closeMenus();
    status('就绪');
  }
  function closeMenus() {
    $$('.menu.is-open').forEach(function (m) { m.classList.remove('is-open'); });
    $('#startmenu').classList.remove('is-open');
  }
  document.addEventListener('click', function (e) {
    var tabBtn = e.target.closest('[data-tab]');
    if (tabBtn) { showTab(tabBtn.dataset.tab); return; }
    var menuBtn = e.target.closest('.menu > button');
    if (menuBtn) {
      var menu = menuBtn.parentNode, open = menu.classList.contains('is-open');
      closeMenus();
      if (!open) menu.classList.add('is-open');
      return;
    }
    if (e.target.closest('#startbtn')) {
      var sm = $('#startmenu'), isOpen = sm.classList.contains('is-open');
      closeMenus();
      if (!isOpen) sm.classList.add('is-open');
      return;
    }
    if (!e.target.closest('.menu') && !e.target.closest('#startmenu')) closeMenus();
  });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeMenus(); });

  /* ---------- 面板 1：编码转换 ---------- */
  function runT2B() {
    var str = $('#t2b-in').value, key = $('#t2b-enc').value;
    var fmt = $('#t2b-fmt').value, badMode = $('#t2b-bad').value;
    var info = $('#t2b-info');
    if (!str) { $('#t2b-out').value = ''; info.textContent = '（空）'; lastBytes = null; status('就绪', '0 字节'); return; }
    var t0 = Date.now();
    var r;
    try { r = encodeText(str, key, badMode); }
    catch (err) { $('#t2b-out').value = ''; info.innerHTML = '<span class="err">转换失败：' + esc(err.message) + '</span>'; return; }
    if (r.aborted) {
      $('#t2b-out').value = ''; lastBytes = null;
      info.innerHTML = '<span class="err">已中止：' + r.bad.length + ' 个字符无法用 ' + esc(ENC_BY_KEY[key].name) + ' 表示 → ' + esc(r.bad.join(' ')) + '</span>';
      status('已中止', '0 字节');
      return;
    }
    lastBytes = r.bytes;
    $('#t2b-out').value = fmtBytes(r.bytes, fmt);
    var msg = r.bytes.length + ' 字节 · ' + Array.from(str).length + ' 个字符 · ' + (Date.now() - t0) + ' ms';
    if (r.bad.length) {
      var astral = r.bad.filter(function (c) { return c.codePointAt(0) > 0xFFFF; }).length;
      msg += ' · <span class="err">无法转换 ' + r.bad.length + ' 个：' + esc(r.bad.slice(0, 24).join(' ')) + (r.bad.length > 24 ? ' …' : '') + '</span>';
      if (astral) msg += ' · 其中 ' + astral + ' 个是代理对字符（超出 BMP，GBK / GB2312 本身没有这些字，需要 GB18030 四字节或 UTF-8）';
    }
    info.innerHTML = msg;
    stats.conv++;
    $('#kv-conv').textContent = stats.conv + ' 次';
    status('已转换：' + ENC_BY_KEY[key].name, r.bytes.length + ' 字节');
  }

  function runB2T() {
    var raw = $('#b2t-in').value, key = $('#b2t-enc').value, fmt = $('#b2t-fmt').value;
    var info = $('#b2t-info');
    if (!raw.trim()) { $('#b2t-out').value = ''; info.textContent = '（空）'; return; }
    var bytes, text;
    try { bytes = parseBytes(raw, fmt); }
    catch (err) { $('#b2t-out').value = ''; info.innerHTML = '<span class="err">解析失败：' + esc(err.message) + '</span>'; status('解析失败'); return; }
    try { text = decodeBytes(bytes, key); }
    catch (err) { $('#b2t-out').value = ''; info.innerHTML = '<span class="err">解码失败：' + esc(err.message) + '</span>'; return; }
    $('#b2t-out').value = text;
    var bad = (text.match(/\uFFFD/g) || []).length;
    info.innerHTML = bytes.length + ' 字节 → ' + Array.from(text).length + ' 个字符' +
      (bad ? ' · <span class="err">其中 ' + bad + ' 处字节无法识别（显示为 ）</span>' : '');
    stats.conv++;
    $('#kv-conv').textContent = stats.conv + ' 次';
    status('已解码：' + ENC_BY_KEY[key].name, bytes.length + ' 字节');
  }

  /* ---------- 面板 2：码点查询 ---------- */
  function cpRow(ch) {
    var cp = ch.codePointAt(0);
    var cell = function (key) {
      var b = encodeChar(ch, key);
      return b && b.length ? b.map(hex2).join(' ') : '<span class="dim">—</span>';
    };
    var shown = (cp < 0x20 || cp === 0x7F) ? '<span class="dim">控制符</span>' : esc(ch);
    return '<tr><td class="ch">' + shown + '</td><td>U+' + cp.toString(16).toUpperCase().padStart(4, '0') + '</td>' +
      '<td>' + cell('utf-8') + '</td><td>' + cell('utf-16le') +
      (cp > 0xFFFF ? ' <span class="dim">代理对</span>' : '') + '</td><td>' + cell('gbk') + '</td><td>' + cell('gb18030') + '</td>' +
      '<td>' + cell('big5') + '</td><td>' + cell('shift_jis') + '</td><td>' + cell('euc-kr') + '</td>' +
      '<td>&#38;#x' + cp.toString(16).toUpperCase() + ';</td></tr>';
  }

  function runCP() {
    var v = $('#cp-in').value.trim();
    var body = $('#cp-body');
    if (!v) { body.innerHTML = ''; $('#cp-info').textContent = '请输入文字或码点。'; return; }
    var chars = [];
    var m = v.match(/^(?:U\+|0x)([0-9a-fA-F]{1,6})$/) || v.match(/^(\d{1,7})$/);
    if (m) {
      var cp = parseInt(m[1], /^\d+$/.test(m[1]) && !/^U\+/i.test(v) && !/^0x/i.test(v) ? 10 : 16);
      if (cp > 0x10FFFF) { $('#cp-info').innerHTML = '<span class="err">码点超出范围（最大 U+10FFFF）</span>'; body.innerHTML = ''; return; }
      chars = [String.fromCodePoint(cp)];
    } else {
      chars = Array.from(v).slice(0, 64);
    }
    body.innerHTML = chars.map(cpRow).join('');
    $('#cp-info').textContent = '共 ' + chars.length + ' 个字符；“—”表示该编码无法表示这个字符。';
    status('码点查询完成', chars.length + ' 行');
  }

  /* ---------- 面板 3：密码工具 ---------- */
  function runPW() {
    var len = Math.max(4, Math.min(64, parseInt($('#pw-len').value, 10) || 16));
    $('#pw-len').value = len;
    var opt = {
      upper: $('#pw-up').checked, lower: $('#pw-low').checked, num: $('#pw-num').checked,
      sym: $('#pw-sym').checked, noAmbig: $('#pw-amb').checked
    };
    var r = genPassword(len, opt);
    if (!r.pass) {
      $('#pw-out').value = '';
      $('#pw-info').innerHTML = '<span class="err">请至少勾选一种字符类型。</span>';
      $('#pw-bar').style.width = '0%';
      $('#pw-ent').textContent = '0 bit';
      return;
    }
    $('#pw-out').value = r.pass;
    var bits = len * Math.log(r.pool) / Math.LN2;
    var level = bits < 40 ? '弱' : bits < 60 ? '中' : bits < 80 ? '强' : '很强';
    $('#pw-bar').style.width = Math.min(100, bits / 100 * 100) + '%';
    $('#pw-ent').textContent = Math.round(bits) + ' bit';
    $('#pw-info').textContent = '字符池 ' + r.pool + ' 种 · 强度：' + level + '（约 ' + Math.round(bits) + ' 比特熵）';
    stats.pw++;
    $('#kv-pw').textContent = stats.pw + ' 个';
    status('已生成密码', len + ' 位');
  }

  function runHash() {
    var v = $('#hash-in').value;
    var b = utf8Bytes(v);
    $('#hash-out').value =
      'MD5      ' + toHex(md5(b)) + '\n' +
      'SHA-1    ' + toHex(sha1(b)) + '\n' +
      'SHA-256  ' + toHex(sha256(b));
    status('哈希完成', b.length + ' 字节');
  }

  function setOut(id, text, okMsg) {
    $(id).value = text;
    status(okMsg || '完成');
  }

  /* ---------- 面板 4：常用编码 ---------- */
  function runBase() {
    var v = $('#base-in').value, src = $('#base-src').value;
    var body = $('#base-body'), info = $('#base-info');
    var n;
    try { n = parseBigInt(v, src === 'auto' ? 10 : parseInt(src, 10)); }
    catch (err) { body.innerHTML = ''; info.innerHTML = '<span class="err">' + esc(err.message) + '</span>'; return; }
    var rows = [['二进制', n.toString(2)], ['八进制', n.toString(8)], ['十进制', n.toString(10)], ['十六进制', n.toString(16).toUpperCase()]];
    body.innerHTML = rows.map(function (r) { return '<tr><th style="width:90px">' + r[0] + '</th><td>' + r[1] + '</td></tr>'; }).join('');
    info.textContent = '转换完成。';
    status('进制转换完成');
  }

  /* ---------- 复制 / 下载 ---------- */
  function copyText(text) {
    var fallback = function () {
      var ta = document.createElement('textarea');
      ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      var ok = false;
      try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
      ta.remove();
      status(ok ? '已复制到剪贴板' : '复制失败，请手动选中复制');
    };
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(text).then(function () { status('已复制到剪贴板'); }, fallback);
    } else fallback();
  }

  function download(bytes) {
    if (!bytes || !bytes.length) { status('没有可下载的结果'); return; }
    var blob = new Blob([bytes], { type: 'application/octet-stream' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'converted.bin';
    document.body.appendChild(a); a.click(); a.remove();
    window.setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
    status('已开始下载 converted.bin', bytes.length + ' 字节');
  }

  /* ============================================================
     面板 0：乱码还原 —— 同一串字节，换一种编码去看
     ============================================================ */
  function mjEncode(text, key) {
    var def = ENC_BY_KEY[key];
    var out = [], lost = 0, bad = [], amb = 0;
    Array.from(text).forEach(function (ch) {
      if (ch === '\uFFFD') { lost++; return; }
      var b = encodeChar(ch, key);
      if (!b) { bad.push(ch); return; }
      if (def && def.kind === 'map') {
        var list = getMap(def.label).get(ch);
        if (list && list.length > 1) amb++;
      }
      for (var i = 0; i < b.length; i++) out.push(b[i]);
    });
    return { bytes: new Uint8Array(out), lost: lost, bad: bad, amb: amb };
  }

  function mjNames() {
    return { real: ENC_BY_KEY[$('#mj-real').value].name, wrong: ENC_BY_KEY[$('#mj-wrong').value].name };
  }

  function mjWarn(html, r, text) {
    if (r) {
      if (r.lost) html += ' · <span class="err">' + r.lost + ' 个替换符 \uFFFD（U+FFFD）不是真实数据，无法写回</span>';
      if (r.bad.length) html += ' · <span class="err">' + r.bad.length + ' 个字符在所选编码里没有对应字节：' + esc(r.bad.slice(0, 12).join(' ')) + (r.bad.length > 12 ? ' …' : '') + '</span>';
      if (r.amb) html += ' · ' + r.amb + ' 个字符有多种字节写法，已取最常见的一种';
    }
    if (text) {
      var ff = (text.match(/\uFFFD/g) || []).length;
      if (ff) html += ' · <span class="err">结果里有 ' + ff + ' 处 \uFFFD，说明字节不是这种编码，或数据被截断</span>';
    }
    return html;
  }

  function mjRender(bytes) {
    var real = $('#mj-real').value, wrong = $('#mj-wrong').value;
    var badText = decodeBytes(bytes, wrong), goodText = decodeBytes(bytes, real);
    $('#mj-bad').value = badText;
    $('#mj-good').value = goodText;
    $('#mj-bytes').value = fmtBytes(bytes, 'hex');
    return { badText: badText, goodText: goodText };
  }

  function mjFromBytes() {
    var raw = $('#mj-bytes').value;
    if (!raw.trim()) { $('#mj-bad').value = ''; $('#mj-good').value = ''; $('#mj-info').textContent = '（空）'; return; }
    var bytes;
    try { bytes = parseBytes(raw, 'hex'); }
    catch (err) { $('#mj-info').innerHTML = '<span class="err">字节解析失败：' + esc(err.message) + '</span>'; return; }
    var r = mjRender(bytes), n = mjNames();
    var html = bytes.length + ' 字节 · 左边按「' + esc(n.wrong) + '」读 · 右边按「' + esc(n.real) + '」读';
    if (r.badText === r.goodText) html += ' · 两边一样（纯 ASCII，或两种编码读出来相同）';
    html = mjWarn(html, null, r.goodText);
    var ffBad = (r.badText.match(/\uFFFD/g) || []).length;
    if (ffBad) html += ' · 左边有 ' + ffBad + ' 处 \uFFFD';
    if (/锟斤拷/.test(r.badText)) html += ' · <span class="err">出现"锟斤拷"：这是 U+FFFD 的字节被反复转码，原始数据已经丢了，还原不出来</span>';
    $('#mj-info').innerHTML = html;
    stats.conv++;
    $('#kv-conv').textContent = stats.conv + ' 次';
    status('按字节重算两边', bytes.length + ' 字节');
  }

  function mjFix() {
    var text = $('#mj-bad').value;
    if (!text) { $('#mj-good').value = ''; $('#mj-bytes').value = ''; $('#mj-info').textContent = '（空）'; return; }
    var wrong = $('#mj-wrong').value, real = $('#mj-real').value;
    var r = mjEncode(text, wrong);
    var good = decodeBytes(r.bytes, real);
    $('#mj-bytes').value = fmtBytes(r.bytes, 'hex');
    $('#mj-good').value = good;
    var n = mjNames();
    var html = '乱码按「' + esc(n.wrong) + '」写回 ' + r.bytes.length + ' 字节，再按「' + esc(n.real) + '」读';
    html = mjWarn(html, r, good);
    if (/锟斤拷/.test(text)) html += ' · <span class="err">"锟斤拷"是 U+FFFD 的字节被反复转码的结果，原始数据已经丢了，还原不出来</span>';
    $('#mj-info').innerHTML = html;
    stats.conv++;
    $('#kv-conv').textContent = stats.conv + ' 次';
    status('乱码 → 正常文字', r.bytes.length + ' 字节');
  }

  function mjBreak() {
    var text = $('#mj-good').value;
    if (!text) { $('#mj-bad').value = ''; $('#mj-bytes').value = ''; $('#mj-info').textContent = '（空）'; return; }
    var real = $('#mj-real').value, wrong = $('#mj-wrong').value;
    var r = mjEncode(text, real);
    var bad = decodeBytes(r.bytes, wrong);
    $('#mj-bytes').value = fmtBytes(r.bytes, 'hex');
    $('#mj-bad').value = bad;
    var n = mjNames();
    var html = '正常文字按「' + esc(n.real) + '」写成 ' + r.bytes.length + ' 字节，再按「' + esc(n.wrong) + '」读就成了乱码';
    html = mjWarn(html, r, null);
    var ff = (bad.match(/\uFFFD/g) || []).length;
    if (ff) html += ' · 乱码里有 ' + ff + ' 处 \uFFFD（这种编码读不出这些字节）';
    $('#mj-info').innerHTML = html;
    stats.conv++;
    $('#kv-conv').textContent = stats.conv + ' 次';
    status('正常文字 → 乱码', r.bytes.length + ' 字节');
  }

  function mjRefresh() {
    if ($('#mj-bytes').value.trim()) mjFromBytes();
    else if ($('#mj-good').value) mjBreak();
    else mjFix();
  }

  /* ---------- 动作分发 ---------- */
  var ACTIONS = {
    't2b': runT2B,
    'b2t': runB2T,
    'dl': function () { download(lastBytes); },
    'to-right': function () {
      $('#b2t-in').value = $('#t2b-out').value;
      $('#b2t-enc').value = $('#t2b-enc').value;
      var f = $('#t2b-fmt').value;
      if (f === 'bin') { status('二进制格式不能直接填入右侧，请先换成十六进制'); return; }
      $('#b2t-fmt').value = f === 'dec' ? 'dec' : 'hex';
      runB2T();
    },
    'to-left': function () {
      $('#t2b-in').value = $('#b2t-out').value;
      $('#t2b-enc').value = $('#b2t-enc').value;
      runT2B();
    },
    'swap': function () {
      var a = $('#t2b-in').value, b = $('#b2t-in').value;
      $('#t2b-in').value = b; $('#b2t-in').value = a;
      runT2B(); runB2T();
    },
    'mj-fix': mjFix,
    'mj-break': mjBreak,
    'mj-bytes': mjFromBytes,
    'cp': runCP,
    'cp-sample': function () { $('#cp-in').value = '中文Aあ한😀🦄'; runCP(); },
    'pw': runPW,
    'hash': runHash,
    'cae-enc': function () { setOut('#cae-out', caesar($('#cae-in').value, parseInt($('#cae-shift').value, 10)), '凯撒加密完成'); },
    'cae-dec': function () { setOut('#cae-out', caesar($('#cae-in').value, -parseInt($('#cae-shift').value, 10)), '凯撒解密完成'); },
    'vig-enc': function () {
      try { setOut('#vig-out', vigenere($('#vig-in').value, $('#vig-key').value, false), '维吉尼亚加密完成'); }
      catch (err) { status(err.message); }
    },
    'vig-dec': function () {
      try { setOut('#vig-out', vigenere($('#vig-in').value, $('#vig-key').value, true), '维吉尼亚解密完成'); }
      catch (err) { status(err.message); }
    },
    'mor-enc': function () {
      var r = morseEncode($('#mor-in').value);
      $('#mor-out').value = r.text;
      $('#mor-info').innerHTML = r.skipped ? '<span class="err">' + r.skipped + ' 个字符不支持，已跳过。</span>' : '编码完成。';
      status('摩斯编码完成');
    },
    'mor-dec': function () {
      var r = morseDecode($('#mor-in').value);
      $('#mor-out').value = r.text;
      $('#mor-info').innerHTML = r.bad ? '<span class="err">' + r.bad + ' 段无法识别，已忽略。</span>' : '解码完成。';
      status('摩斯解码完成');
    },
    'mor-demo': function () { $('#mor-in').value = 'SOS HELLO 2026'; ACTIONS['mor-enc'](); },
    'b64-enc': function () { try { setOut('#b64-out', b64Encode($('#b64-in').value), 'Base64 编码完成'); } catch (err) { status('编码失败：' + err.message); } },
    'b64-dec': function () { try { setOut('#b64-out', b64Decode($('#b64-in').value), 'Base64 解码完成'); } catch (err) { status('解码失败：不是合法的 Base64'); } },
    'url-enc': function () { setOut('#url-out', encodeURIComponent($('#url-in').value), 'URL 编码完成'); },
    'url-dec': function () { try { setOut('#url-out', decodeURIComponent($('#url-in').value), 'URL 解码完成'); } catch (err) { status('解码失败：不是合法的百分号编码'); } },
    'base': runBase,
    'clear': function () {
      $$('textarea, input[type=text]').forEach(function (el) { el.value = ''; });
      $('#cp-body').innerHTML = ''; $('#base-body').innerHTML = '';
      $('#pw-bar').style.width = '0%'; $('#pw-ent').textContent = '0 bit';
      $('#t2b-info').textContent = '（空）'; $('#b2t-info').textContent = '（空）'; $('#mj-info').textContent = '（空）';
      lastBytes = null;
      status('已清空', '0 字节');
    },
    'min': function () {
      $('#win').classList.add('is-min');
      $$('.task').forEach(function (t) { t.classList.remove('is-on'); });
      status('窗口已最小化，点任务栏恢复');
    },
    'max': function () {
      if (window.innerWidth <= 900) { status('手机模式下不支持最大化'); return; }
      $('#win').classList.toggle('is-max');
      if ($('#win').classList.contains('is-max')) {
        $('#win').style.position = 'absolute';
        $('#win').style.inset = '8px';
        $('#win').style.zIndex = '20';
      } else {
        $('#win').style.position = ''; $('#win').style.inset = ''; $('#win').style.zIndex = '';
      }
    },
    'close': function () { $('#shutdown').classList.add('is-open'); closeMenus(); },
    'tip': function () { showTab('about'); status('提示见“关于”页'); },
    'copy-main': function () {
      var pane = $('.pane.is-on');
      var out = pane.querySelector('textarea[readonly]');
      copyText(out ? out.value : '');
    },
    'sel-all': function () {
      var el = document.activeElement;
      if (el && (el.tagName === 'TEXTAREA' || el.tagName === 'INPUT')) { el.focus(); el.select(); }
    }
  };

  document.addEventListener('click', function (e) {
    var doBtn = e.target.closest('[data-do]');
    if (doBtn) { closeMenus(); ACTIONS[doBtn.dataset.do](); return; }
    var actBtn = e.target.closest('[data-act]');
    if (actBtn) { closeMenus(); var fn = ACTIONS[actBtn.dataset.act]; if (fn) fn(); return; }
    var copyBtn = e.target.closest('[data-copy]');
    if (copyBtn) { var el = document.getElementById(copyBtn.dataset.copy); if (el) copyText(el.value); return; }
    var mjBtn = e.target.closest('[data-mj]');
    if (mjBtn) {
      var pair = mjBtn.dataset.mj.split('|');
      $('#mj-real').value = pair[0];
      $('#mj-wrong').value = pair[1];
      mjRefresh();
      return;
    }
    var mjDemo = e.target.closest('[data-mj-demo]');
    if (mjDemo) {
      var dk = mjDemo.dataset.mjDemo;
      $('#mj-real').value = 'utf-8';
      $('#mj-wrong').value = 'gbk';
      if (dk === 'bad') { $('#mj-bad').value = '浣'浣犲ソ锛屼笘鐣岋紒'; mjFix(); }
      else if (dk === 'uni') { $('#mj-good').value = '中文 ABC 🦄'; mjBreak(); }
      else if (dk === 'kunkun') { $('#mj-bad').value = '锟斤拷'; mjFix(); }
      return;
    }
    var sample = e.target.closest('[data-sample]');
    if (sample) {
      var s = sample.dataset.sample, enc = 'gbk';
      if (/[぀-ヿ]/.test(s)) enc = 'shift_jis';
      else if (/[가-힯]/.test(s)) enc = 'euc-kr';
      else if (/[體國測試]/.test(s)) enc = 'big5';
      else if (/[\u{1F000}-\u{10FFFF}]/u.test(s)) enc = 'gb18030';
      $('#t2b-in').value = s;
      $('#t2b-enc').value = enc;
      showTab('conv');
      runT2B();
    }
  });

  $('#shutdown').addEventListener('click', function () { this.classList.remove('is-open'); status('已取消关机'); });

  $$('.task').forEach(function (t) {
    t.addEventListener('click', function () {
      var w = document.getElementById(t.dataset.win);
      var hidden = w.classList.toggle('is-min');
      t.classList.toggle('is-on', !hidden);
    });
  });

  /* ---------- 实时转换 ---------- */
  ['#t2b-in', '#t2b-enc', '#t2b-bad', '#t2b-fmt'].forEach(function (id) {
    $(id).addEventListener('input', runT2B);
    $(id).addEventListener('change', runT2B);
  });
  ['#b2t-in', '#b2t-enc', '#b2t-fmt'].forEach(function (id) {
    $(id).addEventListener('input', runB2T);
    $(id).addEventListener('change', runB2T);
  });
  $('#cp-in').addEventListener('input', runCP);
  $('#mj-bad').addEventListener('input', mjFix);
  $('#mj-good').addEventListener('input', mjBreak);
  $('#mj-bytes').addEventListener('input', mjFromBytes);
  $('#mj-real').addEventListener('change', mjRefresh);
  $('#mj-wrong').addEventListener('change', mjRefresh);
  $('#hash-in').addEventListener('input', runHash);
  $('#base-in').addEventListener('input', runBase);
  $('#base-src').addEventListener('change', runBase);

  /* ---------- 关于：本机支持情况 ---------- */
  (function () {
    var rows = ENCS.map(function (e) {
      var ok = supported[e.key];
      return '<tr><th style="width:60%">' + esc(e.name) + '</th><td class="' + (ok ? 'ok' : 'err') + '">' + (ok ? '✓ 支持' : '✗ 不支持') + '</td></tr>';
    });
    $('#sup-body').innerHTML = rows.join('');
  })();

  /* ---------- 初始示例 ---------- */
  $('#mj-bad').value = '浣犲ソ锛屼笘鐣岋紒';
  $('#t2b-in').value = '中文 ABC 🦄';
  $('#b2t-in').value = 'D6 D0 CE C4 20 41 42 43';
  $('#cp-in').value = '中文Aあ한😀🦄';
  $('#base-in').value = '255';
  runT2B();
  runB2T();
  runPW();
  runCP();
  runBase();
  mjFix();

  /* 控制台接口 */
  window.Converter = {
    encodeText: function (s, k, mode) { return encodeText(s, k, mode).bytes; },
    decodeBytes: decodeBytes,
    fmtBytes: fmtBytes,
    parseBytes: parseBytes,
    md5: function (s) { return toHex(md5(utf8Bytes(s))); },
    sha1: function (s) { return toHex(sha1(utf8Bytes(s))); },
    sha256: function (s) { return toHex(sha256(utf8Bytes(s))); },
    morseEncode: morseEncode,
    morseDecode: morseDecode,
    caesar: caesar,
    vigenere: vigenere,
    genPassword: genPassword
  };
})();