"use strict";
(() => {
  // node_modules/.pnpm/fflate@0.8.2/node_modules/fflate/esm/browser.js
  var u8 = Uint8Array;
  var u16 = Uint16Array;
  var i32 = Int32Array;
  var fleb = new u8([
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    1,
    1,
    1,
    1,
    2,
    2,
    2,
    2,
    3,
    3,
    3,
    3,
    4,
    4,
    4,
    4,
    5,
    5,
    5,
    5,
    0,
    /* unused */
    0,
    0,
    /* impossible */
    0
  ]);
  var fdeb = new u8([
    0,
    0,
    0,
    0,
    1,
    1,
    2,
    2,
    3,
    3,
    4,
    4,
    5,
    5,
    6,
    6,
    7,
    7,
    8,
    8,
    9,
    9,
    10,
    10,
    11,
    11,
    12,
    12,
    13,
    13,
    /* unused */
    0,
    0
  ]);
  var clim = new u8([16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15]);
  var freb = function(eb, start) {
    var b = new u16(31);
    for (var i = 0; i < 31; ++i) {
      b[i] = start += 1 << eb[i - 1];
    }
    var r = new i32(b[30]);
    for (var i = 1; i < 30; ++i) {
      for (var j = b[i]; j < b[i + 1]; ++j) {
        r[j] = j - b[i] << 5 | i;
      }
    }
    return { b, r };
  };
  var _a = freb(fleb, 2);
  var fl = _a.b;
  var revfl = _a.r;
  fl[28] = 258, revfl[258] = 28;
  var _b = freb(fdeb, 0);
  var fd = _b.b;
  var revfd = _b.r;
  var rev = new u16(32768);
  for (i = 0; i < 32768; ++i) {
    x = (i & 43690) >> 1 | (i & 21845) << 1;
    x = (x & 52428) >> 2 | (x & 13107) << 2;
    x = (x & 61680) >> 4 | (x & 3855) << 4;
    rev[i] = ((x & 65280) >> 8 | (x & 255) << 8) >> 1;
  }
  var x;
  var i;
  var hMap = (function(cd, mb, r) {
    var s = cd.length;
    var i = 0;
    var l = new u16(mb);
    for (; i < s; ++i) {
      if (cd[i])
        ++l[cd[i] - 1];
    }
    var le = new u16(mb);
    for (i = 1; i < mb; ++i) {
      le[i] = le[i - 1] + l[i - 1] << 1;
    }
    var co;
    if (r) {
      co = new u16(1 << mb);
      var rvb = 15 - mb;
      for (i = 0; i < s; ++i) {
        if (cd[i]) {
          var sv = i << 4 | cd[i];
          var r_1 = mb - cd[i];
          var v = le[cd[i] - 1]++ << r_1;
          for (var m = v | (1 << r_1) - 1; v <= m; ++v) {
            co[rev[v] >> rvb] = sv;
          }
        }
      }
    } else {
      co = new u16(s);
      for (i = 0; i < s; ++i) {
        if (cd[i]) {
          co[i] = rev[le[cd[i] - 1]++] >> 15 - cd[i];
        }
      }
    }
    return co;
  });
  var flt = new u8(288);
  for (i = 0; i < 144; ++i)
    flt[i] = 8;
  var i;
  for (i = 144; i < 256; ++i)
    flt[i] = 9;
  var i;
  for (i = 256; i < 280; ++i)
    flt[i] = 7;
  var i;
  for (i = 280; i < 288; ++i)
    flt[i] = 8;
  var i;
  var fdt = new u8(32);
  for (i = 0; i < 32; ++i)
    fdt[i] = 5;
  var i;
  var flm = /* @__PURE__ */ hMap(flt, 9, 0);
  var fdm = /* @__PURE__ */ hMap(fdt, 5, 0);
  var shft = function(p) {
    return (p + 7) / 8 | 0;
  };
  var slc = function(v, s, e) {
    if (s == null || s < 0)
      s = 0;
    if (e == null || e > v.length)
      e = v.length;
    return new u8(v.subarray(s, e));
  };
  var ec = [
    "unexpected EOF",
    "invalid block type",
    "invalid length/literal",
    "invalid distance",
    "stream finished",
    "no stream handler",
    ,
    "no callback",
    "invalid UTF-8 data",
    "extra field too long",
    "date not in range 1980-2099",
    "filename too long",
    "stream finishing",
    "invalid zip data"
    // determined by unknown compression method
  ];
  var err = function(ind, msg, nt) {
    var e = new Error(msg || ec[ind]);
    e.code = ind;
    if (Error.captureStackTrace)
      Error.captureStackTrace(e, err);
    if (!nt)
      throw e;
    return e;
  };
  var wbits = function(d, p, v) {
    v <<= p & 7;
    var o = p / 8 | 0;
    d[o] |= v;
    d[o + 1] |= v >> 8;
  };
  var wbits16 = function(d, p, v) {
    v <<= p & 7;
    var o = p / 8 | 0;
    d[o] |= v;
    d[o + 1] |= v >> 8;
    d[o + 2] |= v >> 16;
  };
  var hTree = function(d, mb) {
    var t = [];
    for (var i = 0; i < d.length; ++i) {
      if (d[i])
        t.push({ s: i, f: d[i] });
    }
    var s = t.length;
    var t2 = t.slice();
    if (!s)
      return { t: et, l: 0 };
    if (s == 1) {
      var v = new u8(t[0].s + 1);
      v[t[0].s] = 1;
      return { t: v, l: 1 };
    }
    t.sort(function(a, b) {
      return a.f - b.f;
    });
    t.push({ s: -1, f: 25001 });
    var l = t[0], r = t[1], i0 = 0, i1 = 1, i2 = 2;
    t[0] = { s: -1, f: l.f + r.f, l, r };
    while (i1 != s - 1) {
      l = t[t[i0].f < t[i2].f ? i0++ : i2++];
      r = t[i0 != i1 && t[i0].f < t[i2].f ? i0++ : i2++];
      t[i1++] = { s: -1, f: l.f + r.f, l, r };
    }
    var maxSym = t2[0].s;
    for (var i = 1; i < s; ++i) {
      if (t2[i].s > maxSym)
        maxSym = t2[i].s;
    }
    var tr = new u16(maxSym + 1);
    var mbt = ln(t[i1 - 1], tr, 0);
    if (mbt > mb) {
      var i = 0, dt = 0;
      var lft = mbt - mb, cst = 1 << lft;
      t2.sort(function(a, b) {
        return tr[b.s] - tr[a.s] || a.f - b.f;
      });
      for (; i < s; ++i) {
        var i2_1 = t2[i].s;
        if (tr[i2_1] > mb) {
          dt += cst - (1 << mbt - tr[i2_1]);
          tr[i2_1] = mb;
        } else
          break;
      }
      dt >>= lft;
      while (dt > 0) {
        var i2_2 = t2[i].s;
        if (tr[i2_2] < mb)
          dt -= 1 << mb - tr[i2_2]++ - 1;
        else
          ++i;
      }
      for (; i >= 0 && dt; --i) {
        var i2_3 = t2[i].s;
        if (tr[i2_3] == mb) {
          --tr[i2_3];
          ++dt;
        }
      }
      mbt = mb;
    }
    return { t: new u8(tr), l: mbt };
  };
  var ln = function(n, l, d) {
    return n.s == -1 ? Math.max(ln(n.l, l, d + 1), ln(n.r, l, d + 1)) : l[n.s] = d;
  };
  var lc = function(c) {
    var s = c.length;
    while (s && !c[--s])
      ;
    var cl = new u16(++s);
    var cli = 0, cln = c[0], cls = 1;
    var w = function(v) {
      cl[cli++] = v;
    };
    for (var i = 1; i <= s; ++i) {
      if (c[i] == cln && i != s)
        ++cls;
      else {
        if (!cln && cls > 2) {
          for (; cls > 138; cls -= 138)
            w(32754);
          if (cls > 2) {
            w(cls > 10 ? cls - 11 << 5 | 28690 : cls - 3 << 5 | 12305);
            cls = 0;
          }
        } else if (cls > 3) {
          w(cln), --cls;
          for (; cls > 6; cls -= 6)
            w(8304);
          if (cls > 2)
            w(cls - 3 << 5 | 8208), cls = 0;
        }
        while (cls--)
          w(cln);
        cls = 1;
        cln = c[i];
      }
    }
    return { c: cl.subarray(0, cli), n: s };
  };
  var clen = function(cf, cl) {
    var l = 0;
    for (var i = 0; i < cl.length; ++i)
      l += cf[i] * cl[i];
    return l;
  };
  var wfblk = function(out, pos, dat) {
    var s = dat.length;
    var o = shft(pos + 2);
    out[o] = s & 255;
    out[o + 1] = s >> 8;
    out[o + 2] = out[o] ^ 255;
    out[o + 3] = out[o + 1] ^ 255;
    for (var i = 0; i < s; ++i)
      out[o + i + 4] = dat[i];
    return (o + 4 + s) * 8;
  };
  var wblk = function(dat, out, final, syms, lf, df, eb, li, bs, bl, p) {
    wbits(out, p++, final);
    ++lf[256];
    var _a2 = hTree(lf, 15), dlt = _a2.t, mlb = _a2.l;
    var _b2 = hTree(df, 15), ddt = _b2.t, mdb = _b2.l;
    var _c = lc(dlt), lclt = _c.c, nlc = _c.n;
    var _d = lc(ddt), lcdt = _d.c, ndc = _d.n;
    var lcfreq = new u16(19);
    for (var i = 0; i < lclt.length; ++i)
      ++lcfreq[lclt[i] & 31];
    for (var i = 0; i < lcdt.length; ++i)
      ++lcfreq[lcdt[i] & 31];
    var _e = hTree(lcfreq, 7), lct = _e.t, mlcb = _e.l;
    var nlcc = 19;
    for (; nlcc > 4 && !lct[clim[nlcc - 1]]; --nlcc)
      ;
    var flen = bl + 5 << 3;
    var ftlen = clen(lf, flt) + clen(df, fdt) + eb;
    var dtlen = clen(lf, dlt) + clen(df, ddt) + eb + 14 + 3 * nlcc + clen(lcfreq, lct) + 2 * lcfreq[16] + 3 * lcfreq[17] + 7 * lcfreq[18];
    if (bs >= 0 && flen <= ftlen && flen <= dtlen)
      return wfblk(out, p, dat.subarray(bs, bs + bl));
    var lm, ll, dm, dl;
    wbits(out, p, 1 + (dtlen < ftlen)), p += 2;
    if (dtlen < ftlen) {
      lm = hMap(dlt, mlb, 0), ll = dlt, dm = hMap(ddt, mdb, 0), dl = ddt;
      var llm = hMap(lct, mlcb, 0);
      wbits(out, p, nlc - 257);
      wbits(out, p + 5, ndc - 1);
      wbits(out, p + 10, nlcc - 4);
      p += 14;
      for (var i = 0; i < nlcc; ++i)
        wbits(out, p + 3 * i, lct[clim[i]]);
      p += 3 * nlcc;
      var lcts = [lclt, lcdt];
      for (var it = 0; it < 2; ++it) {
        var clct = lcts[it];
        for (var i = 0; i < clct.length; ++i) {
          var len = clct[i] & 31;
          wbits(out, p, llm[len]), p += lct[len];
          if (len > 15)
            wbits(out, p, clct[i] >> 5 & 127), p += clct[i] >> 12;
        }
      }
    } else {
      lm = flm, ll = flt, dm = fdm, dl = fdt;
    }
    for (var i = 0; i < li; ++i) {
      var sym = syms[i];
      if (sym > 255) {
        var len = sym >> 18 & 31;
        wbits16(out, p, lm[len + 257]), p += ll[len + 257];
        if (len > 7)
          wbits(out, p, sym >> 23 & 31), p += fleb[len];
        var dst = sym & 31;
        wbits16(out, p, dm[dst]), p += dl[dst];
        if (dst > 3)
          wbits16(out, p, sym >> 5 & 8191), p += fdeb[dst];
      } else {
        wbits16(out, p, lm[sym]), p += ll[sym];
      }
    }
    wbits16(out, p, lm[256]);
    return p + ll[256];
  };
  var deo = /* @__PURE__ */ new i32([65540, 131080, 131088, 131104, 262176, 1048704, 1048832, 2114560, 2117632]);
  var et = /* @__PURE__ */ new u8(0);
  var dflt = function(dat, lvl, plvl, pre, post, st) {
    var s = st.z || dat.length;
    var o = new u8(pre + s + 5 * (1 + Math.ceil(s / 7e3)) + post);
    var w = o.subarray(pre, o.length - post);
    var lst = st.l;
    var pos = (st.r || 0) & 7;
    if (lvl) {
      if (pos)
        w[0] = st.r >> 3;
      var opt = deo[lvl - 1];
      var n = opt >> 13, c = opt & 8191;
      var msk_1 = (1 << plvl) - 1;
      var prev = st.p || new u16(32768), head = st.h || new u16(msk_1 + 1);
      var bs1_1 = Math.ceil(plvl / 3), bs2_1 = 2 * bs1_1;
      var hsh = function(i2) {
        return (dat[i2] ^ dat[i2 + 1] << bs1_1 ^ dat[i2 + 2] << bs2_1) & msk_1;
      };
      var syms = new i32(25e3);
      var lf = new u16(288), df = new u16(32);
      var lc_1 = 0, eb = 0, i = st.i || 0, li = 0, wi = st.w || 0, bs = 0;
      for (; i + 2 < s; ++i) {
        var hv = hsh(i);
        var imod = i & 32767, pimod = head[hv];
        prev[imod] = pimod;
        head[hv] = imod;
        if (wi <= i) {
          var rem = s - i;
          if ((lc_1 > 7e3 || li > 24576) && (rem > 423 || !lst)) {
            pos = wblk(dat, w, 0, syms, lf, df, eb, li, bs, i - bs, pos);
            li = lc_1 = eb = 0, bs = i;
            for (var j = 0; j < 286; ++j)
              lf[j] = 0;
            for (var j = 0; j < 30; ++j)
              df[j] = 0;
          }
          var l = 2, d = 0, ch_1 = c, dif = imod - pimod & 32767;
          if (rem > 2 && hv == hsh(i - dif)) {
            var maxn = Math.min(n, rem) - 1;
            var maxd = Math.min(32767, i);
            var ml = Math.min(258, rem);
            while (dif <= maxd && --ch_1 && imod != pimod) {
              if (dat[i + l] == dat[i + l - dif]) {
                var nl = 0;
                for (; nl < ml && dat[i + nl] == dat[i + nl - dif]; ++nl)
                  ;
                if (nl > l) {
                  l = nl, d = dif;
                  if (nl > maxn)
                    break;
                  var mmd = Math.min(dif, nl - 2);
                  var md = 0;
                  for (var j = 0; j < mmd; ++j) {
                    var ti = i - dif + j & 32767;
                    var pti = prev[ti];
                    var cd = ti - pti & 32767;
                    if (cd > md)
                      md = cd, pimod = ti;
                  }
                }
              }
              imod = pimod, pimod = prev[imod];
              dif += imod - pimod & 32767;
            }
          }
          if (d) {
            syms[li++] = 268435456 | revfl[l] << 18 | revfd[d];
            var lin = revfl[l] & 31, din = revfd[d] & 31;
            eb += fleb[lin] + fdeb[din];
            ++lf[257 + lin];
            ++df[din];
            wi = i + l;
            ++lc_1;
          } else {
            syms[li++] = dat[i];
            ++lf[dat[i]];
          }
        }
      }
      for (i = Math.max(i, wi); i < s; ++i) {
        syms[li++] = dat[i];
        ++lf[dat[i]];
      }
      pos = wblk(dat, w, lst, syms, lf, df, eb, li, bs, i - bs, pos);
      if (!lst) {
        st.r = pos & 7 | w[pos / 8 | 0] << 3;
        pos -= 7;
        st.h = head, st.p = prev, st.i = i, st.w = wi;
      }
    } else {
      for (var i = st.w || 0; i < s + lst; i += 65535) {
        var e = i + 65535;
        if (e >= s) {
          w[pos / 8 | 0] = lst;
          e = s;
        }
        pos = wfblk(w, pos + 1, dat.subarray(i, e));
      }
      st.i = s;
    }
    return slc(o, 0, pre + shft(pos) + post);
  };
  var crct = /* @__PURE__ */ (function() {
    var t = new Int32Array(256);
    for (var i = 0; i < 256; ++i) {
      var c = i, k = 9;
      while (--k)
        c = (c & 1 && -306674912) ^ c >>> 1;
      t[i] = c;
    }
    return t;
  })();
  var crc = function() {
    var c = -1;
    return {
      p: function(d) {
        var cr = c;
        for (var i = 0; i < d.length; ++i)
          cr = crct[cr & 255 ^ d[i]] ^ cr >>> 8;
        c = cr;
      },
      d: function() {
        return ~c;
      }
    };
  };
  var dopt = function(dat, opt, pre, post, st) {
    if (!st) {
      st = { l: 1 };
      if (opt.dictionary) {
        var dict = opt.dictionary.subarray(-32768);
        var newDat = new u8(dict.length + dat.length);
        newDat.set(dict);
        newDat.set(dat, dict.length);
        dat = newDat;
        st.w = dict.length;
      }
    }
    return dflt(dat, opt.level == null ? 6 : opt.level, opt.mem == null ? st.l ? Math.ceil(Math.max(8, Math.min(13, Math.log(dat.length))) * 1.5) : 20 : 12 + opt.mem, pre, post, st);
  };
  var mrg = function(a, b) {
    var o = {};
    for (var k in a)
      o[k] = a[k];
    for (var k in b)
      o[k] = b[k];
    return o;
  };
  var wbytes = function(d, b, v) {
    for (; v; ++b)
      d[b] = v, v >>>= 8;
  };
  function deflateSync(data, opts) {
    return dopt(data, opts || {}, 0, 0);
  }
  var fltn = function(d, p, t, o) {
    for (var k in d) {
      var val = d[k], n = p + k, op = o;
      if (Array.isArray(val))
        op = mrg(o, val[1]), val = val[0];
      if (val instanceof u8)
        t[n] = [val, op];
      else {
        t[n += "/"] = [new u8(0), op];
        fltn(val, n, t, o);
      }
    }
  };
  var te = typeof TextEncoder != "undefined" && /* @__PURE__ */ new TextEncoder();
  var td = typeof TextDecoder != "undefined" && /* @__PURE__ */ new TextDecoder();
  var tds = 0;
  try {
    td.decode(et, { stream: true });
    tds = 1;
  } catch (e) {
  }
  function strToU8(str, latin1) {
    if (latin1) {
      var ar_1 = new u8(str.length);
      for (var i = 0; i < str.length; ++i)
        ar_1[i] = str.charCodeAt(i);
      return ar_1;
    }
    if (te)
      return te.encode(str);
    var l = str.length;
    var ar = new u8(str.length + (str.length >> 1));
    var ai = 0;
    var w = function(v) {
      ar[ai++] = v;
    };
    for (var i = 0; i < l; ++i) {
      if (ai + 5 > ar.length) {
        var n = new u8(ai + 8 + (l - i << 1));
        n.set(ar);
        ar = n;
      }
      var c = str.charCodeAt(i);
      if (c < 128 || latin1)
        w(c);
      else if (c < 2048)
        w(192 | c >> 6), w(128 | c & 63);
      else if (c > 55295 && c < 57344)
        c = 65536 + (c & 1023 << 10) | str.charCodeAt(++i) & 1023, w(240 | c >> 18), w(128 | c >> 12 & 63), w(128 | c >> 6 & 63), w(128 | c & 63);
      else
        w(224 | c >> 12), w(128 | c >> 6 & 63), w(128 | c & 63);
    }
    return slc(ar, 0, ai);
  }
  var exfl = function(ex) {
    var le = 0;
    if (ex) {
      for (var k in ex) {
        var l = ex[k].length;
        if (l > 65535)
          err(9);
        le += l + 4;
      }
    }
    return le;
  };
  var wzh = function(d, b, f, fn, u, c, ce, co) {
    var fl2 = fn.length, ex = f.extra, col = co && co.length;
    var exl = exfl(ex);
    wbytes(d, b, ce != null ? 33639248 : 67324752), b += 4;
    if (ce != null)
      d[b++] = 20, d[b++] = f.os;
    d[b] = 20, b += 2;
    d[b++] = f.flag << 1 | (c < 0 && 8), d[b++] = u && 8;
    d[b++] = f.compression & 255, d[b++] = f.compression >> 8;
    var dt = new Date(f.mtime == null ? Date.now() : f.mtime), y = dt.getFullYear() - 1980;
    if (y < 0 || y > 119)
      err(10);
    wbytes(d, b, y << 25 | dt.getMonth() + 1 << 21 | dt.getDate() << 16 | dt.getHours() << 11 | dt.getMinutes() << 5 | dt.getSeconds() >> 1), b += 4;
    if (c != -1) {
      wbytes(d, b, f.crc);
      wbytes(d, b + 4, c < 0 ? -c - 2 : c);
      wbytes(d, b + 8, f.size);
    }
    wbytes(d, b + 12, fl2);
    wbytes(d, b + 14, exl), b += 16;
    if (ce != null) {
      wbytes(d, b, col);
      wbytes(d, b + 6, f.attrs);
      wbytes(d, b + 10, ce), b += 14;
    }
    d.set(fn, b);
    b += fl2;
    if (exl) {
      for (var k in ex) {
        var exf = ex[k], l = exf.length;
        wbytes(d, b, +k);
        wbytes(d, b + 2, l);
        d.set(exf, b + 4), b += 4 + l;
      }
    }
    if (col)
      d.set(co, b), b += col;
    return b;
  };
  var wzf = function(o, b, c, d, e) {
    wbytes(o, b, 101010256);
    wbytes(o, b + 8, c);
    wbytes(o, b + 10, c);
    wbytes(o, b + 12, d);
    wbytes(o, b + 16, e);
  };
  function zipSync(data, opts) {
    if (!opts)
      opts = {};
    var r = {};
    var files = [];
    fltn(data, "", r, opts);
    var o = 0;
    var tot = 0;
    for (var fn in r) {
      var _a2 = r[fn], file = _a2[0], p = _a2[1];
      var compression = p.level == 0 ? 0 : 8;
      var f = strToU8(fn), s = f.length;
      var com = p.comment, m = com && strToU8(com), ms = m && m.length;
      var exl = exfl(p.extra);
      if (s > 65535)
        err(11);
      var d = compression ? deflateSync(file, p) : file, l = d.length;
      var c = crc();
      c.p(file);
      files.push(mrg(p, {
        size: file.length,
        crc: c.d(),
        c: d,
        f,
        m,
        u: s != fn.length || m && com.length != ms,
        o,
        compression
      }));
      o += 30 + s + exl + l;
      tot += 76 + 2 * (s + exl) + (ms || 0) + l;
    }
    var out = new u8(tot + 22), oe = o, cdl = tot - o;
    for (var i = 0; i < files.length; ++i) {
      var f = files[i];
      wzh(out, f.o, f, f.f, f.u, f.c.length);
      var badd = 30 + f.f.length + exfl(f.extra);
      out.set(f.c, f.o + badd);
      wzh(out, o, f, f.f, f.u, f.c.length, f.o, f.m), o += 16 + badd + (f.m ? f.m.length : 0);
    }
    wzf(out, o, files.length, cdl, oe);
    return out;
  }

  // src/lib/monthlyPptx.ts
  var EMU = 914400;
  var esc = (value) => String(value ?? "").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&apos;");
  var fmt = (n) => new Intl.NumberFormat("th-TH", { maximumFractionDigits: 1 }).format(n);
  var monthName = (s) => {
    const [y, m] = s.split("-").map(Number);
    return new Intl.DateTimeFormat("th-TH", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(y, m - 1, 1)));
  };
  function shape(id, x, y, w, h, text = "", o = {}) {
    const geom = o.radius ? "roundRect" : "rect";
    const fill = o.fill ? `<a:solidFill><a:srgbClr val="${o.fill}"/></a:solidFill>` : "<a:noFill/>";
    const line2 = o.line ? `<a:ln w="12700"><a:solidFill><a:srgbClr val="${o.line}"/></a:solidFill></a:ln>` : "<a:ln><a:noFill/></a:ln>";
    const paras = text.split("\n").map((t, i) => `<a:p><a:pPr algn="${o.align || "l"}"/><a:r><a:rPr lang="th-TH" sz="${o.size || 1600}"${o.bold ? ' b="1"' : ""}><a:solidFill><a:srgbClr val="${o.color || "153C63"}"/></a:solidFill><a:latin typeface="Tahoma"/><a:ea typeface="Tahoma"/><a:cs typeface="Tahoma"/></a:rPr><a:t xml:space="preserve">${esc(t)}</a:t></a:r><a:endParaRPr lang="th-TH" sz="${o.size || 1600}"/></a:p>`).join("");
    return `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="Shape ${id}"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="${Math.round(x * EMU)}" y="${Math.round(y * EMU)}"/><a:ext cx="${Math.round(w * EMU)}" cy="${Math.round(h * EMU)}"/></a:xfrm><a:prstGeom prst="${geom}"><a:avLst/></a:prstGeom>${fill}${line2}</p:spPr><p:txBody><a:bodyPr wrap="square" anchor="${o.valign || "ctr"}" lIns="90000" rIns="90000" tIns="40000" bIns="40000"/><a:lstStyle/>${paras || '<a:p><a:endParaRPr lang="th-TH"/></a:p>'}</p:txBody></p:sp>`;
  }
  function line(id, x, y, w, h, color = "D7E4F1") {
    const left = x + Math.min(0, w);
    const top = y + Math.min(0, h);
    const width = Math.max(1 / EMU, Math.abs(w));
    const height = Math.max(1 / EMU, Math.abs(h));
    const flipH = w < 0 ? ' flipH="1"' : "";
    const flipV = h < 0 ? ' flipV="1"' : "";
    return `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="Line ${id}"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm${flipH}${flipV}><a:off x="${Math.round(left * EMU)}" y="${Math.round(top * EMU)}"/><a:ext cx="${Math.max(1, Math.round(width * EMU))}" cy="${Math.max(1, Math.round(height * EMU))}"/></a:xfrm><a:prstGeom prst="line"><a:avLst/></a:prstGeom><a:ln w="19050"><a:solidFill><a:srgbClr val="${color}"/></a:solidFill></a:ln></p:spPr></p:sp>`;
  }
  function picture(id, x, y, w, h, relId) {
    return `<p:pic><p:nvPicPr><p:cNvPr id="${id}" name="Machine photo ${id}"/><p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="${relId}"/><a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr><a:xfrm><a:off x="${Math.round(x * EMU)}" y="${Math.round(y * EMU)}"/><a:ext cx="${Math.round(w * EMU)}" cy="${Math.round(h * EMU)}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>`;
  }
  function slideXml(content) {
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"><p:cSld><p:bg><p:bgPr><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill><a:effectLst/></p:bgPr></p:bg><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>${content}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>`;
  }
  function footer(month, page) {
    return shape(900000 + page, 0.6, 7.16, 12.1, 0.18, `JRTL-PS  \xB7  ${month}  \xB7  ${page}`, { size: 850, color: "71849A" });
  }
  async function downloadMonthlyPptx(d) {
    let id = 10;
    const S = (x, y, w, h, text, o = {}) => shape(id++, x, y, w, h, text, o);
    const slides = [];
    const slideImageRels = [];
    let photoLookup = {};
    try {
      const response = await fetch(new URL("./machine-photo-map.json", document.baseURI), { cache: "no-cache" });
      if (response.ok) photoLookup = await response.json();
    } catch (error) { console.warn("Machine photo lookup unavailable", error); }
    const photoKey = (name) => {
      const value = String(name || "").trim().toUpperCase();
      const named = value.match(/\\b(SW|RW|RV|BD|TP)\\s*#?\\s*(\\d+)\\b/);
      if (named) return named[1] + named[2];
      const bending = value.match(/BENDING\\s*#?\\s*(\\d+)/);
      if (bending) return "BD" + bending[1];
      if (/\\bTAPPING\\b/.test(value)) return "TP1";
      const numbered = value.match(/^\\s*(\\d+#)/);
      return numbered?.[1] || "";
    };
    const imageCache = new Map();
    const normalizedPhotoText = (value) => String(value || "").toLocaleLowerCase().replace(/[^a-z0-9#]+/g, "");
    const cachedPhotoFor = (machineName) => {
      const name = normalizedPhotoText(machineName);
      const photos = globalThis.__JRTL_MACHINE_PHOTOS__ || [];
      return photos.find((photo) => normalizedPhotoText(photo.label) === name)
        || photos.find((photo) => normalizedPhotoText(photo.alt).includes(name))
        || photos.find((photo) => name.length > 5 && normalizedPhotoText(photo.label).length > 5 && name.includes(normalizedPhotoText(photo.label)));
    };
    const loadPhoto = async (key, machineName) => {
      const cachedPhoto = cachedPhotoFor(machineName);
      const path = cachedPhoto?.src || photoLookup[key];
      if (!path) return null;
      if (!imageCache.has(path)) imageCache.set(path, (async () => {
        try {
          const response = await fetch(new URL(path, document.baseURI));
          if (!response.ok) return null;
          const bitmap = await createImageBitmap(await response.blob());
          const canvas = document.createElement("canvas");
          canvas.width = 480; canvas.height = 360;
          const context = canvas.getContext("2d");
          context.fillStyle = "#FFFFFF"; context.fillRect(0, 0, canvas.width, canvas.height);
          const scale = Math.min(canvas.width / bitmap.width, canvas.height / bitmap.height);
          const width = bitmap.width * scale, height = bitmap.height * scale;
          context.drawImage(bitmap, (canvas.width - width) / 2, (canvas.height - height) / 2, width, height);
          bitmap.close?.();
          const png = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
          return png ? new Uint8Array(await png.arrayBuffer()) : null;
        } catch { return null; }
      })());
      return imageCache.get(path);
    };
    const machineLabel = d.machine || "\u0E17\u0E38\u0E01\u0E40\u0E04\u0E23\u0E37\u0E48\u0E2D\u0E07";
    let c = S(0.65, 0.45, 12, 0.4, "JRTL \xB7 PRODUCTION MANAGEMENT", { size: 1200, bold: true, color: "2878D0" });
    c += S(0.65, 1.05, 12, 0.75, "\u0E23\u0E32\u0E22\u0E07\u0E32\u0E19\u0E2A\u0E23\u0E38\u0E1B\u0E1C\u0E25\u0E01\u0E32\u0E23\u0E1C\u0E25\u0E34\u0E15\u0E1B\u0E23\u0E30\u0E08\u0E33\u0E40\u0E14\u0E37\u0E2D\u0E19", { size: 3e3, bold: true, color: "123E68" });
    c += S(0.68, 1.85, 11.8, 0.5, `${monthName(d.month)} (${d.month})  |  ${machineLabel}`, { size: 1900, color: "526B83" });
    c += S(0.68, 2.45, 11.8, 0.35, `\u0E02\u0E49\u0E2D\u0E21\u0E39\u0E25\u0E16\u0E36\u0E07 ${d.created}  \xB7  \u0E40\u0E1B\u0E49\u0E32\u0E2B\u0E21\u0E32\u0E22 OEE \u0E2D\u0E49\u0E32\u0E07\u0E2D\u0E34\u0E07\u0E2A\u0E39\u0E15\u0E23\u0E23\u0E30\u0E1A\u0E1A`, { size: 1100, color: "73869A" });
    const targetComplete = d.productionCount > 0 && d.targetMatched === d.productionCount && d.targetTotal > 0;
    const targetPct = targetComplete ? d.output / d.targetTotal * 100 : null;
    const targetStatus = (value, count, matched, actual) => {
      const complete = count > 0 && matched === count && value > 0;
      return complete ? { text: actual >= value ? "\u0E16\u0E36\u0E07\u0E40\u0E1B\u0E49\u0E32" : "\u0E15\u0E48\u0E33\u0E01\u0E27\u0E48\u0E32\u0E40\u0E1B\u0E49\u0E32", color: actual >= value ? "16834A" : "805B00", fill: actual >= value ? "E8F5EC" : "FFF4CC" } : { text: matched ? `\u0E40\u0E1B\u0E49\u0E32\u0E44\u0E21\u0E48\u0E04\u0E23\u0E1A ${matched}/${count}` : "\u0E44\u0E21\u0E48\u0E21\u0E35\u0E40\u0E1B\u0E49\u0E32", color: "C62828", fill: "FDECEC" };
    };
    const overallStatus = targetStatus(d.targetTotal, d.productionCount, d.targetMatched, d.output);
    const missingTargets = Math.max(0, d.productionCount - d.targetMatched);
    const kpis = [
      ["OEE โดยรวม", d.oee === null ? "ไม่มีข้อมูล" : `${(d.oee * 100).toFixed(1)}%`, "123E68", 1650],
      ["ผลผลิตรวม / Total Output", `${fmt(d.output)} ชิ้น`, "123E68", 1450],
      ["เป้าผลิต / Plan", targetComplete ? `${fmt(d.targetTotal)} ชิ้น` : `ครบ ${fmt(d.targetMatched)}/${fmt(d.productionCount)} รายการ\nขาด ${fmt(missingTargets)} รายการ`, targetComplete ? "123E68" : "C62828", targetComplete ? 1450 : 1150],
      ["ทำได้ตามเป้า / Attainment", targetPct === null ? "รอข้อมูลเป้าครบ" : `${targetPct.toFixed(1)}% ${overallStatus.text}`, overallStatus.color, 1200],
      ["งานดี / งานเสีย (Good / NG)", `${fmt(d.good)} / ${fmt(d.ng)} ชิ้น`, "123E68", 1200]
    ];
    kpis.forEach(([label, value, valueColor, valueSize], i) => {
      const x = 0.68 + i * 2.46;
      c += S(x, 3.25, 2.3, 1.35, "", { fill: "F1F7FC", line: "D1E3F2", radius: true });
      c += S(x + 0.12, 3.42, 2.06, 0.3, label, { size: 950, color: "526B83" });
      c += S(x + 0.12, 3.78, 2.06, 0.68, value, { size: valueSize, bold: true, color: valueColor });
    });
    const targetSummary = targetComplete
      ? `เป้า ${fmt(d.targetTotal)} ชิ้น · ทำได้ ${targetPct.toFixed(1)}% · เกิน/ขาด ${fmt(d.output - d.targetTotal)} ชิ้น · ${overallStatus.text}`
      : `ข้อมูลเป้าครบ ${fmt(d.targetMatched)}/${fmt(d.productionCount)} รายการ · ขาด ${fmt(missingTargets)} รายการ · ยังสรุป % ถึงเป้ารวมไม่ได้`;
    const summaryLine = `ภาพรวม: ผลิต ${fmt(d.output)} ชิ้น (ดี ${fmt(d.good)} · เสีย ${fmt(d.ng)}) · เดินเครื่อง ${fmt(d.run)} นาที · หยุด ${fmt(d.downtime)} นาที · OEE ${d.oee === null ? "ยังคำนวณไม่ได้" : `${(d.oee * 100).toFixed(1)}%`}`;
    c += S(0.68, 5.05, 11.9, 0.95, `${summaryLine}\n${targetSummary}`, { size: 1050, color: "153C63", fill: "F8FAFC", line: "D7E4F1", radius: true });
    c += footer(d.month, slides.length + 1);
    slides.push(slideXml(c));
    // ---- Shared figures for the summary, downtime and manpower slides (Thai + English). ----
    const CAUSE_EN = {
      changeoverMinutes: "Changeover", inspectionMinutes: "Inspection", equipmentRepairMinutes: "Machine repair",
      moldRepairMinutes: "Mold repair", materialChangeMinutes: "Material change", emergencyStopMinutes: "Unknown stop",
      meetingMinutes: "Meeting / 5S / shift change", plannedStopMinutes: "Planned stop", newModelMinutes: "New-model trial"
    };
    const hours = (minutes) => (Number(minutes) || 0) / 60;
    const fmtH = (minutes) => hours(minutes).toLocaleString("th-TH", { maximumFractionDigits: 1, minimumFractionDigits: hours(minutes) < 100 ? 1 : 0 });
    const signedPct = (now, before) => before > 0 ? `${now >= before ? "+" : "−"}${Math.abs((now - before) / before * 100).toFixed(1)}%` : "—";
    const signedNum = (value) => `${value > 0 ? "+" : value < 0 ? "−" : "±"}${fmt(Math.abs(value))}`;
    const monthShort = (key) => key ? key.slice(5) + "/" + key.slice(2, 4) : "—";
    const causeTotals = (d.downtimeCauseTotals || []).filter((item) => item.minutes > 0).sort((a, b) => b.minutes - a.minutes);
    const causeSum = causeTotals.reduce((sum, item) => sum + item.minutes, 0);
    const topCause = causeTotals[0] || null;
    const causeName = (item) => item ? `${item.label} / ${CAUSE_EN[item.key] || ""}`.replace(/ \/ $/, "") : "ยังไม่มีบันทึก / Not recorded";
    const machinesByDowntime = d.machineBreakdown.slice().filter((v) => v.downtime > 0).sort((a, b) => b.downtime - a.downtime);
    const topMachine = machinesByDowntime[0] || null;
    const downtimeShare = d.run + d.downtime > 0 ? d.downtime / (d.run + d.downtime) * 100 : null;
    const prevTrend = d.trend.length > 1 ? d.trend[d.trend.length - 2] : null;
    const prevDowntime = prevTrend ? Number(prevTrend.downtime) || 0 : 0;
    const prevOutput = prevTrend ? Number(prevTrend.total) || 0 : 0;
    const ngRate = d.good + d.ng > 0 ? d.ng / (d.good + d.ng) * 100 : null;
    const mp = Array.isArray(d.manpower) && d.manpower.length ? d.manpower : null;
    const mpNow = mp ? mp[mp.length - 1] : null;
    const mpPrev = mp && mp.length > 1 ? mp[mp.length - 2] : null;
    const mpChange = mpNow && mpPrev ? mpNow.headcount - mpPrev.headcount : 0;
    const mpTurnover = mpNow ? (() => { const avg = mpPrev ? (mpNow.headcount + mpPrev.headcount) / 2 : mpNow.headcount; return avg ? mpNow.leaves / avg * 100 : 0; })() : null;
    const perPerson = mpNow && mpNow.headcount ? d.output / mpNow.headcount : null;
    const perPersonPrev = mpPrev && mpPrev.headcount && prevOutput ? prevOutput / mpPrev.headcount : null;
    const slideTitle = (title, subtitle) => S(0.58, 0.32, 12.2, 0.48, title, { size: 2250, bold: true, color: "123E68" }) + S(0.6, 0.84, 12, 0.28, subtitle, { size: 1050, color: "60758B" }) + line(id++, 0.6, 1.22, 12.1, 0, "2878D0");

    // ---- Executive summary: production, quality, downtime and manpower on one slide. ----
    c = slideTitle("บทสรุปผู้บริหาร / Executive Summary", `${monthName(d.month)} (${d.month}) · ${machineLabel} · กำลังพลเป็นข้อมูลทั้งโรงงาน / manpower is plant-wide`);
    const summaryCards = [
      {
        title: "การผลิต / Production", color: "2878D0", fill: "EEF5FC",
        value: `${fmt(d.output)} ชิ้น / pcs`,
        lines: [
          targetComplete ? `เป้า / Plan ${fmt(d.targetTotal)} · ${targetPct.toFixed(1)}%` : `เป้าครบ / Plan data ${fmt(d.targetMatched)}/${fmt(d.productionCount)}`,
          `OEE ${d.oee === null ? "—" : (d.oee * 100).toFixed(1) + "%"} · เป้า / target 85%`,
          `เทียบเดือนก่อน / vs prev. ${signedPct(d.output, prevOutput)}`
        ]
      },
      {
        title: "คุณภาพ / Quality", color: "C2410C", fill: "FFF4EC",
        value: ngRate === null ? "—" : `NG ${ngRate.toFixed(2)}%`,
        lines: [
          `งานดี / Good ${fmt(d.good)}`,
          `งานเสีย / NG ${fmt(d.ng)}`,
          `เป้างานเสีย / NG target ${d.defectTarget === null ? "—" : d.defectTarget + "%"}`
        ]
      },
      {
        title: "การหยุดเครื่อง / Downtime", color: "B42318", fill: "FDF0EF",
        value: `${fmtH(d.downtime)} ชม. / h`,
        lines: [
          `${fmt(d.downtime)} นาที / min`,
          `${downtimeShare === null ? "—" : downtimeShare.toFixed(1) + "%"} ของเวลา / of time`,
          `สาเหตุหลัก / Top: ${topCause ? `${topCause.label} ${fmtH(topCause.minutes)} ชม.` : "—"}`,
          `หยุดมากสุด / Most: ${topMachine ? `${topMachine.machine} ${fmtH(topMachine.downtime)} ชม.` : "—"}`
        ]
      },
      {
        title: "กำลังพล / Manpower", color: "16834A", fill: "EDF7F0",
        value: mpNow ? `${fmt(mpNow.headcount)} คน / people` : "ไม่มีข้อมูล / No data",
        lines: mpNow ? [
          `เทียบเดือนก่อน / vs prev. ${mpPrev ? signedNum(mpChange) : "—"}`,
          `รับเข้า / Hires +${fmt(mpNow.hires)} · ลาออก / Leaves −${fmt(mpNow.leaves)}`,
          `ผลผลิตต่อคน / Per person ${perPerson === null ? "—" : fmt(Math.round(perPerson))} ชิ้น / pcs`
        ] : ["โหลดข้อมูลพนักงานไม่สำเร็จ", "Employee data could not be loaded", ""]
      }
    ];
    summaryCards.forEach((card, i) => {
      const x = 0.6 + i * 3.06;
      c += S(x, 1.45, 2.94, 2.35, "", { fill: card.fill, line: "D7E4F1", radius: true });
      c += S(x + 0.1, 1.55, 2.74, 0.34, card.title, { size: 1200, bold: true, color: card.color });
      c += S(x + 0.1, 1.92, 2.74, 0.55, card.value, { size: 2000, bold: true, color: "123E68" });
      c += S(x + 0.1, 2.52, 2.74, 1.24, card.lines.join("\n"), { size: 1020, color: "38536D", valign: "t" });
    });
    const points = [];
    if (d.oee !== null) {
      const gap = 85 - d.oee * 100;
      points.push(gap <= 0
        ? `OEE ${(d.oee * 100).toFixed(1)}% ถึงเป้า 85% / OEE ${(d.oee * 100).toFixed(1)}% meets the 85% target`
        : `OEE ${(d.oee * 100).toFixed(1)}% ต่ำกว่าเป้า 85% อยู่ ${gap.toFixed(1)} จุด / OEE is ${gap.toFixed(1)} pts below the 85% target`);
    }
    points.push(targetComplete
      ? `ผลผลิตได้ ${targetPct.toFixed(1)}% ของเป้า (${d.output >= d.targetTotal ? "เกิน" : "ขาด"} ${fmt(Math.abs(d.output - d.targetTotal))} ชิ้น) / Output reached ${targetPct.toFixed(1)}% of plan (${signedNum(d.output - d.targetTotal)} pcs)`
      : `ข้อมูลเป้าผลิตยังไม่ครบ ${fmt(d.targetMatched)}/${fmt(d.productionCount)} รายการ จึงยังสรุป % ถึงเป้าไม่ได้ / Plan data is incomplete, so attainment cannot be summarised yet`);
    points.push(`หยุดเครื่องรวม ${fmtH(d.downtime)} ชม.${prevDowntime ? ` (${signedPct(d.downtime, prevDowntime)} จากเดือนก่อน)` : ""}${topCause ? ` สาเหตุหลัก ${topCause.label} ${causeSum ? (topCause.minutes / causeSum * 100).toFixed(1) + "%" : ""}` : ""} / Downtime ${fmtH(d.downtime)} h${prevDowntime ? ` (${signedPct(d.downtime, prevDowntime)} vs prev. month)` : ""}${topCause ? `, mainly ${CAUSE_EN[topCause.key] || topCause.label}` : ""}`);
    if (topMachine) points.push(`เครื่อง ${topMachine.machine} หยุดมากที่สุด ${fmtH(topMachine.downtime)} ชม. (${d.downtime ? (topMachine.downtime / d.downtime * 100).toFixed(1) : "—"}% ของทั้งหมด) / ${topMachine.machine} had the most downtime: ${fmtH(topMachine.downtime)} h`);
    if (ngRate !== null) points.push(`อัตรางานเสีย ${ngRate.toFixed(2)}%${d.defectTarget === null ? "" : ngRate <= d.defectTarget ? ` อยู่ในเป้า ${d.defectTarget}%` : ` สูงกว่าเป้า ${d.defectTarget}%`} / NG rate ${ngRate.toFixed(2)}%${d.defectTarget === null ? "" : ngRate <= d.defectTarget ? " is within target" : " is above target"}`);
    points.push(mpNow
      ? `กำลังพลสิ้นเดือน ${fmt(mpNow.headcount)} คน${mpPrev ? ` (${signedNum(mpChange)})` : ""} รับเข้า ${fmt(mpNow.hires)} ลาออก ${fmt(mpNow.leaves)} อัตราลาออก ${mpTurnover.toFixed(1)}% / Headcount ${fmt(mpNow.headcount)}, ${fmt(mpNow.hires)} hires, ${fmt(mpNow.leaves)} leaves, turnover ${mpTurnover.toFixed(1)}%`
      : "ยังไม่มีข้อมูลกำลังพล / Manpower data is not available");
    c += S(0.6, 4.0, 12.12, 2.7, "", { fill: "F8FAFC", line: "D7E4F1", radius: true });
    c += S(0.75, 4.08, 11.8, 0.36, "ประเด็นสำคัญ / Key points", { size: 1400, bold: true, color: "123E68" });
    c += S(0.75, 4.5, 11.85, 2.12, points.map((t) => "• " + t).join("\n"), { size: 1150, color: "153C63", valign: "t" });
    c += footer(d.month, slides.length + 1);
    slides.push(slideXml(c));
    c = S(0.58, 0.32, 12.2, 0.48, "\u0E41\u0E19\u0E27\u0E42\u0E19\u0E49\u0E21\u0E1C\u0E25\u0E1C\u0E25\u0E34\u0E15\u0E41\u0E25\u0E30 OEE / Production Trend", { size: 2250, bold: true, color: "123E68" });
    c += S(0.6, 0.84, 12, 0.28, `\u0E22\u0E49\u0E2D\u0E19\u0E2B\u0E25\u0E31\u0E07 12 \u0E40\u0E14\u0E37\u0E2D\u0E19 \xB7 ${machineLabel} \xB7 \u0E41\u0E17\u0E48\u0E07\u0E41\u0E2A\u0E14\u0E07\u0E1C\u0E25\u0E1C\u0E25\u0E34\u0E15\u0E08\u0E23\u0E34\u0E07\u0E23\u0E32\u0E22\u0E40\u0E14\u0E37\u0E2D\u0E19 \xB7 \u0E40\u0E2A\u0E49\u0E19\u0E40\u0E2B\u0E25\u0E37\u0E2D\u0E07=\u0E40\u0E1B\u0E49\u0E32 85% \xB7 \u0E40\u0E2A\u0E49\u0E19\u0E2A\u0E49\u0E21=OEE (\u0E41\u0E01\u0E19\u0E02\u0E27\u0E32)`, { size: 1050, color: "60758B" });
    c += line(4, 0.6, 1.22, 12.1, 0, "2878D0");
    const legend = [
      { x: 0.95, color: "28A36A", label: "ถึงเป้า" },
      { x: 3.25, color: "F2C230", label: "ต่ำกว่าเป้า" },
      { x: 5.55, color: "D92D20", label: "เป้าไม่ครบ" },
      { x: 7.85, color: "F2A900", label: "เป้าหมาย 85%" },
      { x: 10.15, color: "F28C28", label: "OEE · แกนขวา" }
    ];
    legend.forEach((item) => {
      c += S(item.x, 1.28, 0.16, 0.16, "", { fill: item.color, radius: true });
      c += S(item.x + 0.22, 1.22, 1.95, 0.26, item.label, { size: 800, color: "526B83" });
    });
    const chartX = 1.18, chartY = 1.75, chartW = 10.7, chartH = 4.25;
    const maxOut = Math.max(1, ...d.trend.flatMap((t) => [t.total || 0, t.target || 0]));
    const compact = (value) => {
      const n = Number(value) || 0;
      if (n >= 1000000) return (n / 1000000).toFixed(n >= 10000000 ? 0 : 1) + "M";
      if (n >= 1000) return (n / 1000).toFixed(n >= 100000 ? 0 : 1) + "K";
      return String(Math.round(n));
    };
    [0, 0.25, 0.5, 0.75, 1].forEach((v) => {
      const y = chartY + chartH * (1 - v);
      c += line(id++, chartX, y, chartW, 0, "E3EBF3");
      c += S(0.38, y - 0.1, 0.68, 0.2, compact(maxOut * v), { size: 800, align: "r", color: "6F8398" });
      c += S(chartX + chartW + 0.06, y - 0.1, 0.55, 0.2, Math.round(v * 100) + "%", { size: 800, color: "B86612" });
    });
    const targetPoints = [], oeePoints = [];
    d.trend.forEach((t, i) => {
      const slot = chartW / Math.max(d.trend.length, 1);
      const cx = chartX + (i + 0.5) * slot;
      const barW = Math.min(0.48, slot * 0.56);
      const height = Math.max(t.total > 0 ? 0.025 : 0, (t.total || 0) / maxOut * (chartH * 0.88));
      const x = cx - barW / 2, y = chartY + chartH - height;
      const barColor = t.targetComplete ? (t.total >= t.target ? "28A36A" : "F2C230") : "D92D20";
      c += S(x, y, barW, height, "", { fill: barColor, radius: true });
      if (t.total > 0) c += S(cx - 0.36, y - 0.21, 0.72, 0.17, compact(t.total), { size: 700, bold: true, align: "ctr", color: "38536D" });
      if (t.targetComplete && t.target !== null) targetPoints.push({ x: cx, y: chartY + chartH * (1 - t.target / maxOut), index: i });
      if (t.oee !== null) oeePoints.push({ x: cx, y: chartY + chartH * (1 - Math.min(1, Math.max(0, t.oee))), value: t.oee, index: i });
      c += S(cx - 0.35, chartY + chartH + 0.08, 0.7, 0.28, t.month.slice(5) + "/" + t.month.slice(2, 4), { size: 780, align: "ctr", color: "526B83" });
    });
    for (let i = 0; i < targetPoints.length; i++) {
      const point = targetPoints[i];
      c += S(point.x - 0.055, point.y - 0.055, 0.11, 0.11, "", { fill: "F2A900", radius: true });
      if (i && point.index === targetPoints[i - 1].index + 1) c += line(id++, targetPoints[i - 1].x, targetPoints[i - 1].y, point.x - targetPoints[i - 1].x, point.y - targetPoints[i - 1].y, "F2A900");
    }
    for (let i = 0; i < oeePoints.length; i++) {
      const point = oeePoints[i];
      if (i && point.index === oeePoints[i - 1].index + 1) c += line(id++, oeePoints[i - 1].x, oeePoints[i - 1].y, point.x - oeePoints[i - 1].x, point.y - oeePoints[i - 1].y, "F28C28");
      c += S(point.x - 0.065, point.y - 0.065, 0.13, 0.13, "", { fill: "F28C28", radius: true });
      c += S(point.x - 0.3, point.y - 0.27, 0.6, 0.17, Math.round(point.value * 100) + "%", { size: 760, bold: true, align: "ctr", color: "B86612" });
    }
    const focus = d.trend[d.trend.length - 1];
    const delta = focus?.target == null ? null : focus.total - focus.target;
    const deltaPct = delta === null || !focus.target ? null : delta / focus.target * 100;
    const comparison = delta === null
      ? "\u0E44\u0E21\u0E48\u0E21\u0E35\u0E40\u0E1B\u0E49\u0E32\u0E04\u0E23\u0E1A\u0E16\u0E49\u0E27\u0E19"
      : `${delta >= 0 ? "\u0E40\u0E01\u0E34\u0E19" : "\u0E02\u0E32\u0E14"} ${fmt(Math.abs(delta))} \u0E0A\u0E34\u0E49\u0E19 (${Math.abs(deltaPct).toFixed(1)}%)`;
    c += S(0.7, 6.45, 11.9, 0.4, `\u0E40\u0E14\u0E37\u0E2D\u0E19 ${d.month}: \u0E01\u0E33\u0E25\u0E31\u0E07\u0E1C\u0E25\u0E34\u0E15 100% ${focus?.capacity == null ? "\u2014" : fmt(focus.capacity)}  \xB7  \u0E40\u0E1B\u0E49\u0E32 85% ${focus?.target == null ? "\u2014" : fmt(focus.target)}  \xB7  Output ${fmt(focus?.total ?? d.output)}  \xB7  ${comparison}  \xB7  OEE ${d.oee === null ? "\u2014" : `${(d.oee * 100).toFixed(1)}%`}`, { size: 970, bold: true, color: "153C63" });
    c += footer(d.month, slides.length + 1);
    slides.push(slideXml(c));
    c = S(0.58, 0.32, 12.2, 0.48, "งานเสียแยกตามกลุ่มชิ้นงาน / Monthly Quality Mix", { size: 2250, bold: true, color: "123E68" });
    c += S(0.6, 0.84, 12, 0.28, "ภาพรวม 6 เดือน: ยอดผลิตรายเดือน · จำนวน NG แยกกลุ่ม · อัตรา NG ของแต่ละกลุ่มเทียบกับยอดผลิตเดือนนั้น", { size: 980, color: "60758B" });
    c += line(4, 0.6, 1.22, 12.1, 0, "2878D0");
    const categoryMonths = (d.categoryTrend || []).filter((entry) => entry.month <= d.month && entry.total > 0).slice(-6);
    const categoryKeys = d.categorySpecs || [
      { key: "AUTO PART", label: "ยานยนต์", color: "2878D0" },
      { key: "ELECTRONICS", label: "อิเล็กทรอนิกส์", color: "ED8B32" },
      { key: "BOX", label: "Box", color: "20A36B" },
      { key: "UNMATCHED", label: "ไม่จัดกลุ่ม", color: "98A5B3" }
    ];
    if (!d.categoryDataAvailable) {
      const machineQuality = (d.machineBreakdown || []).slice().sort((a, b) => b.ng - a.ng || b.output - a.output);
      const qualityOutput = machineQuality.reduce((sum, item) => sum + item.output, 0);
      const qualityNg = machineQuality.reduce((sum, item) => sum + item.ng, 0);
      const qualityRate = qualityOutput ? (qualityNg / qualityOutput * 100).toFixed(2) + "%" : "—";
      c += S(0.82, 1.88, 11.7, 0.38, "ยังไม่มีหมวด Part List ครบ · แสดงคุณภาพแยกตามเครื่องจากยอดผลิตจริงเพื่อให้ตรวจสอบได้", { size: 1050, bold: true, color: "8A5A00", fill: "FFF5D6", line: "F2D28B", radius: true });
      const qualityCards = [
        ["เครื่องที่มีข้อมูล", fmt(machineQuality.length), "2878D0"],
        ["ยอด NG รวม", fmt(qualityNg), "C62828"],
        ["อัตรา NG รวม", qualityRate, "ED8B32"]
      ];
      qualityCards.forEach(([label, value, color], i) => {
        const x = 0.82 + i * 3.92;
        c += S(x, 2.38, 3.72, 0.62, "", { fill: "F4F8FC", line: "D7E4F1", radius: true });
        c += S(x + 0.12, 2.42, 3.45, 0.18, label, { size: 850, color: "60758B" });
        c += S(x + 0.12, 2.62, 3.45, 0.28, value, { size: 1500, bold: true, color });
      });
      const headers = [["เครื่องจักร / Machine",0.82,4.45],["Output",5.27,2.0],["Good",7.27,1.7],["NG",8.97,1.45],["NG %",10.42,1.42]];
      headers.forEach(([label,x,w],i)=>{ c += S(x,3.12,w,0.38,label,{size:900,bold:true,color:"FFFFFF",fill:"2878D0",align:i?"ctr":"l"}); });
      const qualityRows = machineQuality.slice(0, 8);
      qualityRows.forEach((item, i) => {
        const y = 3.51 + i * 0.39, bg = i % 2 ? "F4F8FC" : "FFFFFF";
        const rate = item.output ? item.ng / item.output * 100 : 0;
        const cells = [[item.machine,0.82,4.45,"l"],[fmt(item.output),5.27,2.0,"r"],[fmt(item.good),7.27,1.7,"r"],[fmt(item.ng),8.97,1.45,"r"],[item.output ? rate.toFixed(2)+"%" : "—",10.42,1.42,"r"]];
        cells.forEach(([value,x,w,align],j)=>{ c += S(x,y,w,0.37,value,{size:850,color:j===3&&item.ng?"C62828":"153C63",fill:bg,line:"E1EAF2",align}); });
      });
      if (!qualityRows.length) c += S(0.82, 3.6, 11.05, 0.48, "ไม่มีรายการผลิตในช่วงเดือนที่เลือก", { size: 1100, color: "60758B", fill: "F4F8FC", line: "D7E4F1", radius: true });
      if (machineQuality.length > 8) c += S(0.84, 6.72, 11.4, 0.2, `แสดง 8 เครื่องที่มียอด NG สูงสุดจากทั้งหมด ${machineQuality.length} เครื่อง · รายละเอียดทุกเครื่องอยู่ในสไลด์ Machine Performance`, { size: 800, color: "60758B" });
    } else if (!categoryMonths.length) {
      c += S(0.85, 2.05, 11.7, 1.0, "ไม่มีผลผลิตในช่วงเดือนที่เลือก", { size: 1450, color: "60758B", fill: "F4F8FC", line: "D7E4F1", radius: true });
    } else {
      const ngTotal = (entry) => categoryKeys.reduce((sum, spec) => sum + (entry.categories[spec.key] || 0), 0);
      const monthCount = categoryMonths.length;
      const rowY = 2.05, rowH = 0.54, rowGap = 0.08;
      const maxNg = Math.max(1, ...categoryMonths.map(ngTotal));
      const selectedTotal = categoryMonths.reduce((sum, entry) => sum + entry.total, 0);
      const selectedNg = categoryMonths.reduce((sum, entry) => sum + ngTotal(entry), 0);
      const overallRate = selectedTotal ? (selectedNg / selectedTotal * 100).toFixed(2) + "%" : "—";
      const fmtRate = (value, total) => {
        if (!total) return "—";
        const pct = value / total * 100;
        return pct > 0 && pct < 0.01 ? "<0.01%" : pct.toFixed(2) + "%";
      };
      c += S(0.72, 1.48, 1.25, 0.22, "เดือน", { size: 850, bold: true, color: "60758B" });
      c += S(2.02, 1.48, 1.58, 0.22, "ผลิต / NG รวม", { size: 850, bold: true, color: "60758B", align: "ctr" });
      c += S(3.72, 1.48, 3.78, 0.22, "สัดส่วนจำนวน NG ในเดือน (แท่ง)", { size: 850, bold: true, color: "60758B", align: "ctr" });
      categoryKeys.forEach((spec, i) => {
        const x = 7.63 + i * 1.27;
        c += S(x, 1.43, 1.22, 0.3, spec.label, { size: 780, bold: true, color: spec.color, align: "ctr" });
      });
      categoryMonths.forEach((entry, i) => {
        const y = rowY + i * (rowH + rowGap);
        const totalNg = ngTotal(entry);
        const bg = i % 2 ? "F5F8FC" : "FFFFFF";
        c += S(0.68, y, 12.0, rowH, "", { fill: bg, line: "E2EAF2", radius: true });
        c += S(0.82, y + 0.11, 1.05, 0.3, entry.month.slice(5) + "/" + entry.month.slice(0, 4), { size: 1020, bold: true, color: "153C63" });
        c += S(1.9, y + 0.1, 1.72, 0.22, fmt(entry.total), { size: 1030, bold: true, color: "153C63", align: "ctr" });
        c += S(1.9, y + 0.36, 1.72, 0.18, "ผลิตชิ้น", { size: 730, color: "71849A", align: "ctr" });
        c += S(3.7, y + 0.1, 1.78, 0.22, fmt(totalNg), { size: 1030, bold: true, color: totalNg ? "C24143" : "526B83", align: "ctr" });
        c += S(3.7, y + 0.36, 1.78, 0.18, "NG ชิ้น", { size: 730, color: "71849A", align: "ctr" });
        const barX = 5.55, barY = y + 0.24, barW = 1.9, barH = 0.17;
        c += S(barX, barY, barW, barH, "", { fill: "E9EFF5", radius: true });
        let offset = 0;
        categoryKeys.forEach((spec) => {
          const value = entry.categories[spec.key] || 0;
          const width = maxNg ? barW * value / maxNg : 0;
          if (width > 0.005) {
            c += S(barX + offset, barY, width, barH, "", { fill: spec.color });
            offset += width;
          }
        });
        categoryKeys.forEach((spec, j) => {
          const value = entry.categories[spec.key] || 0;
          const x = 7.63 + j * 1.27;
          c += S(x, y + 0.09, 1.22, 0.25, fmtRate(value, entry.total), { size: 950, bold: true, color: spec.color, align: "ctr" });
          c += S(x, y + 0.37, 1.22, 0.18, fmt(value) + " NG", { size: 760, color: "71849A", align: "ctr" });
        });
      });
      const summaryY = rowY + monthCount * (rowH + rowGap) + 0.1;
      c += S(0.72, summaryY, 3.8, 0.56, "ยอดผลิตรวม\n" + fmt(selectedTotal) + " ชิ้น", { size: 1120, bold: true, color: "153C63", fill: "EFF6FC", line: "D5E4F1", radius: true });
      c += S(4.68, summaryY, 3.8, 0.56, "งานเสียรวม\n" + fmt(selectedNg) + " ชิ้น", { size: 1120, bold: true, color: "A8393B", fill: "FFF3F1", line: "F1D8D4", radius: true });
      c += S(8.64, summaryY, 3.8, 0.56, "อัตรา NG รวม\n" + overallRate, { size: 1120, bold: true, color: "153C63", fill: "EFF6FC", line: "D5E4F1", radius: true });
      c += S(0.78, 6.78, 11.5, 0.18, "เปอร์เซ็นต์ = NG ของกลุ่ม ÷ (Good + NG) ของเดือนเดียวกัน · แท่งกลางเปรียบเทียบจำนวน NG รายเดือน · ไม่รวม Test", { size: 800, color: "71849A" });
    }
    c += footer(d.month, slides.length + 1);
    slides.push(slideXml(c));
    c = S(0.58, 0.32, 12.2, 0.48, "\u0E04\u0E38\u0E13\u0E20\u0E32\u0E1E\u0E41\u0E25\u0E30\u0E07\u0E32\u0E19\u0E40\u0E2A\u0E35\u0E22 / Quality & Defects", { size: 2250, bold: true, color: "123E68" });
    c += S(0.6, 0.84, 12, 0.28, `\u0E2A\u0E23\u0E38\u0E1B\u0E2D\u0E31\u0E15\u0E23\u0E32\u0E07\u0E32\u0E19\u0E40\u0E2A\u0E35\u0E22\u0E23\u0E32\u0E22\u0E40\u0E14\u0E37\u0E2D\u0E19\u0E41\u0E22\u0E01\u0E15\u0E32\u0E21\u0E1B\u0E23\u0E30\u0E40\u0E20\u0E17 Part \xB7 \u0E40\u0E1B\u0E49\u0E32\u0E2B\u0E21\u0E32\u0E22\u0E07\u0E32\u0E19\u0E40\u0E2A\u0E35\u0E22 ${d.defectTarget === null ? "\u0E44\u0E21\u0E48\u0E23\u0E30\u0E1A\u0E38" : `${d.defectTarget}%`}`, { size: 1050, color: "60758B" });
    c += line(4, 0.6, 1.22, 12.1, 0, "2878D0");
    const totalNg = Math.max(1, ...d.defectCategories.map((v) => v.ng));
    d.defectCategories.forEach((cat, i) => {
      const y = 1.75 + i * 0.86;
      c += S(0.8, y, 2.3, 0.35, cat.label, { size: 1350, bold: true, color: "153C63" });
      c += S(3.25, y, 7.5, 0.38, "", { fill: "EDF2F7", radius: true });
      c += S(3.25, y, 7.5 * cat.ng / totalNg, 0.38, "", { fill: ["2878D0", "ED8B32", "20A36B", "98A5B3"][i % 4], radius: true });
      c += S(10.95, y, 1.4, 0.35, `${fmt(cat.ng)} \u0E0A\u0E34\u0E49\u0E19`, { size: 1250, bold: true, align: "r", color: "153C63" });
    });
    c += S(0.8, 5.45, 5.5, 0.88, `\u0E07\u0E32\u0E19\u0E40\u0E2A\u0E35\u0E22\u0E23\u0E27\u0E21
${fmt(d.ng)} \u0E0A\u0E34\u0E49\u0E19`, { size: 1800, bold: true, fill: "FFF5F4", line: "F1D3CF", radius: true });
    c += S(6.55, 5.45, 5.5, 0.88, `\u0E2D\u0E31\u0E15\u0E23\u0E32\u0E07\u0E32\u0E19\u0E40\u0E2A\u0E35\u0E22\u0E23\u0E27\u0E21
${d.good + d.ng ? `${(d.ng / (d.good + d.ng) * 100).toFixed(2)}%` : "\u2014"}`, { size: 1800, bold: true, fill: "F1F7FC", line: "D1E3F2", radius: true });
    c += S(0.8, 6.5, 11.5, 0.35, "\u0E2B\u0E21\u0E32\u0E22\u0E40\u0E2B\u0E15\u0E38: \u0E23\u0E32\u0E22\u0E01\u0E32\u0E23\u0E17\u0E35\u0E48\u0E08\u0E31\u0E1A\u0E04\u0E39\u0E48 Part No. \u0E44\u0E21\u0E48\u0E44\u0E14\u0E49\u0E23\u0E27\u0E21\u0E2D\u0E22\u0E39\u0E48\u0E43\u0E19\u0E2B\u0E21\u0E27\u0E14 \u201C\u0E22\u0E31\u0E07\u0E44\u0E21\u0E48\u0E1E\u0E1A\u0E2B\u0E21\u0E27\u0E14\u201D", { size: 950, color: "71849A" });
    c += footer(d.month, slides.length + 1);
    slides.push(slideXml(c));
    c = S(0.58, 0.32, 12.2, 0.48, "\u0E40\u0E27\u0E25\u0E32\u0E2A\u0E39\u0E0D\u0E40\u0E2A\u0E35\u0E22\u0E41\u0E25\u0E30\u0E41\u0E1C\u0E19\u0E1B\u0E23\u0E31\u0E1A\u0E1B\u0E23\u0E38\u0E07 / Losses & Actions", { size: 2250, bold: true, color: "123E68" });
    c += S(0.6, 0.84, 12, 0.28, `\u0E2A\u0E32\u0E40\u0E2B\u0E15\u0E38\u0E40\u0E27\u0E25\u0E32\u0E2B\u0E22\u0E38\u0E14\u0E41\u0E25\u0E30\u0E23\u0E32\u0E22\u0E01\u0E32\u0E23\u0E1B\u0E23\u0E31\u0E1A\u0E1B\u0E23\u0E38\u0E07\u0E17\u0E35\u0E48\u0E1A\u0E31\u0E19\u0E17\u0E36\u0E01\u0E43\u0E19\u0E40\u0E14\u0E37\u0E2D\u0E19 ${d.month} \xB7 ${machineLabel}`, { size: 1050, color: "60758B" });
    c += line(4, 0.6, 1.22, 12.1, 0, "2878D0");
    c += S(0.75, 1.45, 5.4, 0.35, "\u0E40\u0E27\u0E25\u0E32\u0E2B\u0E22\u0E38\u0E14\u0E41\u0E22\u0E01\u0E15\u0E32\u0E21\u0E2A\u0E32\u0E40\u0E2B\u0E15\u0E38 (\u0E19\u0E32\u0E17\u0E35)", { size: 1450, bold: true, color: "153C63" });
    const leadingLoss = d.losses[0];
    const leadingShare = leadingLoss && d.downtime > 0 ? (leadingLoss.minutes / d.downtime * 100).toFixed(1) + "%" : "—";
    c += S(0.8, 1.78, 5.3, 0.26, `หยุดรวม ${fmt(d.downtime)} นาที · ปัญหาหลัก: ${leadingLoss?.label || "ยังไม่มีการบันทึก"} · ${leadingShare} ของ Downtime`, { size: 850, bold: true, color: "A44512", fill: "FFF7E8", line: "F3DFB4", radius: true });
    const lossMax = Math.max(1, ...d.losses.map((v) => v.minutes));
    d.losses.slice(0, 6).forEach((loss, i) => {
      const y = 2.18 + i * 0.47;
      c += S(0.8, y, 1.7, 0.28, loss.label, { size: 1e3, color: "526B83" });
      c += S(2.55, y, 2.65, 0.24, "", { fill: "EDF2F7", radius: true });
      c += S(2.55, y, 2.65 * loss.minutes / lossMax, 0.24, "", { fill: "2878D0", radius: true });
      c += S(5.25, y, 0.85, 0.28, fmt(loss.minutes), { size: 1e3, align: "r", color: "153C63" });
    });
    if (!d.losses.length) c += S(0.8, 2, 5.2, 0.45, "\u0E44\u0E21\u0E48\u0E21\u0E35\u0E40\u0E27\u0E25\u0E32\u0E2A\u0E39\u0E0D\u0E40\u0E2A\u0E35\u0E22\u0E17\u0E35\u0E48\u0E1A\u0E31\u0E19\u0E17\u0E36\u0E01\u0E43\u0E19\u0E40\u0E14\u0E37\u0E2D\u0E19\u0E19\u0E35\u0E49", { size: 1100, color: "526B83" });
    const acts = d.actions.slice(0, 5);
    c += S(6.55, 1.45, 5.8, 0.35, "รายการปรับปรุงตัวอย่าง (" + acts.length + "/" + d.actions.length + ")", { size: 1450, bold: true, color: "153C63" });
    acts.forEach((a2, i) => {
      const y = 1.95 + i * 0.88;
      c += S(6.55, y, 5.8, 0.72, `${a2.topic} \xB7 ${a2.status}
${a2.machine || "\u0E17\u0E38\u0E01\u0E40\u0E04\u0E23\u0E37\u0E48\u0E2D\u0E07"} | ${a2.owner || "\u0E44\u0E21\u0E48\u0E23\u0E30\u0E1A\u0E38\u0E1C\u0E39\u0E49\u0E23\u0E31\u0E1A\u0E1C\u0E34\u0E14\u0E0A\u0E2D\u0E1A"} | ${a2.date}
\u0E1B\u0E31\u0E0D\u0E2B\u0E32: ${a2.problem || "\u2014"}  /  \u0E41\u0E01\u0E49\u0E44\u0E02: ${a2.correction || "\u2014"}`, { size: 950, fill: i % 2 ? "FFFFFF" : "F5F8FB", line: "D7E4F1", valign: "t" });
    });
    if (!acts.length) c += S(6.55, 1.95, 5.8, 0.65, "\u0E22\u0E31\u0E07\u0E44\u0E21\u0E48\u0E21\u0E35\u0E23\u0E32\u0E22\u0E01\u0E32\u0E23\u0E1B\u0E23\u0E31\u0E1A\u0E1B\u0E23\u0E38\u0E07\u0E17\u0E35\u0E48\u0E1A\u0E31\u0E19\u0E17\u0E36\u0E01\u0E43\u0E19\u0E40\u0E14\u0E37\u0E2D\u0E19\u0E19\u0E35\u0E49", { size: 1100, color: "526B83", fill: "F5F8FB", line: "D7E4F1" });
    c += footer(d.month, slides.length + 1);
    slides.push(slideXml(c));
    // ---- Machine downtime overview for the selected month. ----
    c = slideTitle("การหยุดเครื่องการผลิต / Machine Downtime Overview", `${d.month} · ${machineLabel} · จากบันทึกการผลิต / from production logs`);
    const dtCards = [
      ["หยุดรวม / Total downtime", `${fmtH(d.downtime)} ชม. / h`, `${fmt(d.downtime)} นาที / min`],
      ["สัดส่วนเวลาหยุด / Share of time", downtimeShare === null ? "—" : `${downtimeShare.toFixed(1)}%`, "หยุด ÷ (เดิน + หยุด) / stop ÷ (run + stop)"],
      ["เทียบเดือนก่อน / vs prev. month", prevDowntime ? signedPct(d.downtime, prevDowntime) : "—", `เดือนก่อน / prev. ${fmtH(prevDowntime)} ชม. / h`],
      ["เครื่องที่มีการหยุด / Machines with stops", `${fmt(machinesByDowntime.length)} / ${fmt(d.machineBreakdown.length)}`, "เครื่องที่มีบันทึกการผลิต / machines with logs"]
    ];
    dtCards.forEach(([label, value, note], i) => {
      const x = 0.6 + i * 3.06;
      c += S(x, 1.42, 2.94, 1.08, "", { fill: i === 0 ? "FDF0EF" : "F1F7FC", line: "D7E4F1", radius: true });
      c += S(x + 0.1, 1.48, 2.74, 0.26, label, { size: 900, color: "526B83" });
      c += S(x + 0.1, 1.74, 2.74, 0.42, value, { size: 1800, bold: true, color: i === 0 ? "B42318" : "123E68" });
      c += S(x + 0.1, 2.16, 2.74, 0.26, note, { size: 780, color: "71849A" });
    });
    c += S(0.6, 2.7, 6.0, 0.32, "แยกตามสาเหตุ / By cause", { size: 1300, bold: true, color: "153C63" });
    const causeMax = Math.max(1, ...causeTotals.map((item) => item.minutes));
    causeTotals.slice(0, 9).forEach((item, i) => {
      const y = 3.1 + i * 0.4;
      c += S(0.6, y, 2.55, 0.3, `${item.label} / ${CAUSE_EN[item.key] || ""}`, { size: 820, color: "38536D" });
      c += S(3.2, y + 0.04, 2.05, 0.22, "", { fill: "EDF2F7", radius: true });
      c += S(3.2, y + 0.04, Math.max(0.04, 2.05 * item.minutes / causeMax), 0.22, "", { fill: i === 0 ? "C2410C" : "EF8B32", radius: true });
      c += S(5.28, y, 1.32, 0.3, `${fmtH(item.minutes)} ชม. · ${causeSum ? (item.minutes / causeSum * 100).toFixed(0) : 0}%`, { size: 820, bold: true, align: "r", color: "153C63" });
    });
    if (!causeTotals.length) c += S(0.6, 3.1, 6.0, 0.5, "ยังไม่มีการบันทึกสาเหตุการหยุด / No stop causes recorded", { size: 1000, color: "60758B", fill: "F5F8FB", line: "D7E4F1" });
    c += S(6.9, 2.7, 5.8, 0.32, "เครื่องที่หยุดมากที่สุด / Machines with the most downtime", { size: 1300, bold: true, color: "153C63" });
    const machineMax = Math.max(1, ...machinesByDowntime.map((v) => v.downtime));
    machinesByDowntime.slice(0, 9).forEach((v, i) => {
      const y = 3.1 + i * 0.4;
      c += S(6.9, y, 1.75, 0.3, v.machine, { size: 860, bold: true, color: "153C63" });
      c += S(8.7, y + 0.04, 1.75, 0.22, "", { fill: "EDF2F7", radius: true });
      c += S(8.7, y + 0.04, Math.max(0.04, 1.75 * v.downtime / machineMax), 0.22, "", { fill: i === 0 ? "B42318" : "D9534F", radius: true });
      c += S(10.48, y, 0.8, 0.3, `${fmtH(v.downtime)} ชม.`, { size: 820, bold: true, align: "r", color: "153C63" });
      c += S(11.3, y, 1.42, 0.3, v.mainDowntimeCause, { size: 720, color: "71849A" });
    });
    if (!machinesByDowntime.length) c += S(6.9, 3.1, 5.8, 0.5, "ไม่มีเครื่องที่บันทึกเวลาหยุด / No machine downtime recorded", { size: 1000, color: "60758B", fill: "F5F8FB", line: "D7E4F1" });
    c += S(0.6, 6.78, 12.1, 0.3, "ชม. = ชั่วโมง / h · สัดส่วนสาเหตุคิดจากนาทีที่ระบุสาเหตุ / cause shares use minutes with a recorded cause · ตารางรายเครื่องอยู่ในหน้าถัดไป / per-machine tables follow", { size: 800, color: "71849A" });
    c += footer(d.month, slides.length + 1);
    slides.push(slideXml(c));

    // ---- Manpower: headcount, hires and leaves, departments, output per person. ----
    c = slideTitle("กำลังพล / Manpower", `จำนวนพนักงาน ณ สิ้นเดือน · รับเข้า–ลาออก · รายแผนก / Headcount at month end · hires & leaves · by department · ทั้งโรงงาน / plant-wide`);
    if (!mpNow) {
      c += S(0.8, 2.0, 11.7, 0.9, "โหลดข้อมูลกำลังพลไม่สำเร็จ ลองดาวน์โหลดใหม่อีกครั้ง\nManpower data could not be loaded. Please download again.", { size: 1300, color: "8A5A00", fill: "FFF5D6", line: "F2D28B", radius: true });
    } else {
      const mpCards = [
        ["กำลังพลสิ้นเดือน / Headcount", `${fmt(mpNow.headcount)} คน`, mpPrev ? `${signedNum(mpChange)} จากเดือนก่อน / vs prev.` : ""],
        ["รับเข้า / Hires", `+${fmt(mpNow.hires)} คน`, mpPrev ? `เดือนก่อน / prev. ${fmt(mpPrev.hires)}` : ""],
        ["ลาออก / Leaves", `−${fmt(mpNow.leaves)} คน`, mpPrev ? `เดือนก่อน / prev. ${fmt(mpPrev.leaves)}` : ""],
        ["อัตราลาออก / Turnover", `${mpTurnover.toFixed(1)}%`, "ลาออก ÷ คนเฉลี่ย / leaves ÷ avg."],
        ["ผลผลิตต่อคน / Output per person", perPerson === null ? "—" : `${fmt(Math.round(perPerson))} ชิ้น`, perPersonPrev === null ? "" : `เดือนก่อน / prev. ${fmt(Math.round(perPersonPrev))} (${signedPct(perPerson, perPersonPrev)})`]
      ];
      mpCards.forEach(([label, value, note], i) => {
        const x = 0.6 + i * 2.45;
        c += S(x, 1.42, 2.33, 1.08, "", { fill: i === 0 ? "EDF7F0" : "F1F7FC", line: "D7E4F1", radius: true });
        c += S(x + 0.08, 1.48, 2.17, 0.26, label, { size: 820, color: "526B83" });
        c += S(x + 0.08, 1.74, 2.17, 0.42, value, { size: 1700, bold: true, color: i === 2 && mpNow.leaves ? "B42318" : "123E68" });
        c += S(x + 0.08, 2.16, 2.17, 0.26, note, { size: 740, color: "71849A" });
      });
      // 12-month headcount columns with +hires / −leaves underneath.
      c += S(0.6, 2.68, 7.2, 0.3, `กำลังพลรายเดือน 12 เดือน / Headcount, last 12 months`, { size: 1200, bold: true, color: "153C63" });
      const gx = 0.95, gy = 3.25, gw = 6.85, gh = 2.55;
      const mpMax = Math.max(1, ...mp.map((m) => m.headcount));
      [0, 0.5, 1].forEach((ratio) => {
        const y = gy + gh * (1 - ratio);
        c += line(id++, gx, y, gw, 0, "E3EBF3");
        c += S(0.35, y - 0.1, 0.55, 0.2, fmt(Math.round(mpMax * ratio)), { size: 720, align: "r", color: "6F8398" });
      });
      const mslot = gw / mp.length;
      mp.forEach((m, i) => {
        const cx = gx + (i + 0.5) * mslot;
        const bw = Math.min(0.34, mslot * 0.6);
        const h = m.headcount > 0 ? Math.max(0.03, m.headcount / mpMax * gh * 0.9) : 0;
        const last = i === mp.length - 1;
        if (h) c += S(cx - bw / 2, gy + gh - h, bw, h, "", { fill: last ? "16834A" : "8CC7A3", radius: true });
        c += S(cx - 0.3, gy + gh - h - 0.22, 0.6, 0.18, fmt(m.headcount), { size: 700, bold: last, align: "ctr", color: "38536D" });
        c += S(cx - 0.3, gy + gh + 0.04, 0.6, 0.18, monthShort(m.month), { size: 700, align: "ctr", color: "526B83" });
        c += S(cx - 0.3, gy + gh + 0.22, 0.6, 0.17, `+${fmt(m.hires)}`, { size: 680, align: "ctr", color: m.hires ? "16834A" : "A0AEBB" });
        c += S(cx - 0.3, gy + gh + 0.38, 0.6, 0.17, `−${fmt(m.leaves)}`, { size: 680, align: "ctr", color: m.leaves ? "B42318" : "A0AEBB" });
      });
      c += S(0.6, 6.42, 7.2, 0.24, "แท่ง = คน ณ สิ้นเดือน / bars = people at month end · +รับเข้า / hires · −ลาออก / leaves", { size: 740, color: "71849A" });
      // Departments: this month against last month.
      c += S(8.15, 2.68, 4.6, 0.3, `รายแผนก / By department ${monthShort(mpNow.month)}${mpPrev ? ` เทียบ / vs ${monthShort(mpPrev.month)}` : ""}`, { size: 1200, bold: true, color: "153C63" });
      const depts = [...new Set([...Object.keys(mpNow.byDept || {}), ...Object.keys(mpPrev?.byDept || {})])]
        .map((name) => ({ name, now: mpNow.byDept?.[name] || 0, before: mpPrev?.byDept?.[name] || 0 }))
        .sort((a, b) => b.now - a.now || a.name.localeCompare(b.name));
      const shown = depts.slice(0, 11);
      const deptMax = Math.max(1, ...shown.map((dept) => dept.now));
      shown.forEach((dept, i) => {
        const y = 3.08 + i * 0.32;
        const delta = dept.now - dept.before;
        c += S(8.15, y, 1.95, 0.27, dept.name.replace(/\s+Section$/i, ""), { size: 780, color: "38536D" });
        c += S(10.12, y + 0.05, 1.45, 0.17, "", { fill: "EDF2F7", radius: true });
        if (dept.now) c += S(10.12, y + 0.05, Math.max(0.04, 1.45 * dept.now / deptMax), 0.17, "", { fill: "2F9E62", radius: true });
        c += S(11.6, y, 0.55, 0.27, fmt(dept.now), { size: 800, bold: true, align: "r", color: "153C63" });
        c += S(12.15, y, 0.6, 0.27, mpPrev && delta ? signedNum(delta) : "", { size: 740, bold: true, align: "r", color: delta > 0 ? "16834A" : "B42318" });
      });
      if (depts.length > shown.length) c += S(8.15, 3.08 + shown.length * 0.32, 4.6, 0.25, `และอีก ${depts.length - shown.length} แผนก / and ${depts.length - shown.length} more`, { size: 740, color: "71849A" });
      c += S(0.6, 6.72, 12.1, 0.3, "ข้อมูลจากระบบ Production People Management System · ไม่รวมแผนกที่ตัดออกจากหน้า Dashboard / excludes the departments left out on the Dashboard", { size: 760, color: "71849A" });
    }
    c += footer(d.month, slides.length + 1);
    slides.push(slideXml(c));

    const tableSlide = (title, subtitle, headers, rows, page) => {
      let body = S(0.58, 0.32, 12.2, 0.48, title, { size: 2250, bold: true, color: "123E68" });
      body += S(0.6, 0.84, 12, 0.28, subtitle, { size: 1050, color: "60758B" });
      body += line(4, 0.6, 1.22, 12.1, 0, "2878D0");
      const x = 0.68, y = 1.52, widths = headers.length === 5 ? [2.65, 1.35, 1.25, 2.3, 3.8] : headers.length === 9 ? [1.4, 2.75, 1.1, 0.95, 0.75, 0.8, 1.1, 1.2, 2.05] : headers.length === 8 ? [2.6, 1.5, 1.2, 1, 0.95, 1.35, 1.3, 2.2] : [2.2, 4.8, 1.1, 1.1, 1.1, 1.1, 1.1];
      if (widths.length !== headers.length) throw new Error(`Unsupported monthly report table: ${headers.length} columns`);
      let cx = x;
      headers.forEach((h, i) => {
        body += S(cx, y, widths[i], 0.48, h, { size: 950, bold: true, color: "FFFFFF", fill: "2878D0", line: "FFFFFF", align: i > 1 ? "ctr" : "l" });
        cx += widths[i];
      });
      rows.forEach((row, ri) => {
        let px = x;
        const py = y + 0.49 + ri * 0.39;
        const bg = ri % 2 ? "F4F8FC" : "FFFFFF";
        row.forEach((cell, i) => {
          const value = cell && typeof cell === "object" ? cell : { text: cell };
          body += S(px, py, widths[i], 0.38, value.text, { size: 850, color: value.color || "153C63", fill: value.fill || bg, line: "E1EAF2", bold: !!value.bold, align: i > 1 ? "r" : "l" });
          px += widths[i];
        });
      });
      if (!rows.length) body += S(0.8, 2, 11.5, 0.5, "\u0E44\u0E21\u0E48\u0E21\u0E35\u0E02\u0E49\u0E2D\u0E21\u0E39\u0E25\u0E01\u0E32\u0E23\u0E1C\u0E25\u0E34\u0E15\u0E43\u0E19\u0E0A\u0E48\u0E27\u0E07\u0E17\u0E35\u0E48\u0E40\u0E25\u0E37\u0E2D\u0E01", { size: 1200, color: "60758B" });
      body += footer(d.month, page);
      slides.push(slideXml(body));
    };
    // Twelve-month downtime trend, cause summary, and machine rollup.
    const downtimeHistory = d.downtimeTrend || [];
    const historicalDowntimeTotal = downtimeHistory.reduce((sum, item) => sum + (Number(item.minutes) || 0), 0);
    const peakDowntimeMonth = downtimeHistory.reduce((best, item) => (Number(item.minutes) || 0) > (Number(best?.minutes) || 0) ? item : best, null);
    const shortMinutes = (value) => {
      const n = Number(value) || 0;
      if (n >= 1000000) return (n / 1000000).toFixed(1) + "M";
      if (n >= 1000) return (n / 1000).toFixed(n >= 10000 ? 0 : 1) + "K";
      return String(Math.round(n));
    };
    let downtimeBody = S(0.58, 0.32, 12.2, 0.48, "แนวโน้ม Downtime รายเดือนย้อนหลัง 12 เดือน / Monthly Downtime Trend", { size: 2250, bold: true, color: "123E68" });
    downtimeBody += S(0.6, 0.84, 12, 0.28, `ตั้งแต่ ${downtimeHistory[0]?.month || "—"} ถึง ${d.month} · ${machineLabel} · รวม ${fmt(historicalDowntimeTotal)} นาที`, { size: 1050, color: "60758B" });
    downtimeBody += line(id++, 0.6, 1.22, 12.1, 0, "2878D0");
    const trendChartX = 1.05, trendChartY = 1.82, trendChartW = 11.35, trendChartH = 3.95;
    const maxDowntime = Math.max(1, ...downtimeHistory.map((item) => Number(item.minutes) || 0));
    [0, 0.25, 0.5, 0.75, 1].forEach((ratio) => {
      const y = trendChartY + trendChartH * (1 - ratio);
      downtimeBody += line(id++, trendChartX, y, trendChartW, 0, "E3EBF3");
      downtimeBody += S(0.24, y - 0.1, 0.7, 0.2, shortMinutes(maxDowntime * ratio), { size: 800, align: "r", color: "6F8398" });
    });
    const downtimeSlot = trendChartW / Math.max(1, downtimeHistory.length);
    downtimeHistory.forEach((item, i) => {
      const minutes = Number(item.minutes) || 0;
      const barW = Math.min(0.48, downtimeSlot * 0.56);
      const height = minutes > 0 ? Math.max(0.03, minutes / maxDowntime * (trendChartH * 0.9)) : 0;
      const x = trendChartX + i * downtimeSlot + (downtimeSlot - barW) / 2;
      const y = trendChartY + trendChartH - height;
      if (height > 0) {
        const color = peakDowntimeMonth?.month === item.month && minutes > 0 ? "C94B45" : "EF8B32";
        downtimeBody += S(x, y, barW, height, "", { fill: color, radius: true });
        downtimeBody += S(x - 0.2, Math.max(1.48, y - 0.26), barW + 0.4, 0.2, shortMinutes(minutes), { size: 780, bold: true, color: "8A4A18", align: "ctr" });
      } else {
        downtimeBody += S(x, trendChartY + trendChartH - 0.035, barW, 0.035, "", { fill: "D8E1E9" });
        downtimeBody += S(x - 0.2, trendChartY + trendChartH - 0.28, barW + 0.4, 0.2, "0", { size: 780, color: "73869A", align: "ctr" });
      }
      downtimeBody += S(trendChartX + i * downtimeSlot - 0.05, trendChartY + trendChartH + 0.08, downtimeSlot + 0.1, 0.25, item.month ? item.month.slice(5) + "/" + item.month.slice(2, 4) : "—", { size: 800, color: "526B83", align: "ctr" });
    });
    const peakLabel = peakDowntimeMonth && Number(peakDowntimeMonth.minutes) > 0 ? `${peakDowntimeMonth.month} · ${fmt(peakDowntimeMonth.minutes)} นาที · ${peakDowntimeMonth.mainDowntimeCause || "ไม่ระบุสาเหตุ"}` : "ยังไม่มีข้อมูล Downtime";
    downtimeBody += S(0.72, 6.35, 11.85, 0.62, `สรุป 12 เดือน: Downtime รวม ${fmt(historicalDowntimeTotal)} นาที · เดือนที่หยุดสูงสุด: ${peakLabel}\nดูตารางถัดไปเพื่อเทียบสาเหตุหลักของแต่ละเดือนและ Downtime สะสมแยกเครื่องจักร`, { size: 1000, bold: true, color: "153C63", fill: "F8FAFC", line: "D7E4F1", radius: true });
    downtimeBody += footer(d.month, slides.length + 1);
    slides.push(slideXml(downtimeBody));

    const monthlyDowntimeCauseRows = downtimeHistory.map((item) => {
      const minutes = Number(item.minutes) || 0;
      const causeMinutes = Number(item.mainDowntimeCauseMinutes) || 0;
      return [item.month || "—", fmt(minutes), item.mainDowntimeCause || "ไม่มีข้อมูลสาเหตุ", fmt(causeMinutes), minutes > 0 ? `${(causeMinutes / minutes * 100).toFixed(1)}%` : "—"];
    });
    tableSlide("Downtime รายเดือนและสาเหตุหลัก / Monthly Downtime Causes", `ย้อนหลัง 12 เดือนสิ้นสุด ${d.month} · สาเหตุหลักและนาทีที่ระบุจากบันทึกการผลิต · ${machineLabel}`, ["เดือน", "Downtime (นาที)", "สาเหตุหลัก", "นาที", "% ของ Downtime"], monthlyDowntimeCauseRows, slides.length + 1);

    const historicalMachineRows = d.machineDowntimeHistory || [];
    const machineHistoryDowntimeTotal = historicalMachineRows.reduce((sum, item) => sum + (Number(item.downtime) || 0), 0);
    const historicalMachinePages = Math.max(1, Math.ceil(historicalMachineRows.length / 13));
    for (let page = 0; page < historicalMachinePages; page++) {
      const rows = historicalMachineRows.slice(page * 13, (page + 1) * 13).map((v) => {
        const minutes = Number(v.downtime) || 0;
        const share = machineHistoryDowntimeTotal > 0 ? (minutes / machineHistoryDowntimeTotal * 100).toFixed(1) + "%" : "—";
        const note = v.mainNote ? v.mainNote.replace(/\\s+/g, " ").slice(0, 72) : "ไม่มีบันทึกปัญหา";
        return [v.machine, fmt(minutes), share, v.mainDowntimeCause + (v.mainDowntimeCauseMinutes ? " · " + fmt(v.mainDowntimeCauseMinutes) + " นาที" : ""), note];
      });
      tableSlide(`Downtime สะสม 12 เดือนแยกตามเครื่องจักร${historicalMachinePages > 1 ? ` (${page + 1}/${historicalMachinePages})` : ""} / 12-Month Machine Downtime`, `ย้อนหลัง 12 เดือนสิ้นสุด ${d.month} · รวม ${fmt(machineHistoryDowntimeTotal)} นาที · เรียงจากเวลาหยุดมากไปน้อย · ${machineLabel}`, ["เครื่องจักร", "หยุด (นาที)", "% รวม", "สาเหตุหลัก", "ปัญหาที่บันทึกบ่อย"], rows, slides.length + 1);
    }
    // Per-machine target attainment visual summary. Keep this independent of Part List grouping so the slide remains useful when category mapping is incomplete.
    const performancePageSize = 8;
    const performancePages = Math.max(1, Math.ceil(d.machineBreakdown.length / performancePageSize));
    for (let page = 0; page < performancePages; page++) {
      let body = S(0.65, 0.45, 12, 0.4, "JRTL · PRODUCTION MANAGEMENT", { size: 1200, bold: true, color: "2878D0" });
      body += S(0.65, 0.95, 12, 0.55, "ประสิทธิภาพการผลิตแยกตามเครื่องจักร / Machine Performance", { size: 2400, bold: true, color: "123E68" });
      body += S(0.68, 1.5, 11.8, 0.28, `${d.month} · ผลผลิตจริงเทียบเป้ารายเครื่อง · สีเขียว = ถึงเป้า · สีแดง = ต่ำกว่าเป้า`, { size: 1050, color: "60758B" });
      const machines = d.machineBreakdown.slice(page * performancePageSize, (page + 1) * performancePageSize);
      const imageRefs = [];
      const machineImages = new Map();
      for (const machine of machines) {
        const bytes = await loadPhoto(photoKey(machine.machine), machine.machine);
        if (bytes) { machineImages.set(machine.machine, bytes); imageRefs.push({ machine: machine.machine, bytes }); }
      }
      const maxValue = Math.max(1, ...machines.flatMap((v) => [v.output || 0, v.targetCount === v.count ? v.target : 0]));
      machines.forEach((v, i) => {
        const col = i % 2, row = Math.floor(i / 2), x = 0.72 + col * 6.05, y = 1.95 + row * 1.22;
        const complete = v.count > 0 && v.targetCount === v.count && v.target > 0;
        const met = complete && v.output >= v.target;
        const color = complete ? (met ? "16834A" : "C62828") : "72849A";
        const fill = complete ? (met ? "EAF6EE" : "FDEEEE") : "F2F5F8";
        const pct = complete ? (v.output / v.target * 100) : null;
        body += S(x, y, 5.75, 1.18, "", { fill, line: complete ? color : "D7E2EC", radius: true });
        const photo = machineImages.get(v.machine);
        const textX = photo ? x + 1.08 : x + 0.12, textW = photo ? 4.45 : 5.45;
        if (photo) {
          const relId = `rId${imageRefs.findIndex((entry) => entry.machine === v.machine) + 2}`;
          body += picture(id++, x + 0.12, y + 0.14, 0.82, 0.72, relId);
        }
        body += S(textX, y + 0.08, 2.55, 0.25, v.machine, { size: 1100, bold: true, color: "153C63" });
        body += S(textX + 2.6, y + 0.08, textW - 2.72, 0.25, complete ? (met ? "ถึงเป้าหมาย" : "ต่ำกว่าเป้าหมาย") : "ไม่มีเป้าหมายครบ", { size: 900, bold: true, color, align: "r" });
        body += S(textX, y + 0.38, textW, 0.22, `ผลผลิต ${fmt(v.output)}  |  เป้า ${complete ? fmt(v.target) : "—"}  |  ${complete ? `${pct.toFixed(1)}% ของเป้า` : "ยังประเมินเทียบเป้าไม่ได้"}`, { size: 900, color: "526B83" });
        body += S(textX, y + 0.69, textW, 0.13, "", { fill: "DCE5ED", radius: true });
        const ratio = complete ? Math.min(1, v.output / Math.max(v.output, v.target)) : 0;
        if (ratio > 0) body += S(textX, y + 0.69, textW * ratio, 0.13, "", { fill: color, radius: true });
        body += S(textX, y + 0.85, textW, 0.16, `ดี ${fmt(v.good)}  ·  NG ${fmt(v.ng)}  ·  ทดลอง ${fmt(v.test)}`, { size: 780, color: "60758B" });
        body += S(textX, y + 1.01, textW, 0.14, `หยุด ${fmt(v.downtime)} นาที · สาเหตุหลัก: ${v.mainDowntimeCause}${v.mainDowntimeCauseMinutes ? " " + fmt(v.mainDowntimeCauseMinutes) + " นาที" : ""}`, { size: 720, bold: true, color: "A44512" });
      });
      if (!machines.length) body += S(0.85, 2.1, 11.7, 0.7, "ไม่มีข้อมูลการผลิตของเครื่องจักรในเดือนที่เลือก", { size: 1300, color: "60758B", fill: "F4F8FC", line: "D7E4F1", radius: true });
      body += footer(d.month, slides.length + 1);
      slideImageRels[slides.length] = imageRefs;
      slides.push(slideXml(body));
    }
    const downtimeRows = d.machineBreakdown.slice().sort((a, b) => b.downtime - a.downtime).map((v) => {
      const share = d.downtime > 0 ? (v.downtime / d.downtime * 100).toFixed(1) + "%" : "—";
      const note = v.mainNote ? v.mainNote.replace(/\s+/g, " ").slice(0, 72) : "ไม่มีบันทึกปัญหา";
      return [v.machine, fmt(v.downtime), share, v.mainDowntimeCause + (v.mainDowntimeCauseMinutes ? " · " + fmt(v.mainDowntimeCauseMinutes) + " นาที" : ""), note];
    });
    const downtimePages = Math.max(1, Math.ceil(downtimeRows.length / 13));
    for (let page = 0; page < downtimePages; page++) {
      tableSlide(`สรุป Downtime และปัญหาแยกตามเครื่องจักรเดือนที่เลือก${downtimePages > 1 ? ` (${page + 1}/${downtimePages})` : ""} / Selected-Month Machine Downtime`, `${d.month} · Downtime รวม ${fmt(d.downtime)} นาที · เรียงตามเวลาหยุดมากไปน้อย · ปัญหาหลักจากสาเหตุที่บันทึก`, ["เครื่องจักร", "หยุด (นาที)", "% ของหยุดรวม", "สาเหตุหลัก", "บันทึกปัญหาหน้างาน"], downtimeRows.slice(page * 13, (page + 1) * 13), slides.length + 1);
    }
    const machinePages = Math.max(1, Math.ceil(d.machineBreakdown.length / 13));
    for (let page = 0; page < machinePages; page++) {
      const rows = d.machineBreakdown.slice(page * 13, (page + 1) * 13).map((v) => {
        const status = targetStatus(v.target, v.count, v.targetCount, v.output), complete = v.count > 0 && v.targetCount === v.count && v.target > 0, gap = v.output - v.target;
        return [v.machine, complete ? fmt(v.target) : "—", fmt(v.good), fmt(v.ng), fmt(v.test), fmt(v.output), complete ? `${(v.output / v.target * 100).toFixed(1)}%` : "—", { text: complete ? `${status.text} (${gap >= 0 ? "+" : ""}${fmt(gap)})` : status.text, color: status.color, fill: status.fill, bold: true }];
      });
      tableSlide(`\u0E2A\u0E23\u0E38\u0E1B\u0E1C\u0E25\u0E1C\u0E25\u0E34\u0E15\u0E41\u0E22\u0E01\u0E15\u0E32\u0E21\u0E40\u0E04\u0E23\u0E37\u0E48\u0E2D\u0E07\u0E08\u0E31\u0E01\u0E23${machinePages > 1 ? ` (${page + 1}/${machinePages})` : ""} / Output by Machine`, `${d.month} \xB7 ${machineLabel} \xB7 \u0E40\u0E1B\u0E49\u0E32\u0E1C\u0E25\u0E1C\u0E25\u0E34\u0E15 \xB7 \u0E2A\u0E35\u0E40\u0E02\u0E35\u0E22\u0E27 = \u0E16\u0E36\u0E07/\u0E40\u0E01\u0E34\u0E19\u0E40\u0E1B\u0E49\u0E32; \u0E2A\u0E35\u0E41\u0E14\u0E07 = \u0E15\u0E48\u0E33\u0E01\u0E27\u0E48\u0E32\u0E40\u0E1B\u0E49\u0E32`, ["\u0E40\u0E04\u0E23\u0E37\u0E48\u0E2D\u0E07\u0E08\u0E31\u0E01\u0E23 / Machine", "\u0E40\u0E1B\u0E49\u0E32 / Plan", "\u0E07\u0E32\u0E19\u0E14\u0E35", "\u0E07\u0E32\u0E19\u0E40\u0E2A\u0E35\u0E22", "\u0E17\u0E14\u0E2A\u0E2D\u0E1A", "\u0E23\u0E27\u0E21 / Output", "% \u0E40\u0E1B\u0E49\u0E32", "\u0E1C\u0E25\u0E40\u0E17\u0E35\u0E22\u0E1A\u0E40\u0E1B\u0E49\u0E32"], rows, slides.length + 1);
    }
    const partPages = Math.max(1, Math.ceil(d.partBreakdown.length / 13));
    for (let page = 0; page < partPages; page++) {
      const rows = d.partBreakdown.slice(page * 13, (page + 1) * 13).map((v) => {
        const status = targetStatus(v.target, v.count, v.targetCount, v.output), complete = v.count > 0 && v.targetCount === v.count && v.target > 0, gap = v.output - v.target;
        return [v.machine, `${v.part}${v.step ? ` \xB7 ${v.step}` : ""}`, complete ? fmt(v.target) : "—", fmt(v.good), fmt(v.ng), fmt(v.test), fmt(v.output), complete ? `${(v.output / v.target * 100).toFixed(1)}%` : "—", { text: complete ? `${status.text} (${gap >= 0 ? "+" : ""}${fmt(gap)})` : status.text, color: status.color, fill: status.fill, bold: true }];
      });
      tableSlide(`\u0E2A\u0E23\u0E38\u0E1B\u0E1C\u0E25\u0E1C\u0E25\u0E34\u0E15\u0E41\u0E22\u0E01\u0E15\u0E32\u0E21\u0E0A\u0E34\u0E49\u0E19\u0E07\u0E32\u0E19${partPages > 1 ? ` (${page + 1}/${partPages})` : ""} / Output by Part`, `${d.month} \xB7 \u0E41\u0E2A\u0E14\u0E07\u0E40\u0E04\u0E23\u0E37\u0E48\u0E2D\u0E07\u0E08\u0E31\u0E01\u0E23 \u0E0A\u0E34\u0E49\u0E19\u0E07\u0E32\u0E19 \u0E41\u0E25\u0E30\u0E02\u0E31\u0E49\u0E19\u0E15\u0E2D\u0E19 \xB7 ${machineLabel}`, ["\u0E40\u0E04\u0E23\u0E37\u0E48\u0E2D\u0E07 / Machine", "\u0E0A\u0E34\u0E49\u0E19\u0E07\u0E32\u0E19 / Part \xB7 Step", "\u0E40\u0E1B\u0E49\u0E32 / Plan", "\u0E07\u0E32\u0E19\u0E14\u0E35", "\u0E07\u0E32\u0E19\u0E40\u0E2A\u0E35\u0E22", "\u0E17\u0E14\u0E2A\u0E2D\u0E1A", "\u0E23\u0E27\u0E21 / Output", "% \u0E40\u0E1B\u0E49\u0E32", "\u0E1C\u0E25\u0E40\u0E17\u0E35\u0E22\u0E1A\u0E40\u0E1B\u0E49\u0E32"], rows, slides.length + 1);
    }
    const exceptionRows = [];
    const addException = (kind, machineName, itemName, v) => {
      const complete = v.count > 0 && v.targetCount === v.count && v.target > 0;
      if (complete && v.output >= v.target) return;
      const gap = complete ? v.output - v.target : null;
      const status = complete ? "ต่ำกว่าเป้า" : v.targetCount ? `เป้าไม่ครบ (${v.targetCount}/${v.count})` : "ไม่มีเป้าหมาย";
      const normalizeMachine = (value) => String(value || "").trim().toLocaleLowerCase();
      const relatedActions = d.actions.filter((a2) => normalizeMachine(a2.machine) === normalizeMachine(machineName));
      const evidence = !complete
        ? "ไม่มีเป้าครบ จึงยังวิเคราะห์สาเหตุเทียบเป้าไม่ได้"
        : relatedActions.length
          ? relatedActions.slice(0, 2).map((a2) => `${a2.topic || "ปัญหา"}: ${a2.problem || a2.correction || "มีบันทึกในระบบ"}`).join(" | ")
          : "ยังไม่ได้ระบุสาเหตุที่เชื่อมกับเครื่องนี้";
      exceptionRows.push([
        kind, machineName, itemName, fmt(v.output), complete ? fmt(v.target) : "—",
        gap === null ? "—" : fmt(gap),
        complete ? `${(v.output / v.target * 100).toFixed(1)}%` : "—",
        { text: status, color: complete ? "B42318" : "9A6700", fill: complete ? "FDECEC" : "FFF5D6", bold: true },
        evidence
      ]);
    };
    d.machineBreakdown.forEach((v) => addException("เครื่องจักร", v.machine, "—", v));
    d.partBreakdown.forEach((v) => addException("ชิ้นงาน", v.machine, `${v.part}${v.step ? ` · ${v.step}` : ""}`, v));
    if (!exceptionRows.length) exceptionRows.push(["ภาพรวม", "ทุกเครื่อง", "—", fmt(d.output), d.targetTotal ? fmt(d.targetTotal) : "—", "—", targetPct === null ? "—" : `${targetPct.toFixed(1)}%`, { text: "ถึงเป้าทุกรายการที่มีข้อมูล", color: "16834A", fill: "E8F5EC", bold: true }, "ไม่มีรายการต่ำกว่าเป้าหมาย"]);
    const exceptionPages = Math.ceil(exceptionRows.length / 13);
    for (let page = 0; page < exceptionPages; page++) {
      tableSlide(`รายการติดตาม: ต่ำกว่าเป้าหมายหรือไม่มีเป้า (${page + 1}/${exceptionPages}) / Production Exceptions`, `${d.month} · แสดงเครื่อง/ชิ้นงานที่ต่ำกว่าเป้าหรือไม่มีเป้า · ปัญหาที่แสดงเป็นบันทึกของเครื่องเดียวกัน ไม่ใช่สาเหตุยืนยัน`, ["ประเภท", "เครื่องจักร", "ชิ้นงาน · Step", "Output", "เป้าหมาย", "เกิน/ขาด", "%เป้า", "สถานะ", "ปัญหา/บันทึกที่เกี่ยวข้อง"], exceptionRows.slice(page * 13, (page + 1) * 13), slides.length + 1);
    }
    const actionRows = d.actions.map((a2) => [
      a2.date || "—", a2.machine || "ทุกเครื่อง", a2.topic || "—",
      a2.problem || "ไม่ได้ระบุปัญหา", a2.correction || "ไม่ได้ระบุแนวทางแก้",
      a2.owner || "ไม่ระบุ", a2.status || "ไม่ระบุ", a2.result || "—"
    ]);
    if (!actionRows.length) actionRows.push(["—", "—", "—", "ไม่มีรายการปัญหา/การปรับปรุงที่บันทึกไว้", "—", "—", "—", "—"]);
    const actionPages = Math.ceil(actionRows.length / 13);
    for (let page = 0; page < actionPages; page++) {
      tableSlide(`ปัญหาการผลิตและการแก้ไข (${page + 1}/${actionPages}) / Issues & Actions`, `${d.month} · แสดงรายการที่บันทึกในระบบ · ช่องว่างหมายถึงยังไม่ได้บันทึกข้อมูล`, ["วันที่", "เครื่องจักร", "หัวข้อ", "ปัญหา", "การแก้ไข", "ผู้รับผิดชอบ", "สถานะ", "ผลลัพธ์"], actionRows.slice(page * 13, (page + 1) * 13), slides.length + 1);
    }
    const files = {
      "[Content_Types].xml": strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/><Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml"/><Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml"/><Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>${slides.map((_, i) => `<Override PartName="/ppt/slides/slide${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>`).join("")}</Types>`),
      "_rels/.rels": strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/></Relationships>`),
      "ppt/presentation.xml": strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><p:presentation xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst><p:sldIdLst>${slides.map((_, i) => `<p:sldId id="${256 + i}" r:id="rId${i + 2}"/>`).join("")}</p:sldIdLst><p:sldSz cx="12192000" cy="6858000" type="screen16x9"/><p:notesSz cx="6858000" cy="9144000"/><p:defaultTextStyle><a:defPPr><a:defRPr lang="th-TH"/></a:defPPr></p:defaultTextStyle></p:presentation>`),
      "ppt/_rels/presentation.xml.rels": strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="slideMasters/slideMaster1.xml"/>${slides.map((_, i) => `<Relationship Id="rId${i + 2}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide${i + 1}.xml"/>`).join("")}</Relationships>`),
      "ppt/slideMasters/slideMaster1.xml": strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><p:sldMaster xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"><p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr></p:spTree></p:cSld><p:clrMap accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" bg1="lt1" bg2="lt2" tx1="dk1" tx2="dk2" hlink="hlink" folHlink="folHlink"/><p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst><p:txStyles><p:titleStyle/><p:bodyStyle/><p:otherStyle/></p:txStyles></p:sldMaster>`),
      "ppt/slideMasters/_rels/slideMaster1.xml.rels": strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="../theme/theme1.xml"/></Relationships>`),
      "ppt/slideLayouts/slideLayout1.xml": strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><p:sldLayout xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" type="blank" preserve="1"><p:cSld name="Blank"><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr></p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>`),
      "ppt/slideLayouts/_rels/slideLayout1.xml.rels": strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="../slideMasters/slideMaster1.xml"/></Relationships>`),
      "ppt/theme/theme1.xml": strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="JRTL"><a:themeElements><a:clrScheme name="JRTL"><a:dk1><a:srgbClr val="123E68"/></a:dk1><a:lt1><a:srgbClr val="FFFFFF"/></a:lt1><a:dk2><a:srgbClr val="153C63"/></a:dk2><a:lt2><a:srgbClr val="F1F7FC"/></a:lt2><a:accent1><a:srgbClr val="2878D0"/></a:accent1><a:accent2><a:srgbClr val="ED8B32"/></a:accent2><a:accent3><a:srgbClr val="20A36B"/></a:accent3><a:accent4><a:srgbClr val="98A5B3"/></a:accent4><a:accent5><a:srgbClr val="123E68"/></a:accent5><a:accent6><a:srgbClr val="71849A"/></a:accent6><a:hlink><a:srgbClr val="0563C1"/></a:hlink><a:folHlink><a:srgbClr val="954F72"/></a:folHlink></a:clrScheme><a:fontScheme name="JRTL"><a:majorFont><a:latin typeface="Tahoma"/><a:ea typeface="Tahoma"/><a:cs typeface="Tahoma"/></a:majorFont><a:minorFont><a:latin typeface="Tahoma"/><a:ea typeface="Tahoma"/><a:cs typeface="Tahoma"/></a:minorFont></a:fontScheme><a:fmtScheme name="JRTL"><a:fillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:fillStyleLst><a:lnStyleLst><a:ln w="6350"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="12700"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="19050"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln></a:lnStyleLst><a:effectStyleLst><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle></a:effectStyleLst><a:bgFillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:bgFillStyleLst></a:fmtScheme></a:themeElements></a:theme>`)
    };
    slides.forEach((xml, i) => {
      files[`ppt/slides/slide${i + 1}.xml`] = strToU8(xml);
      const imageRels = slideImageRels[i] || [];
      const relXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>${imageRels.map((entry, j) => `<Relationship Id="rId${j + 2}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/machine-${i + 1}-${j + 1}.png"/>`).join("")}</Relationships>`;
      files[`ppt/slides/_rels/slide${i + 1}.xml.rels`] = strToU8(relXml);
      imageRels.forEach((entry, j) => { files[`ppt/media/machine-${i + 1}-${j + 1}.png`] = entry.bytes; });
    });
    const packed = zipSync(files, { level: 6 });
    const buffer = new ArrayBuffer(packed.byteLength);
    new Uint8Array(buffer).set(packed);
    const blob = new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.presentationml.presentation" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `monthly-production-${d.month}.pptx`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 3e3);
  }

  // src/monthlyPptxRuntime.ts
  var numeric = (value) => {
    const first = String(value || "").match(/-?[\d,]+(?:\.\d+)?/)?.[0] || "0";
    const parsed = Number(first.replaceAll(",", ""));
    return Number.isFinite(parsed) ? parsed : 0;
  };
  var monthAt = (month, delta) => {
    const [year, index] = month.split("-").map(Number);
    return new Date(Date.UTC(year, index - 1 + delta, 1)).toISOString().slice(0, 7);
  };
function findProductionCapacity(report) {
    const fiberKey = Object.keys(report).find((key) => key.startsWith("__reactFiber$"));
    if (!fiberKey) return null;
    let node = report[fiberKey];
    while (node?.return) node = node.return;
    const stack = [node], seen = new Set();
    const isCapacity = (value) => value && Array.isArray(value.machines) && value.machines.some((machine) => Array.isArray(machine?.records) && machine.records.some((row) => row && typeof row.partNo === "string" && ("kpi85PerMinute" in row || "target8h" in row)));
    while (stack.length) {
      const fiber = stack.pop();
      if (!fiber || seen.has(fiber)) continue;
      seen.add(fiber);
      for (const props of [fiber.memoizedProps, fiber.pendingProps]) {
        if (isCapacity(props?.data)) return props.data;
        if (isCapacity(props)) return props;
      }
      let hook = fiber.memoizedState;
      while (hook) {
        if (isCapacity(hook.memoizedState)) return hook.memoizedState;
        hook = hook.next;
      }
      if (fiber.sibling) stack.push(fiber.sibling);
      if (fiber.child) stack.push(fiber.child);
    }
    return null;
  }
  function reportTargetForLog(log, data, factor = .85) {
    if (!data?.machines?.length || !log?.partNo) return null;
    const text = (v) => String(v ?? "").trim().replace(/[‐‑‒–—]/g, "-").replace(/\s+/g, " ").toLowerCase();
    const machineAliases = { "sw#1 spot": "sw1# spot", "sw4 nms/cu box": "sw4 nms", "sw4 nmscu box": "sw4 nms", "sw5 cu cover": "sw5 cu", "sw6 nlc door": "sw6 nlc", "sw7 lc /nlc box": "sw7 lc 600", "sw7 lc/nlc box": "sw7 lc 600", "sw7 lc nlc box": "sw7 lc 600", "sw8 lc door": "sw8 door lc", "tapping lc/nlc box": "tapping", "tapping lcnlc box": "tapping", "13#-110t": "13# 110t", "riveting pdb": "riveting" };
    const machineKey = (v) => machineAliases[text(v)] || text(v);
    const partKey = (v) => text(v).replace(/^nms\s*\/\s*(?=bru\d)/, "").replace(/[^a-z0-9]/g, "");
    const stepKey = (v) => ["-", "—", ""].includes(text(v)) ? "" : text(v).replace(/\s+/g, "");
    const machine = machineKey(log.machineName || log.machineId), part = partKey(log.partNo), step = stepKey(log.step);
    let candidates = [];
    for (const machineData of data.machines) for (const record of machineData.records || []) {
      const names = [record.machineName, machineData.machineName, record.sheetName, machineData.sheetName].filter(Boolean);
      if (names.some((name) => machineKey(name) === machine) && partKey(record.partNo) === part) candidates.push(record);
    }
    if (!candidates.length) return null;
    if (step) {
      const exact = candidates.filter((r) => stepKey(r.step) === step);
      if (exact.length) candidates = exact;
      else if (!candidates.every((r) => !stepKey(r.step))) {
        const ordinal = step.match(/^(\d+)(?:\/\d+)?$/)?.[1];
        const compatible = ordinal ? candidates.filter((r) => {
          const value = stepKey(r.step), match = value.match(/^(\d+)(?:\/\d+)?$/);
          return match && match[1] === ordinal && (!step.includes("/") || !value.includes("/"));
        }) : [];
        if (new Set(compatible.map((r) => stepKey(r.step))).size !== 1) return null;
        candidates = compatible;
      }
    } else if (new Set(candidates.map((r) => stepKey(r.step))).size > 1) return null;
    if (!candidates.length) return null;
    const rates = candidates.map((r) => {
      const positive = (v) => Number.isFinite(Number(v)) && Number(v) > 0;
      if (positive(r.kpi85PerMinute)) return Number(r.kpi85PerMinute) / .85 * factor;
      if (positive(r.target8h)) return Number(r.target8h) / 480 / .85 * factor;
      if (positive(r.kpi100PerMinute)) return Number(r.kpi100PerMinute) * factor;
      if (positive(r.target8h100)) return Number(r.target8h100) / 480 * factor;
      return null;
    });
    if (rates.some((rate) => rate === null) || rates.some((rate) => Math.abs(rate - rates[0]) > 1e-8)) return null;
    const downtimeKeys = ["changeoverMinutes", "inspectionMinutes", "equipmentRepairMinutes", "moldRepairMinutes", "materialChangeMinutes", "emergencyStopMinutes", "meetingMinutes", "plannedStopMinutes", "newModelMinutes"];
    const manualMeeting = String(log.buttonDetails || "").includes("H ") || String(log.buttonDetails || "").includes("ประชุม/5S") || String(log.buttonDetails || "").includes("Meeting");
    const downtime = downtimeKeys.reduce((sum, key) => {
      let value = Number(log[key] || 0);
      if (key === "meetingMinutes" && !manualMeeting) value = Math.max(value - 130, 0);
      return sum + value;
    }, 0);
    // Target time = planned production time: working time − planned stop (X).
    const minutes = typeof globalThis.__JRTL_PPT_OF__ === "function" ? globalThis.__JRTL_PPT_OF__(log) : Math.max((Number(log.workMinutes || 0) || Number(log.normalMinutes || 0) + downtime) - Number(log.plannedStopMinutes || 0), 0);
    return minutes > 0 && Number.isFinite(minutes) ? rates[0] * minutes : null;
  }
    function findProductionLogs(report) {
    const fiberKey = Object.keys(report).find((key) => key.startsWith("__reactFiber$"));
    if (!fiberKey) return [];
    let node = report[fiberKey];
    while (node?.return) node = node.return;
    const stack = [node];
    const seen = /* @__PURE__ */ new Set();
    let best = [];
    while (stack.length) {
      const fiber = stack.pop();
      if (!fiber || seen.has(fiber)) continue;
      seen.add(fiber);
      for (const props of [fiber.memoizedProps, fiber.pendingProps]) {
        const rows = props?.logs;
        if (Array.isArray(rows) && rows.length > best.length && rows.some((row) => row && typeof row.date === "string" && typeof row.machineName === "string" && "goodQty" in row)) best = rows;
      }
      if (fiber.sibling) stack.push(fiber.sibling);
      if (fiber.child) stack.push(fiber.child);
    }
    return best;
  }
  function readReport(report) {
    const controls = report.querySelector("header .mr-controls");
    const month = controls?.querySelector('input[type="month"]')?.value || (/* @__PURE__ */ new Date()).toISOString().slice(0, 7);
    const machine = controls?.querySelector("select")?.value || "";
    const kpis = Array.from(report.querySelectorAll(".mr-kpis > div")).map((el) => el.querySelector("strong")?.textContent?.trim() || "");
    const defect = report.querySelector('[aria-label="Monthly defect chart"]');
    const tables = Array.from(defect?.querySelectorAll("table") || []);
    const table = tables.find((t) => t.querySelector("tbody tr th")?.textContent?.includes("\u0E07\u0E32\u0E19\u0E40\u0E2A\u0E35\u0E22"));
    const headerCells = Array.from(table?.querySelectorAll("thead th") || []).map((el) => el.textContent?.trim() || "");
    const selectedIndex = headerCells.findIndex((value, i) => i > 0 && Number(value) === Number(month.slice(5)));
    const cellIndex = Math.max(1, selectedIndex);
    const dataRows = Array.from(table?.querySelectorAll("tbody tr") || []);
    const rowValue = (startsWith) => {
      const row = dataRows.find((r) => (r.querySelector("th")?.textContent || "").trim().toLocaleLowerCase().includes(startsWith.toLocaleLowerCase()));
      return row?.querySelectorAll("th,td")[cellIndex]?.textContent?.trim() || "";
    };
    const defectCategories = [
      ["AUTO PART", "\u0E0A\u0E34\u0E49\u0E19\u0E2A\u0E48\u0E27\u0E19\u0E23\u0E16\u0E22\u0E19\u0E15\u0E4C / Auto Part"],
      ["ELECTRONICS", "\u0E2D\u0E34\u0E40\u0E25\u0E47\u0E01\u0E17\u0E23\u0E2D\u0E19\u0E34\u0E01\u0E2A\u0E4C / Electronics"],
      ["BOX", "\u0E01\u0E25\u0E48\u0E2D\u0E07 / Box"],
      ["UNMATCHED", "\u0E22\u0E31\u0E07\u0E44\u0E21\u0E48\u0E1E\u0E1A\u0E2B\u0E21\u0E27\u0E14 / Unmatched"]
    ].map(([key, label]) => ({ label, ng: numeric(rowValue(key)) }));
    const ng = numeric(rowValue("\u0E07\u0E32\u0E19\u0E40\u0E2A\u0E35\u0E22\u0E23\u0E27\u0E21"));
    const good = Math.max(0, numeric(kpis[1]) - ng);
    const targetInput = defect?.querySelector('input[type="number"]');
    const defectTarget = targetInput && targetInput.value !== "" ? Number(targetInput.value) : null;
    const defectYear = month.slice(0, 4);
    const monthlyTotals = /* @__PURE__ */ new Map();
    const totalRow = dataRows.find((r) => (r.querySelector("th")?.textContent || "").includes("\u0E07\u0E32\u0E19\u0E14\u0E35 + \u0E07\u0E32\u0E19\u0E40\u0E2A\u0E35\u0E22"));
    if (totalRow) {
      const cells = Array.from(totalRow.querySelectorAll("th,td"));
      headerCells.forEach((head, i) => {
        if (i > 0 && Number(head) >= 1 && Number(head) <= 12) monthlyTotals.set(`${defectYear}-${String(Number(head)).padStart(2, "0")}`, numeric(cells[i]?.textContent));
      });
    }
    const categorySpecs = [
      { key: "AUTO PART", label: "Auto Part", color: "2878D0" },
      { key: "ELECTRONICS", label: "Electronics", color: "ED8B32" },
      { key: "BOX", label: "Box", color: "20A36B" },
      { key: "UNMATCHED", label: "Unmatched", color: "98A5B3" }
    ];
    const categoryRows = categorySpecs.map((spec) => dataRows.find((row) => (row.querySelector("th")?.textContent || "").toLocaleLowerCase().includes(spec.key.toLocaleLowerCase())) || null);
    const categoryTrend = Array.from({ length: Number(month.slice(5)) || 0 }, (_, i) => {
      const monthNumber = i + 1, key = `${month.slice(0, 4)}-${String(monthNumber).padStart(2, "0")}`;
      const column = headerCells.findIndex((value, index) => index > 0 && Number(value) === monthNumber);
      const categories = Object.fromEntries(categorySpecs.map((spec, j) => [spec.key, column < 0 ? 0 : numeric(categoryRows[j]?.querySelectorAll("th,td")[column]?.textContent)]));
      return { month: key, total: monthlyTotals.get(key) ?? 0, categories };
    });
    const categoryDataAvailable = categoryRows.slice(0, 3).every(Boolean);
    const oeeTrend = /* @__PURE__ */ new Map();
    report.querySelectorAll(".mr-trend > div").forEach((el) => {
      const label = el.querySelector("span")?.textContent?.trim() || "";
      const value = el.querySelector("strong")?.textContent?.trim() || "";
      const key = /^\d{4}-\d{2}$/.test(label) ? label : "";
      const percent = Number(value.replace("%", "")) / 100;
      if (key && Number.isFinite(percent)) oeeTrend.set(key, percent);
    });
    let trend = Array.from({ length: 12 }, (_, i) => monthAt(month, i - 11)).map((key) => ({ month: key, oee: oeeTrend.get(key) ?? null, total: monthlyTotals.get(key) || 0, target: null, capacity: null, targetComplete: false }));
    const losses = Array.from(report.querySelectorAll(".mr-charts > section:first-child .mr-bar")).map((el) => ({
      label: el.querySelector("span")?.textContent?.trim() || "\u0E44\u0E21\u0E48\u0E23\u0E30\u0E1A\u0E38",
      minutes: numeric(el.querySelector("b")?.textContent)
    }));
    const actions = Array.from(report.querySelectorAll(".mr-actions:first-of-type .mr-table tbody tr")).filter((row) => row.querySelectorAll("td").length > 1).map((row) => {
      const cells = Array.from(row.querySelectorAll("td")).map((cell) => cell.innerText.trim());
      return { date: cells[0]?.split("\n")[0] || "", machine: cells[0]?.split("\n")[1] || "", topic: cells[1]?.split("\n")[0] || "", problem: cells[1]?.split("\n").slice(1).join(" ") || "", correction: cells[2] || "", owner: cells[3]?.split("\n")[0] || "", status: cells[6] || "", result: cells[5] || "" };
    });
    const capacityData = findProductionCapacity(report);
    const cutoff = report.querySelector(".mr-scope")?.textContent?.match(/(?:ถึง|through)\s*(\d{4}-\d{2}-\d{2})/)?.[1] || "9999-12-31";
    const allProductionLogs = findProductionLogs(report).filter((row) => row.date && row.date <= cutoff && (!machine || row.machineName === machine));
    const productionLogs = allProductionLogs.filter((row) => row.date.slice(0, 7) === month);
    const downtimeReasonSpecs = [
      { key: "changeoverMinutes", label: "เปลี่ยนรุ่น/ตั้งเครื่อง" },
      { key: "inspectionMinutes", label: "ตรวจสอบงาน" },
      { key: "equipmentRepairMinutes", label: "ซ่อมเครื่องจักร" },
      { key: "moldRepairMinutes", label: "ซ่อมแม่พิมพ์" },
      { key: "materialChangeMinutes", label: "เปลี่ยนวัตถุดิบ" },
      { key: "emergencyStopMinutes", label: "หยุดไม่ทราบสาเหตุ" },
      { key: "meetingMinutes", label: "ประชุม/5S/เปลี่ยนกะ" },
      { key: "plannedStopMinutes", label: "หยุดตามแผน" },
      { key: "newModelMinutes", label: "ทดลองงานใหม่" }
    ];
    const logDowntimeReasons = (row) => {
      const manualMeeting = String(row.buttonDetails || "").includes("H ") || String(row.buttonDetails || "").includes("ประชุม/5S") || String(row.buttonDetails || "").includes("Meeting");
      return downtimeReasonSpecs.map((spec) => {
        let minutes = Number(row[spec.key] || 0);
        if (spec.key === "meetingMinutes" && !manualMeeting) minutes = Math.max(minutes - 130, 0);
        return { ...spec, minutes: Number.isFinite(minutes) ? minutes : 0 };
      });
    };
    const logDowntimeTotal = (row, reasons) => {
      const raw = row.downtimeMinutes;
      return Math.max(0, raw !== undefined && raw !== null && raw !== "" && Number.isFinite(Number(raw)) ? Number(raw) : reasons.reduce((sum, item) => sum + item.minutes, 0));
    };
    const trendByMonth = new Map(trend.map((entry) => [entry.month, { total: 0, target: 0, capacity: 0, count: 0, targetCount: 0, capacityCount: 0, downtime: 0, downtimeCauses: Object.fromEntries(downtimeReasonSpecs.map((spec) => [spec.key, 0])) }]));
    const historicalMachineMap = new Map();
    for (const row of allProductionLogs) {
      const bucket = trendByMonth.get(row.date.slice(0, 7));
      if (!bucket) continue;
      bucket.total += (Number(row.goodQty) || 0) + (Number(row.ngQty) || 0) + (Number(row.testQty) || 0);
      bucket.count++;
      const reasons = logDowntimeReasons(row), downtime = logDowntimeTotal(row, reasons);
      bucket.downtime += downtime;
      reasons.forEach((item) => { bucket.downtimeCauses[item.key] += item.minutes; });
      const historicalMachine = historicalMachineMap.get(row.machineName) || { machine: row.machineName, downtime: 0, downtimeCauses: Object.fromEntries(downtimeReasonSpecs.map((spec) => [spec.key, 0])), issueNotes: {}, count: 0 };
      historicalMachine.downtime += downtime;
      historicalMachine.count++;
      reasons.forEach((item) => { historicalMachine.downtimeCauses[item.key] += item.minutes; });
      const note = String(row.note || row.downtimeReason || row.problem || row.issueDescription || "").trim();
      if (note) historicalMachine.issueNotes[note] = (historicalMachine.issueNotes[note] || 0) + 1;
      historicalMachineMap.set(row.machineName, historicalMachine);
      const target = reportTargetForLog(row, capacityData);
      const capacity = reportTargetForLog(row, capacityData, 1);
      if (target !== null) { bucket.target += target; bucket.targetCount++; }
      if (capacity !== null) { bucket.capacity += capacity; bucket.capacityCount++; }
    }
    trend = trend.map((entry) => {
      const bucket = trendByMonth.get(entry.month);
      if (!bucket || !bucket.count) return { ...entry, downtime: 0, downtimeCauses: {}, mainDowntimeCause: "ไม่มีข้อมูล Downtime", mainDowntimeCauseMinutes: 0 };
      const topCause = Object.entries(bucket.downtimeCauses).sort((a, b) => b[1] - a[1])[0];
      return {
        ...entry,
        total: bucket.total,
        target: bucket.targetCount === bucket.count ? bucket.target : null,
        capacity: bucket.capacityCount === bucket.count ? bucket.capacity : null,
        targetComplete: bucket.targetCount === bucket.count,
        downtime: bucket.downtime,
        downtimeCauses: bucket.downtimeCauses,
        mainDowntimeCause: topCause && topCause[1] > 0 ? downtimeReasonSpecs.find((spec) => spec.key === topCause[0])?.label || "ไม่ระบุสาเหตุ" : "ไม่มีข้อมูลสาเหตุ",
        mainDowntimeCauseMinutes: topCause?.[1] || 0
      };
    });
    const machineMap = /* @__PURE__ */ new Map();
    const partMap = /* @__PURE__ */ new Map();
    let targetTotal = 0, targetMatched = 0;
    for (const row of productionLogs) {
      const good2 = Number(row.goodQty) || 0, ngQty = Number(row.ngQty) || 0, test = Number(row.testQty) || 0, output = good2 + ngQty + test;
      const target = reportTargetForLog(row, capacityData);
      const m = machineMap.get(row.machineName) || { machine: row.machineName, good: 0, ng: 0, test: 0, output: 0, downtime: 0, downtimeCauses: Object.fromEntries(downtimeReasonSpecs.map((spec) => [spec.key, 0])), issueNotes: {}, target: 0, targetCount: 0, count: 0 };
      m.good += good2;
      m.ng += ngQty;
      m.test += test;
      m.output += output;
      m.count++;
      const reasonValues = logDowntimeReasons(row);
      const downtime = logDowntimeTotal(row, reasonValues);
      m.downtime += downtime;
      reasonValues.forEach((item) => { m.downtimeCauses[item.key] += item.minutes; });
      const issueNote = String(row.note || row.downtimeReason || row.problem || row.issueDescription || "").trim();
      if (issueNote) m.issueNotes[issueNote] = (m.issueNotes[issueNote] || 0) + 1;
      if (target !== null) { m.target += target; m.targetCount++; targetTotal += target; targetMatched++; }
      machineMap.set(row.machineName, m);
      const part = row.partNo || row.productName || "\u0E44\u0E21\u0E48\u0E23\u0E30\u0E1A\u0E38\u0E0A\u0E34\u0E49\u0E19\u0E07\u0E32\u0E19", step = row.step || "";
      const key = `${row.machineId || row.machineName}|${part}|${step}`;
      const p = partMap.get(key) || { machine: row.machineName, part, step, good: 0, ng: 0, test: 0, output: 0, target: 0, targetCount: 0, count: 0 };
      p.good += good2;
      p.ng += ngQty;
      p.test += test;
      p.output += output;
      p.count++;
      if (target !== null) { p.target += target; p.targetCount++; }
      partMap.set(key, p);
    }
    return {
      month,
      machine,
      created: report.querySelector(".mr-scope")?.textContent?.match(/\d{4}-\d{2}-\d{2}/)?.[0] || (/* @__PURE__ */ new Date()).toISOString().slice(0, 10),
      oee: kpis[0]?.includes("%") ? numeric(kpis[0]) / 100 : null,
      output: numeric(kpis[1]),
      good,
      ng,
      run: numeric(kpis[2]),
      downtime: numeric(kpis[3]),
      trend,
      losses,
      targetTotal,
      targetMatched,
      productionCount: productionLogs.length,
      defectTarget,
      defectCategories,
      categoryTrend,
      categorySpecs,
      categoryDataAvailable,
      actions,
      downtimeTrend: trend.map(({ month: key, downtime: minutes = 0, mainDowntimeCause = "ไม่มีข้อมูลสาเหตุ", mainDowntimeCauseMinutes = 0 }) => ({ month: key, minutes, mainDowntimeCause, mainDowntimeCauseMinutes })),
      machineDowntimeHistory: Array.from(historicalMachineMap.values()).map((machineRow) => {
        const topCause = Object.entries(machineRow.downtimeCauses).sort((a, b) => b[1] - a[1])[0];
        const topNote = Object.entries(machineRow.issueNotes).sort((a, b) => b[1] - a[1])[0];
        return { ...machineRow, mainDowntimeCause: topCause && topCause[1] > 0 ? downtimeReasonSpecs.find((spec) => spec.key === topCause[0])?.label || "ไม่ระบุสาเหตุ" : "ไม่มีข้อมูลสาเหตุ", mainDowntimeCauseMinutes: topCause?.[1] || 0, mainNote: topNote?.[0] || "" };
      }).sort((a, b) => b.downtime - a.downtime),
      downtimeCauseTotals: downtimeReasonSpecs.map((spec) => ({ key: spec.key, label: spec.label, minutes: Array.from(machineMap.values()).reduce((sum, row) => sum + (Number(row.downtimeCauses[spec.key]) || 0), 0) })),
      machineBreakdown: Array.from(machineMap.values()).map((machineRow) => {
        const topCause = Object.entries(machineRow.downtimeCauses).sort((a, b) => b[1] - a[1])[0];
        const topNote = Object.entries(machineRow.issueNotes).sort((a, b) => b[1] - a[1])[0];
        return { ...machineRow, mainDowntimeCause: topCause && topCause[1] > 0 ? downtimeReasonSpecs.find((spec) => spec.key === topCause[0])?.label || "ไม่ระบุสาเหตุ" : "ไม่มีข้อมูลสาเหตุ", mainDowntimeCauseMinutes: topCause?.[1] || 0, mainNote: topNote?.[0] || "" };
      }).sort((a, b) => b.output - a.output),
      partBreakdown: Array.from(partMap.values()).sort((a, b) => a.machine.localeCompare(b.machine, "th") || b.output - a.output)
    };
  }
  const capturedPhotos = new WeakMap(); // image element → address already noted (innerText is slow, so read it once)
  function captureMachinePhotos() {
    const saved = globalThis.__JRTL_MACHINE_PHOTOS__ || (globalThis.__JRTL_MACHINE_PHOTOS__ = []);
    document.querySelectorAll("button").forEach((button) => {
      const image = button.querySelector("img");
      if (!image) return;
      const src = image.currentSrc || image.src;
      if (!src || !/equipment-images\//i.test(src) || capturedPhotos.get(image) === src) return;
      const label = String(button.innerText || button.textContent || "").trim().split(/\n/)[0].trim();
      if (label) capturedPhotos.set(image, src);
      if (!label || !src || !/equipment-images\//i.test(src)) return;
      const normalized = label.toLocaleLowerCase().replace(/[^a-z0-9#]+/g, "");
      const existing = saved.findIndex((item) => item.label.toLocaleLowerCase().replace(/[^a-z0-9#]+/g, "") === normalized);
      const photo = { label, alt: image.alt || "", src };
      if (existing >= 0) saved[existing] = photo;
      else saved.push(photo);
    });
  }
  function mount() {
    captureMachinePhotos();
    document.querySelectorAll(".monthly-report").forEach((report) => {
      const controls = report.querySelector("header .mr-controls");
      if (!controls || controls.querySelector("[data-monthly-pptx-direct]")) return;
      const oldButton = Array.from(controls.querySelectorAll("button")).find((button2) => /power\s*point/i.test(button2.textContent || "") || /power\s*point/i.test(button2.getAttribute("aria-label") || ""));
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.monthlyPptx = "true";
      button.dataset.monthlyPptxDirect = "true";
      button.textContent = oldButton?.textContent?.trim() || "\u0E14\u0E32\u0E27\u0E19\u0E4C\u0E42\u0E2B\u0E25\u0E14 PowerPoint";
      if (oldButton) button.className = oldButton.className;
      button.setAttribute("aria-label", "\u0E14\u0E32\u0E27\u0E19\u0E4C\u0E42\u0E2B\u0E25\u0E14\u0E23\u0E32\u0E22\u0E07\u0E32\u0E19\u0E1B\u0E23\u0E30\u0E08\u0E33\u0E40\u0E14\u0E37\u0E2D\u0E19 PowerPoint");
      button.addEventListener("click", async () => {
        if (button.disabled) return;
        const label = button.textContent;
        button.disabled = true;
        button.textContent = "กำลังสร้างไฟล์... / Building...";
        try {
          const data = readReport(report);
          try { data.manpower = await globalThis.__JRTL_MANPOWER_SUMMARY__?.(data.month) || null; }
          catch (error) { console.warn("Manpower data unavailable", error); data.manpower = null; }
          await downloadMonthlyPptx(data);
        }
        catch (error) { console.error("Monthly PowerPoint export failed", error); alert("สร้างไฟล์ PowerPoint ไม่สำเร็จ กรุณาลองใหม่อีกครั้ง / The PowerPoint file could not be created. Please try again."); }
        finally { button.disabled = false; button.textContent = label; }
      });
      if (oldButton) oldButton.replaceWith(button);
      else {
        const pdf = Array.from(controls.querySelectorAll("button")).find((b) => b.textContent?.includes("PDF"));
        if (pdf) pdf.before(button);
        else controls.append(button);
      }
    });
  }
  mount();
  new MutationObserver(mount).observe(document.documentElement, { childList: true, subtree: true });
})();