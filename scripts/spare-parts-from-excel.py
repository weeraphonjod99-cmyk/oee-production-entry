#!/usr/bin/env python3
"""Load the old Excel spare-parts book (sheets "Master Stock", "Receiving", "Issuing") into the
spare parts store (docs/spare-parts.js, google-sheet/SpareParts.gs).

  python3 scripts/spare-parts-from-excel.py SparePart.xlsx            # check only, writes nothing
  python3 scripts/spare-parts-from-excel.py SparePart.xlsx --upload --by "Name"

- One part per Part No. + part (Part Name column) + Mold No.; duplicate rows are merged (stock added).
  Code = "Mold No. / Part No." (plus " / part" when that is not unique). Category: die parts.
- Rows without a Part No. and without stock are skipped; rows with Part No. "-" and stock are kept
  as NOPN-<location>.
- Opening stock (ยอดยกมา) becomes a count move dated --opening-date; then every Receiving and Issuing
  row is sent as a receive / issue with its date. Move ids come from the Excel row (xl-r5, xl-i5),
  so sending the file again skips moves already loaded. An issue larger than the stock is preceded
  by a correction count move (the backend reports those parts: recount them).
Needs: pip install openpyxl
"""
import argparse, collections, json, re, sys, urllib.request

API = "https://script.google.com/macros/s/AKfycbz05f1rSaHl73PFVAoOA7T2DCfBwVEcTJ564zrwU2GariZgTkLH3KGbxzSSXtTwgXj6Wg/exec"


def convert(path):
    import openpyxl
    wb = openpyxl.load_workbook(path, data_only=True)

    def c(v):
        if v is None: return ''
        if isinstance(v,float) and v.is_integer(): v=int(v)
        s=re.sub(r'\s+',' ',str(v)).strip()
        return '' if s in ('-',) else s
    def n(v):
        try: return float(v) if str(v).strip()!='' else 0.0
        except: return 0.0
    ms=wb['Master Stock']
    parts={}; order=[]; skipped=0; merged=0
    for i,r in enumerate(ms.iter_rows(min_row=5,values_only=True),5):
        pno,prod,mold,cat,loc,unit,mn,op,rc,iss,bal,st,rem=(list(r)+[None]*13)[:13]
        nopn=False
        if c(pno)=='' :
            if str(pno or '').strip()=='-' and n(op)>0:
                nopn=True; pno='NOPN-'+(c(loc).replace('/','-') or f'ROW{i}')
            else:
                if any(c(x) for x in (prod,mold,op)): skipped+=1
                continue
        key=(c(pno),c(prod),c(mold))
        if key in parts:
            p=parts[key]; p['stock']+=n(op); p['minStock']=max(p['minStock'],n(mn)); merged+=1
            if c(loc) and c(loc) not in p['location']: p['location']=(p['location']+', '+c(loc)).strip(', ')
            p['rows'].append(i); continue
        parts[key]=dict(pno=c(pno),prod=c(prod),mold=c(mold),sector=('' if c(cat) in ('Other','') else c(cat)),location=c(loc),unit=c(unit),minStock=n(mn),stock=n(op),note=c(rem),rows=[i],bal=0,nopn=nopn)
        order.append(key)
    # codes
    base=collections.Counter(' / '.join(x for x in (k[2],k[0]) if x) for k in order)
    out=[]
    for k in order:
        p=parts[k]
        code=' / '.join(x for x in (p['mold'],p['pno']) if x)
        if base[code]>1: code+=' / '+(p['prod'] or '-')
        p['code']=code[:120]
    codes=collections.Counter(parts[k]['code'] for k in order); assert max(codes.values())==1, [x for x in codes.items() if x[1]>1][:5]
    moves=[]
    ws=wb['Receiving']
    for i,r in enumerate(ws.iter_rows(min_row=5,values_only=True),5):
        d,doc,sup,pno,prod,mold,qty,price,tot,by,rem=(list(r)+[None]*11)[:11]
        if c(pno)=='': continue
        k=(c(pno),c(prod),c(mold)); p=parts[k]
        moves.append(dict(id=f'xl-r{i}',type='in',code=p['code'],date=d.strftime('%Y-%m-%d'),qty=n(qty),refNo=c(doc),unitCost=(n(price) if c(price) else ''),reason='ซื้อเข้า / Purchase',by=c(by) or 'Excel import',note=' · '.join(x for x in (f'ผู้ขาย / Supplier: {c(sup)}' if c(sup) else '',c(rem)) if x)))
        if c(sup) and not parts[k].get('supplier'): parts[k]['supplier']=c(sup)
    ws=wb['Issuing']
    for i,r in enumerate(ws.iter_rows(min_row=5,values_only=True),5):
        d,doc,dept,req,pno,prod,mold,qty,unit,by,rem=(list(r)+[None]*11)[:11]
        if c(pno)=='': continue
        k=(c(pno),c(prod),c(mold)); p=parts[k]
        moves.append(dict(id=f'xl-i{i}',type='out',code=p['code'],date=d.strftime('%Y-%m-%d'),qty=n(qty),refType='die',refNo=c(mold) or c(prod) or '-',reason='ซ่อมแม่พิมพ์ / Die repair',by=c(by) or 'Excel import',note=' · '.join(x for x in (f'ใบเบิก / Doc {c(doc)}' if c(doc) else '',f'แผนก / Dept {c(dept)}' if c(dept) else '',f'ผู้เบิก / Requested by {c(req)}' if c(req) else '',c(rem)) if x)))
    moves.sort(key=lambda m:(m['date'],0 if m['type']=='in' else 1,m['id']))
    # simulate
    stock={parts[k]['code']:parts[k]['stock'] for k in order}; neg=[]
    for m in moves:
        stock[m['code']]+= m['qty'] if m['type']=='in' else -m['qty']
        if stock[m['code']]<0: neg.append((m['id'],m['code'],stock[m['code']]))
    # compare with excel balance
    exbal=collections.defaultdict(float)
    for i,r in enumerate(ms.iter_rows(min_row=5,values_only=True),5):
        if c(r[0]): exbal[(c(r[0]),c(r[1]),c(r[2]))]+=n(r[10])
    diff=[(parts[k]['code'],stock[parts[k]['code']],exbal[k]) for k in order if not parts[k]['nopn'] and abs(stock[parts[k]['code']]-exbal[k])>1e-9]
    print(f'parts {len(order)} · rows without Part No. skipped {skipped} · duplicate rows merged {merged} · moves {len(moves)}')
    print(f'issues larger than stock in the Excel file: {len(neg)} · parts whose Excel balance differs: {len(diff)}')
    for d in diff: print('   ', d)
    sp=[]
    for k in order:
        p=parts[k]
        spec=' · '.join(x for x in (f"Part {p['prod']}" if p['prod'] else '',p['sector']) if x)
        sp.append(dict(code=p['code'],name=('ไม่มีรหัสพาร์ท / No part no. · ' + (p['location'] or '')) if p['nopn'] else p['pno'],category='die',spec=spec[:300],unit='ชิ้น / pcs' if p['unit'] in ('PCS','') else p['unit'],location=p['location'],stock=max(0,p['stock']),minStock=p['minStock'],maxStock=0,unitCost=0,supplier=p.get('supplier',''),leadDays=0,usedFor=' / '.join(x for x in (p['mold'],p['prod']) if x)[:500],note=p['note'] if p['stock']>=0 else ' · '.join(x for x in (p['note'],f"ยอดยกมาใน Excel ติดลบ {p['stock']:g} ตั้งเป็น 0 ควรตรวจนับ / Excel opening stock was {p['stock']:g}, set to 0: please recount") if x)))

    return sp, moves


def post(action, payload):
    req = urllib.request.Request(API, data=json.dumps({"action": action, "payload": payload}).encode(), headers={"Content-Type": "text/plain;charset=utf-8"})
    with urllib.request.urlopen(req, timeout=360) as res:
        ans = json.loads(res.read().decode())
    if ans.get("ok") is False:
        raise SystemExit(f"{action}: {ans.get('error')}")
    return ans


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("xlsx")
    ap.add_argument("--upload", action="store_true")
    ap.add_argument("--by", default="Excel import")
    ap.add_argument("--opening-date", default="")
    ap.add_argument("--json", help="also write the converted data to this file")
    a = ap.parse_args()
    parts, moves = convert(a.xlsx)
    if a.json:
        json.dump({"parts": parts, "moves": moves}, open(a.json, "w", encoding="utf-8"), ensure_ascii=False)
    if not a.upload:
        return
    with urllib.request.urlopen(API + "?action=spareParts&days=1", timeout=120) as res:
        if "parts" not in json.loads(res.read().decode()):
            raise SystemExit("The Apps Script API has no spareParts action yet: deploy google-sheet/SpareParts.gs first.")
    opening = a.opening_date or (min(m["date"] for m in moves) if moves else "")
    if opening and not a.opening_date:
        import datetime
        opening = (datetime.date.fromisoformat(opening) - datetime.timedelta(days=1)).isoformat()
    r = post("importSpareParts", {"rows": parts, "by": a.by, "openingDate": opening})
    print(f"parts: added {r['added']}, updated {r['updated']}, errors {r['errorCount']}")
    for e in r.get("errors", []): print("   ", e)
    r = post("importSpareMoves", {"moves": moves, "by": a.by})
    print(f"moves: imported {r['imported']}, skipped (already loaded) {r['skipped']}, corrections {r['corrections']}, errors {r['errorCount']}")
    for c in r.get("shortParts", []): print("    recount:", c)
    for e in r.get("errors", []): print("   ", e)


if __name__ == "__main__":
    main()
